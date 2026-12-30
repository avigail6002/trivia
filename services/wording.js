// ניסוח אחיד: "לשניים" במקום "לזוג" בתוכן של האתר (משחקים מוכנים, הדפים, הבלוג).
// פעם אחת, רק המילים האלה עצמן – כל שינוי אחר שנעשה בניהול נשאר. משחקים אישיים של לקוחות לא משתנים
const PHRASES = [
  ['משחק לזוג: ערב טריוויה נעים בבית, לשניים', 'משחק לשניים: ערב טריוויה נעים בבית'],
  ['לזוג נשוי', 'לשניים'], ['משחק זוגי לבית', 'משחק לשניים בבית'], ['משחק זוגי', 'משחק לשניים'],
  ['משחקים בזוגות', 'משחקים בשניים'], ['או זוג חברים', 'או חברים'], ['לשחק עם זוג נוסף', 'לשחק עם חברים נוספים'],
];
const two = (text) => PHRASES.reduce((t, [from, to]) => t.replaceAll(from, to), String(text ?? ''))
  .replace(/(?<![א-ת])(ו?)לזוג(?:ות)?(?![א-ת])/g, '$1לשניים');

function run() {
  const settings = require('./settings');
  if (settings.getJson('wording_two_1', null)) return;
  const { db } = require('../db');
  require('./game').tx(() => {
    const fix = (table, cols, where = '1 = 1') => {
      for (const row of db.prepare(`SELECT id, ${cols.join(', ')} FROM ${table} WHERE ${where}`).all()) {
        for (const c of cols) {
          if (row[c] && two(row[c]) !== row[c]) db.prepare(`UPDATE ${table} SET ${c} = ? WHERE id = ?`).run(two(row[c]), row.id);
        }
      }
    };
    fix('idea_packs', ['title', 'description', 'promo']);
    // בשאר המאמרים "לזוג" הוא החתן והכלה, ולכן רק שני אלה
    fix('blog_posts', ['content'], `slug IN ('trivia-for-couples', 'tu-bishvat-trivia')`);
    for (const key of ['landing', 'pack_groups']) {
      const v = settings.getJson(key, null);
      if (v && two(JSON.stringify(v)) !== JSON.stringify(v)) settings.setJson(key, JSON.parse(two(JSON.stringify(v))));
    }
    settings.setJson('wording_two_1', { done: true });
  });
}

module.exports = { two, run };
