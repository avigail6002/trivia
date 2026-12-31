// מהלך המשחק של משחק מורחב (מאות שחקנים בקבוצות): הניקוד של הקבוצות, הנציגים לבום, ומה שמסך ההקרנה מציג.
// ההכנה (קבוצות, שחקנים, מוסדות) – services/bigGames.js. המהלך עצמו – services/game.js, כמו בכל משחק:
// אין הדחות, כולם עונים על כל שאלה, והניקוד של הקבוצה בשאלה = ממוצע הנקודות של החברים שלה.
// במכנה – מי שמחובר עכשיו (גם אם לא ענה – 0) או שענה; מי שהתנתק לא מוריד לקבוצה.
// בבום – נציג אחד מכל קבוצה, והבונוס הולך לקבוצה שלו
const crypto = require('node:crypto');
const { db } = require('../db');
const { autoName } = require('./players');

const KEY = (groupId) => (groupId ? `g${groupId}` : null);   // הקבוצה במסכים
const FINALISTS = 12;                                                 // יותר מזה לא נכנס במסך הבום: עולות הקבוצות המובילות
const ASK_MS = 1000;            // הבום: כמה זמן השאלה מוצגת לפני שהטלפונים נפתחים
const CARD_MS = process.env.SQUAD_PICK_MS ? 0 : 3200;      // "בום!" על כל המסך, לפני הנציגים
const PICK_MS = CARD_MS + (Number(process.env.SQUAD_PICK_MS) || 11500);   // כמה זמן המסך מציג את הכרטיס ואת בחירת הנציגים
const VIEW_STAGES = ['idle', 'revealed', 'media_after', 'boom_end', 'chapter_end'];   // כאן אפשר להציג את טבלת הקבוצות

// כמה קבוצות יש במשחק. 0 = לא משחק מורחב
const count = (id) => db.prepare('SELECT (SELECT COUNT(*) FROM game_groups WHERE game_id = b.game_id) AS n FROM big_games b WHERE b.game_id = ?').get(id)?.n || 0;
const finalists = (s) => Math.min(s.squads, FINALISTS);

const groups = (id) => db.prepare('SELECT id, position, name, color, file FROM game_groups WHERE game_id = ? ORDER BY position, id').all(id);
const placed = (id) => db.prepare('SELECT player_id, name, group_id FROM big_players WHERE game_id = ?').all(id);
// השחקנים שכבר במשחק ויש להם קבוצה: Map(group_id → [player_id])
function members(id) {
  const out = new Map(groups(id).map((x) => [x.id, []]));
  for (const r of db.prepare('SELECT gp.player_id, b.group_id FROM game_players gp JOIN big_players b ON b.game_id = gp.game_id AND b.player_id = gp.player_id WHERE gp.game_id = ? AND b.group_id IS NOT NULL').all(id)) out.get(r.group_id)?.push(r.player_id);
  return out;
}

// רשומים מראש שעוד לא התקשרו
const waiting = (id) => db.prepare(`SELECT p.id, p.phone, b.name, b.group_id FROM game_invites i JOIN players p ON p.id = i.player_id LEFT JOIN big_players b ON b.game_id = i.game_id AND b.player_id = i.player_id
  WHERE i.game_id = $g AND i.player_id NOT IN (SELECT player_id FROM game_players WHERE game_id = $g)`).all({ g: id }).map((r) => ({ id: r.id, phone: r.phone, name: r.name || autoName(r.phone), squad: KEY(r.group_id) }));

