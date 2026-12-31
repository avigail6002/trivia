import { useCallback, useMemo, useState } from 'react';
import { REVEAL_SCHEDULE } from './QuestionView.jsx';
import { SCENARIOS } from './demo.js';
import { Sel, useTimeline } from './demoSquads.jsx';
import { buildModes, buildSolo, modesSnapshot, soloSnapshot } from './demoSolo.jsx';

// ===== /screen/demo-sound – ערב אחד עם כל סוגי השאלות, כדי לשמוע איך הצלילים מתחברים מרגע לרגע =====
// בלי שאלות או תצוגות חדשות: מחבר את ההדמיות הקיימות (demo.js, demoSolo.jsx) לציר זמן אחד, ובשאלות רץ כל זמן התשובה
// (בהדמיה הרגילה נכנסים לשאלה כשנשארו 6 שניות). אפשר לבחור זמן תשובה, כדי לשמוע איך מוזיקת החשיבה מתאימה את עצמה.

const D = SCENARIOS.demo;
const BASE_SEC = 20;                                   // הזמן שלפיו חושבו זמני התגובה בהדמיות
const SECS = { q0: 20, q1: 30, q2: 12, q3: 15, word: 25 };   // "מגוון" – זמן אחר לכל שאלה
const CLOSED = 3.9;                                    // הבאזר וכלי הקשת העולים, עד החשיפה
const FIRST_GUESS = 2600, GUESS_GAP = 1500;            // הבום הראשון: קצב הניחושים

// ---- פרק ראשון: demo.js, כשהתגובות והניחושים נגזרים מהזמן ----
function firstChapter(sec) {
  return D.STEPS.filter((s) => !['evening', 'end'].includes(s.id)).map((s) => {
    const limit = sec || SECS[`q${s.qi}`];
    const timed = D.arrivals(s) != null;
    const dur = s.pre ? (s.pre.card || 0) / 1000 + s.pre.sec + 0.2
      : timed ? limit
        : s.scene === 'lobby' ? 9
          : s.scene === 'intro' ? 4
            : s.scene === 'boom' ? (s.hit ? 6 : (FIRST_GUESS + D.maxFor(s) * GUESS_GAP) / 1000)
              : s.scene === 'chapter_end' ? 9
                : s.stage === 'revealed' ? REVEAL_SCHEDULE.at(-1) / 1000 + 2.2
                  : s.stage === 'poll_result' ? 4 : CLOSED;
    return { ...s, label: s.scene === 'intro' ? 'פרק ראשון – כרטיס פתיחה' : s.label, dur, limit, at: (stepAt, now) => firstAt(s, limit, stepAt, now) };
  });
}
function firstAt(step, limit, stepAt, now) {
  const el = now - stepAt;
  const arr = D.arrivals(step);
  const guess = step.scene === 'boom' && !step.hit;
  const times = guess ? Array.from({ length: D.maxFor(step) }, (_, i) => stepAt + FIRST_GUESS + i * GUESS_GAP) : [];
  const k = arr ? arr.filter((ms) => ms * (limit / BASE_SEC) <= el).length : times.filter((t) => t <= now).length;
  const snap = D.buildSnapshot({
    stepIdx: D.STEPS.indexOf(step), k, times, openedAt: stepAt, mode: 'out', lb: false,
    lobbyCount: Math.min(D.players.length, 2 + Math.floor(el / 800)),
  });
  return { ...snap, server_now: now, time_limit_sec: snap.time_limit_sec && limit ? limit : snap.time_limit_sec, chapter: snap.chapter && { ...snap.chapter, number: 1 },
    players: snap.players.map((p) => ({ ...p, online: true })) };
}

