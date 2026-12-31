// משחקים מורחבים: מאות שחקנים בקבוצות. רק המנהלת יוצרת (routes/bigGames.js), ואפשר לתת הרשאת עריכה לכתובות מייל.
// כאן – ההכנה: הקבוצות, השחקנים שבהן ומי יכול לערוך. השאלות – בעורך המשחקים הרגיל
const crypto = require('node:crypto');
const { db } = require('../db');
const game = require('./game');
const roster = require('./roster');
const accounts = require('./accounts');
const { normPhone, autoName } = require('./players');
const COLORS = require('../shared/group-colors.json').map((x) => x.c);

const { GameError, tx } = game;
const LIMITS = { min: 101, max: 1000, groups: 12, editors: 20 };
const LINK_DAYS = 30;                                    // תוקף של הזמנה שעוד לא נכנסו ממנה
const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const clean = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
const notFound = (m) => Object.assign(new GameError(m), { status: 404 });

const isBig = (id) => Boolean(db.prepare('SELECT 1 FROM big_games WHERE game_id = ?').get(Number(id)));
const mustBig = (id) => {
  const g = db.prepare('SELECT g.*, b.capacity FROM games g JOIN big_games b ON b.game_id = g.id WHERE g.id = ?').get(Number(id));
  if (!g) throw notFound('המשחק לא נמצא');
  return g;
};
const mustDraft = (g) => { if (g.status !== 'draft') throw new GameError('המשחק כבר התחיל, ולכן אי אפשר לשנות אותו'); };

// הרשומים למשחק: נרשמו מראש או כבר התקשרו
const IN_GAME = 'SELECT player_id FROM game_invites WHERE game_id = $g UNION SELECT player_id FROM game_players WHERE game_id = $g';
const playerCount = (id) => db.prepare(`SELECT COUNT(*) AS n FROM (${IN_GAME})`).get({ g: id }).n;
const groupsOf = (id) => db.prepare(`SELECT id, position, name, color, file,
  (SELECT COUNT(*) FROM big_players m WHERE m.group_id = game_groups.id AND m.player_id IN (${IN_GAME})) AS count
  FROM game_groups WHERE game_id = $g ORDER BY position, id`).all({ g: id });

// ---------- יצירה ורשימה ----------
function create({ name, capacity, groups } = {}, account) {
  const cap = Number(capacity);
  const n = Number(groups);
  if (!clean(name)) throw new GameError('חסר שם למשחק');
  if (!Number.isInteger(cap) || cap < LIMITS.min || cap > LIMITS.max) throw new GameError(`מספר השחקנים צריך להיות בין ${LIMITS.min} ל-${LIMITS.max}`);
  if (!Number.isInteger(n) || n < 2 || n > LIMITS.groups) throw new GameError(`מספר הקבוצות צריך להיות בין 2 ל-${LIMITS.groups}`);
  // רקע ניטרלי ובלי הדחות: אין כאן אש וקרח
  const id = game.saveGame(null, { name: clean(name), settings: { backdrop: 'silk' } }, { ownerId: account.id });
  tx(() => {
    db.prepare('INSERT INTO big_games (game_id, capacity) VALUES (?, ?)').run(id, cap);
    for (let i = 1; i <= n; i++) insertGroup(id, `קבוצה ${i}`);
  });
  return id;
}

const SUMMARY = `SELECT g.id, g.name, g.status, g.created_at, b.capacity,
  (SELECT COUNT(*) FROM game_groups WHERE game_id = g.id) AS groups,
  (SELECT COUNT(*) FROM game_questions WHERE game_id = g.id) AS questions
  FROM games g JOIN big_games b ON b.game_id = g.id`;
const summary = (rows) => rows.map((g) => ({ ...g, players: playerCount(g.id) }));
const listAll = () => summary(db.prepare(`${SUMMARY} ORDER BY g.id DESC`).all())
  .map((g) => ({ ...g, editors: db.prepare('SELECT email, (account_id IS NOT NULL) AS joined FROM game_editors WHERE game_id = ? ORDER BY id').all(g.id).map((e) => ({ email: e.email, joined: Boolean(e.joined) })) }));
