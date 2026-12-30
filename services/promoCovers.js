// תמונה אחת לכל משחק מוכן ולכל כותרת, מאותה גלריה: בפרסומת, בדף "משחקים מוכנים" ואצל הלקוחות.
// פעם אחת: מה שפורסם עם "עיצוב" (הגלריה הנפרדת שהייתה לפרסומת) עובר לתמונה המתאימה בגלריה המשותפת. תמונה שנבחרה נשארת
const SAME = { blossom: 'shvat', rings: 'duo', candles: 'shabbat', gold: 'rings', frost: 'icespark', sparkle: 'sparkle', stars: 'stars', tulips: 'tulips', sea: 'sea', brook: 'brook', autumn: 'autumn', snow: 'snow' };
const SCENES = ['chess', 'books', 'clocks', 'science', 'mystery', 'voyage', 'table', 'party', 'toys', 'harvest', 'boom'];
const coverOfTheme = (theme) => SAME[theme] || (SCENES.includes(theme) ? `t-${theme}` : '');

function run() {
  const settings = require('./settings');
  if (settings.getJson('promo_covers_1', null)) return;
  const { db } = require('../db');
  const ideas = require('./ideas');
  require('./game').tx(() => {
    const games = ideas.listPacks({ activeOnly: false, kind: 'game' });
    const groups = settings.getJson('pack_groups', null) || [];
    for (const g of groups) {
      const picked = games.some((p) => p.promo.group === g.id && p.promo.cover);
      if (g.cover === 'theme' || (!g.cover && !picked)) g.cover = coverOfTheme(g.theme);
      delete g.theme;
    }
    if (groups.length) settings.setJson('pack_groups', groups);
    for (const p of games) {
      const { theme, ...promo } = p.promo;
      if (theme === undefined) continue;
      if (!promo.cover && !promo.group && (p.boosted || p.home) && coverOfTheme(theme)) promo.cover = coverOfTheme(theme);
      db.prepare('UPDATE idea_packs SET promo = ? WHERE id = ?').run(JSON.stringify(promo), p.id);
    }
    settings.setJson('promo_covers_1', { done: true });
  });
}

module.exports = { run };
