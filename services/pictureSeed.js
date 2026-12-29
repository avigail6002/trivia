// שאלות מוכנות שהתשובות שלהן תמונות (shared/picture-questions.json, הקבצים ב-shared/picture-media).
// נכנס פעם אחת כמשחק מוכן כבוי – לא מוצג ללקוחות עד שהמנהלת מפעילה. מה שנמחק לא חוזר
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { MEDIA_DIR } = require('../db');
const settings = require('./settings');
const ideas = require('./ideas');
const Q = require('./questions');

const KEY = 'picture_seed_1';
const SRC = path.join(__dirname, '..', 'shared', 'picture-media');

// השם לפי התוכן: אותה תמונה בשתי שאלות = קובץ אחד
function place(img) {
  const data = fs.readFileSync(path.join(SRC, `${img}.webp`));
  const name = `${crypto.createHash('sha256').update(data).digest('hex').slice(0, 24)}.webp`;
  const to = path.join(MEDIA_DIR, name);
  if (!fs.existsSync(to)) fs.writeFileSync(to, data);
  return name;
}

function run() {
  if (settings.getJson(KEY, null)) return;
  const seed = require('../shared/picture-questions.json');
  const files = {};
  for (const item of seed.questions) for (const o of item.options) files[o.img] ??= place(o.img);
  require('./game').tx(() => {
    const pack = ideas.createPack({ ...seed.pack, active: 0, sort: null, kind: 'game' });
    for (const item of seed.questions) {
      const { q, errors } = Q.validate({
        text: item.text, category: item.category, type: 'choice', time_limit_sec: 20,
        options: item.options.map((o) => ({ text: '', percent: o.percent, media: { file: files[o.img], kind: 'image' } })),
      });
      if (errors.length) throw new Error(`${KEY}: ${item.text} – ${errors.join(', ')}`);
      ideas.insertIdea(pack.id, q, null, null, null);
    }
    settings.setJson(KEY, { done: true });
  });
}

module.exports = { run };
