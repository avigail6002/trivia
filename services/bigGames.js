// משחקים מורחבים: מאות שחקנים בקבוצות. רק המנהלת יוצרת, בתוך אזור של מוסד, ופותחת כל משחק לעריכה עד תאריך.
// כאן – האזורים של המוסדות, וההכנה של המשחק: הקבוצות והשחקנים שבהן. השאלות – בעורך המשחקים הרגיל
const crypto = require('node:crypto');
const { db } = require('../db');
const game = require('./game');
const roster = require('./roster');
const accounts = require('./accounts');
const { normPhone, autoName } = require('./players');
const COLORS = require('../shared/group-colors.json').map((x) => x.c);

const { GameError, tx } = game;
// max: נמדד גם עם 1,000 שיחות בו-זמנית ב-30 קבוצות (tests/load.js … big); עוצרים הרבה לפני, כדי שיישאר מקום לשאר האתר
const LIMITS = { min: 101, max: 600, groups: 30, members: 20 };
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

// ---------- האזור של המוסד ----------
const mustArea = (id) => {
  const a = db.prepare('SELECT * FROM institutions WHERE id = ?').get(Number(id));
  if (!a) throw notFound('האזור לא נמצא');
  return a;
};
const readTitle = (v, what) => {
  const name = clean(v);
  if (!name) throw new GameError(`חסר שם ל${what}`);
  if (name.length > 80) throw new GameError('השם ארוך מדי');
  return name;
};
const createArea = (name) => Number(db.prepare('INSERT INTO institutions (name) VALUES (?)').run(readTitle(name, 'מוסד')).lastInsertRowid);
const renameArea = (id, name) => { mustArea(id); db.prepare('UPDATE institutions SET name = ? WHERE id = ?').run(readTitle(name, 'מוסד'), Number(id)); };
function removeArea(id) {
  mustArea(id);
  if (db.prepare('SELECT 1 FROM big_games WHERE institution_id = ?').get(Number(id))) throw new GameError('יש באזור משחקים. מוחקים קודם אותם');
  // משחק שנמחק וחוזר מהארכיון צריך את האזור שלו
  if (db.prepare("SELECT 1 FROM archive WHERE kind = 'game' AND json_extract(data, '$.rows.big_games[0].institution_id') = ?").get(Number(id))) {
    throw new GameError('בארכיון יש משחק מהאזור הזה. מוחקים אותו משם לצמיתות, ואז את האזור');
  }
  db.prepare('DELETE FROM institutions WHERE id = ?').run(Number(id));
}
const inArea = (areaId, accountId) => Boolean(db.prepare('SELECT 1 FROM institution_members WHERE institution_id = ? AND account_id = ?').get(Number(areaId), accountId));

// access: closed – המוסד לא רואה את המשחק · open – פתוח לעריכה · expired – התאריך עבר (רואים שהיה, בלי כניסה)
const ACCESS = `CASE WHEN b.open = 0 THEN 'closed' WHEN b.open_until IS NOT NULL AND b.open_until < date(il_now()) THEN 'expired' ELSE 'open' END`;
const gamesOf = (areaId, admin) => db.prepare(`SELECT g.id, g.name, g.status, b.capacity, b.open_until, b.self_run, json_extract(g.settings, '$.logo') AS logo, json_extract(g.settings, '$.logo_view') AS logo_view, ${ACCESS} AS access,
  (SELECT COUNT(*) FROM game_groups WHERE game_id = g.id) AS groups,
  (SELECT COUNT(*) FROM game_questions WHERE game_id = g.id) AS questions
  FROM games g JOIN big_games b ON b.game_id = g.id WHERE b.institution_id = ? ORDER BY g.id DESC`).all(Number(areaId))
  .filter((g) => admin || g.access !== 'closed')
  .map(({ logo_view: v, ...g }) => (admin || g.access === 'open' ? { ...g, logo_view: v && JSON.parse(v), players: playerCount(g.id) } : { id: g.id, name: g.name, access: g.access, open_until: g.open_until, self_run: g.self_run }));

