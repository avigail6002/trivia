// צלילים מסונתזים בדפדפן (Web Audio) – ללא קבצי שמע.
// ההקשר נוצר רק אחרי לחיצה/הקשה ראשונה (מדיניות הדפדפנים).
let ctx = null;
let master = null;
let noiseBuf = null;
let muted = (() => { try { return localStorage.getItem('sx-muted') === '1'; } catch { return false; } })();
const subs = new Set();
const emit = () => subs.forEach((f) => f());

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.75;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp);
  // הד עדין – תחושה של אולפן / אולם, נותן "נפח" לכל הצלילים
  const verb = ctx.createConvolver();
  verb.buffer = impulse(1.9, 2.8);
  const send = ctx.createGain();
  send.gain.value = 0.2;
  master.connect(send);
  send.connect(verb);
  verb.connect(comp);
  comp.connect(ctx.destination);
  ctx.onstatechange = emit;
  return ctx;
}

function impulse(sec, decay) {
  const len = Math.floor(ctx.sampleRate * sec);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return b;
}

function noise() {
  if (noiseBuf) return noiseBuf;
  const len = ctx.sampleRate * 2;
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function tone({ type = 'sine', f = 440, f2, t = 0, dur = 0.2, gain = 0.2, attack = 0.005, out = master }) {
  const t0 = ctx.currentTime + t;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(out);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function hiss({ t = 0, dur = 0.3, gain = 0.2, type = 'bandpass', f = 1000, f2, q = 1, attack = 0.01 }) {
  const t0 = ctx.currentTime + t;
  const s = ctx.createBufferSource();
  s.buffer = noise();
  const fl = ctx.createBiquadFilter();
  fl.type = type;
  fl.frequency.setValueAtTime(f, t0);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  fl.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(fl);
  fl.connect(g);
  g.connect(master);
  s.start(t0, Math.random());
  s.stop(t0 + dur + 0.05);
}

function brass(notes, gain = 0.07) {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2200;
  lp.connect(master);
  notes.forEach(([f, t, dur]) => {
    tone({ type: 'sawtooth', f, t, dur, gain, attack: 0.03, out: lp });
    tone({ type: 'sawtooth', f: f * 1.003, t, dur, gain: gain * 0.6, attack: 0.03, out: lp });
  });
}

// תוף בס / טום
function thump(t = 0, f = 120, gain = 0.45) {
  tone({ f, f2: 38, t, dur: 0.28, gain });
  hiss({ type: 'lowpass', f: 400, t, dur: 0.05, gain: gain * 0.35, attack: 0.002 });
}

// צליל רקע מסונן (דרון / מתח)
function pad({ f, t = 0, dur = 2, gain = 0.05, lp = 300, lp2, attack = 0.8 }) {
  const t0 = ctx.currentTime + t;
  const fl = ctx.createBiquadFilter();
  fl.type = 'lowpass';
  fl.frequency.setValueAtTime(lp, t0);
  if (lp2) fl.frequency.exponentialRampToValueAtTime(lp2, t0 + dur);
  fl.connect(master);
  tone({ type: 'sawtooth', f, t, dur, gain, attack, out: fl });
  tone({ type: 'sawtooth', f: f * 1.007, t, dur, gain: gain * 0.7, attack, out: fl });
}

const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, E6 = 1318.5, G6 = 1568, B6 = 1975.5, G4 = 392;
const A4 = 440, D5 = 587.33, F5 = 698.46;

const SOUNDS = {
  tick: () => tone({ type: 'square', f: 1000, dur: 0.05, gain: 0.08 }),
  tickHi: () => { tone({ type: 'square', f: 1500, dur: 0.06, gain: 0.11 }); tone({ type: 'sine', f: 750, dur: 0.12, gain: 0.08 }); },
  whoosh: () => hiss({ type: 'bandpass', f: 350, f2: 3200, dur: 0.45, gain: 0.22, q: 1.4, attack: 0.18 }),
  land: () => tone({ f: 520, f2: 900, dur: 0.1, gain: 0.1 }),
  bubble: () => { tone({ f: 320, f2: 980, dur: 0.13, gain: 0.14 }); tone({ f: 900, f2: 1300, t: 0.05, dur: 0.08, gain: 0.05 }); },
  // פתיחת שאלה: "סטינג" של שעשועון – תוף, ארפג'ו עולה וניצוץ
  open: () => {
    thump(0, 130, 0.4);
    [C5, E5, G5, C6].forEach((f, i) => tone({ type: 'triangle', f, t: i * 0.06, dur: 0.3, gain: 0.11 }));
    [E6, G6].forEach((f, i) => tone({ f, t: 0.26 + i * 0.05, dur: 0.7, gain: 0.05 }));
    hiss({ type: 'highpass', f: 7000, t: 0.24, dur: 0.6, gain: 0.06, attack: 0.01 });
  },
  reveal: () => {
    thump(0, 150, 0.5);
    tone({ f: 160, f2: 45, dur: 0.35, gain: 0.5 });
    [C5, E5, G5, C6].forEach((f, i) => tone({ type: 'triangle', f, t: 0.06 + i * 0.07, dur: 1.0, gain: 0.1 }));
    hiss({ type: 'highpass', f: 6000, dur: 0.9, gain: 0.05, attack: 0.2 });
  },
  points: () => { tone({ f: 880, f2: 1320, dur: 0.12, gain: 0.09 }); tone({ f: 1320, f2: 1760, t: 0.09, dur: 0.14, gain: 0.08 }); },
  freeze: () => {
    [0, 0.07, 0.17, 0.32, 0.4].forEach((t) => hiss({ type: 'highpass', f: 2500 + Math.random() * 2000, t, dur: 0.06, gain: 0.35, attack: 0.002 }));
    tone({ f: 2600, f2: 500, dur: 0.8, gain: 0.07 });
    tone({ type: 'triangle', f: 3136, t: 0.1, dur: 0.5, gain: 0.04 });
  },
  thaw: () => {
    [E6, G6, B6].forEach((f, i) => tone({ f, t: i * 0.13, dur: 1.1, gain: 0.08 }));
    tone({ f: 900, f2: 1700, t: 0.55, dur: 0.09, gain: 0.08 });
    tone({ f: 800, f2: 1500, t: 0.8, dur: 0.09, gain: 0.06 });
  },
  boomIntro: () => {
    hiss({ type: 'bandpass', f: 200, f2: 2400, dur: 0.9, gain: 0.18, attack: 0.8 });
    tone({ f: 70, f2: 28, t: 0.9, dur: 1.8, gain: 0.7 });
    hiss({ type: 'lowpass', f: 900, f2: 60, t: 0.9, dur: 1.6, gain: 0.6, attack: 0.004 });
  },
  boom: () => {
    tone({ f: 120, f2: 32, dur: 1.4, gain: 0.85 });
    hiss({ type: 'lowpass', f: 1400, f2: 70, dur: 1.5, gain: 0.75, attack: 0.003 });
    hiss({ type: 'bandpass', f: 3200, dur: 0.25, gain: 0.3, attack: 0.002 });
    brass([[C5, 0.55, 0.16], [E5, 0.72, 0.16], [G5, 0.89, 0.16], [C6, 1.06, 0.9]], 0.06);
  },
  // הזמן נגמר: באזר של שעשועון
  timeup: () => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1300;
    lp.connect(master);
    [150, 153.5, 300].forEach((f) => tone({ type: 'square', f, dur: 0.75, gain: 0.07, attack: 0.01, out: lp }));
    thump(0, 90, 0.4);
  },
  // מתח אחרי סגירה – דרון נמוך שעולה, עד החשיפה
  suspense: () => {
    pad({ f: 55, t: 0.6, dur: 3.2, gain: 0.07, lp: 150, lp2: 1400, attack: 1.6 });
    pad({ f: 82.4, t: 0.6, dur: 3.2, gain: 0.04, lp: 150, lp2: 1100, attack: 1.8 });
    hiss({ type: 'bandpass', f: 300, f2: 2600, t: 0.8, dur: 2.8, gain: 0.06, q: 2, attack: 2.4 });
  },
  // דופק לב – בשניות האחרונות ובבום
  heartbeat: () => { tone({ f: 64, f2: 40, dur: 0.17, gain: 0.5 }); tone({ f: 58, f2: 38, t: 0.21, dur: 0.2, gain: 0.34 }); },
  heartbeatHard: () => {
    tone({ f: 72, f2: 42, dur: 0.17, gain: 0.7 });
    hiss({ type: 'lowpass', f: 300, dur: 0.08, gain: 0.25, attack: 0.002 });
    tone({ f: 64, f2: 40, t: 0.19, dur: 0.22, gain: 0.52 });
  },
  // פתיחת פרק: תופים ופנפרה קצרה
  chapter: () => {
    [0, 0.13, 0.26].forEach((t, i) => thump(t, 150 - i * 18, 0.42));
    hiss({ type: 'highpass', f: 5000, t: 0.4, dur: 1.4, gain: 0.16, attack: 0.003 });
    brass([[G4, 0.4, 0.13], [C5, 0.54, 0.13], [E5, 0.68, 0.13], [G5, 0.82, 0.9], [C6, 0.82, 0.9]], 0.055);
  },
  // הופעת תמונה / מדיה: "קליק" של מצלמה + הבזק
  mediaIn: () => {
    hiss({ type: 'highpass', f: 3000, dur: 0.05, gain: 0.32, attack: 0.002 });
    hiss({ type: 'highpass', f: 2400, t: 0.08, dur: 0.05, gain: 0.22, attack: 0.002 });
    [C6, E6, G6].forEach((f, i) => tone({ f, t: 0.12 + i * 0.05, dur: 0.5, gain: 0.04 }));
  },
  // התמונה נעלמת: שאיבה לאחור וניצוצות יורדים
  vanish: () => {
    hiss({ type: 'bandpass', f: 3200, f2: 260, dur: 0.6, gain: 0.18, attack: 0.04 });
    [G6, E6, C6, G5].forEach((f, i) => tone({ f, t: i * 0.07, dur: 0.3, gain: 0.05 }));
  },
  // מסך בחירת האייקונים נפתח
  chime: () => [C6, E6, G6, C6 * 2].forEach((f, i) => tone({ type: 'triangle', f, t: i * 0.08, dur: 0.6, gain: 0.07 })),
  // ניחוש בבום – "ניגון" קצר (ראשון מנגן מלודיה עולה/יורדת)
  tense: () => { [A4, D5, F5].forEach((f, i) => tone({ type: 'triangle', f, t: i * 0.09, dur: 0.25, gain: 0.06 })); },
  crown: () => [G5, C6, E6].forEach((f, i) => tone({ type: 'triangle', f, t: i * 0.1, dur: 0.6, gain: 0.11 })),
  fanfare: () => brass([[G4, 0, 0.13], [C5, 0.15, 0.13], [E5, 0.3, 0.13], [G5, 0.45, 0.32], [E5, 0.8, 0.13], [G5, 0.95, 1.1], [C6, 0.95, 1.1]]),
  drum: () => {
    for (let i = 0; i < 44; i++) hiss({ type: 'bandpass', f: 1700, t: i * 0.055, dur: 0.05, gain: 0.05 + (i / 44) * 0.18, attack: 0.002 });
    hiss({ type: 'highpass', f: 5000, t: 2.45, dur: 1.3, gain: 0.25, attack: 0.003 });
    tone({ f: 110, f2: 50, t: 2.45, dur: 0.5, gain: 0.5 });
  },
  swoosh: () => hiss({ type: 'bandpass', f: 2200, f2: 400, dur: 0.5, gain: 0.18, attack: 0.1 }),
  // v3
  pop: () => { tone({ f: 420, f2: 760, dur: 0.09, gain: 0.1 }); hiss({ type: 'bandpass', f: 1800, dur: 0.06, gain: 0.05 }); },
  blip: () => tone({ type: 'triangle', f: 660, dur: 0.12, gain: 0.1 }),
  warmer: () => { tone({ type: 'triangle', f: 440, f2: 880, dur: 0.22, gain: 0.13 }); tone({ f: 880, f2: 1320, t: 0.12, dur: 0.2, gain: 0.08 }); },
  colder: () => { tone({ type: 'triangle', f: 700, f2: 300, dur: 0.3, gain: 0.12 }); hiss({ type: 'highpass', f: 5000, t: 0.05, dur: 0.25, gain: 0.04 }); },
  iceRise: () => {
    hiss({ type: 'bandpass', f: 400, f2: 3800, dur: 1.5, gain: 0.16, q: 2, attack: 0.9 });
    [0.9, 1.0, 1.12, 1.3, 1.42].forEach((t) => hiss({ type: 'highpass', f: 2800 + Math.random() * 2400, t, dur: 0.06, gain: 0.32, attack: 0.002 }));
    tone({ type: 'triangle', f: 3136, t: 1.0, dur: 0.6, gain: 0.04 });
  },
  fall: () => {
    [0, 0.05, 0.12].forEach((t) => hiss({ type: 'highpass', f: 3000 + Math.random() * 2000, t, dur: 0.07, gain: 0.3, attack: 0.002 }));
    tone({ f: 1400, f2: 120, t: 0.1, dur: 1.1, gain: 0.08 });
    tone({ f: 90, f2: 40, t: 1.15, dur: 0.4, gain: 0.35 });
  },
  // ---- זירה תרמית ----
  // בס עמוק – מתחת לפיצוצים ולרגעי שיא
  sub: () => { tone({ f: 58, f2: 30, dur: 1.2, gain: 0.8, attack: 0.004 }); tone({ type: 'triangle', f: 116, f2: 50, dur: 0.5, gain: 0.25 }); },
  // צליל שנבנה ועולה – לפני חשיפה
  riser: () => {
    hiss({ type: 'bandpass', f: 250, f2: 5200, dur: 1.6, gain: 0.16, q: 3, attack: 1.5 });
    tone({ type: 'sawtooth', f: 110, f2: 440, dur: 1.6, gain: 0.04, attack: 1.4 });
    tone({ type: 'sawtooth', f: 111, f2: 445, dur: 1.6, gain: 0.03, attack: 1.4 });
  },
  // התלקחות – 100%
  ignite: () => {
    hiss({ type: 'lowpass', f: 300, f2: 4200, dur: 0.5, gain: 0.45, attack: 0.02 });
    hiss({ type: 'bandpass', f: 900, dur: 1.1, gain: 0.16, q: 0.6, attack: 0.1 });
    tone({ f: 70, f2: 34, dur: 0.7, gain: 0.55 });
  },
  // קרח נסדק – הקפאה
  shatter: () => {
    for (let i = 0; i < 9; i++) hiss({ type: 'highpass', f: 3000 + Math.random() * 4000, t: i * 0.035 + Math.random() * 0.02, dur: 0.05, gain: 0.3, attack: 0.001 });
    [B6, G6, E6].forEach((f, i) => tone({ type: 'triangle', f, t: 0.05 + i * 0.06, dur: 0.4, gain: 0.04 }));
  },
  // פיצוץ בום מלא
  boomBlast: () => {
    SOUNDS.sub();
    hiss({ type: 'lowpass', f: 2400, f2: 60, dur: 2.2, gain: 0.9, attack: 0.002 });
    hiss({ type: 'highpass', f: 4000, dur: 0.4, gain: 0.3, attack: 0.002 });
  },
  // ספירה מהירה לפני בום
  count: () => { tone({ type: 'square', f: 880, dur: 0.05, gain: 0.07 }); tone({ f: 60, f2: 40, dur: 0.09, gain: 0.3 }); },
};

// ---- שכבת מתח רציפה: דרון נמוך שמתחזק ככל שהזמן אוזל ----
let drone = null;
function startDrone() {
  if (drone || !ctx) return;
  const g = ctx.createGain();
  g.gain.value = 0.0001;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 180;
  lp.connect(g);
  g.connect(master);
  const oscs = [55, 55.4, 82.4].map((f) => {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.connect(lp);
    o.start();
    return o;
  });
  drone = { g, lp, oscs };
}
function stopDrone() {
  if (!drone) return;
  const d = drone;
  drone = null;
  const t = ctx.currentTime;
  d.g.gain.cancelScheduledValues(t);
  d.g.gain.setTargetAtTime(0.0001, t, 0.12);
  d.oscs.forEach((o) => o.stop(t + 0.8));
}

// ---- מוזיקת רקע: לולאה נעימה וקצבית, מסונתזת ומשתנה (לא חוזרת על עצמה בדיוק) ----
// I–V–vi–IV ברה מז'ור, 100 BPM. ארבעה חלקים מתחלפים כל 4 תיבות: בסיס, ארפג'ו, ארפג'ו גבוה, חלק רגוע
let musicOn = (() => { try { return localStorage.getItem('sx-music') !== '0'; } catch { return true; } })();
let musicLevel = 0;            // 0..1 – נקבע לפי מה שקורה במסך (למשל חלש יותר בזמן שאלה, שקט בבום)
let mus = null;                // { bus, timer, step, next }
const BPM = 100;
const S16 = 60 / BPM / 4;
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const PROG = [
  { bass: 38, ch: [62, 66, 69, 74] },   // D
  { bass: 45, ch: [61, 64, 69, 73] },   // A
  { bass: 47, ch: [62, 66, 71, 74] },   // Bm
  { bass: 43, ch: [62, 67, 71, 74] },   // G
];
const ARP = [
  [0, 1, 2, 1, 3, 2, 1, 2],
  [0, 2, 1, 3, 2, 1, 2, 3],
  [3, 2, 1, 2, 0, 1, 2, 1],
  [0, 1, 2, 3, 2, 1, 0, 2],
];

function mnote({ at, f, type = 'triangle', dur = 0.3, gain = 0.03, attack = 0.006, lp }) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  if (lp) {
    const fl = ctx.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.value = lp;
    o.connect(fl); fl.connect(g);
  } else o.connect(g);
  g.connect(mus.bus);
  o.start(at);
  o.stop(at + dur + 0.05);
}
function mkick(at, gain = 0.22) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(110, at);
  o.frequency.exponentialRampToValueAtTime(42, at + 0.22);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.28);
  o.connect(g); g.connect(mus.bus);
  o.start(at); o.stop(at + 0.3);
}
function mhat(at, gain = 0.018) {
  const src = ctx.createBufferSource();
  src.buffer = noise();
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 7500;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  src.connect(hp); hp.connect(g); g.connect(mus.bus);
  src.start(at, Math.random()); src.stop(at + 0.06);
}
function musicStep(n, at) {
  const s = n % 16;
  const bar = Math.floor(n / 16);
  const part = Math.floor(bar / 4) % 4;           // החלק הנוכחי
  const { bass, ch } = PROG[bar % 4];
  const calm = part === 3;
  // תופים: בס ב-1 וב-3, היי-האט עדין בין לבין
  if (s === 0 || s === 8) mkick(at, calm ? 0.12 : 0.2);
  if (!calm && s === 10 && part === 2) mkick(at, 0.1);
  if (s % 4 === 2) mhat(at, calm ? 0.008 : 0.016);
  if (part >= 1 && !calm && s % 2 === 1) mhat(at, 0.006);
  // בס: שורש בתבנית קפיצית
  if ([0, 6, 8, 11, 14].includes(s)) {
    const m = s === 14 ? bass + 7 : bass;
    mnote({ at, f: mtof(m), type: 'triangle', dur: S16 * (s === 0 || s === 8 ? 3 : 1.6), gain: 0.085, lp: 600 });
  }
  // פד רך לכל תיבה
  if (s === 0) ch.slice(0, 3).forEach((m) => mnote({ at, f: mtof(m - 12), type: 'sine', dur: S16 * 16, gain: 0.012, attack: 0.4 }));
  // ארפג'ו (שמיניות)
  if (part !== 0 && s % 2 === 0) {
    const pat = ARP[(bar + part) % ARP.length];
    const m = ch[pat[s / 2]] + (part === 2 ? 12 : 0);
    mnote({ at, f: mtof(m), type: 'triangle', dur: calm ? 0.6 : 0.32, gain: calm ? 0.02 : 0.026, lp: 3200 });
  }
  // בחלק הבסיס: מלודיה קצרה ונדירה
  if (part === 0 && (s === 0 || s === 6 || s === 12) && bar % 2 === 1) {
    mnote({ at, f: mtof(ch[(s / 6) % 4] + 12), type: 'sine', dur: 0.5, gain: 0.022 });
  }
}
function musicTick() {
  if (!mus) return;
  while (mus.next < ctx.currentTime + 0.3) {
    musicStep(mus.step, mus.next);
    mus.next += S16;
    mus.step += 1;
  }
}
function applyMusic() {
  if (!ctx || ctx.state !== 'running') return;
  const want = musicOn && !muted && musicLevel > 0;
  if (want && !mus) {
    const bus = ctx.createGain();
    bus.gain.value = 0.0001;
    bus.connect(master);
    mus = { bus, step: 0, next: ctx.currentTime + 0.1, timer: setInterval(musicTick, 90) };
  }
  if (!mus) return;
  const t = ctx.currentTime;
  if (want) {
    mus.bus.gain.cancelScheduledValues(t);
    mus.bus.gain.setTargetAtTime(0.6 * musicLevel, t, 0.6);
  } else {
    const m = mus;
    mus = null;
    m.bus.gain.cancelScheduledValues(t);
    m.bus.gain.setTargetAtTime(0.0001, t, 0.5);
    setTimeout(() => { clearInterval(m.timer); m.bus.disconnect(); }, 3000);
  }
}

