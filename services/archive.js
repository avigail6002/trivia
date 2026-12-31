// ארכיון – אין מחיקה שמאבדת נתונים.
// כל מה שנמחק באתר (לקוח, משחק, שאלה, פנייה, שחקן, קופון, חבילה, רשימת רעיונות ופריט בה) נשמר כאן כעותק מלא:
// השורה עצמה וכל מה שנמחק איתה במסד (ON DELETE CASCADE – הפרקים, ההשתתפות והתשובות של משחק, ההודעות והקבצים של פנייה...).
// מחיקה של לקוח מעבירה לכאן גם את המשחקים, השאלות והפניות שלו (כל אחד ברשומה משלו, batch_id = הרשומה של הלקוח).
// המיילים שנשלחו נשארים ביומן המיילים ומסומנים שם כארכיון (mail_log.archived_at), והתשלומים נשארים בטבלת הרכישות (במכירות).
//
// מכאן המנהלת יכולה לשחזר (אותם מזהים – כל הקישורים חוזרים) או למחוק לצמיתות, בבחירה מרובה (routes/admin.js, דף "ארכיון").
// קבצים (תמונות שחקנים, קבצים מצורפים לפניות, אסמכתאות) נמחקים מהדיסק רק במחיקה לצמיתות.
const multi = require('./multi');
const fs = require('node:fs');
const path = require('node:path');
const { db, AVATAR_DIR, TICKET_DIR, RECEIPT_DIR, migrateModes } = require('../db');

class ArchiveError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// סוג ברשומה → הטבלה
const KINDS = {
  account: 'accounts', game: 'games', question: 'questions', ticket: 'tickets', player: 'players',
  coupon: 'coupons', product: 'products', idea_pack: 'idea_packs', idea_question: 'idea_questions',
  game_run: 'game_runs',   // ריצה קודמת של משחק (התוצאות שנשמרו באיפוס – services/gameRuns.js)
};
const REASONS = ['admin', 'customer', 'account'];
const DIRS = { avatars: AVATAR_DIR, tickets: TICKET_DIR, receipts: RECEIPT_DIR };
// בשחזור הלקוח: קודם השאלות (המשחקים מפנים אליהן), אחר כך המשחקים, ואז השאר
const RESTORE_ORDER = ['question', 'game', 'game_run', 'ticket', 'player', 'coupon', 'product', 'idea_pack', 'idea_question'];

// טרנזקציה שאפשר לקרוא לה גם מתוך טרנזקציה אחרת (game.tx וכו')
function tx(fn) {
  if (db.isTransaction) return fn();
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// ---------- המפתחות הזרים במסד: מי נמחק עם מי ----------
let graph = null;
function fk() {
  if (graph) return graph;
  const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).all().map((r) => r.name);
  const children = new Map();   // טבלת אב → [{table, col, parent, pcol, action}]
  const parents = new Map();    // טבלת בן → אותו דבר
  const cols = new Map();
  const pk = new Map();
  for (const t of tables) {
    const info = db.prepare(`PRAGMA table_info(${t})`).all();
    cols.set(t, info.map((c) => c.name));
    pk.set(t, info.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name));
    for (const f of db.prepare(`PRAGMA foreign_key_list(${t})`).all()) {
      const e = { table: t, col: f.from, parent: f.table, pcol: f.to || 'id', action: String(f.on_delete || '').toUpperCase() };
      if (!children.has(f.table)) children.set(f.table, []);
      children.get(f.table).push(e);
      if (!parents.has(t)) parents.set(t, []);
      parents.get(t).push(e);
    }
  }
  graph = { tables, children, parents, cols, pk };
  return graph;
}

const CHUNK = 400;
function selectIn(table, col, vals) {
  const out = [];
  for (let i = 0; i < vals.length; i += CHUNK) {
    const part = vals.slice(i, i + CHUNK);
    out.push(...db.prepare(`SELECT * FROM ${table} WHERE ${col} IN (${part.map(() => '?').join(',')})`).all(...part));
  }
  return out;
}

