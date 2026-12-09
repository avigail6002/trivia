import { useEffect, useRef } from 'react';
import DrawShow from './DrawShow.jsx';

// ===== הדמיה: פרק בלי הדחות – שחקני הבום נבחרים בהגרלה =====
// /screen/demo-draw – נפרד מ-demo.js (לא משנה אותו). משתמש באותו בקר הדגמה (useDemo) ובאותם רכיבי מסך,
// עם snapshots בצורה שהשרת שולח בפרק בלי הדחות: chapter.elim=false, chapter.boom_pick='draw', boom.drawn=true.
// הלא-מוגרלים מקבלים status='eliminated' (בשרת: eliminated_reason='draw') ונשארים רק צופים בבום.

const svgAvatar = (emoji, c1, c2) => `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><text x="50" y="68" font-size="54" text-anchor="middle">${emoji}</text></svg>`,
)}`;
const NO_AV = { url: null, text: null, color: null };

const BOOM_BONUS = 500;
const GUESS_SEC = 10;
const PLAYBACK_MS = 1200;
const CHAPTER_NO = 3;
const FIRST_INDEX = 10;   // מיקום הפרק במשחק
const ITEMS = 6;          // 5 שאלות + בום
const BOOM_NO = 6;

const PLAYERS = [
  { id: 1, name: 'משה כהן', avatar: { url: svgAvatar('🦁', '#F6B042', '#C0392B'), text: null, color: null } },
  { id: 2, name: 'יעקב לוי', avatar: NO_AV },
  { id: 3, name: 'אברהם פרידמן', avatar: { url: svgAvatar('📚', '#4FB3E8', '#1B2A41'), text: null, color: null } },
  { id: 4, name: 'יצחק ברגר', avatar: { url: null, text: 'יצחק', color: '#16A085' } },
  { id: 5, name: 'שמואל גולדברג', avatar: NO_AV },
  { id: 6, name: 'דוד רוזן', avatar: { url: svgAvatar('🎻', '#8E44AD', '#2C3E50'), text: null, color: null } },
  { id: 7, name: 'אליהו שפירא', avatar: { url: null, text: 'אלי', color: '#8E44AD' } },
  { id: 8, name: 'נחום קליין', avatar: { url: svgAvatar('🌟', '#F2C14E', '#D35400'), text: null, color: null } },
  { id: 9, name: 'מנחם וייס', avatar: NO_AV },
  { id: 10, name: 'חיים אדלר', avatar: { url: svgAvatar('🍎', '#3D6B4F', '#27AE60'), text: null, color: null } },
];
const IDS = PLAYERS.map((p) => p.id);

// ניקוד בפרק אחרי 5 השאלות (כולם ענו על הכול – אין הדחות)
const CH_SCORE = { 1: 4120, 2: 2310, 3: 3880, 4: 1950, 5: 3020, 6: 1480, 7: 2760, 8: 2240, 9: 3350, 10: 3610 };
const PREV_EVENING = { 1: 6100, 2: 3200, 3: 7450, 4: 2600, 5: 4900, 6: 2100, 7: 3800, 8: 3300, 9: 2900, 10: 5600 };
const PREV_WINS = { 3: 1, 1: 1 };

// ההגרלה: "מכל השחקנים", 2 לבום. בכוונה לא המובילים – רואים שזו הגרלה
const DRAWN = [4, 9];
const TARGET = 3618;
const SEQS = { 9: [5000, 3000, 3700, 3600, 3618], 4: [1500, 4200, 3500, 3650] };
const WINNER = 9;

const heatOf = (g, t) => Math.max(0, 1 - Math.log(1 + Math.abs(g - t)) / Math.log(9000));
const GUESSES = (() => {
  const out = [];
  const last = {};
  for (let i = 0; i < 5; i++) {
    DRAWN.forEach((pid) => {
      const v = SEQS[pid][i];
      if (v == null) return;
      const d = Math.abs(v - TARGET);
      const prev = last[pid];
      last[pid] = d;
      out.push({ player_id: pid, seq: i + 1, value: v, heat: heatOf(v, TARGET), trend: prev == null ? null : d < prev ? 'warmer' : d > prev ? 'colder' : 'same' });
    });
  }
  return out;
})();

const STEPS = [
  { id: 'intro', label: 'פרק 3 (בלי הדחות) – כרטיס פתיחה', scene: 'intro' },
  { id: 'pre', label: 'לפני הבום – כולם עדיין בפרק', scene: 'pre', lb: true },
  { id: 'draw', label: '🎲 הגרלת שחקני הבום', scene: 'pre', draw: true },
  { id: 'boom', label: 'בום 💥 – 2 המוגרלים מנחשים', scene: 'boom' },
  { id: 'boom-hit', label: 'בום – פגיעה! (בונוס, הפרק לא נגמר בגללו)', scene: 'boom', hit: true },
  { id: 'chapter-end', label: 'סוף פרק – המנצח לפי הניקוד בפרק', scene: 'chapter_end' },
];

function withRanks(players) {
  const ev = [...players].sort((a, b) => b.chapter_wins - a.chapter_wins || b.evening_score - a.evening_score);
  const ch = [...players].sort((a, b) => b.chapter_score - a.chapter_score);
  return players.map((p) => ({ ...p, rank: ev.indexOf(p) + 1, chapter_rank: ch.indexOf(p) + 1 }));
}

function buildPlayers({ scores, status = () => 'active', wins = PREV_WINS }) {
  return withRanks(PLAYERS.map((p) => ({
    id: p.id, name: p.name, avatar: p.avatar,
    status: status(p.id),
    chapter_score: scores[p.id] ?? 0,
    evening_score: PREV_EVENING[p.id] + (scores[p.id] ?? 0),
    chapter_wins: wins[p.id] ?? 0,
    eliminated_at: status(p.id) === 'active' ? null : BOOM_NO,
  })));
}

function maxFor(step) {
  return step.scene === 'boom' && !step.hit ? GUESSES.length : 0;
}

function buildSnapshot({ stepIdx, k, openedAt, mode, times, lb, pausedAt = null }) {
  const step = STEPS[stepIdx];
  const now = Date.now();
  const game = (status = 'live') => ({
    id: 'demo-draw', name: 'ערב 7-בום – הדמיית הגרלה', join_code: '4827', status,
    settings: { eliminated_mode: mode, exact_bonus: 200, boom_bonus: BOOM_BONUS, boom_guess_sec: GUESS_SEC, finalists: 2 },
  });
  const chapter = (itemNo, extra = {}) => ({
    number: CHAPTER_NO, title: 'ידע כללי – בלי הדחות', count: 4, first: itemNo === 1, first_index: FIRST_INDEX, status: 'live',
    item_no: itemNo, items: ITEMS, elim: false, elim_left: 0, finalists: 2, draw: 'all', boom_nos: [BOOM_NO],
    boom_final: null, boom_pick: null, boom_size: null, winner_id: null, ...extra,
  });
  const base = {
    server_now: now, yemotPhone: '077-2223344', total: 20, time_limit_sec: 20,
    poll: null, elimination: null, boom: null, responses: [], showLeaderboard: !!(step.lb || lb),
    paused: pausedAt ? { at: pausedAt } : null,
  };

  if (step.scene === 'intro') {
    return {
      ...base, game: game(), stage: 'idle', index: FIRST_INDEX, opened_at: null, chapter: chapter(1), question: null,
      players: buildPlayers({ scores: {} }), counts: { players: IDS.length, active: IDS.length, answered: 0 },
    };
  }
  if (step.scene === 'pre') {
    return {
      ...base, game: game(), stage: 'idle', index: FIRST_INDEX + BOOM_NO - 1, opened_at: null, chapter: chapter(BOOM_NO), question: null,
      players: buildPlayers({ scores: CH_SCORE }), counts: { players: IDS.length, active: IDS.length, answered: 0 },
    };
  }

  // בום / סוף פרק
  const shown = step.scene === 'boom' && !step.hit ? GUESSES.slice(0, k) : GUESSES;
  const hit = shown.length === GUESSES.length;
  const T = (i) => (times[i] != null ? times[i] : openedAt - (GUESSES.length - i) * 1500);
  const guesses = shown.map((g, i) => ({ ...g, at: T(i) }));
  const deadlines = {};
  if (!hit) {
    DRAWN.forEach((id) => {
      const mine = guesses.filter((g) => g.player_id === id);
      const from = mine.length ? mine[mine.length - 1].at : openedAt + 2200;
      deadlines[id] = from + PLAYBACK_MS + GUESS_SEC * 1000 + 3000;
    });
  }
  // בונוס הבום נכנס לניקוד הפרק; שאר המוגרלים – 20 על כל ניחוש ששרדו
  const scores = { ...CH_SCORE };
  if (hit) {
    scores[WINNER] += BOOM_BONUS;
    DRAWN.filter((id) => id !== WINNER).forEach((id) => { scores[id] += 20 * GUESSES.filter((g) => g.player_id === id).length; });
  }
  const chWinner = [...IDS].sort((a, b) => scores[b] - scores[a])[0];
  const ended = step.scene === 'chapter_end';
  const outStatus = mode === 'gallery' ? 'gallery' : 'eliminated';
  const status = (id) => (ended ? 'active' : DRAWN.includes(id) ? 'active' : outStatus);
  const wins = ended ? { ...PREV_WINS, [chWinner]: (PREV_WINS[chWinner] || 0) + 1 } : PREV_WINS;
  const players = buildPlayers({ scores, status, wins });

  return {
    ...base,
    game: game(),
    stage: ended ? 'chapter_end' : hit ? 'boom_end' : 'boom',
    index: FIRST_INDEX + BOOM_NO - 1,
    opened_at: openedAt,
    chapter: chapter(BOOM_NO, {
      boom_final: false, boom_pick: 'draw', boom_size: 2,
      winner_id: ended ? chWinner : null, status: ended ? 'ended' : 'live',
    }),
    time_limit_sec: null,
    question: { id: 901, number: BOOM_NO, type: 'boom', text: 'המערכת בחרה מספר סודי בן ארבע ספרות – מצאו אותו!', category: 'בום', unit: null, options: [], answer_value: null, ask_option: null, target: hit ? TARGET : null },
    players,
    counts: { players: IDS.length, active: hit ? 1 : 2, answered: 0 },
    boom: {
      finalists: DRAWN, guess_sec: GUESS_SEC, guesses, deadlines, out: [], winner_id: hit ? WINNER : null,
      target: hit ? TARGET : null, bonus: BOOM_BONUS, final: false, drawn: true,
    },
    showLeaderboard: !!(step.lb || lb),
  };
}

// שכבת ההגרלה: מוצגת בשלב draw. בזמן ההגרלה הריצה העצמית של ההדגמה מושהית (כדי שלא תדלג אחרי 1.5 שניות),
// ובסיום עוברים לבום וממשיכים את הריצה העצמית אם הייתה פעילה
function DrawOverlay({ demo }) {
  const { step, next, play, setPlay } = demo;
  const wasPlaying = useRef(false);
  useEffect(() => {
    if (!step.draw) return;
    wasPlaying.current = play;
    if (play) setPlay(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.id]);
  if (!step.draw) return null;
  return (
    <DrawShow
      key={demo.stepIdx} players={PLAYERS} drawn={DRAWN} from="מכל השחקנים"
      onDone={() => { next(); if (wasPlaying.current) setPlay(true); }}
    />
  );
}

export const DRAW_SCENARIOS = {
  'demo-draw': { players: PLAYERS, STEPS, maxFor, arrivals: () => null, buildSnapshot, finalists: 2, Overlay: DrawOverlay },
};
