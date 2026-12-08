// אחסון החיבורים (sessions) במסד SQLite – הפעלה מחדש של השרת לא מנתקת משתמשים
const session = require('express-session');
const { db } = require('../db');

const DAY = 24 * 60 * 60 * 1000;

class SqliteStore extends session.Store {
  constructor() {
    super();
    this.getStmt = db.prepare('SELECT sess, expires FROM sessions WHERE sid = ?');
    this.setStmt = db.prepare(`INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?)
      ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires`);
    this.delStmt = db.prepare('DELETE FROM sessions WHERE sid = ?');
    this.touchStmt = db.prepare('UPDATE sessions SET expires = ? WHERE sid = ?');
    this.timer = setInterval(() => this.prune(), 60 * 60 * 1000);
    this.timer.unref();
    this.prune();
  }

  static expiresOf(sess) {
    const e = sess && sess.cookie && sess.cookie.expires;
    const t = e ? new Date(e).getTime() : NaN;
    return Number.isFinite(t) ? t : Date.now() + DAY;
  }

  prune() {
    try { db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now()); } catch (err) { console.error('sessions prune', err.message); }
  }

  get(sid, cb) {
    try {
      const row = this.getStmt.get(sid);
      if (!row) return cb(null, null);
      if (row.expires < Date.now()) { this.delStmt.run(sid); return cb(null, null); }
      cb(null, JSON.parse(row.sess));
    } catch (err) { cb(err); }
  }

  set(sid, sess, cb = () => {}) {
    try {
      this.setStmt.run(sid, JSON.stringify(sess), SqliteStore.expiresOf(sess));
      cb(null);
    } catch (err) { cb(err); }
  }

  destroy(sid, cb = () => {}) {
    try { this.delStmt.run(sid); cb(null); } catch (err) { cb(err); }
  }

  touch(sid, sess, cb = () => {}) {
    try { this.touchStmt.run(SqliteStore.expiresOf(sess), sid); cb(null); } catch (err) { cb(err); }
  }

  clear(cb = () => {}) {
    try { db.exec('DELETE FROM sessions'); cb(null); } catch (err) { cb(err); }
  }

  length(cb) {
    try { cb(null, db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n); } catch (err) { cb(err); }
  }
}

module.exports = SqliteStore;
