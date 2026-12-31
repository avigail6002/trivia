// העלאת רקע למסך ההקרנה של משחק מורחב (multipart: image). הסוג לפי התוכן, והשם = התוכן. מחזיר את שם הקובץ
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const multer = require('multer');
const { BRAND_DIR } = require('../db');
const { imageInfo } = require('./imageInfo');
const rl = require('./rateLimit');

const MB = 4;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MB * 1024 * 1024, files: 1 } }).single('image');
const bad = (m, status = 400) => Object.assign(new Error(m), { status });

module.exports = (req, res) => new Promise((ok, no) => {
  if (!rl.hit('backdrop', req.account.id, 40, 3600e3)) { no(bad('הועלו יותר מדי תמונות. נסו שוב מאוחר יותר', 429)); return; }
  upload(req, res, (err) => {
    try {
      if (err) throw bad(err.code === 'LIMIT_FILE_SIZE' ? `התמונה גדולה מדי (עד ${MB}MB)` : 'העלאת התמונה נכשלה');
      const info = req.file && imageInfo(req.file.buffer);
      if (!info || info.ext === '.gif') throw bad('אפשר להעלות תמונת JPG או PNG');
      if (info.width < 800 || info.height < 450) throw bad('התמונה קטנה מדי למסך גדול. צריך לפחות 800 על 450 פיקסלים');
      if (info.width > 5000 || info.height > 5000) throw bad('התמונה גדולה מדי (עד 5000 פיקסלים)');
      const file = `backdrop-${crypto.createHash('sha256').update(req.file.buffer).digest('hex').slice(0, 24)}${info.ext}`;
      fs.writeFileSync(path.join(BRAND_DIR, file), req.file.buffer);
      ok(file);
    } catch (e) { no(e); }
  });
});
