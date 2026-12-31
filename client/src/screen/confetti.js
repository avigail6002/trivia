import { prefersReduced } from './heat.js';

// קונפטי על קנבס אחד במסך מלא
const COLORS = ['#B8955A', '#D9C39A', '#F7F3EA', '#FF5A0A', '#FF8A1F', '#F2C14E', '#4FB3E8', '#2F6FD6'];
const DUST = ['#FFFFFF', '#FFE6CC', '#FFC08A', '#D6EAFF'];
let canvas = null;
let c2d = null;
let parts = [];
let raf = 0;

function resize() {
  if (!canvas) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function setup() {
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.className = 'sx-confetti';
  document.body.appendChild(canvas);
  c2d = canvas.getContext('2d');
  resize();
  window.addEventListener('resize', resize);
}

function loop() {
  const W = window.innerWidth, H = window.innerHeight;
  c2d.clearRect(0, 0, W, H);
  parts = parts.filter((p) => p.y < H + 60 && p.life < p.max);
  for (const p of parts) {
    p.life++;
    p.vy += p.g;
    p.vx *= p.drag;
    p.vy *= p.drag;
    p.x += p.vx + Math.sin(p.life * 0.05 + p.tilt) * p.sway;
    p.y += p.vy;
    p.rot += p.vr;
    p.tilt += p.vt;
    c2d.save();
    c2d.globalAlpha = Math.min(1, (p.max - p.life) / 40);
    c2d.translate(p.x, p.y);
    c2d.rotate(p.rot);
    c2d.scale(1, Math.cos(p.tilt));
    c2d.fillStyle = p.color;
    if (p.round) { c2d.beginPath(); c2d.arc(0, 0, p.w / 2, 0, Math.PI * 2); c2d.fill(); } else c2d.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    c2d.restore();
  }
  if (parts.length) raf = requestAnimationFrame(loop);
  else { raf = 0; c2d.clearRect(0, 0, W, H); }
}

export function confetti({ x = 0.5, y = 0.5, count = 160, spread = 80, power = 17, rain = false, sides = false, colors = COLORS } = {}) {
  if (typeof window === 'undefined') return;
  setup();
  // במראה הערפילי: אבק אור עדין במקום פתקי צבע
  const dust = Boolean(document.querySelector('.is-mist'));
  if (dust) { colors = DUST; count = Math.round(count * 0.45); }
  if (prefersReduced()) count = Math.round(count / 4);
  const W = window.innerWidth, H = window.innerHeight;
  const s = Math.max(0.5, Math.min(W / 1920, H / 1080));
  for (let i = 0; i < count; i++) {
    const base = {
      w: (9 + Math.random() * 9) * s, h: (5 + Math.random() * 6) * s,
      rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3,
      tilt: Math.random() * 6.28, vt: 0.05 + Math.random() * 0.12,
      color: colors[Math.floor(Math.random() * colors.length)],
      round: Math.random() < 0.18, life: 0, max: 320 + Math.random() * 160,
    };
    if (dust) { base.w = (2 + Math.random() * 4.5) * s; base.round = true; }
    if (rain) {
      parts.push({ ...base, x: (sides ? (Math.random() < 0.5 ? 0 : 0.82) + Math.random() * 0.18 : Math.random()) * W, y: -20 - Math.random() * H * 0.6, vx: (Math.random() - 0.5) * 2 * s, vy: (1.5 + Math.random() * 2.5) * s, g: 0.035 * s, drag: 0.995, sway: 0.8 * s, max: 600 });
    } else {
      const a = (-90 + (Math.random() - 0.5) * spread) * (Math.PI / 180);
      const v = power * (0.45 + Math.random() * 0.75) * s;
      parts.push({ ...base, x: x * W, y: y * H, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.33 * s, drag: 0.982, sway: 0.4 * s });
    }
  }
  if (!raf) raf = requestAnimationFrame(loop);
}

// מה שבאוויר מתפוגג מהר (לפני שמציגים טבלה)
export function fadeConfetti() {
  for (const p of parts) p.max = Math.min(p.max, p.life + 40);
}

export function disposeConfetti() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  parts = [];
  if (canvas) { canvas.remove(); window.removeEventListener('resize', resize); }
  canvas = null;
  c2d = null;
}