export const sound = {
  get ready() { return !!ctx && ctx.state === 'running'; },
  get muted() { return muted; },
  unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().then(() => { emit(); applyMusic(); }, () => {});
    else applyMusic();
    emit();
  },
  setMuted(m) {
    muted = m;
    try { localStorage.setItem('sx-muted', m ? '1' : '0'); } catch { /* ignore */ }
    if (master) master.gain.setTargetAtTime(m ? 0 : 0.75, ctx.currentTime, 0.05);
    applyMusic();
    emit();
  },
  get musicOn() { return musicOn; },
  setMusicOn(on) {
    musicOn = on;
    try { localStorage.setItem('sx-music', on ? '1' : '0'); } catch { /* ignore */ }
    applyMusic();
    emit();
  },
  // עוצמת המוזיקה לפי מה שקורה במסך: 0 = שקט, 1 = מלא
  music(level) {
    musicLevel = Math.max(0, Math.min(1, Number(level) || 0));
    applyMusic();
  },
  subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  play(name) {
    if (!ctx || muted || ctx.state !== 'running') return;
    try { SOUNDS[name]?.(); } catch { /* ignore */ }
  },
  // מתח רציף: level 0..1 (null = כיבוי). עולה בעוצמה ובבהירות ככל שהזמן אוזל
  tension(level) {
    if (level == null || !ctx || ctx.state !== 'running') { if (ctx) stopDrone(); return; }
    startDrone();
    const t = ctx.currentTime;
    const v = Math.max(0, Math.min(1, level));
    drone.g.gain.setTargetAtTime(0.012 + v * 0.05, t, 0.4);
    drone.lp.frequency.setTargetAtTime(160 + v * v * 1100, t, 0.4);
  },
};
