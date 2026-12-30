// יומן פעולות: כל פעולה של המנהלת, שימוש בקישורי איפוס וניסיונות קופון כושלים
const multi = require('./multi');
const { db } = require('../db');
const paging = require('./paging');

// actor: חשבון ({id, email}) או null
function log(actor, action, target = '', details = {}) {
  db.prepare('INSERT INTO audit_log (actor_id, actor_email, action, target, details) VALUES (?, ?, ?, ?, ?)')
    .run(actor ? actor.id : null, actor ? actor.email || '' : '', String(action), String(target ?? ''),
      JSON.stringify(details || {}));
}

// limit / offset – עמוד אחד (טעינה בגלילה). מחזיר { items, more }
function list({ limit = 200, offset = 0, action = '', actor = null } = {}) {
  const where = [];
  const params = [];
  const byAction = multi.where(action, 'action');
  if (byAction) { where.push(byAction.sql); params.push(...byAction.params); }
  if (actor) { where.push('actor_id = ?'); params.push(Number(actor)); }
  const page = paging.page(limit || 200, offset);
  const rows = db.prepare(`SELECT * FROM audit_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC${paging.sql(page)}`)
    .all(...params).map((r) => {
      let details = {};
      try { details = JSON.parse(r.details || '{}'); } catch { /* ריק */ }
      return { ...r, details };
    });
  return paging.result(rows, page);
}

module.exports = { log, list };
