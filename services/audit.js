// יומן פעולות: כל פעולה של המנהלת, שימוש בקישורי איפוס וניסיונות קופון כושלים
const { db } = require('../db');

// actor: חשבון ({id, email}) או null
function log(actor, action, target = '', details = {}) {
  db.prepare('INSERT INTO audit_log (actor_id, actor_email, action, target, details) VALUES (?, ?, ?, ?, ?)')
    .run(actor ? actor.id : null, actor ? actor.email || '' : '', String(action), String(target ?? ''),
      JSON.stringify(details || {}));
}

function list({ limit = 200, action = '', actor = null } = {}) {
  const where = [];
  const params = [];
  if (action) { where.push('action = ?'); params.push(String(action)); }
  if (actor) { where.push('actor_id = ?'); params.push(Number(actor)); }
  const n = Math.min(Math.max(Number(limit) || 200, 1), 2000);
  return db.prepare(`SELECT * FROM audit_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT ${n}`)
    .all(...params).map((r) => {
      let details = {};
      try { details = JSON.parse(r.details || '{}'); } catch { /* ריק */ }
      return { ...r, details };
    });
}

module.exports = { log, list };
