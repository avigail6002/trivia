// ריצות קודמות של משחק – התוצאות לא נמחקות באיפוס.
// לפני "איפוס" (חזרה לטיוטה) ו"התחלה מחדש" הדוח המלא של הריצה ("יומן ותוצאות": השחקנים, התשובות, הפרקים, הסבבים הקבוצתיים)
// נשמר כאן אצל בעל המשחק, כפי שהיה באותו רגע – גם אם שחקן או שאלה נמחקים אחר כך. רואים אותו בדוח המשחק תחת "ריצות קודמות".
// מחיקה של ריצה מעבירה אותה לארכיון (services/archive.js); כשהמשחק עצמו נמחק – הריצות שלו עוברות איתו לארכיון.
const { db } = require('../db');
const tz = require('../tz');

const game = () => require('./game');   // נטען בזמן הקריאה: game.js קורא לכאן מתוך האיפוס

class RunError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
const parse = (s, d) => { try { return JSON.parse(s); } catch { return d; } };

// הדוח המלא של הריצה הנוכחית (GET /api/games/:id/report)
function report(id) {
  const G = game();
  const g = G.mustGame(id);
  const detail = G.gameDetail(g.id);
  const titles = new Map((detail.chapters || []).map((c) => [Number(c.number), c.title || '']));
  const chapters = db.prepare(`SELECT id, number, status, started_at, ended_at, winner_id, winner_bonus, boom_target
    FROM chapters WHERE game_id = ? ORDER BY number`).all(g.id).map((c) => ({ ...c, title: titles.get(c.number) || '' }));
  const standings = db.prepare(`SELECT c.number AS chapter, cp.player_id, cp.status, cp.eliminated_at, cp.eliminated_reason, cp.final_rank
    FROM chapter_players cp JOIN chapters c ON c.id = cp.chapter_id WHERE c.game_id = ?`).all(g.id);
  const answers = db.prepare(`SELECT id, question_id, player_id, kind, seq, digit, value, accuracy, points, correct, ms, created_at
    FROM answers WHERE game_id = ? ORDER BY id`).all(g.id);
  // שאלות קבוצתיות: תוצאת כל סבב, והקבוצה והנקודות הקבוצתיות של כל שחקן
  const tr = G.teamReport(g.id);
  const players = G.leaderboard(g.id).map((p) => ({
    id: p.id, name: p.name, phone: p.phone, evening_score: p.evening_score, chapter_wins: p.chapter_wins, rank: p.rank,
    avatar: require('./players').avatarOf(p),
    team: tr.teams[p.id] || null, team_points: tr.team_points[p.id] || 0,
  }));
  return {
    game: { id: g.id, name: g.name, status: g.status, join_code: g.join_code },
    settings: G.settingsOf(g),
    items: G.items(g.id).map((i) => ({ index: i.index, chapter: i.chapter, question_id: i.question_id, question: i.question })),
    chapters, standings, answers, players,
    team_rounds: tr.team_rounds, team_score: tr.team_score, team_totals: tr.team_totals,
  };
}

// מאיזה רגע מתחילה הריצה הנוכחית ביומן ההקשות (סוף הריצה השמורה האחרונה)
const sinceMs = (gameId) => Number(db.prepare('SELECT MAX(to_ms) AS t FROM game_runs WHERE game_id = ?').get(gameId).t) || 0;

// שמירת הריצה הנוכחית לפני איפוס / התחלה מחדש (בתוך הטרנזקציה של האיפוס). ריצה בלי אף תשובה לא נשמרת.
// מחזיר את מזהה הריצה, או null
function save(gameId, how = 'reset', by = null) {
  const id = Number(gameId);
  if (!db.prepare('SELECT 1 FROM answers WHERE game_id = ? LIMIT 1').get(id)) return null;
  const g = game().getGame(id);
  const rep = report(id);
  const t = db.prepare(`SELECT
      (SELECT MIN(started_at) FROM chapters WHERE game_id = ?) AS ch_from,
      (SELECT MIN(created_at) FROM answers WHERE game_id = ?) AS a_from,
      (SELECT MAX(ended_at) FROM chapters WHERE game_id = ?) AS ch_to,
      (SELECT MAX(created_at) FROM answers WHERE game_id = ?) AS a_to`).get(id, id, id, id);
  // זמני הפרקים נשמרים ב-ms, והתשובות כטקסט בשעון ישראל – הכול לטקסט בשעון ישראל
  const il = (v) => (v == null || v === '' ? null : typeof v === 'number' ? tz.stamp(new Date(v)) : String(v));
  const first = (...v) => v.map(il).filter(Boolean).sort()[0] ?? null;
  const last = (...v) => v.map(il).filter(Boolean).sort().pop() ?? null;
  const runNo = Number(db.prepare('SELECT MAX(run_no) AS n FROM game_runs WHERE game_id = ?').get(id).n || 0) + 1;
  const top = rep.players.slice(0, 3).map((p) => ({ name: p.name, score: p.evening_score, rank: p.rank }));
  const r = db.prepare(`INSERT INTO game_runs (game_id, account_id, run_no, how, started_at, ended_at, from_ms, to_ms,
      players, answers, chapters, top, report, saved_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, g.owner_id ?? null, runNo, how === 'restart' ? 'restart' : 'reset', first(t.ch_from, t.a_from), last(t.ch_to, t.a_to),
      sinceMs(id), Date.now(), rep.players.length, rep.answers.length, rep.chapters.length,
      JSON.stringify(top), JSON.stringify(rep), by ? by.id : null);
  return Number(r.lastInsertRowid);
}

const LIST_COLS = 'id, game_id, run_no, how, started_at, ended_at, players, answers, chapters, top, saved_at';
const toRun = (r) => r && { ...r, top: parse(r.top, []) };

// הריצות השמורות של משחק (החדשה קודם)
const list = (gameId) => db.prepare(`SELECT ${LIST_COLS} FROM game_runs WHERE game_id = ? ORDER BY id DESC`).all(Number(gameId)).map(toRun);

function mustRun(gameId, runId) {
  const r = db.prepare('SELECT * FROM game_runs WHERE id = ? AND game_id = ?').get(Number(runId), Number(gameId));
  if (!r) throw new RunError('הריצה לא נמצאה', 404);
  return r;
}

// הדוח השמור של ריצה – באותו מבנה כמו report(), עם פרטי הריצה ב-run
function get(gameId, runId) {
  const r = mustRun(gameId, runId);
  const rep = parse(r.report, {});
  const { report: _, ...meta } = r;
  return { ...rep, run: toRun(meta) };
}

// מחיקת ריצה = העברה לארכיון
function remove(gameId, runId, opts = {}) {
  const r = mustRun(gameId, runId);
  const aid = require('./archive').move('game_run', r.id, opts);
  return { archived: Boolean(aid), archive_id: aid };
}

// טווח הזמן ביומן ההקשות: ריצה שמורה – [from_ms, to_ms]; בלי ריצה – הריצה הנוכחית (מסוף הריצה השמורה האחרונה)
function pressWindow(gameId, runId) {
  if (runId == null || runId === '') return { from: sinceMs(gameId), to: Infinity };
  const r = mustRun(gameId, runId);
  return { from: Number(r.from_ms) || 0, to: Number(r.to_ms) || Infinity };
}

module.exports = { RunError, report, save, list, get, remove, pressWindow, sinceMs };