// ---------- הצטרפות בטלפון ----------
// למי שרשום מראש המקום שמור. מי שלא רשום נכנס כל עוד נשאר מקום
function hasRoom(id, playerId) {
  if (db.prepare('SELECT 1 FROM game_invites WHERE game_id = ? AND player_id = ?').get(id, playerId)) return true;
  const n = db.prepare('SELECT COUNT(*) AS n FROM (SELECT player_id FROM game_invites WHERE game_id = $g UNION SELECT player_id FROM game_players WHERE game_id = $g)').get({ g: id }).n;
  return n < db.prepare('SELECT capacity FROM big_games WHERE game_id = ?').get(id).capacity;
}
const groupOf = (id, playerId) => db.prepare('SELECT x.* FROM big_players b JOIN game_groups x ON x.id = b.group_id WHERE b.game_id = ? AND b.player_id = ?').get(id, playerId) || null;
// position – מספר הקבוצה שהוקש; null – הקבוצה הקטנה ביותר. מחזיר את הקבוצה, או null אם אין מספר כזה
function choose(id, playerId, position = null) {
  const list = groups(id);
  const size = members(id);
  const x = position == null ? [...list].sort((a, b) => size.get(a.id).length - size.get(b.id).length || a.position - b.position)[0] : list.find((g) => g.position === position);
  if (!x) return null;
  db.prepare('INSERT INTO big_players (game_id, player_id, group_id) VALUES (?, ?, ?) ON CONFLICT (game_id, player_id) DO UPDATE SET group_id = excluded.group_id').run(id, playerId, x.id);
  return x;
}
// השם בדיבור: "קבוצת הנשרים", "קבוצה 5"
const spoken = (x) => (/^קבוצ[הת]\s/.test(x.name) ? x.name : `קבוצת ${x.name}`);

// ---------- הניקוד ----------
const put = (id, qid, groupId, v) => db.prepare('INSERT OR REPLACE INTO group_scores (game_id, question_id, group_id, points, avg, members, answered) VALUES (?, ?, ?, ?, ?, ?, ?)')
  .run(id, qid, groupId, v.points, v.avg ?? null, v.members ?? 0, v.answered ?? 0);
const wipe = (table, id, qids) => (qids ? qids.forEach((q) => db.prepare(`DELETE FROM ${table} WHERE game_id = ? AND question_id = ?`).run(id, q))
  : db.prepare(`DELETE FROM ${table} WHERE game_id = ?`).run(id));
const drop = (id, qids = null) => wipe('group_scores', id, qids);
// שאלות שבוטלו (חזרה אחורה, איפוס): גם הניקוד וגם מי שעלה בהן לבום
const undo = (id, qids = null) => { drop(id, qids); wipe('boom_reps', id, qids); };
const zero = (id) => db.prepare('UPDATE group_scores SET points = 0 WHERE game_id = ?').run(id);
const totals = (id) => new Map(db.prepare('SELECT group_id, SUM(points) AS n FROM group_scores WHERE game_id = ? GROUP BY group_id').all(id).map((r) => [r.group_id, r.n]));
const scoresOf = (id, qid) => new Map(db.prepare('SELECT * FROM group_scores WHERE game_id = ? AND question_id = ?').all(id, qid).map((r) => [r.group_id, r]));

// בחשיפה. results: Map(player_id → { score, acc }), online: מי שמחובר עכשיו
function scoreQuestion(id, qid, results, online) {
  drop(id, [qid]);
  for (const [groupId, all] of members(id)) {
    const ids = all.filter((p) => online.has(p) || results.has(p));
    const n = Math.max(1, ids.length);
    const sum = (key) => ids.reduce((a, p) => a + (results.get(p)?.[key] || 0), 0);
    put(id, qid, groupId, { points: Math.round(sum('score') / n), avg: sum('acc') / n, members: ids.length, answered: ids.filter((p) => results.has(p)).length });
  }
}
// בסוף בום / שדה מוקשים: כל מנצח מביא את הנקודות לקבוצה שלו
function scoreBoom(id, qid, winners, points) {
  drop(id, [qid]);
  const of = new Map(placed(id).map((r) => [r.player_id, r.group_id]));
  const won = new Map();
  for (const p of winners) if (of.get(p)) won.set(of.get(p), (won.get(of.get(p)) || 0) + points);
  for (const [groupId, n] of won) put(id, qid, groupId, { points: n });
}

// מי שכבר היה בבום / בשדה מוקשים אחר במשחק
const usedReps = (id, qid) => new Set(db.prepare('SELECT player_id FROM boom_reps WHERE game_id = ? AND question_id <> ?').all(id, qid).map((r) => r.player_id));