// עמודות שחוזרות יחד עם קישור שהתאפס (ON DELETE SET NULL): המנצח בפרק וגם הבונוס שלו
const ALSO = { chapters: ['winner_bonus'] };

// כל מה שיימחק עם השורות האלה: השורות, הצאצאים שלהן (CASCADE, ברקורסיה), וקישורים שיתאפסו (SET NULL)
function capture(table, ids) {
  const g = fk();
  const snap = { rows: {}, nulls: [] };
  const seen = new Set();
  const keyOf = (t, r) => {
    const k = g.pk.get(t) || [];
    return t + ':' + JSON.stringify(k.length ? k.map((c) => r[c]) : r);
  };
  const add = (t, rows) => {
    const fresh = rows.filter((r) => {
      const k = keyOf(t, r);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    if (fresh.length) (snap.rows[t] ||= []).push(...fresh);
    return fresh;
  };
  const walk = (t, rows) => {
    for (const e of g.children.get(t) || []) {
      const vals = [...new Set(rows.map((r) => r[e.pcol]).filter((v) => v != null))];
      if (!vals.length) continue;
      const kids = selectIn(e.table, e.col, vals);
      if (!kids.length) continue;
      if (e.action === 'CASCADE') {
        const fresh = add(e.table, kids);
        if (fresh.length) walk(e.table, fresh);
      } else if (e.action === 'SET NULL') {
        for (const k of kids) {
          if (k.id == null) continue;
          const also = Object.fromEntries((ALSO[e.table] || []).map((c) => [c, k[c]]));
          snap.nulls.push({ table: e.table, id: k.id, col: e.col, value: k[e.col], also });
        }
      }
    }
  };
  walk(table, add(table, selectIn(table, 'id', ids.map(Number))));
  return snap;
}

const exists = (table, col, val) => Boolean(db.prepare(`SELECT 1 FROM ${table} WHERE ${col} = ? LIMIT 1`).get(val));

// סדר הכנסה בשחזור: טבלת אב לפני טבלת בן
function insertOrder(tables) {
  const g = fk();
  const left = new Set(tables);
  const out = [];
  while (left.size) {
    const ready = [...left].filter((t) => !(g.parents.get(t) || []).some((e) => e.parent !== t && left.has(e.parent)));
    const take = ready.length ? ready : [...left];   // מעגל (לא קיים במסד) – פשוט ממשיכים
    for (const t of take) { left.delete(t); out.push(t); }
  }
  return out;
}

// שחקן שחוזר למשחק שעוד לא הסתיים ובינתיים התמלא: לא מצטרף אליו מעבר למגבלה, וגם התשובות שלו שם לא חוזרות
function fullGames(snap) {
  const game = require('./game');
  return new Set((snap.rows.game_players || []).map((r) => r.game_id).filter((id) => {
    const g = game.getGame(id);
    return g && g.status !== 'ended' && game.countPlayers(id) >= game.limitOf(g);
  }));
}
// החזרת השורות למסד, עם המזהים המקוריים. שורה שהאב שלה כבר לא קיים (שאלה / שחקן שנמחקו בינתיים) – מדלגים עליה וסופרים.
// עמודות שנוספו למסד אחרי המחיקה מקבלות את ברירת המחדל; עמודות שהוסרו – לא חוזרות
function insertRows(snap, full = new Set()) {
  const inFull = (t, r) => full.has(t === 'chapter_players'
    ? db.prepare('SELECT game_id FROM chapters WHERE id = ?').get(r.chapter_id)?.game_id : t === 'games' ? null : r.game_id);
  const g = fk();
  const skipped = {};
  for (const t of insertOrder(Object.keys(snap.rows || {}))) {
    const cols = g.cols.get(t);
    if (!cols) { skipped[t] = (skipped[t] || 0) + snap.rows[t].length; continue; }
    for (const r of snap.rows[t]) {
      const missing = (g.parents.get(t) || []).some((e) => r[e.col] != null && !exists(e.parent, e.pcol, r[e.col]));
      if (missing || (full.size && t !== 'game_invites' && inFull(t, r))) { skipped[t] = (skipped[t] || 0) + 1; continue; }
      const keys = cols.filter((c) => c in r);
      db.prepare(`INSERT OR IGNORE INTO ${t} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...keys.map((c) => r[c]));
    }
  }
  for (const n of snap.nulls || []) {
    const e = (g.parents.get(n.table) || []).find((x) => x.col === n.col);
    if (!e || !exists(e.parent, e.pcol, n.value)) continue;
    const also = Object.keys(n.also || {}).filter((c) => (g.cols.get(n.table) || []).includes(c));
    db.prepare(`UPDATE ${n.table} SET ${[n.col, ...also].map((c) => `${c} = ?`).join(', ')} WHERE id = ? AND ${n.col} IS NULL`)
      .run(n.value, ...also.map((c) => n.also[c]), n.id);
  }
  return skipped;
}

// ---------- הכנסה לארכיון ----------
const QTYPES = { choice: 'אמריקאית', number: 'שאלת מספר', word: 'שאלת מילה', poll: 'סקר', boom: 'בום', mines: 'שדה מוקשים' };
const accountOf = (id) => (id ? db.prepare('SELECT id, name, email FROM accounts WHERE id = ?').get(Number(id)) : null);

// מה מוצג ברשימה: כותרת, פרט משני, הלקוח, מונים, קבצים בדיסק
// 'YYYY-MM-DD HH:MM:SS' → 'שוחקה DD/MM/YYYY HH:MM'
const whenText = (v) => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})/); return m ? `שוחקה ${m[3]}/${m[2]}/${m[1]} ${m[4]}` : ''; };
function describe(kind, row, snap, owner) {
  const n = (t) => (snap.rows[t] || []).length;
  const d = { title: '', info: '', account: null, counts: {}, files: [] };
  if (kind === 'account') {
    Object.assign(d, { title: row.name || row.email, info: row.email, account: row });
  } else if (kind === 'game') {
    Object.assign(d, { title: row.name, info: `קוד ${row.join_code}`, account: accountOf(row.owner_id) });
    d.counts = { questions: n('game_questions'), players: n('game_players'), answers: n('answers'), runs: n('game_runs'), status: row.status };
  } else if (kind === 'game_run') {
    const g = db.prepare('SELECT name FROM games WHERE id = ?').get(row.game_id);
    const rep = parse(row.report, {});
    Object.assign(d, { title: `${(g && g.name) || (rep.game && rep.game.name) || 'משחק'} · ריצה ${row.run_no}`, info: whenText(row.started_at || row.saved_at), account: accountOf(row.account_id) });
    d.counts = { players: row.players, answers: row.answers, chapters: row.chapters };
  } else if (kind === 'question') {
    Object.assign(d, { title: row.text, info: QTYPES[row.type] || row.type, account: accountOf(row.owner_id) });
    d.counts = { games: n('game_questions'), answers: n('answers') };
  } else if (kind === 'ticket') {
    // פנייה בלי חשבון (מ"צור קשר" באתר) – השם והמייל שהפונה כתב/ה
    const guest = row.account_id == null && row.guest_email ? ` · ${row.guest_name || ''} ${row.guest_email} (בלי חשבון)` : '';
    Object.assign(d, { title: row.subject, info: `פנייה #${row.id}${guest}`, account: accountOf(row.account_id) });
    d.counts = { messages: (snap.rows.ticket_messages || []).filter((m) => m.kind === 'message').length, files: n('ticket_files') };
    d.files = (snap.rows.ticket_files || []).map((f) => ['tickets', f.file]);
  } else if (kind === 'player') {
    Object.assign(d, { title: row.name, info: row.phone, account: owner || null });
    d.counts = { games: n('game_players'), answers: n('answers') };
    d.files = [...new Set([row, ...(snap.rows.player_names || [])].map((x) => x.avatar_file).filter(Boolean))].map((f) => ['avatars', f]);
  } else if (kind === 'coupon') {
    Object.assign(d, { title: row.code, info: row.note || '' });
    d.counts = { uses: row.used_count || 0 };
  } else if (kind === 'product') {
    Object.assign(d, { title: row.name, info: `₪${((row.price_agorot || 0) / 100).toLocaleString('he-IL')}` });
  } else if (kind === 'idea_pack') {
    Object.assign(d, { title: row.title, info: row.kind === 'game' ? 'משחק מוכן' : 'רשימת רעיונות' });
    d.counts = { questions: n('idea_questions') };
  } else if (kind === 'idea_question') {
    const pack = db.prepare('SELECT title FROM idea_packs WHERE id = ?').get(row.pack_id);
    Object.assign(d, { title: row.text, info: pack ? pack.title : '' });
  }
  if (kind === 'account') d.files = [...(d.files || []), ...(snap.rows.player_names || []).filter((x) => x.avatar_file).map((x) => ['avatars', x.avatar_file])];
  if (owner && !d.account) d.account = owner;
  d.title = String(d.title || '').slice(0, 300);
  return d;
}

// עותק לארכיון בלי למחוק (הלקוח: קודם נכנס, ואז המשחקים, השאלות והפניות שלו נקשרים אליו).
// opts: { reason, by: {id, email}, batch, owner: {id, name, email}, extra: {טבלה: [שורות]} – שורות בלי מפתח זר שנמחקות איתה }
function add(kind, id, { reason = 'admin', by = null, batch = null, owner = null, extra = null } = {}) {
  const table = KINDS[kind];
  if (!table) throw new ArchiveError('סוג לא מוכר');
  const snap = capture(table, [id]);
  const row = (snap.rows[table] || [])[0];
  if (!row) return null;
  for (const [t, rows] of Object.entries(extra || {})) if (rows && rows.length) (snap.rows[t] ||= []).push(...rows);
  const d = describe(kind, row, snap, owner);
  const r = db.prepare(`INSERT INTO archive (kind, ref_id, title, info, account_id, owner_name, owner_email, batch_id, reason,
      data, counts, files, actor_id, actor_email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(kind, row.id, d.title, d.info, d.account ? d.account.id : null, d.account ? d.account.name || '' : '', d.account ? d.account.email || '' : '',
      batch, REASONS.includes(reason) ? reason : 'admin', JSON.stringify(snap), JSON.stringify(d.counts), JSON.stringify(d.files),
      by ? by.id : null, by ? by.email || '' : '');
  return Number(r.lastInsertRowid);
}

// העברה לארכיון: עותק מלא, ואז מחיקה מהמסד (כל מה שתלוי בה נמחק איתה – והוא כבר בעותק). מחזיר את מזהה הרשומה בארכיון
function move(kind, id, opts = {}) {
  return tx(() => {
    const aid = add(kind, id, opts);
    if (aid) db.prepare(`DELETE FROM ${KINDS[kind]} WHERE id = ?`).run(Number(id));
    return aid;
  });
}

const setCounts = (aid, counts) => db.prepare('UPDATE archive SET counts = ? WHERE id = ?').run(JSON.stringify(counts), aid);

// ---------- רשימה וצפייה ----------
const parse = (s, dflt) => { try { return JSON.parse(s); } catch { return dflt; } };

function filters(f = {}) {
  const where = [];
  const params = [];
  if (KINDS[f.kind]) { where.push('x.kind = ?'); params.push(f.kind); }
  const byReason = multi.where(f.reason, 'x.reason', (r) => REASONS.includes(r));
  if (byReason) { where.push(byReason.sql); params.push(...byReason.params); }
  if (/^\d+$/.test(String(f.account || ''))) { where.push('x.account_id = ?'); params.push(Number(f.account)); }
  if (/^\d+$/.test(String(f.batch || ''))) { where.push('x.batch_id = ?'); params.push(Number(f.batch)); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(f.from || ''))) { where.push('x.archived_at >= ?'); params.push(f.from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(f.to || ''))) { where.push('x.archived_at < date(?, \'+1 day\')'); params.push(f.to); }
  const q = String(f.q || '').trim();
  if (q) {
    const like = `%${q}%`;
    where.push('(x.title LIKE ? OR x.info LIKE ? OR x.owner_name LIKE ? OR x.owner_email LIKE ? OR x.actor_email LIKE ? OR CAST(x.ref_id AS TEXT) = ?)');
    params.push(like, like, like, like, like, q.replace(/^#/, ''));
  }
  return { sql: where.length ? 'WHERE ' + where.join(' AND ') : '', params };
}

const LIST_COLS = `x.id, x.kind, x.ref_id, x.title, x.info, x.account_id, x.owner_name, x.owner_email, x.batch_id, x.reason,
  x.counts, x.files, x.actor_id, x.actor_email, x.archived_at,
  EXISTS (SELECT 1 FROM accounts a WHERE a.id = x.account_id) AS owner_exists`;
const toItem = (r) => ({ ...r, counts: parse(r.counts, {}), files: parse(r.files, []).length, owner_exists: Boolean(r.owner_exists) });

function list(f = {}, page = null) {
  const { sql, params } = filters(f);
  const lim = page ? ` LIMIT ${page.limit + 1} OFFSET ${page.offset}` : '';
  const rows = db.prepare(`SELECT ${LIST_COLS} FROM archive x ${sql} ORDER BY x.id DESC${lim}`).all(...params).map(toItem);
  const total = db.prepare(`SELECT COUNT(*) AS n FROM archive x ${sql}`).get(...params).n;
  const more = page ? rows.length > page.limit : false;
  return { items: more ? rows.slice(0, page.limit) : rows, more, total };
}

const ids = (f = {}) => db.prepare(`SELECT x.id FROM archive x ${filters(f).sql} ORDER BY x.id DESC`).all(...filters(f).params).map((r) => r.id);

// כמה יש בכל לשונית (כולל מיילים ותשלומים של לקוחות שנמחקו)
function summary() {
  const kinds = Object.fromEntries(Object.keys(KINDS).map((k) => [k, 0]));
  for (const r of db.prepare('SELECT kind, COUNT(*) AS n FROM archive GROUP BY kind').all()) kinds[r.kind] = r.n;
  return {
    ...kinds,
    mail: db.prepare('SELECT COUNT(*) AS n FROM mail_log WHERE archived_at IS NOT NULL').get().n,
    payment: db.prepare(`SELECT COUNT(*) AS n FROM purchases p WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id = p.account_id)`).get().n,
  };
}

const mustEntry = (id) => {
  const r = db.prepare('SELECT * FROM archive WHERE id = ?').get(Number(id));
  if (!r) throw new ArchiveError('הרשומה לא נמצאה בארכיון', 404);
  return r;
};

// רשומה אחת עם התוכן המלא (לחלון הצפייה). לקוח: גם מה שנמחק איתו, המיילים והתשלומים שלו
function get(id) {
  const r = mustEntry(id);
  const out = { ...toItem({ ...r, owner_exists: r.account_id ? exists('accounts', 'id', r.account_id) : 0 }), data: parse(r.data, { rows: {} }) };
  delete out.data.nulls;
  // גיבוב הסיסמה נשמר רק לצורך שחזור, ולא יוצא מהשרת
  for (const rows of Object.values(out.data.rows || {})) if (Array.isArray(rows)) for (const row of rows) if (row) delete row.pass_hash;
  if (r.kind === 'account') {
    out.related = db.prepare(`SELECT id, kind, ref_id, title, info, counts FROM archive WHERE batch_id = ? ORDER BY kind, id`).all(r.id)
      .map((x) => ({ ...x, counts: parse(x.counts, {}) }));
    out.mails = db.prepare(`SELECT COUNT(*) AS n FROM mail_log WHERE archived_at IS NOT NULL AND (archive_id = ? OR (archive_id IS NULL AND account_id = ?))`)
      .get(r.id, r.ref_id).n;
    out.payments = paymentsOf(r.ref_id);
  }
  if (r.batch_id) {
    const b = db.prepare('SELECT id, title, info FROM archive WHERE id = ?').get(r.batch_id);
    out.batch = b || null;
  }
  return out;
}

// קובץ מצורף של פנייה בארכיון (השורה מ-ticket_files שבעותק)
function ticketFile(id, fileId) {
  const r = db.prepare(`SELECT data FROM archive WHERE id = ? AND kind = 'ticket'`).get(Number(id));
  if (!r) return null;
  return (parse(r.data, { rows: {} }).rows.ticket_files || []).find((f) => f.id === Number(fileId)) || null;
}

// ---------- שחזור ----------
const SCHEMA_OF = { accounts: 'email', players: 'phone', coupons: 'code' };   // שדות ייחודיים: שחזור אסור אם בינתיים נוצר חדש עם אותו ערך
const KIND_TEXT = { account: 'הלקוח', game: 'המשחק', question: 'השאלה', ticket: 'הפנייה', player: 'השחקן', coupon: 'הקופון', product: 'החבילה', idea_pack: 'הרשימה', idea_question: 'הפריט', game_run: 'הריצה' };

function checkRestorable(e, row) {
  const table = KINDS[e.kind];
  if (exists(table, 'id', e.ref_id)) throw new ArchiveError(`${KIND_TEXT[e.kind]} כבר קיים באתר`);
  const uniq = SCHEMA_OF[table];
  if (uniq && row[uniq] != null && db.prepare(`SELECT 1 FROM ${table} WHERE ${uniq} = ? COLLATE NOCASE`).get(row[uniq])) {
    const what = { email: 'חשבון עם המייל', phone: 'שחקן עם הטלפון', code: 'קופון עם הקוד' }[uniq];
    throw new ArchiveError(`כבר קיים באתר ${what} ${row[uniq]}`);
  }
  const ownerCol = { game: 'owner_id', question: 'owner_id', ticket: 'account_id' }[e.kind];
  if (ownerCol && row[ownerCol] != null && !exists('accounts', 'id', row[ownerCol])) {
    throw new ArchiveError(`${KIND_TEXT[e.kind]} שייך ללקוח שנמחק – משחזרים את הלקוח (וכל מה שלו חוזר איתו)`);
  }
  if (e.kind === 'idea_question' && !exists('idea_packs', 'id', row.pack_id)) throw new ArchiveError('הרשימה של הפריט נמחקה – משחזרים קודם את הרשימה');
  if (e.kind === 'game_run' && !exists('games', 'id', row.game_id)) throw new ArchiveError('המשחק של הריצה לא קיים באתר – משחזרים קודם את המשחק');
}

// שחזור רשומה אחת (בתוך טרנזקציה). מחזיר { skipped: {טבלה: כמה שורות לא חזרו}, kept: [פריטים של הלקוח שנשארו בארכיון] }
function restoreOne(e) {
  const kept = [];
  const snap = parse(e.data, { rows: {} });
  const row = (snap.rows[KINDS[e.kind]] || [])[0];
  if (!row) throw new ArchiveError('העותק בארכיון ריק');
  checkRestorable(e, row);
  if (row.google_sub && db.prepare('SELECT 1 FROM accounts WHERE google_sub = ?').get(row.google_sub)) row.google_sub = null;
  const skipped = insertRows(snap, e.kind === 'player' ? fullGames(snap) : undefined);
  if (['player', 'game'].includes(e.kind)) require('./players').separate();   // עותק מלפני ההפרדה בין לקוחות
  // עותק מלפני שאלת המספר / המילה באופנים (docs/SPEC-modes.md): שאלות קבוצתיות שחזרו מומרות כמו בהפעלת השרת
  migrateModes();
  if (e.kind === 'game') {
    const game = require('./game');
    game.claimCode(game.getGame(e.ref_id));   // הקוד של המשחק אולי כבר ניתן למשחק אחר – מקבל קוד חדש
  }
  db.prepare('DELETE FROM archive WHERE id = ?').run(e.id);
  if (e.kind === 'account') {
    // מה שנמחק עם הלקוח חוזר איתו; פריט שלא מצליח לחזור נשאר בארכיון
    const kids = db.prepare('SELECT * FROM archive WHERE batch_id = ?').all(e.id)
      .sort((a, b) => RESTORE_ORDER.indexOf(a.kind) - RESTORE_ORDER.indexOf(b.kind));
    for (const k of kids) {
      db.exec('SAVEPOINT kid');
      try {
        for (const [t, n] of Object.entries(restoreOne(k).skipped)) skipped[t] = (skipped[t] || 0) + n;
        db.exec('RELEASE kid');
      } catch (err) {
        db.exec('ROLLBACK TO kid');
        db.exec('RELEASE kid');
        if (!(err instanceof ArchiveError)) throw err;
        db.prepare('UPDATE archive SET batch_id = NULL WHERE id = ?').run(k.id);
        kept.push({ id: k.id, kind: k.kind, title: k.title, error: err.message });
      }
    }
    db.prepare(`UPDATE mail_log SET archived_at = NULL, archived_name = '', archived_email = '', ticket_subject = '', archive_id = NULL
      WHERE archive_id = ?`).run(e.id);
  }
  return { skipped, kept };
}

// ids – רשומות בארכיון. מחזיר { restored: [...], failed: [{id, title, error}] }
function restore(list) {
  const out = { restored: [], failed: [] };
  for (const id of [...new Set((list || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))]) {
    const e = db.prepare('SELECT * FROM archive WHERE id = ?').get(id);
    if (!e) continue;   // כבר שוחזר עם הלקוח שלו
    try {
      const r = tx(() => restoreOne(e));
      out.restored.push({ id: e.id, kind: e.kind, ref_id: e.ref_id, title: e.title, skipped: r.skipped, kept: r.kept });
    } catch (err) {
      if (!(err instanceof ArchiveError)) throw err;
      out.failed.push({ id: e.id, kind: e.kind, title: e.title, error: err.message });
    }
  }
  return out;
}

// ---------- מחיקה לצמיתות ----------
function removeFiles(files) {
  const users = { avatars: 'SELECT 1 FROM players WHERE avatar_file = ?1 UNION SELECT 1 FROM player_names WHERE avatar_file = ?1', tickets: 'SELECT 1 FROM ticket_files WHERE file = ?',
    receipts: 'SELECT 1 FROM purchases WHERE receipt_file = ?' };
  for (const [dir, file] of files) {
    const base = DIRS[dir];
    if (!base || !file || path.basename(file) !== file) continue;
    if (users[dir] && db.prepare(users[dir]).get(file)) continue;   // הקובץ חזר לשימוש (שוחזר)
    fs.rm(path.join(base, file), { force: true }, () => {});
  }
}

// related: גם מה שנמחק עם הלקוחות שנבחרו (משחקים, שאלות, פניות, מיילים). תשלומים – רק בלשונית התשלומים
function purge(list, { related = false } = {}) {
  const want = [...new Set((list || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const files = [];
  const out = { entries: 0, mails: 0 };
  tx(() => {
    for (const id of want) {
      const e = db.prepare('SELECT id, kind, ref_id, files FROM archive WHERE id = ?').get(id);
      if (!e) continue;
      const rows = [e];
      if (related && e.kind === 'account') {
        rows.push(...db.prepare('SELECT id, kind, ref_id, files FROM archive WHERE batch_id = ?').all(e.id));
        out.mails += db.prepare(`DELETE FROM mail_log WHERE archived_at IS NOT NULL AND (archive_id = ? OR (archive_id IS NULL AND account_id = ?))`)
          .run(e.id, e.ref_id).changes;
      } else if (e.kind === 'account') {
        db.prepare('UPDATE archive SET batch_id = NULL WHERE batch_id = ?').run(e.id);   // מה שנשאר כבר לא חוזר עם הלקוח
        db.prepare('UPDATE mail_log SET archive_id = NULL WHERE archive_id = ?').run(e.id);
      }
      for (const r of rows) {
        out.entries += db.prepare('DELETE FROM archive WHERE id = ?').run(r.id).changes;
        files.push(...parse(r.files, []));
      }
    }
  });
  removeFiles(files);
  return out;
}

// ---------- מיילים ותשלומים של לקוחות שנמחקו ----------
function purgeMails(list) {
  const want = [...new Set((list || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  let n = 0;
  tx(() => {
    for (const id of want) n += db.prepare('DELETE FROM mail_log WHERE id = ? AND archived_at IS NOT NULL').run(id).changes;
  });
  return { mails: n };
}

// התשלומים של חשבון שנמחק נשארים בטבלת הרכישות (ההכנסות לא משתנות). כאן – הרשימה שלהם, ומחיקה לצמיתות רק בבחירה
const PAY_FROM = `FROM purchases p
  LEFT JOIN archive x ON x.id = (SELECT MAX(y.id) FROM archive y WHERE y.kind = 'account' AND y.ref_id = p.account_id)
  WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id = p.account_id)`;

function payFilters(f = {}) {
  const where = [];
  const params = [];
  if (/^\d+$/.test(String(f.account || ''))) { where.push('p.account_id = ?'); params.push(Number(f.account)); }
  const q = String(f.q || '').trim();
  if (q) {
    const like = `%${q}%`;
    where.push('(p.product_name LIKE ? OR p.coupon_code LIKE ? OR p.provider_ref LIKE ? OR x.owner_name LIKE ? OR x.owner_email LIKE ? OR CAST(p.id AS TEXT) = ?)');
    params.push(like, like, like, like, like, q.replace(/^#/, ''));
  }
  return { sql: where.map((w) => ' AND ' + w).join(''), params };
}

function payments(f = {}, page = null) {
  const { sql, params } = payFilters(f);
  const lim = page ? ` LIMIT ${page.limit + 1} OFFSET ${page.offset}` : '';
  const rows = db.prepare(`SELECT p.id, p.account_id, p.product_name, p.kind, p.price_agorot, p.paid_agorot, p.status, p.provider, p.pay_method,
      p.coupon_code, p.provider_ref, p.receipt_file <> '' AS has_receipt, COALESCE(p.paid_at, p.created_at) AS at,
      x.id AS archive_id, x.owner_name, x.owner_email
    ${PAY_FROM}${sql} ORDER BY p.id DESC${lim}`).all(...params).map((r) => ({ ...r, has_receipt: Boolean(r.has_receipt) }));
  const total = db.prepare(`SELECT COUNT(*) AS n ${PAY_FROM}${sql}`).get(...params).n;
  const more = page ? rows.length > page.limit : false;
  return { items: more ? rows.slice(0, page.limit) : rows, more, total };
}

const paymentsOf = (accountId) => payments({ account: accountId }).items;
const paymentIds = (f = {}) => db.prepare(`SELECT p.id ${PAY_FROM}${payFilters(f).sql} ORDER BY p.id DESC`).all(...payFilters(f).params).map((r) => r.id);

// מחיקה לצמיתות של תשלום – רק של לקוח שנמחק. גם השימוש בקופון שנרשם עליו והאסמכתא
function purgePayments(list) {
  const want = [...new Set((list || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const files = [];
  let n = 0;
  tx(() => {
    for (const id of want) {
      const p = db.prepare(`SELECT p.id, p.receipt_file FROM purchases p WHERE p.id = ? AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id = p.account_id)`).get(id);
      if (!p) continue;
      db.prepare('DELETE FROM coupon_uses WHERE purchase_id = ?').run(p.id);
      n += db.prepare('DELETE FROM purchases WHERE id = ?').run(p.id).changes;
      if (p.receipt_file) files.push(['receipts', p.receipt_file]);
    }
  });
  removeFiles(files);
  return { payments: n };
}

module.exports = {
  KINDS, REASONS, ArchiveError, tx, add, move, setCounts, list, ids, summary, get, ticketFile, restore, purge,
  purgeMails, payments, paymentIds, purgePayments,
};