// ---- ההמשך: demoSolo.jsx. אותם שחקנים, ומספר פרק ושאלה לפי המקום בערב ----
const CAST = new Map(D.players.map((p) => [p.id, p]));
function part(id, title, world, build, chapter, index, keep = () => true) {
  return world.steps.map((s, i) => ({
    ...s, id: `${id}-${s.id}`, label: `${title} · ${s.label}`, part: title,
    at(stepAt, now, opt) {
      const snap = build(world, i, stepAt, now, { lb: false, pausedAt: null, ...opt });
      return {
        ...snap, index,
        chapter: { ...snap.chapter, ...chapter },
        players: snap.players.map((p) => (CAST.has(p.id) ? { ...p, name: CAST.get(p.id).name, avatar: CAST.get(p.id).avatar } : p)),
      };
    },
  })).filter((s, i) => keep(world.steps[i]));
}
const noBoard = (s) => s.id !== 'board';

function buildEvening(sec) {
  const limit = sec || SECS.word;
  const word = buildModes({ q: 'word', mode: 'individual', per: 6 });
  const wordPart = part('word', 'ניחוש מילה', word, modesSnapshot, { number: 2, title: 'אותיות ומספרים' }, 20, noBoard).map((s) => {
    if (s.stage === 'closed') return { ...s, dur: CLOSED };
    if (s.stage !== 'open') return s;
    // התגובות של ההדמיה חושבו ל-20 שניות – נפרסות על זמן התשובה שנבחר
    return { ...s, dur: limit, limit, at: (stepAt, now, opt) => ({ ...s.at(stepAt, stepAt + (now - stepAt) * (BASE_SEC / limit), opt), server_now: now, time_limit_sec: limit }) };
  });
  const names = ['שאלה אמריקאית', 'שאלה מספרית', 'סקר והערכה', 'שאלה עם תמונה'];
  const steps = [
    ...firstChapter(sec).map((s) => ({ ...s, part: s.qi != null ? names[s.qi] : s.scene === 'lobby' || s.scene === 'intro' ? 'פתיחה' : 'בום מספר' })),
    ...wordPart,
    ...part('team', 'אש נגד קרח', buildModes({ q: 'number', mode: 'team', per: 6 }), modesSnapshot, { number: 2, title: 'אותיות ומספרים' }, 21, noBoard),
    ...part('mines', 'שדה מוקשים', buildSolo({ boom: 'mines', fin: 4 }), soloSnapshot, { number: 2, title: 'אותיות ומספרים' }, 22, noBoard),
    ...part('bword', 'בום מילה', buildModes({ q: 'word', mode: 'boom', per: 6 }), modesSnapshot, { number: 3, title: 'הגמר' }, 30, noBoard),
  ];
  const end = steps.at(-1);
  steps.push({
    id: 'podium', label: 'סוף הערב – המנצחים', part: 'סוף הערב', dur: 12,
    at(stepAt, now, opt) { const s = end.at(stepAt, now, opt); return { ...s, game: { ...s.game, status: 'ended' } }; },
  });
  return { steps };
}
function eveningAt(world, idx, stepAt, now, { lb, pausedAt }) {
  const step = world.steps[idx];
  const snap = step.at(stepAt, now, {});
  return {
    ...snap, game: { ...snap.game, id: 'demo-sound', name: 'ערב 7-בום', join_code: '4827' }, total: 9,
    showLeaderboard: lb, paused: pausedAt ? { at: pausedAt } : null,
  };
}

export function useSoundDemo() {
  const [sec, setSecState] = useState(0);              // 0 – זמן אחר לכל שאלה
  const world = useMemo(() => buildEvening(sec), [sec]);
  const demo = useTimeline(world, eveningAt);
  const { restart } = demo;
  const setSec = useCallback((v) => { setSecState(v); restart(); }, [restart]);
  return { ...demo, sec, setSec };
}

export const SEC_OPTIONS = [[0, 'מגוון'], [10, '10 שניות'], [20, '20 שניות'], [30, '30 שניות'], [60, 'דקה']];
function SoundControls({ demo }) {
  return (
    <div className="sq-ctl">
      <Sel label="זמן תשובה" value={demo.sec} options={SEC_OPTIONS} onChange={(v) => demo.setSec(Number(v))} />
    </div>
  );
}

export const SOUND_SCENARIOS = {
  'demo-sound': { useDemo: useSoundDemo, Overlay: SoundControls },
};