// נציג מכל קבוצה, לפי ההגדרות: מי שצבר הכי הרבה בפרק (rep_pick = best), או בהגרלה (draw).
// rep_once – מי שכבר היה בבום לא עולה שוב, כל עוד יש בקבוצה מישהו אחר שמחובר.
// רק מי שמחובר (אם יש כזה). מעל 12 קבוצות – 12 המובילות. מחזיר מזהי שחקנים, ורושם אותם
// rows – game.playerRows
function representatives(id, qid, s, rows, online) {
  const used = s.rep_once ? usedReps(id, qid) : new Set();
  const by = new Map(rows.map((r) => [r.id, r]));
  const sum = totals(id);
  const order = groups(id).sort((a, b) => (sum.get(b.id) || 0) - (sum.get(a.id) || 0) || a.position - b.position);
  const all = members(id);
  const draw = (ids) => (ids.length ? ids[crypto.randomInt(ids.length)] : undefined);
  const best = (ids) => ids.map((p) => by.get(p)).filter(Boolean).sort((a, b) => b.chapter_score - a.chapter_score || b.evening_score - a.evening_score || a.id - b.id)[0]?.id;
  const choose = s.rep_pick === 'draw' ? draw : best;
  const reps = order.map((x) => {
    const on = all.get(x.id).filter((p) => online.has(p));
    const from = on.length ? on : all.get(x.id);
    const fresh = from.filter((p) => !used.has(p));
    return choose(fresh.length ? fresh : from);
  }).filter(Boolean).slice(0, FINALISTS);
  wipe('boom_reps', id, [qid]);
  for (const p of reps) db.prepare('INSERT INTO boom_reps (game_id, question_id, player_id) VALUES (?, ?, ?)').run(id, qid, p);
  return reps;
}

// ---------- המסך ----------

