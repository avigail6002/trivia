// קבלת קובץ אקסל / CSV מהדפדפן (שדה file, עד 5MB, בזיכרון בלבד) → req.file
const multer = require('multer');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single('file');

module.exports = (req, res, next) => upload(req, res, (err) => {
  if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'הקובץ גדול מדי (עד 5MB)' : 'העלאת הקובץ נכשלה' });
  if (!req.file) return res.status(400).json({ error: 'לא נבחר קובץ' });
  next();
});
