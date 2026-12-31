import { LOOPS, LOOP_AT, clip, loadClips } from './clips.js';

// צלילי המסך: רובם מסונתזים בדפדפן (Web Audio), וכמה הקלטות קצרות (clips.js) באותו סולם ובאותו הד.
// ההקשר נוצר רק אחרי לחיצה/הקשה ראשונה (מדיניות הדפדפנים).
let ctx = null;
let master = null;
let noiseBuf = null;
// שני מתגים נפרדים: muted = צלילי האפקטים (ברירת מחדל: פועלים), musicOn = מנגינת הרקע
let muted = (() => { try { return localStorage.getItem('sx-muted') === '1'; } catch { return false; } })();
const subs = new Set();
const emit = () => subs.forEach((f) => f());

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.75;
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
  loadClips(ctx, () => applyMusic());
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
function pad({ f, t = 0, dur = 2, gain = 0.05, lp = 300, lp2, attack = 0.8, out = master }) {
  const t0 = ctx.currentTime + t;
  const fl = ctx.createBiquadFilter();
  fl.type = 'lowpass';
  fl.frequency.setValueAtTime(lp, t0);
  if (lp2) fl.frequency.exponentialRampToValueAtTime(lp2, t0 + dur);
  fl.connect(out);
  tone({ type: 'sawtooth', f, t, dur, gain, attack, out: fl });
  tone({ type: 'sawtooth', f: f * 1.007, t, dur, gain: gain * 0.7, attack, out: fl });
}

// ---- הקלטות (clips.js) ----
function playBuffer(name, { at = ctx.currentTime, gain = 1, rate = 1, loop = false, offset = 0, out = master } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = clip(name);
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g);
  g.connect(out);
  if (loop) { src.loop = true; src.loopStart = LOOP_AT; src.loopEnd = LOOP_AT + LOOPS[name]; }
  src.start(at, loop ? LOOP_AT + (offset % LOOPS[name]) : offset);
  return { src, g };
}
// הקלטה במקום צליל מסונתז באותו שם. solo – כמה זמן (ms) מנגינת הרקע נסוגה לפניה · after – השהיה (שנ')
const CLIP_CUES = {
  timeup: { gain: 0.7 },
  suspense: { gain: 0.5, after: 0.5, with: risingChord },   // כלי הקשת נכנסים מתוך הבאזר
  fall: { gain: 0.75 },
  fanfare: { gain: 0.7, solo: 5000 },
};
// השכבה של המשחק מתחת לכלי הקשת: סול7 שנבנה צליל אחר צליל, כמו בספירה 3-2-1, ונפתר לדו בחשיפה
function risingChord(out) {
  [[98, 0.5], [G4 / 2, 0.5], [B4 / 2, 1.3], [D5 / 2, 2.1], [F5 / 2, 2.8]].forEach(([f, t]) => {
    pad({ f, t, dur: 4.6 - t, gain: 0.075, lp: 350, lp2: 2200, attack: 0.5, out });
  });
}
let rising = null;                        // כלי הקשת העולים – נחתכים ברגע החשיפה
function playCue(name) {
  if (name === 'reveal' || name === 'suspense') stopRising();
  const cue = CLIP_CUES[name];
  if (!cue || !clip(name)) { SOUNDS[name]?.(); return; }
  const played = playBuffer(name, { at: ctx.currentTime + (cue.after || 0), gain: cue.gain });
  cue.with?.(played.g);
  if (name === 'suspense') rising = played;
  if (cue.solo) {
    soloUntil = Date.now() + cue.solo;
    applyMusic();
    setTimeout(applyMusic, cue.solo + 50);
  }
}
function stopRising() {
  if (rising) fadeOut(rising, 0.05);
  rising = null;
}
function fadeOut({ src, g }, tau) {
  const t = ctx.currentTime;
  g.gain.cancelScheduledValues(t);
  g.gain.setTargetAtTime(0.0001, t, tau);
  try { src.stop(t + tau * 6); } catch { /* כבר נעצר */ }
}