const listShared = (accountId) => summary(db.prepare(`${SUMMARY} JOIN game_editors e ON e.game_id = g.id WHERE e.account_id = ? ORDER BY g.id DESC`).all(accountId));

// שינוי שם המשחק ומספר השחקנים – המנהלת
function update(id, { name, capacity } = {}) {
  const g = mustBig(id);
  if (name !== undefined) {
    if (!clean(name)) throw new GameError('חסר שם למשחק');
    db.prepare('UPDATE games SET name = ? WHERE id = ?').run(clean(name), id);
  }
  if (capacity !== undefined) {
    const cap = Number(capacity);
    if (!Number.isInteger(cap) || cap < LIMITS.min || cap > LIMITS.max) throw new GameError(`מספר השחקנים צריך להיות בין ${LIMITS.min} ל-${LIMITS.max}`);
    if (cap < playerCount(id)) throw new GameError(`כבר רשומים ${playerCount(id)} שחקנים`);
    db.prepare('UPDATE big_games SET capacity = ? WHERE game_id = ?').run(cap, g.id);
  }
}

// כל מה שדף ההכנה צריך. admin – גם מי יכול לערוך
function view(id, { admin = false } = {}) {
  const g = mustBig(id);
  const players = db.prepare(`SELECT p.id, p.phone, m.name, m.group_id, EXISTS (SELECT 1 FROM game_players WHERE game_id = $g AND player_id = p.id) AS joined
    FROM players p LEFT JOIN big_players m ON m.game_id = $g AND m.player_id = p.id WHERE p.id IN (${IN_GAME})`).all({ g: g.id })
    .map((p) => ({ id: p.id, name: p.name || autoName(p.phone), phone: String(p.phone).split('#')[0], group_id: p.group_id ?? null, joined: Boolean(p.joined) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'he', { numeric: true }));
  return {
    id: g.id, name: g.name, status: g.status, capacity: g.capacity, limits: LIMITS, can_share: admin,
    questions: db.prepare('SELECT COUNT(*) AS n FROM game_questions WHERE game_id = ?').get(g.id).n,
    groups: groupsOf(g.id), players, ...(admin ? { editors: editorsOf(g.id) } : {}),
  };
}

// ---------- קבוצות ----------
const mustGroup = (gameId, groupId) => {
  const x = db.prepare('SELECT * FROM game_groups WHERE id = ? AND game_id = ?').get(Number(groupId), Number(gameId));
  if (!x) throw notFound('הקבוצה לא נמצאה');
  return x;
};
// שם להשוואה: בלי "קבוצת", סימנים ורווחים
const nameKey = (v) => clean(v).replace(/^(קבוצה|קבוצת|קב'|צוות)\s+/, '').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
function readName(gameId, name, except = 0) {
  const v = clean(name);
  if (!v) throw new GameError('חסר שם לקבוצה');
  if (v.length > 24) throw new GameError('שם הקבוצה ארוך מדי (עד 24 תווים)');
  if (groupsOf(gameId).some((x) => x.id !== except && nameKey(x.name) === nameKey(v))) throw new GameError(`כבר יש קבוצה בשם "${v}"`);
  return v;
}
const readColor = (c) => { if (!/^#[0-9a-f]{6}$/i.test(String(c))) throw new GameError('הצבע לא תקין'); return String(c).toUpperCase(); };

function insertGroup(gameId, name, color = null) {
  const have = groupsOf(gameId);
  if (have.length >= LIMITS.groups) throw new GameError(`אפשר עד ${LIMITS.groups} קבוצות`);
  const used = new Set(have.map((x) => x.color.toUpperCase()));
  const c = color ? readColor(color) : COLORS.find((x) => !used.has(x.toUpperCase())) || COLORS[have.length % COLORS.length];
  return Number(db.prepare('INSERT INTO game_groups (game_id, position, name, color) VALUES (?, ?, ?, ?)')
    .run(gameId, have.length + 1, readName(gameId, name), c).lastInsertRowid);
}
function addGroup(gameId, { name, color } = {}) {
  mustDraft(mustBig(gameId));
  let n = groupsOf(gameId).length + 1;
  const taken = new Set(groupsOf(gameId).map((x) => nameKey(x.name)));
  while (taken.has(String(n))) n += 1;
  return insertGroup(gameId, clean(name) || `קבוצה ${n}`, color);
}
function updateGroup(gameId, groupId, { name, color, file } = {}) {
  mustDraft(mustBig(gameId));
  const x = mustGroup(gameId, groupId);
  db.prepare('UPDATE game_groups SET name = ?, color = ?, file = ? WHERE id = ?').run(
    name === undefined ? x.name : readName(gameId, name, x.id), color === undefined ? x.color : readColor(color), file === undefined ? x.file : file || null, x.id);
}
// השחקנים של קבוצה שנמחקה נשארים במשחק, בלי קבוצה
function removeGroup(gameId, groupId) {
  mustDraft(mustBig(gameId));
  const x = mustGroup(gameId, groupId);
  if (groupsOf(gameId).length <= 2) throw new GameError('צריך לפחות שתי קבוצות');
  tx(() => {
    db.prepare('UPDATE big_players SET group_id = NULL WHERE group_id = ?').run(x.id);
    db.prepare('DELETE FROM game_groups WHERE id = ?').run(x.id);
    groupsOf(gameId).forEach((r, i) => db.prepare('UPDATE game_groups SET position = ? WHERE id = ?').run(i + 1, r.id));
  });
}

// ---------- שחקנים ----------
// col: name / group_id
const put = (gameId, playerId, col, v) => db.prepare(`INSERT INTO big_players (game_id, player_id, ${col}) VALUES (?, ?, ?)
  ON CONFLICT (game_id, player_id) DO UPDATE SET ${col} = excluded.${col}`).run(Number(gameId), playerId, v);
const place = (gameId, playerId, groupId) => put(gameId, playerId, 'group_id', groupId);
const idsIn = (gameId, ids) => {
  const have = new Set(db.prepare(IN_GAME).all({ g: Number(gameId) }).map((r) => r.player_id));
  return [...new Set((Array.isArray(ids) ? ids : []).map(Number))].filter((x) => have.has(x));
};

function move(gameId, playerIds, groupId) {
  mustDraft(mustBig(gameId));
  const to = groupId == null ? null : mustGroup(gameId, groupId).id;
  const ids = idsIn(gameId, playerIds);
  if (!ids.length) throw new GameError('לא נבחרו שחקנים');
  tx(() => ids.forEach((p) => place(gameId, p, to)));
  return { moved: ids.length };
}

// מי שעוד בלי קבוצה: תמיד לקבוצה הקטנה ביותר
function split(gameId) {
  mustDraft(mustBig(gameId));
  const size = new Map(groupsOf(gameId).map((x) => [x.id, x.count]));
  const free = db.prepare(`SELECT player_id FROM (${IN_GAME}) WHERE player_id NOT IN (SELECT player_id FROM big_players WHERE game_id = $g AND group_id IS NOT NULL)`).all({ g: Number(gameId) }).map((r) => r.player_id);
  tx(() => free.forEach((p) => {
    const [to] = [...size].reduce((a, b) => (b[1] < a[1] ? b : a));
    place(gameId, p, to);
    size.set(to, size.get(to) + 1);
  }));
  return { placed: free.length };
}

// לאיזו קבוצה שייך הכתוב באקסל: השם (עם או בלי "קבוצה"), ואם אין שם כזה – מספר הקבוצה
function findGroup(groups, text) {
  const k = nameKey(text);
  if (!k) return null;
  return groups.find((x) => nameKey(x.name) === k) || (/^\d{1,2}$/.test(k) && groups.find((x) => x.position === Number(k))) || null;
}
// השורות מהקובץ, עם הקבוצה של כל אחת: group_id, או new_group – שם של קבוצה שתיווצר. לא שומר דבר
function preview(gameId, rows) {
  const groups = groupsOf(gameId);
  const room = LIMITS.groups - groups.length;
  const fresh = new Map();
  const out = rows.map((r) => {
    const row = { line: r.line, name: r.name, phone: r.phone, error: r.error || '', note: '' };
    const text = clean(r.group);
    const known = findGroup(groups, text);
    if (known) return { ...row, group_id: known.id };
    if (!nameKey(text)) return row;
    if (text.length > 24) return { ...row, note: 'שם הקבוצה ארוך מדי, ולכן נשאר בלי קבוצה' };
    const k = nameKey(text);
    if (!fresh.has(k) && fresh.size >= room) return { ...row, note: `אין מקום לעוד קבוצות (עד ${LIMITS.groups}), ולכן נשאר בלי קבוצה` };
    if (!fresh.has(k)) fresh.set(k, text);
    return { ...row, new_group: fresh.get(k) };
  });
  return { rows: out, new_groups: [...fresh.values()] };
}

// הוספה ועדכון: rows – [{ name, phone, group_id?, new_group? }]. מי שכבר במשחק – השם מתעדכן, והקבוצה רק אם נכתבה
function addPlayers(gameId, rows) {
  const g = mustBig(gameId);
  mustDraft(g);
  const list = (Array.isArray(rows) ? rows : []).slice(0, LIMITS.max + 1);
  if (!list.length) throw new GameError('לא נוספו שחקנים');
  const have = new Set(db.prepare(`SELECT phone FROM players WHERE id IN (${IN_GAME})`).all({ g: g.id }).map((r) => r.phone));
  const total = new Set([...have, ...list.map((r) => normPhone(r?.phone))]).size;
  if (total > g.capacity) throw new GameError(`המשחק מיועד לעד ${g.capacity} שחקנים, ועם הרשימה הזו יהיו בו ${total}`);
  let made = 0;
  const r = tx(() => {
    const byName = new Map();
    for (const x of list) {
      const n = clean(x?.new_group);
      if (!n || byName.has(nameKey(n))) continue;
      const known = findGroup(groupsOf(g.id), n);
      byName.set(nameKey(n), known ? known.id : (made += 1, insertGroup(g.id, n)));
    }
    const valid = new Set(groupsOf(g.id).map((x) => x.id));
    const res = roster.addToGame(g, { rows: list.map((x) => ({ name: x?.name, phone: x?.phone, to: x?.new_group ? byName.get(nameKey(x.new_group)) : Number(x?.group_id) || null })), max: LIMITS.max }, null);
    for (const { id, row } of res.ids) {
      put(g.id, id, 'name', clean(row.name));
      if (row.to && valid.has(row.to)) place(g.id, id, row.to);
    }
    return res;
  });
  return { added: r.added, updated: r.already, groups: made, errors: r.errors };
}

function renamePlayer(gameId, playerId, name) {
  const g = mustBig(gameId);
  const [id] = idsIn(gameId, [playerId]);
  if (!id) throw notFound('השחקן לא נמצא');
  const v = clean(name);
  if (!v) throw new GameError('חסר שם');
  if (v.length > 40) throw new GameError('השם ארוך מדי');
  put(g.id, id, 'name', v);
}

function removePlayers(gameId, ids) {
  const g = mustBig(gameId);
  mustDraft(g);
  return tx(() => {
    const r = roster.removeFromGame(g, idsIn(gameId, ids));
    db.prepare(`DELETE FROM big_players WHERE game_id = $g AND player_id NOT IN (${IN_GAME})`).run({ g: g.id });
    return r;
  });
}

// לקובץ האקסל: הקבוצות, והשחקנים הרשומים
function sheetData(gameId) {
  const v = view(gameId);
  const names = new Map(v.groups.map((x) => [x.id, x.name]));
  return { groups: v.groups.map((x) => x.name), players: v.players.map((p) => ({ ...p, group: names.get(p.group_id) || '' })) };
}

// ---------- הרשאת עריכה ----------
const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const fresh = (at) => Date.now() - at < LINK_DAYS * 86400e3;
const editorsOf = (id) => db.prepare(`SELECT e.id, e.email, e.sent_at, e.joined_at, a.name FROM game_editors e
  LEFT JOIN accounts a ON a.id = e.account_id WHERE e.game_id = ? ORDER BY e.id`).all(id)
  .map((e) => ({ id: e.id, email: e.email, name: e.name || '', joined: Boolean(e.joined_at), expired: !e.joined_at && !fresh(e.sent_at) }));

// emails → [{ email, token }] לשליחה. כתובת שכבר ברשימה ועוד לא נכנסה – קישור חדש
function invite(id, emails) {
  const g = mustBig(id);
  const list = [...new Set((Array.isArray(emails) ? emails : []).flatMap((x) => String(x).split(/[\s,;]+/)).map(accounts.normEmail).filter(Boolean))];
  if (!list.length) throw new GameError('כתבו כתובת מייל');
  const bad = list.filter((x) => !EMAIL_RE.test(x) || x.length > 200);
  if (bad.length) throw new GameError(`הכתובת לא תקינה: ${bad.join(', ')}`);
  return tx(() => {
    const have = new Map(db.prepare('SELECT * FROM game_editors WHERE game_id = ?').all(g.id).map((e) => [e.email, e]));
    if (new Set([...have.keys(), ...list]).size > LIMITS.editors) throw new GameError(`אפשר לשתף עם עד ${LIMITS.editors} כתובות`);
    const out = [];
    for (const email of list) {
      if (accounts.byLoginEmail(email)?.role === 'admin') throw new GameError('הכתובת הזו כבר של חשבון הניהול');
      if (have.get(email)?.account_id) continue;
      const token = crypto.randomBytes(24).toString('hex');
      db.prepare(`INSERT INTO game_editors (game_id, email, token_hash, sent_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (game_id, email) DO UPDATE SET token_hash = excluded.token_hash, sent_at = excluded.sent_at`).run(g.id, email, hash(token), Date.now());
      out.push({ email, token });
    }
    return out;
  });
}
const uninvite = (gameId, id) => {
  const e = db.prepare('SELECT * FROM game_editors WHERE id = ? AND game_id = ?').get(Number(id), Number(gameId));
  if (e) db.prepare('DELETE FROM game_editors WHERE id = ?').run(e.id);
  return e;
};

// כניסה מהקישור: רק בחשבון של אותה כתובת מייל. מכאן ההרשאה של החשבון
function accept(token, account) {
  const e = db.prepare('SELECT * FROM game_editors WHERE token_hash = ?').get(hash(token || ''));
  if (e && account.role === 'admin') return e.game_id;
  if (!e || (e.account_id ? e.account_id !== account.id : !fresh(e.sent_at))) throw notFound('הקישור כבר לא פעיל. בקשו ממי ששלח אותו לשלוח הזמנה חדשה');
  if (e.account_id) return e.game_id;
  if (accounts.normEmail(account.email) !== e.email) {
    throw Object.assign(new GameError('ההזמנה נשלחה לכתובת מייל אחרת. היכנסו עם הכתובת שאליה הגיע המייל'), { status: 403 });
  }
  db.prepare('UPDATE game_editors SET account_id = ?, joined_at = il_now() WHERE id = ?').run(account.id, e.id);
  return e.game_id;
}

module.exports = {
  isBig, create, update, view, listAll, listShared, addGroup, updateGroup, removeGroup, mustGroup, move, split, preview, addPlayers,
  renamePlayer, removePlayers, sheetData, invite, uninvite, accept, LIMITS,
};
