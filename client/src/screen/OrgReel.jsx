import Reel from './Reel.jsx';
import { buildGame, snapshot } from './demoBigGame.jsx';
import { ORG_SHOTS } from './reelShots.js';
import { sound } from './sound.js';
import lion from '../assets/org-demo/lion.webp?inline';
import pomegranate from '../assets/org-demo/pomegranate.webp?inline';
import fire from '../assets/org-demo/fire.webp?inline';

// ===== ההדמיה למוסדות (/screen/reel?set=org), במאמר לבתי ספר ומוסדות =====
// קטעים קצרים מהדמיה של משחק מורחב (demoBigGame.jsx): אותם מסכים בדיוק, עם משחק לדוגמה של 300 שחקנים ב-6 קבוצות.
// נטען בנפרד מההדמיה של דף הבית, כדי לא להכביד עליה
const group = (n, name, color, file = null) => ({ key: `g${n}`, name, color, file, logo: String(n), players: [] });
const choice = (text, options, right) => ({ chapter: 1, type: 'choice', question: { text, time_limit_sec: 12, options: options.map((o, i) => ({ text: o, percent: i === right ? 100 : 0 })) } });
const number = (text, answer) => ({ chapter: 1, type: 'number', question: { text, time_limit_sec: 12, answer_value: answer } });
const GAME = {
  id: 1, name: 'ערב שיא', capacity: 300, max: 300, free: [], backdrop: 'silk', logo: null, logo_view: null,
  exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, rep_pick: 'best', rep_once: false,
  chapters: [{ number: 1, title: '' }],
  groups: [
    group(1, 'הנשרים', '#F5B700'), group(2, 'האריות', '#1E9BF0', lion), group(3, 'הברקים', '#3DBB4E'),
    group(4, 'הרימונים', '#F062B0', pomegranate), group(5, 'המובילים', '#9B6BFF'), group(6, 'הלפידים', '#FF6B1A', fire),
  ],
  items: [
    choice('מהי בירת אוסטרליה?', ['סידני', 'קנברה', 'מלבורן', 'פרת׳'], 1),
    number('כמה עצמות יש בגוף של אדם מבוגר?', 206),
    choice('איזה כוכב לכת הוא הגדול ביותר במערכת השמש?', ['שבתאי', 'נגה', 'צדק', 'נפטון'], 2),
    number('כמה מעלות יש בסכום הזוויות של משולש?', 180),
    choice('איזה גז הוא הנפוץ ביותר באוויר?', ['חמצן', 'פחמן דו־חמצני', 'מימן', 'חנקן'], 3),
    { chapter: 1, type: 'boom', question: { text: 'כמה יסודות יש בטבלה המחזורית?', target: 118 } },
  ],
};
const WORLD = buildGame(GAME, GAME.capacity);
const stepOf = (id) => WORLD.steps.findIndex((s) => s.id === id);

// חלק מקטע: שלב בהדמיה, מאיזו שנייה בתוכו, ועד מתי בקטע (ms). HIT_AT – מתי הפגיעה בבום מתחילה בקטע
const HIT_AT = 5000;
const at = (id, from, until = Infinity) => ({ idx: stepOf(id), from: from * 1000, until });
const PARTS = {
  lobby: [at('lobby', 2.4)],
  ask: [at('q1-open', 5.5)],
  reveal: [at('q1-rev', 0)],
  pick: [at('q6-pick', 2.6)],
  boom: [at('q6-boom', WORLD.steps[stepOf('q6-boom')].dur - HIT_AT / 1000, HIT_AT), at('q6-hit', 0)],
  table: [at('q6-end', 0)],
  podium: [at('podium', 0)],
};
const CUES = { ask: 'open', boom: 'boomIntro' };
const MUSIC = { boom: (el) => (el < HIT_AT ? 0.7 : 0), reveal: () => 0.35, podium: () => 0.2 };
const SPEED = { reveal: [200, 900, 2000, 3000, 3400, 5600, 7000], podium: [300, 1700, 3100, 4300] };   // שלבי החשיפה והסיום, מהירים יותר

const shots = ORG_SHOTS.map((s) => {
  const parts = PARTS[s.id];
  return {
    ...s, kind: 'stage', reel: { music: false, phases: SPEED[s.id] }, music: MUSIC[s.id],
    cue: CUES[s.id] ? () => sound.play(CUES[s.id]) : undefined,
    snap: (start, now) => {
      const part = parts.find((p) => now - start < p.until) || parts[parts.length - 1];
      const before = parts[parts.indexOf(part) - 1]?.until || 0;
      const snap = snapshot(WORLD, part.idx, start + before - part.from, now, { lb: false, pausedAt: null });
      return { sig: JSON.stringify({ ...snap, players: snap._pk, server_now: 0 }), build: () => snap };
    },
  };
});

export default function OrgReel() { return <Reel set={shots} />; }
