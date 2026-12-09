// ניקוי תיקיות ההעלאה (בהפעלת השרת): כל קובץ שאינו מדיה אמיתית – HTML, SVG, JS, או קובץ שהתוכן שלו לא תואם לסיומת
// (למשל טקסט ששמו x.png) – מועבר לתיקיית הסגר data/quarantine/<תיקייה>. לא נמחק (אפשר לבדוק ולהחזיר ידנית), ולא מוגש לציבור.
// כל העברה נרשמת ביומן השרת
const fs = require('node:fs');
const path = require('node:path');
const { sniffMedia, readHead, SAFE_EXT } = require('./mediaType');

// תקין = סיומת של מדיה (כך הוא מוגש) + תוכן שהוא באמת מדיה. תמונת JPG ששמה .png (קובץ ישן) – עדיין תקינה ולא מוזזת
function looksSafe(file) {
  if (!SAFE_EXT.has(path.extname(file).toLowerCase())) return false;
  try { return Boolean(sniffMedia(readHead(file))); } catch { return false; }
}

function sweep(dirs) {
  for (const dir of dirs) {
    let names;
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    const target = path.join(dir, '..', 'quarantine', path.basename(dir));
    for (const ent of names) {
      if (!ent.isFile()) continue;
      const full = path.join(dir, ent.name);
      if (looksSafe(full)) continue;
      try {
        fs.mkdirSync(target, { recursive: true });
        fs.renameSync(full, path.join(target, ent.name));
        console.warn(`⚠ קובץ שאינו מדיה תקינה הועבר להסגר: ${path.basename(dir)}/${ent.name} → quarantine/${path.basename(dir)}/`);
      } catch (err) {
        console.error('quarantine', ent.name, err.message);
      }
    }
  }
}

module.exports = { sweep, looksSafe };
