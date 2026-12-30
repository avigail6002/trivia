// npm run brand – מייצר את כל קבצי התמונה של המותג מהרכיבים ב-client/src/components/Logo7Boom.jsx
// (המקום היחיד שבו מוגדר הלוגו). רץ גם בתחילת כל npm run build, כך ששינוי בלוגו מגיע לכל המקומות:
//
//   client/public/favicon.svg            – אייקון הלשונית (LogoIcon)
//   client/public/brand/logo.svg         – הלוגו כקובץ (Logo7Boom, בלי אנימציה)
//   ואם @resvg/resvg-js מותקן, גם תמונות PNG:
//   client/public/favicon-32/96/192.png, favicon.ico (16/32/48), apple-touch-icon.png (180), icon-512.png (תמונת השיתוף)
//
// הלוגו שבראש המיילים לא נוצר כאן: בוחרים אותו בניהול (ניהול מערכת ← מיילים) – הטקסט "7-בום" או תמונה שמעלים.
//
// בלי החבילה הזו – קבצי ה-PNG הקיימים נשארים כמו שהם, ומודפסת אזהרה (הבנייה לא נכשלת).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'client', 'public');
const require = createRequire(import.meta.url);

// ---------- 1. הרכיבים → SVG ----------
async function renderSvgs() {
  const vite = await createServer({
    configFile: path.join(ROOT, 'vite.config.mjs'),
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    logLevel: 'error',
  });
  try {
    // React עצמו נטען ישירות מ-Node (אותו מופע שהרכיב מקבל – Vite לא אורז תלויות ב-SSR)
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { createElement } = await import('react');
    const mod = await vite.ssrLoadModule('/src/components/Logo7Boom.jsx');
    const svg = (el) => renderToStaticMarkup(el)
      .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
      .replace(/ style="[^"]*"/, '');   // סגנון התצוגה באתר (inline-block) לא נחוץ בקובץ
    return {
      logo: (height) => svg(createElement(mod.default, { height, animated: false, title: '7-בום' })),
      icon: (size) => svg(createElement(mod.LogoIcon, { size, title: '7-בום' })),
    };
  } finally {
    await vite.close();
  }
}

// ---------- 2. favicon.ico: קובץ ICO שמכיל תמונות PNG (נתמך בכל הדפדפנים) ----------
function icoFromPngs(pngs) {
  const head = Buffer.alloc(6 + pngs.length * 16);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + i * 16;
    head.writeUInt8(size >= 256 ? 0 : size, e);
    head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt16LE(1, e + 4);    // planes
    head.writeUInt16LE(32, e + 6);   // bits per pixel
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.data)]);
}

function loadRaster() {
  try {
    const { Resvg } = require('@resvg/resvg-js');
    return (svg, { width, height }) => new Resvg(svg, {
      fitTo: width ? { mode: 'width', value: width } : { mode: 'height', value: height },
      background: 'rgba(0,0,0,0)',
    }).render().asPng();
  } catch (err) {
    return { missing: err.message.split(/\r?\n/)[0] };
  }
}

const write = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const prev = fs.existsSync(file) ? fs.readFileSync(file) : null;
  if (prev && Buffer.compare(prev, Buffer.from(data)) === 0) return false;
  fs.writeFileSync(file, data);
  return true;
};

const svgs = await renderSvgs();
const changed = [];
const out = (rel, data) => { if (write(path.join(PUBLIC, rel), data)) changed.push(rel); };

out('favicon.svg', svgs.icon(64));
out('brand/logo.svg', svgs.logo(158));

const raster = loadRaster();
if (typeof raster !== 'function') {
  console.warn(`[brand] קבצי ה-PNG לא עודכנו (חסר: ${raster.missing}).\n`
    + '        להתקנה: npm install -D @resvg/resvg-js');
} else {
  const icon = (size) => raster(svgs.icon(size), { width: size });
  out('favicon-32.png', icon(32));
  out('favicon-96.png', icon(96));    // גוגל: מעל 48 פיקסלים, בכפולות של 48
  out('favicon-192.png', icon(192));
  out('apple-touch-icon.png', icon(180));
  out('icon-512.png', icon(512));
  out('favicon.ico', icoFromPngs([16, 32, 48].map((size) => ({ size, data: icon(size) }))));
}
console.log(changed.length ? `[brand] עודכנו: ${changed.join(', ')}` : '[brand] קבצי המותג מעודכנים');