function area(id, admin) {
  const a = mustArea(id);
  return { id: a.id, name: a.name, admin, limits: LIMITS, games: gamesOf(a.id, admin), ...(admin ? { members: membersOf(a.id) } : {}) };
}
const listAreas = () => db.prepare('SELECT id, name FROM institutions ORDER BY id DESC').all().map((a) => {
  const games = gamesOf(a.id, true);
  return { ...a, games: games.length, open: games.filter((g) => g.access === 'open').length, members: membersOf(a.id).map((m) => m.email) };
});
const myAreas = (accountId) => db.prepare('SELECT i.id, i.name FROM institutions i JOIN institution_members m ON m.institution_id = i.id WHERE m.account_id = ? ORDER BY i.id DESC').all(accountId)
  .map((a) => ({ ...a, games: gamesOf(a.id, false).filter((g) => g.access === 'open').length }));

// ---------- יצירת משחק ופתיחה שלו ----------
const readCap = (v) => {
  const cap = Number(v);
  if (!Number.isInteger(cap) || cap < LIMITS.min || cap > LIMITS.max) throw new GameError(`מספר השחקנים צריך להיות בין ${LIMITS.min} ל-${LIMITS.max}`);
  return cap;
};
function create({ institution_id, name, capacity, groups } = {}, account) {
  const a = mustArea(institution_id);
  const title = readTitle(name, 'משחק');
  const cap = readCap(capacity);
  const n = Number(groups);
  if (!Number.isInteger(n) || n < 2 || n > LIMITS.groups) throw new GameError(`מספר הקבוצות צריך להיות בין 2 ל-${LIMITS.groups}`);
  return tx(() => {
    // רקע ניטרלי: אין כאן אש וקרח
    const id = game.saveGame(null, { name: title, settings: { backdrop: 'silk' } }, { ownerId: account.id });
    db.prepare('INSERT INTO big_games (game_id, institution_id, capacity) VALUES (?, ?, ?)').run(id, a.id, cap);
    for (let i = 1; i <= n; i++) insertGroup(id, `קבוצה ${i}`);
    return id;
  });
}

// שם, מספר שחקנים, פתיחה למוסד: { open, open_until: 'YYYY-MM-DD' | '' }, והרשאה להפעיל: { self_run }
function update(id, { name, capacity, open, open_until, self_run } = {}) {
  const g = mustBig(id);
  tx(() => {
    if (name !== undefined) db.prepare('UPDATE games SET name = ? WHERE id = ?').run(readTitle(name, 'משחק'), g.id);
    if (capacity !== undefined) {
      const cap = readCap(capacity);
      if (cap < playerCount(g.id)) throw new GameError(`כבר רשומים ${playerCount(g.id)} שחקנים`);
      db.prepare('UPDATE big_games SET capacity = ? WHERE game_id = ?').run(cap, g.id);
    }
    if (self_run !== undefined) db.prepare('UPDATE big_games SET self_run = ? WHERE game_id = ?').run(self_run ? 1 : 0, g.id);
    if (open !== undefined) {
      const until = String(open_until || '') || null;
      if (until && (!/^\d{4}-\d{2}-\d{2}$/.test(until) || new Date(`${until}T00:00:00Z`).toISOString().slice(0, 10) !== until)) throw new GameError('התאריך לא תקין');
      if (open && until && until < db.prepare('SELECT date(il_now()) AS d').get().d) throw new GameError('התאריך כבר עבר');
      db.prepare('UPDATE big_games SET open = ?, open_until = ? WHERE game_id = ?').run(open ? 1 : 0, until, g.id);
    }
  });
  return g;
}