// { squads: הקבוצות והניקוד, squad: הסצנה של הקבוצות (null – המסך הרגיל), of: Map(player_id → group_id) }
// answers – שורות התשובות של השאלה הנוכחית; poll – תוצאות הסקר; board – המנחה מציגה את הטבלה
function view({ g, s, item, q, ch, no, of, stage, rows, online, answers, poll, board, winner, word }) {
  const list = groups(g.id);
  const inGame = new Set(rows.map((r) => r.id));
  const mine = new Map(placed(g.id).filter((r) => r.group_id && inGame.has(r.player_id)).map((r) => [r.player_id, r.group_id]));
  const sum = totals(g.id);
  const size = new Map();
  const on = new Map();
  for (const [p, x] of mine) { size.set(x, (size.get(x) || 0) + 1); if (online.has(p)) on.set(x, (on.get(x) || 0) + 1); }
  const got = new Map();
  const here = new Map(on);   // המחוברים, וגם מי שענה והתנתק
  for (const a of answers) if (mine.has(a.player_id)) got.set(mine.get(a.player_id), (got.get(mine.get(a.player_id)) || 0) + 1);
  for (const a of answers) if (mine.has(a.player_id) && !online.has(a.player_id)) here.set(mine.get(a.player_id), (here.get(mine.get(a.player_id)) || 0) + 1);
  const squads = {
    list: list.map((x, i) => ({
      key: KEY(x.id), id: x.id, i, name: x.name, color: x.color, file: x.file, logo: String(x.position), own: true,
      total: sum.get(x.id) || 0, members: size.get(x.id) || 0, online: on.get(x.id) || 0, answered: got.get(x.id) || 0, present: here.get(x.id) || 0,
    })),
    pick: s.rep_pick, x: 1,
  };
  const per = Math.max(1, ...size.values());
  const head = { no, of, per };
  const now = item ? scoresOf(g.id, item.question_id) : new Map();
  const rowsOf = () => list.map((x) => ({ key: KEY(x.id), before: (sum.get(x.id) || 0) - (now.get(x.id)?.points || 0), after: sum.get(x.id) || 0 }));
  let squad = null;
  if (g.status === 'ended') squad = { view: 'podium' };
  else if (g.status === 'draft' || !ch) {
    // כל מי שרשום לקבוצה, גם מי שעוד לא התקשר – כדי שכל אחד יראה על המסך אם הוא מחובר. שמות בלבד, בלי מספרי טלפון
    squad = { view: 'roster', joining: true, per, waiting: waiting(g.id).filter((p) => p.squad).map((p) => ({ id: p.id, name: p.name, squad: p.squad })) };
  }
  else if (board && VIEW_STAGES.includes(stage)) {
    squad = { ...head, view: 'table', rows: rowsOf(), title: stage === 'idle' ? 'הניקוד עד עכשיו' : `אחרי שאלה ${no}`, sub: 'הנקודות של כל קבוצה = הממוצע של החברים בה' };
  } else if (stage === 'revealed') {
    const by = new Map(answers.map((a) => [a.player_id, a]));
    squad = {
      ...head, view: 'reveal', kind: q.type, late: true,   // הסכומים כבר כוללים את השאלה: המסך מוסיף אותה רק כשהנקודות נחשפות
      q: {
        text: q.text,
        ...(q.type === 'choice' ? { options: q.options.map((o) => ({ text: o.text, percent: o.percent, media: o.media || null })) } : {}),
        ...(q.type === 'poll' ? { options: q.options.map((o) => ({ text: o.text })), percents: poll.percents.map(Math.round), ask: q.ask_option } : {}),
        ...(q.type === 'number' ? { answer: q.answer_value, unit: q.unit } : {}),
        ...(q.type === 'word' ? { word } : {}),
      },
      teams: list.map((x) => {
        const r = now.get(x.id);
        const ids = [...mine].filter(([p, k]) => k === x.id && (by.has(p) || online.has(p))).map(([p]) => p);
        const as = ids.map((p) => by.get(p)).filter(Boolean);
        const t = { key: KEY(x.id), avg: r?.avg || 0, points: r?.points || 0, answered: as.length, members: ids.map((p) => ({ id: p, acc: by.get(p)?.accuracy ?? null })), sub: '' };
        if (q.type === 'choice') {
          t.split = q.options.map((_, i) => as.filter((a) => a.digit === i + 1).length);
          t.sub = `${as.filter((a) => a.correct).length}/${r?.members ?? ids.length} צדקו`;
        } else if (q.type === 'poll' && as.length) t.sub = `ממוצע ${Math.round(as.reduce((a, b) => a + b.value, 0) / as.length)}%`;
        else if (q.type === 'number' && as.length) t.sub = `הכי קרוב: ${as.reduce((b, a) => (a.accuracy > b.accuracy ? a : b)).value.toLocaleString('en-US')}`;
        return t;
      }),
    };
  } else if (stage === 'boom' && g.q_opened_at) {
    const up = rows.filter((r) => r.status === 'active' && mine.has(r.id));
    squad = {
      view: 'pick', mode: s.rep_pick, once: Boolean(s.rep_once), x: 1, skip: s.rep_once ? [...usedReps(g.id, item.question_id)] : [], kind: q.type === 'mines' ? 'mines' : item.question.base === 'word' ? 'word' : 'number', start_at: g.q_opened_at + 300 + CARD_MS, until: g.q_opened_at + PICK_MS,
      teams: up.map((r) => ({ key: KEY(mine.get(r.id)), picked: [r.id], scores: [r.chapter_score] })), finalists: up.map((r) => r.id),
    };
  } else if (stage === 'chapter_end') {
    const last = item && ['boom', 'mines'].includes(q.type);
    squad = {
      view: 'end', no: null, of, rows: rowsOf(), title: null,
      sub: !last ? 'הנקודות של כל קבוצה = הממוצע של החברים בה' : now.size ? 'הבונוס של הבום הלך לקבוצה של מי שניצח בו' : 'אף אחד לא ניצח בבום, ואין בונוס',
      hero: last && winner ? { id: winner, label: q.type === 'mines' ? 'האחרון בשדה המוקשים' : 'ניצח בבום', bonus: now.get(mine.get(winner))?.points || 0 } : null,
    };
  }
  return { squads, squad, of: mine };
}

module.exports = { FINALISTS, PICK_MS, ASK_MS, count, hasRoom, waiting, groupOf, choose, spoken, finalists, placed, drop, undo, zero, scoreQuestion, scoreBoom, representatives, view, KEY };
