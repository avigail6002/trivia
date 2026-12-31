// משחקים מורחבים (services/bigGames.js): יצירה ופתיחה למוסד – המנהלת בלבד; קבוצות, שחקנים והדמיה – גם מי ששייך לאזור של המוסד
const express = require('express');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const multer = require('multer');
const { BRAND_DIR } = require('../db');
const { imageInfo } = require('../services/imageInfo');
const rl = require('../services/rateLimit');
const big = require('../services/bigGames');
const audit = require('../services/audit');
const sheet = require('../services/sheet');
const sheetUpload = require('../services/sheetUpload');
const playerSheet = require('../services/playerSheet');
const backdropUpload = require('../services/backdropUpload');
const { isAdmin, isRunner, mustEditGame, mustRunGame, requireAdmin } = require('../middleware/auth');

const router = express.Router();
const fail = (res, err) => {
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
};
const handle = (fn) => async (req, res) => { try { res.json((await fn(req, res)) ?? { ok: true }); } catch (err) { fail(res, err); } };
const gid = (req) => Number(req.params.id);
const view = (req) => big.view(gid(req));
const log = (req, action, details) => audit.log(req.account, action, `game:${req.params.id}`, details);

router.post('/', requireAdmin, handle((req) => ({ id: big.create(req.body || {}, req.account) })));

router.param('id', (req, res, next, id) => {
  try {
    // העברת שחקן בזמן ההפעלה – גם אחרי שתאריך העריכה עבר
    (req.path === `/${id}/players/move` && isRunner(req.account.id, id) ? mustRunGame : mustEditGame)(req, id);
    if (!big.isBig(id)) throw Object.assign(new Error('המשחק לא נמצא'), { status: 404 });
    next();
  } catch (err) { fail(res, err); }
});

router.get('/:id', handle(view));
router.get('/:id/simulation', handle((req) => big.simulation(gid(req))));
router.put('/:id', requireAdmin, handle((req) => {
  big.update(gid(req), req.body || {});
  const v = view(req);
  if (req.body?.self_run !== undefined) log(req, 'game_self_run', { name: v.name, on: Boolean(v.self_run) });
  if (req.body?.open !== undefined) log(req, 'game_open', { name: v.name, open: Boolean(req.body.open), until: v.open_until });
  return v;
}));

// ---------- רקעים ----------
// מוסד מעלה ומסיר רק באזור שלו. ‎?all=1‎ – לכל המוסדות, המנהלת בלבד
const backdropArea = (req) => {
  if (!req.query.all) return big.areaOf(gid(req));
  if (!isAdmin(req)) throw Object.assign(new Error('רק המנהלת יכולה לשנות רקעים של כל המוסדות'), { status: 403 });
  return null;
};
router.get('/:id/backdrops', handle((req) => big.backdropsOf(gid(req))));
router.post('/:id/backdrops', handle(async (req, res) => {
  const area = backdropArea(req);
  if (!req.query.all && !area) throw Object.assign(new Error('המשחק לא שייך לאזור של מוסד'), { status: 400 });
  const file = await backdropUpload(req, res);
  big.addBackdrop(area, file);
  return { ...big.backdropsOf(gid(req)), file };
}));
router.delete('/:id/backdrops/:backdrop', handle((req) => { big.removeBackdrop(backdropArea(req), req.params.backdrop); return big.backdropsOf(gid(req)); }));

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
router.post('/:id/players/move', handle((req) => { big.move(gid(req), req.body?.player_ids, req.body?.group_id ?? null, { live: isAdmin(req) || isRunner(req.account.id, gid(req)) }); return view(req); }));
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

module.exports = router;