const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, E6 = 1318.5, G6 = 1568, B6 = 1975.5, G4 = 392;
const A4 = 440, D5 = 587.33, F5 = 698.46, B4 = 493.88;

const SOUNDS = {
  tick: () => tone({ type: 'square', f: 1000, dur: 0.05, gain: 0.08 }),
  tickHi: () => { tone({ type: 'square', f: 1500, dur: 0.06, gain: 0.11 }); tone({ type: 'sine', f: 750, dur: 0.12, gain: 0.08 }); },
  // תקתוק עדין בשניות האחרונות של הטיימר המקדים, ו"צאו לדרך" במעבר לקבלת התשובות
  softTick: () => tone({ type: 'sine', f: 880, dur: 0.07, gain: 0.06 }),
  // ספירה לאחור 3-2-1 לפני ההקשה: מכות תוף שמתחזקות ואקורד שנבנה (סול → סול-סי → סול7),
  // כך שה"צאו לדרך" (דו מז'ור) נשמע כפתרון. בשנייה האחרונה – צליל עולה שמוביל ישר לפתיחה
  count3: () => {
    thump(0, 105, 0.5);
    tone({ type: 'square', f: 1250, dur: 0.04, gain: 0.06 });
    brass([[G4, 0, 0.5]], 0.06);
  },
  count2: () => {
    thump(0, 118, 0.58);
    tone({ type: 'square', f: 1450, dur: 0.04, gain: 0.07 });
    brass([[G4, 0, 0.5], [B4, 0, 0.5]], 0.06);
  },
  count1: () => {
    thump(0, 130, 0.68);
    tone({ f: 75, f2: 38, dur: 0.35, gain: 0.45 });
    tone({ type: 'square', f: 1700, dur: 0.05, gain: 0.08 });
    brass([[G4, 0, 0.85], [B4, 0, 0.85], [D5, 0, 0.85], [F5, 0, 0.85]], 0.055);
    hiss({ type: 'bandpass', f: 400, f2: 5000, t: 0.15, dur: 0.85, gain: 0.14, q: 2.5, attack: 0.75 });
  },
  go: () => {
    thump(0, 140, 0.35);
    [G5, C6, E6].forEach((f, i) => tone({ type: 'triangle', f, t: i * 0.07, dur: 0.35, gain: 0.12 }));
    hiss({ type: 'highpass', f: 6500, t: 0.18, dur: 0.4, gain: 0.05, attack: 0.01 });
  },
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

// ---- זמן מחשבה: שעון ומנגינת מתח נמוכה, לפי אורך זמן התשובה ----
// הפעימות נספרות לאחור מסוף הזמן, כך שהן תמיד נופלות יחד עם המספר שמתחלף על המסך:
// פעימה בשנייה ← שתיים (מחצית הזמן, לכל היותר 15 שניות) ← 3, 4 ו-6 בשניות האחרונות.
// הכול על סול, ובארבע השניות האחרונות נבנה סול7 – שנפתר לדו בחשיפה (כמו בספירה 3-2-1 שלפני השאלה)
export function thinkZones(limit) {
  return { warm: Math.min(15, Math.ceil(limit / 2)), hot: Math.min(5, Math.max(2, Math.ceil(limit / 4))) };
}
export function beatsIn(sec, limit) {     // כמה פעימות בשנייה שבה מוצג המספר sec
  const { warm, hot } = thinkZones(limit);
  if (sec > warm) return 1;
  if (sec > hot) return 2;
  if (sec === 1) return 6;
  return sec <= Math.ceil(hot / 2) ? 4 : 3;
}
const THINK_CHORD = { 4: 49, 3: 196, 2: 246.94, 1: 349.23 };   // סול · סול · סי · פה
let thinker = null;                       // { end, limit, bed, bus, timer, sec, j, loops }

function startThink(left, limit, bed) {
  const now = ctx.currentTime;
  const bus = ctx.createGain();
  bus.gain.value = 1;
  bus.connect(master);
  thinker = { end: now + left, limit, bed, bus, sec: Math.ceil(left), j: 0, loops: [], timer: setInterval(thinkTick, 90) };
  if (bed && clip('think')) {
    const { hot } = thinkZones(limit);
    const turn = Math.max(now, thinker.end - hot);              // כאן נכנסת הגרסה המהירה
    if (turn > now) {
      const slow = playBuffer('think', { gain: 0.0001, loop: true, out: bus });
      slow.g.gain.exponentialRampToValueAtTime(0.3, now + Math.min(1.5, turn - now));
      slow.g.gain.linearRampToValueAtTime(0.5, turn);
      slow.g.gain.linearRampToValueAtTime(0.0001, turn + 0.4);
      thinker.loops.push(slow);
    }
    const fast = playBuffer('thinkFast', { at: turn, gain: 0.0001, loop: true, out: bus });
    fast.g.gain.setValueAtTime(0.0001, turn);
    fast.g.gain.linearRampToValueAtTime(0.55, turn + 0.4);
    thinker.loops.push(fast);
  }
  thinkTick();
}
function thinkTick() {
  const th = thinker;
  if (!th) return;
  while (th.sec > 0) {
    const n = beatsIn(th.sec, th.limit);
    const at = th.end - th.sec + th.j / n;
    if (at > ctx.currentTime + 0.3) return;
    if (at >= ctx.currentTime - 0.02) thinkBeat(th, Math.max(at, ctx.currentTime), th.sec, th.j);
    th.j += 1;
    if (th.j >= n) { th.j = 0; th.sec -= 1; }
  }
}
function thinkBeat(th, at, sec, j) {
  const t = at - ctx.currentTime;
  const { hot } = thinkZones(th.limit);
  const p = 1 - Math.min(1, (sec - 1) / th.limit);               // 0 בתחילת הזמן ← 1 בסופו
  const main = j === 0;
  if (!muted) {
    const gain = (main ? 0.34 : 0.2) * (0.55 + 0.65 * p);
    if (clip('clock')) playBuffer('clock', { at, gain, rate: main ? 1 : 0.88, out: th.bus });
    else tone({ type: 'square', f: main ? 1000 : 880, t, dur: 0.05, gain: gain * 0.3, out: th.bus });
  }
  if (!th.bed) return;
  // בס פועם על סול – המסננת נפתחת ככל שהזמן אוזל
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 220 + 900 * p * p;
  lp.connect(th.bus);
  tone({ type: 'sawtooth', f: main ? 98 : 196, t, dur: main ? 0.32 : 0.16, gain: (main ? 0.075 : 0.045) * (0.5 + 0.7 * p), attack: 0.01, out: lp });
  if (main && sec <= hot) tone({ f: 92, f2: 38, t, dur: 0.28, gain: 0.42, out: th.bus });
  if (main && sec <= Math.min(4, hot) && THINK_CHORD[sec]) {
    const f = THINK_CHORD[sec];
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 1500;
    soft.connect(th.bus);
    [f, f * 1.004].forEach((x) => tone({ type: 'sawtooth', f: x, t, dur: sec + 0.15, gain: 0.045, attack: 0.12, out: soft }));
  }
}
function stopThink() {
  if (!thinker) return;
  const th = thinker;
  thinker = null;
  clearInterval(th.timer);
  const t = ctx.currentTime;
  th.bus.gain.setTargetAtTime(0.0001, t, 0.05);
  th.loops.forEach(({ src }) => src.stop(t + 0.5));
  setTimeout(() => th.bus.disconnect(), 700);
}

// ---- מוזיקת רקע: פסנתר חשמלי חם ורך, בס עדין ומקצב שקט (בלי תופים "פופיים") ----
// רה מז'ור, 80 BPM: Dmaj7 – Bm7 – Gmaj7 – A7. ארבעה חלקים מתחלפים כל 4 תיבות (≈12 שניות),
// ומלודיה קצרה שנבחרת מחדש בכל תיבה – כך שהלולאה לא חוזרת על עצמה בדיוק ולא "חופרת"
let musicOn = (() => { try { return localStorage.getItem('sx-music') !== '0'; } catch { return true; } })();
let musicLevel = 0;            // 0..1 – נקבע לפי מה שקורה במסך (למשל חלש יותר בזמן שאלה)
let musicStyle = 'calm';       // calm – המנגינה הרגילה · boom – מנגינת הבום הקצבית
let mus = null;                // { bus, timer, step, next, style, s16 }
const BPM = 80;
const S16 = 60 / BPM / 4;
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const PROG = [
  { bass: 38, ch: [54, 57, 61, 62] },   // Dmaj7  (F#3 A3 C#4 D4)
  { bass: 35, ch: [54, 57, 59, 62] },   // Bm7    (F#3 A3 B3 D4)
  { bass: 43, ch: [54, 59, 62, 66] },   // Gmaj7  (F#3 B3 D4 F#4)
  { bass: 45, ch: [55, 57, 61, 64] },   // A7     (G3 A3 C#4 E4)
];
const PENTA = [74, 76, 78, 81, 83, 86];  // רה פנטטונית – כל צליל מתאים לכל אקורד
// מספר "אקראי" קבוע לפי מיקום – מגוון, אבל בלי קפיצות פתאומיות
const rnd = (a, b = 0) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

function voice(at, f, { type = 'sine', gain = 0.02, attack = 0.01, dur = 1.5, lp, lpEnd }) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  let node = o;
  if (lp) {
    const fl = ctx.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.setValueAtTime(lp, at);
    if (lpEnd) fl.frequency.exponentialRampToValueAtTime(lpEnd, at + dur * 0.7);
    o.connect(fl);
    node = fl;
  }
  node.connect(g);
  g.connect(mus.bus);
  o.start(at);
  o.stop(at + dur + 0.05);
}
// פסנתר חשמלי: צליל יסוד רך + "פעמון" עדין שדועך מהר + עוד מתנד מעט מכוון-לא-מדויק (חמימות)
function epiano(at, m, vel = 1, dur = 2.4) {
  const f = mtof(m);
  voice(at, f, { gain: 0.02 * vel, attack: 0.012, dur, lp: 2400, lpEnd: 800 });
  voice(at, f * 1.004, { gain: 0.008 * vel, attack: 0.012, dur: dur * 0.8, lp: 1800 });
  voice(at, f * 2, { gain: 0.006 * vel, attack: 0.005, dur: 0.45 });
}
function msoftkick(at, gain = 0.07) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(75, at);
  o.frequency.exponentialRampToValueAtTime(42, at + 0.25);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 160;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
  o.connect(lp); lp.connect(g); g.connect(mus.bus);
  o.start(at); o.stop(at + 0.4);
}
function mshaker(at, gain = 0.006) {
  const src = ctx.createBufferSource();
  src.buffer = noise();
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 5200;
  bp.Q.value = 1.2;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
  src.connect(bp); bp.connect(g); g.connect(mus.bus);
  src.start(at, Math.random()); src.stop(at + 0.1);
}
function musicStep(n, at) {
  const s = n % 16;
  const bar = Math.floor(n / 16);
  const part = Math.floor(bar / 4) % 4;   // 0 בסיס · 1 + מלודיה · 2 מלא · 3 הפוגה רכה
  const { bass, ch } = PROG[bar % 4];
  const swing = s % 2 === 1 ? S16 * 0.28 : 0;
  // פסנתר: אקורד בתחילת התיבה, ונגיעות רכות לפי החלק
  if (s === 0) ch.forEach((m, i) => epiano(at + i * 0.012, m, part === 3 ? 0.8 : 1, part === 3 ? 3.4 : 2.4));
  if (part === 0 && s === 10) ch.slice(1).forEach((m) => epiano(at, m, 0.55, 1.4));
  if (part === 1 && (s === 6 || s === 10)) ch.slice(1).forEach((m) => epiano(at + swing, m, 0.5, 1.2));
  if (part === 2 && (s === 6 || s === 12)) ch.slice(1).forEach((m) => epiano(at, m, 0.55, 1.3));
  // בס עגול
  if (s === 0) voice(at, mtof(bass), { gain: 0.07, attack: 0.03, dur: 1.6, lp: 380 });
  if (part !== 3 && s === 8) voice(at, mtof(bass + 7), { gain: 0.05, attack: 0.03, dur: 1.1, lp: 380 });
  if (part === 2 && s === 14) voice(at, mtof(bass + 12), { gain: 0.035, attack: 0.03, dur: 0.5, lp: 380 });
  // מקצב שקט: "פעימה" עמומה ושייקר עם סווינג קל
  if (part !== 3 && (s === 0 || s === 8)) msoftkick(at, part === 0 ? 0.05 : 0.07);
  if (part !== 3 && s % 2 === 1) mshaker(at + swing, s % 4 === 3 ? 0.007 : 0.004);
  // פד מיתרים רך בחלק המלא ובהפוגה
  if ((part === 2 || part === 3) && s === 0) {
    [ch[0] - 12, ch[2] - 12].forEach((m) => voice(at, mtof(m), { type: 'sawtooth', gain: 0.0045, attack: 1.2, dur: S16 * 16 + 0.6, lp: 650 }));
  }
  // מלודיה: עד שלושה צלילים בתיבה, נבחרים מחדש בכל תיבה
  if ((part === 1 || part === 2) && [0, 6, 10].includes(s) && rnd(bar, s) > 0.35) {
    const m = PENTA[Math.floor(rnd(bar + 7, s) * PENTA.length)] - (part === 1 ? 12 : 0);
    voice(at + swing, mtof(m), { gain: 0.016, attack: 0.02, dur: 1.1, lp: 3000 });
    voice(at + swing, mtof(m) * 3, { gain: 0.002, attack: 0.005, dur: 0.35 });
  }
}
// ---- מוזיקת בום: קצבית ודרמטית ----
// רה מינור, 128 BPM: Dm – B♭ – Gm – A (הדומיננטה המז'ורית מותחת לקראת תחילת הסבב הבא).
// תוף בסיס בכל פעמה, בס "דוהר" בשמיניות, תקתוק שעון בשש-עשריות, סטאבים של כלי קשת,
// ובתיבה האחרונה של כל משפט (4 תיבות) – תופים מתגלגלים שעולים לקראת ההתפוצצות של התיבה הבאה
const BOOM_BPM = 128;
const BOOM_PROG = [
  { bass: 38, ch: [62, 65, 69] },   // Dm
  { bass: 34, ch: [62, 65, 70] },   // B♭
  { bass: 43, ch: [62, 67, 70] },   // Gm
  { bass: 45, ch: [61, 64, 69] },   // A
];
function mnoise(at, { freq = 2000, q = 1, gain = 0.02, dur = 0.12, type = 'bandpass' }) {
  const src = ctx.createBufferSource();
  src.buffer = noise();
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f); f.connect(g); g.connect(mus.bus);
  src.start(at, Math.random()); src.stop(at + dur + 0.02);
}
function mkick(at, gain = 0.16) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(130, at);
  o.frequency.exponentialRampToValueAtTime(45, at + 0.14);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.32);
  o.connect(g); g.connect(mus.bus);
  o.start(at); o.stop(at + 0.35);
}
// תוף טייקו עמוק – פתיחת כל משפט
function mtaiko(at, gain = 0.2) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(90, at);
  o.frequency.exponentialRampToValueAtTime(38, at + 0.5);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
  o.connect(g); g.connect(mus.bus);
  o.start(at); o.stop(at + 0.95);
  mnoise(at, { freq: 300, q: 0.8, gain: gain * 0.25, dur: 0.25, type: 'lowpass' });
}
function boomStep(n, at, s16) {
  const s = n % 16;
  const bar = Math.floor(n / 16);
  const phraseBar = bar % 4;
  const part = Math.floor(bar / 8) % 2;            // 0 – מתח, 1 – מלא (עם סטאבים מסונכרנים)
  const { bass, ch } = BOOM_PROG[bar % 4];
  const fill = phraseBar === 3;                    // תיבה רביעית: גלגול תופים
  // תופים
  if (s % 4 === 0 && !(fill && s >= 12)) mkick(at, s === 0 ? 0.17 : 0.13);
  if (phraseBar === 0 && s === 0) mtaiko(at);
  if (s === 4 || s === 12) mnoise(at, { freq: 1800, q: 0.7, gain: 0.05, dur: 0.16 });            // סנר/קלאפ
  if (s % 4 === 2) mnoise(at, { freq: 8000, q: 0.9, gain: 0.018, dur: 0.06, type: 'highpass' }); // היי-האט פתוח
  mnoise(at, { freq: 6500, q: 3, gain: s % 4 === 0 ? 0.008 : 0.005, dur: 0.025 });                  // תקתוק השעון
  if (fill && s >= 8) mnoise(at, { freq: 1500 + (s - 8) * 180, q: 0.8, gain: 0.02 + (s - 8) * 0.007, dur: 0.1 });
  // בס דוהר בשמיניות (עם קפיצת אוקטבה), במשורית מסננת שנפתחת לאורך המשפט
  if (s % 2 === 0) {
    const m = bass + (s % 8 === 6 ? 12 : 0);
    voice(at, mtof(m), { type: 'sawtooth', gain: 0.045, attack: 0.005, dur: s16 * 1.7, lp: 380 + phraseBar * 140, lpEnd: 160 });
    voice(at, mtof(m - 12), { type: 'sine', gain: 0.05, attack: 0.005, dur: s16 * 1.8 });
  }
  // סטאבים של כלי קשת: בתחילת התיבה, ובחלק המלא גם מסונכרנים
  const stabs = part === 1 ? [0, 3, 6, 10] : [0, 10];
  if (stabs.includes(s)) {
    ch.forEach((m) => {
      voice(at, mtof(m), { type: 'sawtooth', gain: 0.012, attack: 0.01, dur: s === 0 ? 0.5 : 0.22, lp: 2200, lpEnd: 700 });
      voice(at, mtof(m) * 1.005, { type: 'sawtooth', gain: 0.008, attack: 0.01, dur: s === 0 ? 0.45 : 0.2, lp: 1800 });
    });
  }
  // פד נמוך ומאיים לאורך כל תיבה
  if (s === 0) voice(at, mtof(ch[0] - 24), { type: 'sawtooth', gain: 0.01, attack: 0.4, dur: s16 * 16, lp: 420 });
  // "פעמון אזעקה" – מוטיב חוזר בחלק המלא
  if (part === 1 && (s === 0 || s === 8) && phraseBar !== 3) {
    voice(at, mtof(ch[2] + 12), { type: 'triangle', gain: 0.014, attack: 0.003, dur: 0.35 });
  }
}

