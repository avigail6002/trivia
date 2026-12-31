import Reel from './Reel.jsx';
import { buildGame, snapshot } from './demoBigGame.jsx';
import { simGuesses } from './demoBooms.js';
import { hash01 } from './heat.js';
import { ORG_SHOTS } from './reelShots.js';
import { sound } from './sound.js';
import lion from '../assets/org-demo/lion.webp?inline';
import pomegranate from '../assets/org-demo/pomegranate.webp?inline';
import fire from '../assets/org-demo/fire.webp?inline';

// ===== ההדמיה למוסדות (/screen/reel?set=org), במאמר לבתי ספר ומוסדות =====
// קטעים קצרים מהדמיה של משחק מורחב (demoBigGame.jsx): אותם מסכים בדיוק, עם משחק לדוגמה של 300 שחקנים ב-6 קבוצות.
// נטען בנפרד מההדמיה של דף הבית, כדי לא להכביד עליה
const group = (n, name, color, file = null) => ({ key: `g${n}`, name, color, file, logo: String(n), players: [] });
const choice = (text, options, right, sec = 12) => ({ chapter: 1, type: 'choice', question: { text, all: true, time_limit_sec: sec, options: options.map((o, i) => ({ text: o, percent: i === right ? 100 : 0 })) } });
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
    choice('מהי בירת אוסטרליה?', ['סידני', 'קנברה', 'מלבורן', 'פרת׳'], 1, 5),
    number('כמה עצמות יש בגוף של אדם מבוגר?', 206),
    choice('איזה כוכב לכת הוא הגדול ביותר במערכת השמש?', ['שבתאי', 'נגה', 'צדק', 'נפטון'], 2),
    number('כמה מעלות יש בסכום הזוויות של משולש?', 180),
    choice('איזה גז הוא הנפוץ ביותר באוויר?', ['חמצן', 'פחמן דו־חמצני', 'מימן', 'חנקן'], 3),
    { chapter: 1, type: 'boom', question: { text: 'כמה יסודות יש בטבלה המחזורית?', target: 118 } },
  ],
};
const WORLD = buildGame(GAME, GAME.capacity);
const stepOf = (id) => WORLD.steps.findIndex((s) => s.id === id);

// החשיפה: העיגולים מפוזרים לאורך כל הטור, ולא בשתי קבוצות (מי שצדק למעלה, מי שטעה למטה). האחוזים והנקודות – האמיתיים
WORLD.steps[stepOf('q1-rev')].q.teams.forEach((t) => {
  t.members = t.members.map((m) => ({ ...m, acc: m.acc ? 0.3 + 0.7 * hash01(`a${m.id}`) : 0.02 + 0.6 * hash01(`b${m.id}`) }));
});

// הבום: כולם מתחילים למטה, קפואים. בסיבוב השני עולים, כל אחד לגובה אחר, בשלישי חלק מתחממים וחלק מתקררים – ואז פגיעה בול.
// שורה לכל נציג, לפי סדר הקבוצות על המסך; השני (האריות) הוא הפוגע. התשובה 118
const GUESSES = [[226, 60, 45], [12, 66, 100], [5, 170, 140], [15, 35, 85], [221, 190, 205], [8, 84, 108]];
const ROUND_AT = [1500, 3900, 6300];
const TURN = [2, 4, 0, 5, 1, 3];   // מי מנחש אחרי מי בתוך הסיבוב
const HIT_AT = 9000;
const BOOM = WORLD.steps[stepOf('q6-boom')].bm.sim;
const byTeam = WORLD.list.flatMap((_, t) => WORLD.steps[stepOf('q6-pick')].picks[t]);
Object.assign(BOOM, simGuesses({
  finalists: byTeam, winner: BOOM.winner, target: BOOM.target, hitAt: HIT_AT,
  list: byTeam.flatMap((id, i) => GUESSES[i].map((value, k) => ({ player_id: id, value, at: ROUND_AT[k] + TURN[i] * 280 }))),
}));

// קטע = שלב בהדמיה, ומאיזו שנייה בתוכו
const at = (id, from) => ({ idx: stepOf(id), from: from * 1000 });
const PARTS = {
  lobby: at('lobby', 3),
  ask: at('q1-open', 1.6),       // 4 שניות של מענה, ואז "הזמן נגמר"
  reveal: at('q1-rev', 0),
  pick: at('q6-pick', 1.4),      // שנייה וחצי של "בום!", הוא נמוג, ורק אז הנציגים
  boom: at('q6-boom', 1),
  podium: at('podium', 0),
};
const CUES = { ask: 'open' };
const MUSIC = { boom: (el) => (el < HIT_AT ? 0.7 : 0), reveal: () => 0.35, podium: () => 0.2 };
const NEVER = 1e9;
const SPEED = {   // זמני השלבים, מהירים יותר מאשר במשחק
  reveal: [200, 900, 2000, 3000, 3400, 5600, 7000],
  pick: { first: -50, span: 1200, row: -NEVER },
  podium: [NEVER, NEVER, 0, 1700],   // ישר "ובמקום הראשון…", בלי המקומות השני והשלישי
};

const shots = ORG_SHOTS.map((s) => {
  const part = PARTS[s.id];
  return {
    ...s, kind: 'stage', reel: { music: false, phases: SPEED[s.id] }, music: MUSIC[s.id],
    cue: CUES[s.id] ? () => sound.play(CUES[s.id]) : undefined,
    snap: (start, now) => {
      const snap = { ...snapshot(WORLD, part.idx, start - part.from, now, { lb: false, pausedAt: null }), all_answered: false };
      return { sig: JSON.stringify({ ...snap, players: snap._pk, server_now: 0 }), build: () => snap };
    },
  };
});

export default function OrgReel() { return <Reel set={shots} />; }
