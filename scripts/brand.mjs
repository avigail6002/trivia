// npm run brand – מייצר את כל קבצי התמונה של המותג מהרכיבים ב-client/src/components/Logo7Boom.jsx
// (המקום היחיד שבו מוגדר הלוגו). רץ גם בתחילת כל npm run build, כך ששינוי בלוגו מגיע לכל המקומות:
//
//   client/public/favicon.svg            – אייקון הלשונית (LogoIcon)
//   client/public/brand/logo.svg         – הלוגו כקובץ (Logo7Boom, בלי אנימציה)
//   ועם @resvg/resvg-js + @fontsource/fredoka (devDependencies) גם תמונות PNG:
//   client/public/favicon-32.png, favicon.ico (16/32/48), apple-touch-icon.png (180), icon-512.png (תמונת השיתוף)
//
// הלוגו שבראש המיילים לא נוצר כאן: בוחרים אותו בניהול (ניהול מערכת ← מיילים) – הטקסט "7-בום" או תמונה שמעלים.
//
// בלי שתי החבילות – קבצי ה-PNG הקיימים נשארים כמו שהם, ומודפסת אזהרה (הבנייה לא נכשלת).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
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

// ---------- 2. WOFF → TTF (resvg קורא TTF / OTF; ב-@fontsource יש WOFF) ----------
function woffToSfnt(buf) {
  if (buf.toString('latin1', 0, 4) !== 'wOFF') throw new Error('not a WOFF file');
  const flavor = buf.readUInt32BE(4);
  const numTables = buf.readUInt16BE(12);
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const o = 44 + i * 20;
    const tag = buf.toString('latin1', o, o + 4);
    const offset = buf.readUInt32BE(o + 4);
    const compLength = buf.readUInt32BE(o + 8);
    const origLength = buf.readUInt32BE(o + 12);
    const checksum = buf.readUInt32BE(o + 16);
    const raw = buf.subarray(offset, offset + compLength);
    tables.push({ tag, checksum, data: compLength < origLength ? zlib.inflateSync(raw) : raw });
  }
  const pow = 2 ** Math.floor(Math.log2(numTables));
  const head = Buffer.alloc(12 + numTables * 16);
  head.writeUInt32BE(flavor, 0);
  head.writeUInt16BE(numTables, 4);
  head.writeUInt16BE(pow * 16, 6);
  head.writeUInt16BE(Math.log2(pow), 8);
  head.writeUInt16BE(numTables * 16 - pow * 16, 10);
  const bodies = [];
  let offset = head.length;
  tables.forEach((t, i) => {
    const r = 12 + i * 16;
    head.write(t.tag, r, 'latin1');
    head.writeUInt32BE(t.checksum, r + 4);
    head.writeUInt32BE(offset, r + 8);
    head.writeUInt32BE(t.data.length, r + 12);
    const padded = Buffer.alloc(Math.ceil(t.data.length / 4) * 4);
    t.data.copy(padded);
    bodies.push(padded);
    offset += padded.length;
  });
  return Buffer.concat([head, ...bodies]);
}

// ---------- 3. favicon.ico: קובץ ICO שמכיל תמונות PNG (נתמך בכל הדפדפנים) ----------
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
    const dir = path.join(path.dirname(require.resolve('@fontsource/fredoka/package.json')), 'files');
    const fonts = fs.readdirSync(dir).filter((f) => /-700-normal\.woff$/.test(f)).map((f) => woffToSfnt(fs.readFileSync(path.join(dir, f))));
    if (!fonts.length) throw new Error('Fredoka 700 not found');
    return (svg, { width, height }) => new Resvg(svg, {
      fitTo: width ? { mode: 'width', value: width } : { mode: 'height', value: height },
      font: { fontBuffers: fonts, loadSystemFonts: false, defaultFontFamily: 'Fredoka' },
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
    + '        להתקנה: npm install -D @resvg/resvg-js @fontsource/fredoka');
} else {
  const icon = (size) => raster(svgs.icon(size), { width: size });
  out('favicon-32.png', icon(32));
  out('apple-touch-icon.png', icon(180));
  out('icon-512.png', icon(512));
  out('favicon.ico', icoFromPngs([16, 32, 48].map((size) => ({ size, data: icon(size) }))));
}
console.log(changed.length ? `[brand] עודכנו: ${changed.join(', ')}` : '[brand] קבצי המותג מעודכנים');