function musicTick() {
  if (!mus) return;
  while (mus.next < ctx.currentTime + 0.3) {
    if (mus.style === 'boom') boomStep(mus.step, mus.next, mus.s16);
    else musicStep(mus.step, mus.next);
    mus.next += mus.s16;
    mus.step += 1;
  }
}
let soloUntil = 0;    // תרועת הניצחון מתנגנת – מנגינת הרקע נסוגה
let ducked = false;   // מנגינת הרקע שותקת כשתשובה מתנגנת
function endMusic(m) {
  clearInterval(m.timer);
  if (m.loop) m.loop.src.stop();
  m.bus.disconnect();
}
function applyMusic() {
  if (!ctx || ctx.state !== 'running') return;
  const want = musicOn && musicLevel > 0 && !ducked;   // המנגינה נשלטת בנפרד מהצלילים
  // החלפת סגנון (רגילה ↔ בום): המנגינה הקודמת דועכת והחדשה מתחילה מההתחלה. מנגינת הבום המוקלטת מחליפה את המסונתזת כשנטענה
  if (mus && want && (mus.style !== musicStyle || (mus.style === 'boom' && !mus.loop && clip('boomLoop')))) {
    const old = mus;
    mus = null;
    const t0 = ctx.currentTime;
    old.bus.gain.cancelScheduledValues(t0);
    old.bus.gain.setTargetAtTime(0.0001, t0, 0.25);
    setTimeout(() => { endMusic(old); }, 2000);
  }
  if (want && !mus) {
    const bus = ctx.createGain();
    bus.gain.value = 0.0001;
    bus.connect(master);
    const s16 = 60 / (musicStyle === 'boom' ? BOOM_BPM : BPM) / 4;
    mus = { bus, step: 0, next: ctx.currentTime + 0.1, timer: null, loop: null, style: musicStyle, s16 };
    if (musicStyle === 'boom' && clip('boomLoop')) mus.loop = playBuffer('boomLoop', { gain: 0.42, loop: true, out: bus });
    else mus.timer = setInterval(musicTick, 90);
  }
  if (!mus) return;
  const t = ctx.currentTime;
  if (want) {
    mus.bus.gain.cancelScheduledValues(t);
    mus.bus.gain.setTargetAtTime(0.6 * musicLevel * (Date.now() < soloUntil ? 0.12 : 1), t, mus.style === 'boom' ? 0.15 : 0.6);
  } else {
    const m = mus;
    mus = null;
    m.bus.gain.cancelScheduledValues(t);
    m.bus.gain.setTargetAtTime(0.0001, t, 0.5);
    setTimeout(() => { endMusic(m); }, 3000);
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
    if (m && ctx) { stopDrone(); stopRising(); }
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
  // עוצמת המוזיקה לפי מה שקורה במסך: 0 = שקט, 1 = מלא. style: 'calm' (ברירת מחדל) | 'boom'
  music(level, style = 'calm') {
    musicLevel = Math.max(0, Math.min(1, Number(level) || 0));
    musicStyle = style === 'boom' ? 'boom' : 'calm';
    applyMusic();
  },
  duck(on) { ducked = Boolean(on); applyMusic(); },
  // מצב הדגמה: צלילים ומנגינה פועלים כברירת מחדל, בלי לשנות את ההעדפה השמורה של מסך ההקרנה האמיתי
  demo: false,                 // מצב הדגמה – רמז ההפעלה נשאר עד הלחיצה
  // on=false – הדמיה שקטה (ההדמיה בדף הבית, עד שמפעילים צלילים). גם זה בלי לשמור העדפה
  demoDefaults(on = true) {
    this.demo = true;
    muted = !on;
    musicOn = on;
    if (!on && ctx) stopDrone();
    if (ctx) applyMusic();
    emit();
  },
  subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  play(name) {
    if (!ctx || muted || ctx.state !== 'running') return;
    try { playCue(name); } catch { /* ignore */ }
  },
  // זמן מחשבה: כמה שניות נשארו מתוך כמה (null – עצירה). bed: false – רק השעון (כשיש וידאו או שמע בשאלה)
  think(left, limit, { bed = true } = {}) {
    if (left == null || left <= 0 || !limit || !ctx || ctx.state !== 'running') { if (ctx) stopThink(); return; }
    const withBed = bed && musicOn;
    if (thinker && Math.abs(thinker.end - (ctx.currentTime + left)) < 0.25 && thinker.limit === limit && thinker.bed === withBed) return;
    stopThink();
    if (withBed || !muted) startThink(left, limit, withBed);
  },
  // מתח רציף: level 0..1 (null = כיבוי). עולה בעוצמה ובבהירות ככל שהזמן אוזל
  tension(level) {
    if (level == null || muted || !ctx || ctx.state !== 'running') { if (ctx) stopDrone(); return; }
    startDrone();
    const t = ctx.currentTime;
    const v = Math.max(0, Math.min(1, level));
    drone.g.gain.setTargetAtTime(0.012 + v * 0.05, t, 0.4);
    drone.lp.frequency.setTargetAtTime(160 + v * v * 1100, t, 0.4);
  },
};