// כל מה שדף ההכנה צריך
function view(id) {
  const g = mustBig(id);
  const b = db.prepare(`SELECT b.institution_id, i.name AS institution, b.open_until, b.self_run, ${ACCESS} AS access FROM big_games b LEFT JOIN institutions i ON i.id = b.institution_id WHERE b.game_id = ?`).get(g.id);
  const players = db.prepare(`SELECT p.id, p.phone, m.name, m.group_id, EXISTS (SELECT 1 FROM game_players WHERE game_id = $g AND player_id = p.id) AS joined
    FROM players p LEFT JOIN big_players m ON m.game_id = $g AND m.player_id = p.id WHERE p.id IN (${IN_GAME})`).all({ g: g.id })
    .map((p) => ({ id: p.id, name: p.name || autoName(p.phone), phone: String(p.phone).split('#')[0], group_id: p.group_id ?? null, joined: Boolean(p.joined) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'he', { numeric: true }));
  return {
    id: g.id, name: g.name, status: g.status, capacity: g.capacity, limits: LIMITS, ...b,
    questions: db.prepare('SELECT COUNT(*) AS n FROM game_questions WHERE game_id = ?').get(g.id).n,
    unfinished: game.unfinished(g.id).length,
    groups: groupsOf(g.id), players,
  };
}

// ---------- הדמיה: המשחק כמו שהוא עכשיו, למסך ההדמיה (client/src/screen/demoBigGame.jsx) ----------
function simulation(id) {
  const g = mustBig(id);
  const v = view(id);
  const d = game.gameDetail(id);
  const flow = game.flowOf(id, v.players.length || g.capacity);
  return {
    id: g.id, name: g.name, capacity: g.capacity, max: LIMITS.max, free: v.players.filter((p) => !p.group_id).map((p) => p.name), backdrop: d.settings.backdrop || '', exact_bonus: d.settings.exact_bonus, boom_bonus: d.settings.boom_bonus, boom_guess_sec: d.settings.boom_guess_sec, rep_pick: d.settings.rep_pick, rep_once: d.settings.rep_once, logo: d.settings.logo || null, logo_view: d.settings.logo_view || null,
    groups: v.groups.map((x) => ({ key: `g${x.id}`, name: x.name, color: x.color, file: x.file, logo: String(x.position), players: v.players.filter((p) => p.group_id === x.id).map((p) => p.name) })),
    chapters: d.chapters.map((c) => ({ number: c.number, title: c.title })),
    items: d.items.map((it, i) => ({ chapter: it.chapter, type: it.type, mode: it.mode, question: it.question, flow: flow[i] })),
  };
}

// ---------- רקעים שהועלו למסך ----------
// לכל המוסדות (institution_id ריק) או למוסד אחד. מוסד רואה רק את שלו ואת המשותפים
const MAX_BACKDROPS = 30;
const areaOf = (gameId) => db.prepare('SELECT institution_id AS id FROM big_games WHERE game_id = ?').get(Number(gameId))?.id ?? null;
const sharedBackdrops = () => db.prepare('SELECT id, file FROM big_backdrops WHERE institution_id IS NULL ORDER BY id').all();
const backdropsOf = (gameId) => {
  const a = areaOf(gameId);
  return { shared: sharedBackdrops(), own: a ? db.prepare('SELECT id, file FROM big_backdrops WHERE institution_id = ? ORDER BY id').all(a) : [] };
};
function addBackdrop(areaId, file) {
  const have = db.prepare('SELECT id, file FROM big_backdrops WHERE institution_id IS ?').all(areaId);
  if (have.some((b) => b.file === file)) return;
  if (have.length >= MAX_BACKDROPS) throw new GameError(`אפשר לשמור עד ${MAX_BACKDROPS} רקעים. הסירו אחד שלא צריך`);
  db.prepare('INSERT INTO big_backdrops (institution_id, file) VALUES (?, ?)').run(areaId, file);
}
// הקובץ עצמו נשאר: משחק שכבר בחר ברקע ממשיך להציג אותו
function removeBackdrop(areaId, id) {
  if (!db.prepare('DELETE FROM big_backdrops WHERE id = ? AND institution_id IS ?').run(Number(id), areaId).changes) throw notFound('הרקע לא נמצא');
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

// live – מי שמפעיל (המנהלת, או מוסד עם הרשאת הפעלה) יכול להעביר גם באמצע המשחק. הנקודות שכבר ניתנו לקבוצות לא משתנות
function move(gameId, playerIds, groupId, { live = false } = {}) {
  const g = mustBig(gameId);
  if (!live || g.status === 'ended') mustDraft(g);
  const to = groupId == null ? null : mustGroup(gameId, groupId).id;
  const ids = idsIn(gameId, playerIds);
  if (!ids.length) throw new GameError('לא נבחרו שחקנים');
  tx(() => ids.forEach((p) => place(gameId, p, to)));
  game.changed(g.id);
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

// ---------- מי יכול להיכנס לאזור ----------
const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const fresh = (at) => Date.now() - at < LINK_DAYS * 86400e3;
const membersOf = (id) => db.prepare(`SELECT m.id, m.email, m.sent_at, m.joined_at, a.name FROM institution_members m
  LEFT JOIN accounts a ON a.id = m.account_id WHERE m.institution_id = ? ORDER BY m.id`).all(id)
  .map((m) => ({ id: m.id, email: m.email, name: m.name || '', joined: Boolean(m.joined_at), expired: !m.joined_at && !fresh(m.sent_at) }));

// emails → [{ email, token }] לשליחה. כתובת שכבר ברשימה ועוד לא נכנסה – קישור חדש
function invite(id, emails) {
  const a = mustArea(id);
  const list = [...new Set((Array.isArray(emails) ? emails : []).flatMap((x) => String(x).split(/[\s,;]+/)).map(accounts.normEmail).filter(Boolean))];
  if (!list.length) throw new GameError('כתבו כתובת מייל');
  const bad = list.filter((x) => !EMAIL_RE.test(x) || x.length > 200);
  if (bad.length) throw new GameError(`הכתובת לא תקינה: ${bad.join(', ')}`);
  return tx(() => {
    const have = new Map(db.prepare('SELECT * FROM institution_members WHERE institution_id = ?').all(a.id).map((e) => [e.email, e]));
    if (new Set([...have.keys(), ...list]).size > LIMITS.members) throw new GameError(`אפשר לתת כניסה לעד ${LIMITS.members} כתובות`);
    const out = [];
    for (const email of list) {
      if (accounts.byLoginEmail(email)?.role === 'admin') throw new GameError('הכתובת הזו כבר של חשבון הניהול');
      if (have.get(email)?.account_id) continue;
      const token = crypto.randomBytes(24).toString('hex');
      db.prepare(`INSERT INTO institution_members (institution_id, email, token_hash, sent_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (institution_id, email) DO UPDATE SET token_hash = excluded.token_hash, sent_at = excluded.sent_at`).run(a.id, email, hash(token), Date.now());
      out.push({ email, token });
    }
    return out;
  });
}
const uninvite = (areaId, id) => {
  const e = db.prepare('SELECT * FROM institution_members WHERE id = ? AND institution_id = ?').get(Number(id), Number(areaId));
  if (e) db.prepare('DELETE FROM institution_members WHERE id = ?').run(e.id);
  return e;
};

// כניסה מהקישור: רק בחשבון של אותה כתובת מייל. מכאן ההרשאה של החשבון
function accept(token, account) {
  const e = db.prepare('SELECT * FROM institution_members WHERE token_hash = ?').get(hash(token || ''));
  if (e && account.role === 'admin') return e.institution_id;
  if (!e || (e.account_id ? e.account_id !== account.id : !fresh(e.sent_at))) throw notFound('הקישור כבר לא פעיל. בקשו ממי ששלח אותו לשלוח הזמנה חדשה');
  if (e.account_id) return e.institution_id;
  if (accounts.normEmail(account.email) !== e.email) {
    throw Object.assign(new GameError('ההזמנה נשלחה לכתובת מייל אחרת. היכנסו עם הכתובת שאליה הגיע המייל'), { status: 403 });
  }
  db.prepare('UPDATE institution_members SET account_id = ?, joined_at = il_now() WHERE id = ?').run(account.id, e.id);
  return e.institution_id;
}

module.exports = {
  isBig, create, update, view, simulation, addGroup, updateGroup, removeGroup, mustGroup, move, split, preview, addPlayers,
  renamePlayer, removePlayers, sheetData, LIMITS,
  areaOf, sharedBackdrops, backdropsOf, addBackdrop, removeBackdrop,
  createArea, renameArea, removeArea, inArea, area, listAreas, myAreas, invite, uninvite, accept,
};
