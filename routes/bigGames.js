// משחקים מורחבים (services/bigGames.js): יצירה ושיתוף – המנהלת בלבד; קבוצות ושחקנים – גם מי שקיבל הרשאת עריכה
const express = require('express');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const multer = require('multer');
const { BRAND_DIR } = require('../db');
const { imageInfo } = require('../services/imageInfo');
const rl = require('../services/rateLimit');
const big = require('../services/bigGames');
const mailer = require('../services/mailer');
const audit = require('../services/audit');
const sheet = require('../services/sheet');
const sheetUpload = require('../services/sheetUpload');
const playerSheet = require('../services/playerSheet');
const { isAdmin, mustEditGame, requireAdmin } = require('../middleware/auth');

const router = express.Router();
const fail = (res, err) => {
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
};
const handle = (fn) => async (req, res) => { try { res.json((await fn(req)) ?? { ok: true }); } catch (err) { fail(res, err); } };
const gid = (req) => Number(req.params.id);
const view = (req) => big.view(gid(req), { admin: isAdmin(req) });
const log = (req, action, details) => audit.log(req.account, action, `game:${req.params.id}`, details);

router.get('/', handle((req) => (isAdmin(req) ? big.listAll() : big.listShared(req.account.id))));
router.post('/', requireAdmin, handle((req) => ({ id: big.create(req.body || {}, req.account) })));
// כניסה מקישור ההזמנה
router.post('/accept', handle((req) => {
  if (!rl.hit('big-accept', req.account.id, 30, 3600e3)) throw Object.assign(new Error('יותר מדי ניסיונות. נסו שוב מאוחר יותר'), { status: 429 });
  return { id: big.accept(req.body?.token, req.account) };
}));

router.param('id', (req, res, next, id) => {
  try {
    mustEditGame(req, id);
    if (!big.isBig(id)) throw Object.assign(new Error('המשחק לא נמצא'), { status: 404 });
    next();
  } catch (err) { fail(res, err); }
});

router.get('/:id', handle(view));
router.put('/:id', requireAdmin, handle((req) => { big.update(gid(req), req.body || {}); return view(req); }));

// ---------- קבוצות ----------
router.post('/:id/groups', handle((req) => { const id = big.addGroup(gid(req), req.body || {}); return { ...view(req), new_id: id }; }));
router.put('/:id/groups/:group', handle((req) => {
  const { name, color, file } = req.body || {};
  // תמונה חדשה מגיעה רק מההעלאה; כאן אפשר רק להסיר
  big.updateGroup(gid(req), req.params.group, { name, color, file: file === null ? null : undefined });
  return view(req);
}));
router.delete('/:id/groups/:group', handle((req) => { big.removeGroup(gid(req), req.params.group); return view(req); }));

const imageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 } }).single('image');
router.post('/:id/groups/:group/image', (req, res) => {
  if (!rl.hit('group-image', req.account.id, 60, 3600e3)) return res.status(429).json({ error: 'הועלו יותר מדי תמונות. נסו שוב מאוחר יותר' });
  imageUpload(req, res, (err) => {
    try {
      const bad = (m) => Object.assign(new Error(m), { status: 400 });
      if (err) throw bad(err.code === 'LIMIT_FILE_SIZE' ? 'התמונה גדולה מדי (עד 3MB)' : 'העלאת התמונה נכשלה');
      const info = req.file && imageInfo(req.file.buffer);
      if (!info) throw bad('אפשר להעלות תמונת PNG, JPG או GIF');
      if (info.width < 40 || info.height < 40 || info.width > 5000 || info.height > 5000) throw bad('מידות התמונה אינן מתאימות (בין 40 ל-5000 פיקסלים)');
      big.mustGroup(gid(req), req.params.group);
      const file = `group-${crypto.createHash('sha256').update(req.file.buffer).digest('hex').slice(0, 24)}${info.ext}`;
      fs.writeFileSync(path.join(BRAND_DIR, file), req.file.buffer);
      big.updateGroup(gid(req), req.params.group, { file });
      res.json(view(req));
    } catch (e) { fail(res, e); }
  });
});

// ---------- שחקנים ----------
router.post('/:id/players', handle((req) => { const r = big.addPlayers(gid(req), req.body?.players); return { ...r, view: view(req) }; }));
router.put('/:id/players/:player', handle((req) => { big.renamePlayer(gid(req), req.params.player, req.body?.name); return view(req); }));
router.post('/:id/players/move', handle((req) => { big.move(gid(req), req.body?.player_ids, req.body?.group_id ?? null); return view(req); }));
router.post('/:id/players/split', handle((req) => { big.split(gid(req)); return view(req); }));
router.post('/:id/players/remove', handle((req) => { big.removePlayers(gid(req), req.body?.player_ids); return view(req); }));

// אקסל: קובץ להורדה (ריק או עם הרשומים), וקריאה של קובץ לתצוגה לפני השמירה
router.get('/:id/players.xlsx', (req, res) => {
  try {
    const { groups, players } = big.sheetData(gid(req));
    sheet.sendXlsx(res, `players-${gid(req)}.xlsx`, playerSheet.groupTemplate(groups, req.query.list ? players : []));
  } catch (err) { fail(res, err); }
});
router.post('/:id/players/parse', sheetUpload, handle((req) => big.preview(gid(req), playerSheet.parsePlayers(req.file.buffer, { max: big.LIMITS.max }))));

// ---------- מי יכול לערוך (המנהלת בלבד) ----------
// { emails } → שולח לכל כתובת קישור אישי. links – לשליחה בעצמך, אם המייל לא יצא
router.post('/:id/editors', requireAdmin, handle(async (req) => {
  const list = big.invite(gid(req), req.body?.emails);
  const { name } = view(req);
  const links = await Promise.all(list.map(async ({ email, token }) => {
    const r = await mailer.sendGameShare(email, name, token, req.account.id);
    return { email, url: mailer.shareUrl(token), sent: Boolean(r.ok) };
  }));
  if (list.length) log(req, 'game_share', { emails: list.map((x) => x.email) });
  return { links, view: view(req) };
}));
router.delete('/:id/editors/:editor', requireAdmin, handle((req) => {
  const e = big.uninvite(gid(req), req.params.editor);
  if (e) log(req, 'game_unshare', { email: e.email });
  return view(req);
}));

module.exports = router;
