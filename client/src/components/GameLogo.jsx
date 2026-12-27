import { useState } from 'react';

// הלוגו האישי של המשחק: עיגול עם שוליים רכים שנמסים לתוך הרקע (classic.css: .game-logo).
// view – המיקוד שנבחר בעורך (admin/LogoPicker.jsx): { x, y, z, r, bg } – ראו readLogoView ב-services/game.js.
// בלי view (לוגו שהועלה לפני שהיה מיקוד) – מיקוד אוטומטי לפי התמונה
export const logoUrl = (file) => `/brand-assets/${file}`;

const hex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

// גודל שבו כל התמונה נכנסת לתוך החלק החד של העיגול
export const fitZoom = (r) => 0.88 / Math.sqrt(1 + Math.max(r, 1 / r) ** 2);

// לוגו עם שוליים ריקים: המרכז והגודל לפי מה שמצויר בפועל (hit – האם הפיקסל הוא חלק מהלוגו)
function fitContent(view, n, hit) {
  let [x0, y0, x1, y1] = [n, n, -1, -1];
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) if (hit(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) return { ...view, z: fitZoom(view.r) };
  const w = ((x1 - x0 + 1) / n) * Math.max(view.r, 1);
  const h = ((y1 - y0 + 1) / n) * Math.max(1 / view.r, 1);
  return { ...view, x: (x0 + x1 + 1) / 2 / n, y: (y0 + y1 + 1) / 2 / n, z: Math.min(5, 0.88 / Math.hypot(w, h)) };
}

// לוגו על רקע אחיד / שקוף: כולו בתוך העיגול, והעיגול בצבע הרקע שלו. תמונה רגילה: ממלאת את העיגול
export function autoView(img) {
  const r = img.naturalWidth / img.naturalHeight || 1;
  const view = { x: 0.5, y: 0.5, z: 1, r, bg: '#ffffff' };
  try {
    const n = 120;
    const cv = document.createElement('canvas');
    cv.width = n; cv.height = n;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data;
    const px = (x, y) => [...d.slice((y * n + x) * 4, (y * n + x) * 4 + 4)];
    const edge = [];
    for (let i = 0; i < n; i += 1) edge.push(px(i, 0), px(i, n - 1), px(0, i), px(n - 1, i));
    if (edge.filter((p) => p[3] < 40).length > edge.length / 2) {
      // שקוף: רקע בהיר, ולוגו בהיר מאוד – רקע כהה, כדי שייראה
      let sum = 0; let w = 0;
      for (let i = 0; i < d.length; i += 4) { sum += (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) * d[i + 3]; w += d[i + 3]; }
      return { ...fitContent(view, n, (x, y) => d[(y * n + x) * 4 + 3] > 40), bg: w && sum / w > 190 ? '#14213d' : '#ffffff' };
    }
    const avg = [0, 1, 2].map((k) => edge.reduce((t, p) => t + p[k], 0) / edge.length);
    const even = edge.filter((p) => [0, 1, 2].every((k) => Math.abs(p[k] - avg[k]) < 26)).length > edge.length * 0.9;
    const drawn = (x, y) => [0, 1, 2].some((k) => Math.abs(d[(y * n + x) * 4 + k] - avg[k]) > 40);
    return { ...(even ? fitContent(view, n, drawn) : view), bg: hex(avg) };
  } catch {
    return { ...view, z: fitZoom(r) };
  }
}

// התמונה עצמה, ממוקמת כך שהנקודה (x, y) שלה במרכז
export function LogoImage({ file, view, onLoad, className = '', alt = '' }) {
  const { x, y, z, r } = view || { x: 0.5, y: 0.5, z: 1, r: 1 };
  return (
    <img
      className={className} src={logoUrl(file)} alt={alt} draggable={false} onLoad={onLoad}
      style={{ width: `${Math.max(r, 1) * z * 100}%`, height: `${Math.max(1 / r, 1) * z * 100}%`,
        transform: `translate(${-x * 100}%, ${-y * 100}%)`, visibility: view ? undefined : 'hidden' }}
    />
  );
}

export default function GameLogo({ file, view = null, className = '', alt = '' }) {
  const [auto, setAuto] = useState(null);
  const v = view || (auto?.file === file ? auto.view : null);   // לפי הקובץ – תמונה מהמטמון נטענת מיד, ואסור לאפס אחריה
  return (
    <span className={`game-logo ${className}`}>
      <span className="game-logo-disc" style={{ backgroundColor: v?.bg }}>
        <LogoImage key={file} file={file} view={v} alt={alt} onLoad={view ? undefined : (e) => setAuto({ file, view: autoView(e.currentTarget) })} />
      </span>
    </span>
  );
}
