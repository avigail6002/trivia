// האזורים של המוסדות (services/bigGames.js): המנהלת יוצרת ומזמינה; מי שהוזמן רואה את המשחקים שנפתחו לו
const express = require('express');
const big = require('../services/bigGames');
const rl = require('../services/rateLimit');
const mailer = require('../services/mailer');
const audit = require('../services/audit');
const backdropUpload = require('../services/backdropUpload');
const { isAdmin, requireAdmin } = require('../middleware/auth');

const router = express.Router();
const error = (status, m) => Object.assign(new Error(m), { status });
const fail = (res, err) => {
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
};
const handle = (fn) => async (req, res) => { try { res.json((await fn(req, res)) ?? { ok: true }); } catch (err) { fail(res, err); } };
const view = (req) => big.area(req.params.id, isAdmin(req));
const log = (req, action, details) => audit.log(req.account, action, `institution:${req.params.id}`, details);

router.get('/', handle((req) => (isAdmin(req) ? big.listAreas() : big.myAreas(req.account.id))));
router.post('/', requireAdmin, handle((req) => ({ id: big.createArea(req.body?.name) })));
// כניסה מקישור ההזמנה
router.post('/accept', handle((req) => {
  if (!rl.hit('area-accept', req.account.id, 30, 3600e3)) throw error(429, 'יותר מדי ניסיונות. נסו שוב מאוחר יותר');
  return { id: big.accept(req.body?.token, req.account) };
}));

// רקעים לכל המוסדות: המנהלת מעלה ומסירה (רקע של מוסד אחד – routes/bigGames.js)
router.get('/backdrops', requireAdmin, handle(() => big.sharedBackdrops()));
router.post('/backdrops', requireAdmin, handle(async (req, res) => { big.addBackdrop(null, await backdropUpload(req, res)); return big.sharedBackdrops(); }));
router.delete('/backdrops/:backdrop', requireAdmin, handle((req) => { big.removeBackdrop(null, req.params.backdrop); return big.sharedBackdrops(); }));

router.param('id', (req, res, next, id) => {
  if (!isAdmin(req) && !big.inArea(id, req.account.id)) return res.status(404).json({ error: 'האזור לא נמצא' });
  next();
});
router.get('/:id', handle(view));
router.put('/:id', requireAdmin, handle((req) => { big.renameArea(req.params.id, req.body?.name); return view(req); }));
router.delete('/:id', requireAdmin, handle((req) => { const { name } = view(req); big.removeArea(req.params.id); log(req, 'area_delete', { name }); }));

// { emails } → שולח לכל כתובת קישור אישי. links – לשליחה בעצמך, אם המייל לא יצא
router.post('/:id/members', requireAdmin, handle(async (req) => {
  const list = big.invite(req.params.id, req.body?.emails);
  const { name } = view(req);
  const links = await Promise.all(list.map(async ({ email, token }) => {
    const r = await mailer.sendAreaInvite(email, name, token, req.account.id);
    return { email, url: mailer.shareUrl(token), sent: Boolean(r.ok) };
  }));
  if (list.length) log(req, 'area_invite', { emails: list.map((x) => x.email) });
  return { links, view: view(req) };
}));
router.delete('/:id/members/:member', requireAdmin, handle((req) => {
  const e = big.uninvite(req.params.id, req.params.member);
  if (e) log(req, 'area_uninvite', { email: e.email });
  return view(req);
}));

module.exports = router;
