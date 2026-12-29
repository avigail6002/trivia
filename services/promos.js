// פרסום משחקים מוכנים למבקרים באתר: הרצועה בדף הבית, הכרטיס בתוך מאמר בבלוג והשורה בדף ההרשמה.
// ההגדרות – על המשחק המוכן עצמו (idea_packs: home, promo, free_players), ונערכות בניהול ← רשימות רעיונות ← "הקפצה ופרסום"
const ideas = require('./ideas');
const groups = require('./packGroups');

const HOME_MAX = 4;

// שאלה אחת לטעימה: שאלה אמריקאית מהמשחק – זו שנבחרה, או הראשונה. התשובה נשלחת איתה (זו טעימה, לא משחק)
function teaser(pack) {
  const pick = pack.promo.tease_id;
  if (pick === 0) return null;
  const list = ideas.packQuestions(pack.id).filter((q) => q.type === 'choice');
  const q = list.find((x) => x.id === pick) || list[0];
  if (!q) return null;
  const best = Math.max(...q.options.map((o) => Number(o.percent) || 0));
  return { text: q.text, options: q.options.map((o) => o.text), right: q.options.findIndex((o) => (Number(o.percent) || 0) === best) };
}

const view = (p) => ({
  id: p.id, title: p.promo.title || p.title, name: p.title, text: p.promo.text ?? p.description, cta: p.promo.cta || '',
  theme: ideas.PROMO_THEMES.includes(p.promo.theme) ? p.promo.theme : ideas.PROMO_THEMES[0],
  label: p.boost_label, free_players: p.free_players, questions: p.question_count || 0, tease: teaser(p), cover: p.promo.cover || '',
});

// כמה משחקים תחת כותרת אחת – כרטיס אחד: { id: 'g1', games: [...] }
const home = () => groups.collect(ideas.listPacks({ activeOnly: true, kind: 'game' }).filter((p) => p.on_home && p.question_count)).slice(0, HOME_MAX)
  .map((x) => (x.pack ? view(x.pack) : {
    id: `g${x.group.id}`, title: x.group.title, name: x.group.title, text: x.group.text, theme: x.group.theme, label: x.games[0].boost_label, games: x.games.map(view), cover: x.games.find((p) => p.promo.cover)?.promo.cover || '',
  }));

// משחק מוכן פעיל אחד, גם אחרי שהפרסום בדף הבית נגמר (מאמר נשאר באתר כל השנה)
function card(id) {
  const p = ideas.getPack(id);
  return p && p.active && p.kind === 'game' && p.question_count ? view(p) : null;
}

// משחקים מוכנים שחינם לקבוצה קטנה – כרטיס בדף המחירים. promo.pricing: false – הוסתר משם בניהול
const priceCard = (p) => ({
  id: p.id, title: p.promo.price_title || `${p.title} חינם`, players: p.promo.price_players || (p.free_players === 2 ? 'לשני משתתפים' : `עד ${p.free_players} משתתפים`),
  text: p.promo.price_text ?? p.promo.text ?? p.description, cta: p.promo.cta || '',
});
const freeGames = () => ideas.listPacks({ activeOnly: true, kind: 'game' }).filter((p) => p.free_players > 0 && p.question_count);
const free = () => freeGames().filter((p) => p.promo.pricing !== false).map(priceCard);
// לניהול: גם כרטיסים שהוסתרו
const freeCards = () => freeGames().map((p) => ({ ...priceCard(p), show: p.promo.pricing !== false }));

module.exports = { home, card, view, free, freeCards };
