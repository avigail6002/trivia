// בדיקת המסננים בבחירה מרובה (services/multi.js): "רק אלה", "הכול חוץ מאלה", "לא נבחר כלום", וערך יחיד כמו קודם.
// בכל מסנן: מה שנבחר + הכול חוץ ממנו = הכול. מסד זמני, בלי שרת. הפעלה: node tests/filters.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-filters-'));
Object.assign(process.env, { DB_FILE: path.join(TMP, 't.db'), SESSION_SECRET: 's', NODE_ENV: 'test', PASSWORD_POLICY: 'test' });
const { db } = require('../db');
const multi = require('../services/multi');

let bad = 0; let n = 0;
const check = (name, c, d) => { n += 1; if (!c) bad += 1; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d)}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

check('ריק = בלי סינון', multi.parse('') === null && multi.parse(undefined) === null && multi.parse('!') === null);
check('ערך יחיד', same(multi.parse('paid'), { not: false, list: ['paid'] }));
check('הכול חוץ משניים', same(multi.parse('!a,b'), { not: true, list: ['a', 'b'] }));
check('פסיק וסימן קריאה בתוך ערך', same(multi.parse('%21x%2Cy,z'), { not: false, list: ['!x,y', 'z'] }));
check('לא נבחר כלום', same(multi.parse(','), { not: false, list: [] }) && multi.where(',', 'x').sql === '0');
check('אחוז לא תקין לא מפיל', same(multi.parse('100%'), { not: false, list: ['100%'] }));
check('ערכים לא מוכרים – בלי סינון', multi.where('zzz', 'x', (v) => v === 'a') === null);
check('ערך זדוני נשאר פרמטר', same(multi.where("a') OR 1=1 --", 'x').params, ["a') OR 1=1 --"]));

const run = (sql, rows) => { const st = db.prepare(sql); for (const r of rows) st.run(...r); };
db.exec('PRAGMA foreign_keys = OFF');
db.exec('DELETE FROM mail_log; DELETE FROM audit_log; DELETE FROM auth_events; DELETE FROM purchases; DELETE FROM archive; DELETE FROM tickets;');
run('INSERT INTO audit_log (action, target) VALUES (?, ?)', [['a', ''], ['a', ''], ['b', ''], ['c', '']]);
run('INSERT INTO auth_events (kind, ok) VALUES (?, ?)', [['login', 1], ['login', 0], ['signup', 1], ['reset', 0]]);
run('INSERT INTO mail_log (template, status, to_email, thread) VALUES (?, ?, ?, ?)', [['reset', 'sent', 'a', 'to:a'], ['test', 'failed', 'b', 'to:b'], ['coupon', 'logged', 'c', 'to:c'], ['ticket_admin', 'sent', 'd', 'to:d'], ['coupon', 'failed', 'd', 'to:d']]);
db.exec("UPDATE mail_log SET resent_id = 1 WHERE template = 'coupon' AND status = 'failed'");
run('INSERT INTO purchases (account_id, product_name, kind, status, provider, pay_method, coupon_code, paid_agorot) VALUES (1, ?, ?, ?, ?, ?, ?, ?)', [
  ['x', 'event', 'paid', 'manual', 'transfer', '', 100], ['x', 'event', 'paid', 'manual', 'cash', '', 100], ['x', 'event', 'pending', 'mock', '', '', 100],
  ['x', 'event', 'granted', 'grant', '', '', 0], ['x', 'event', 'paid', 'free', '', 'C', 0], ['x', 'event', 'failed', 'free', '', '', 0]]);
run('INSERT INTO archive (kind, ref_id, reason, data) VALUES (?, ?, ?, ?)', [['game', 1, 'admin', '{}'], ['game', 2, 'customer', '{}'], ['game', 3, 'account', '{}']]);
run('INSERT INTO tickets (subject, status, topic) VALUES (?, ?, ?)', [['a', 'open', 'tech'], ['b', 'closed', 'billing'], ['c', 'open', 'billing']]);

const S = (x) => require(`../services/${x}`);
S('librarySeed').run();
const page = { limit: 100, offset: 0 };
const count = (r) => (Array.isArray(r) ? r : r.items).length;
const LISTS = {
  'יומן פעולות': [(v) => S('audit').list({ action: v }), ['a', 'b', 'c']],
  'כניסות – פעולה': [(v) => S('authLog').list({ kind: v }), ['login', 'signup', 'reset']],
  'כניסות – תוצאה': [(v) => S('authLog').list({ ok: v }), ['1', '0']],
  'מיילים – סוג': [(v) => S('mailLog').list({ template: v }), ['reset', 'test', 'coupon', 'ticket_admin']],
  'מיילים – סטטוס': [(v) => S('mailLog').list({ status: v }), ['sent', 'pending', 'resent', 'logged']],
  'מיילים – למי': [(v) => S('mailLog').list({ audience: v }), ['customer', 'internal']],
  'מכירות – סטטוס': [(v) => S('purchases').list({ status: v, page }), ['paid', 'pending', 'granted', 'failed']],
  'מכירות – אמצעי תשלום': [(v) => S('purchases').list({ method: v, page }), ['card', 'transfer', 'manual_other', 'coupon', 'grant', 'free']],
  ארכיון: [(v) => S('archive').list({ reason: v, kind: 'game' }, page), ['admin', 'customer', 'account']],
  'פניות – סטטוס': [(v) => S('tickets').list({ status: v }), ['open', 'closed']],
  'פניות – תחום': [(v) => S('tickets').list({ topic: v }), ['tech', 'billing']],
  'רשימות – קטגוריה': [(v) => S('ideas').listPacks({ activeOnly: false, category: v }), [...new Set(S('ideas').listPacks({ activeOnly: false }).map((p) => p.category))]],
};
for (const [name, [list, values]] of Object.entries(LISTS)) {
  const total = count(list(''));
  const each = values.map((v) => count(list(encodeURIComponent(v))));
  check(`${name}: כל שורה בערך אחד בדיוק (${total})`, total > 0 && each.reduce((a, b) => a + b, 0) === total, { total, each });
  check(`${name}: הכול חוץ מ`, values.every((v, i) => count(list(`!${encodeURIComponent(v)}`)) === total - each[i]), each);
  check(`${name}: שניים יחד, ובלי שניהם`, count(list(`${encodeURIComponent(values[0])},${encodeURIComponent(values[1])}`)) === each[0] + each[1]
    && count(list(`!${encodeURIComponent(values[0])},${encodeURIComponent(values[1])}`)) === total - each[0] - each[1]);
  check(`${name}: לא נבחר כלום`, count(list(',')) === 0);
}
check('מיילים: failed ישן = כל הכישלונות', count(S('mailLog').list({ status: 'failed' })) === 2);
check('מכירות: manual ישן כולל העברות', count(S('purchases').list({ method: 'manual', page })) === 2);

const ideas = S('ideas');
const pack = ideas.listPacks({ activeOnly: false }).find((p) => new Set(ideas.packQuestions(p.id).map((q) => q.type)).size > 1);
const qs = ideas.packQuestions(pack.id);
const t = qs[0].type;
check('שאלות ברשימה: בלי סוג אחד', ideas.packQuestions(pack.id, `!${t}`).length === qs.filter((q) => q.type !== t).length);
check('רשימות: מוצגת כל עוד נשארה בה שאלה', ideas.listPacks({ activeOnly: false, type: `!${t}` }).some((p) => p.id === pack.id));

console.log(`\n${n - bad}/${n} עברו`);
db.close();
fs.rmSync(TMP, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
