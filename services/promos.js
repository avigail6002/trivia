// פרסום משחקים מוכנים למבקרים באתר: הרצועה בדף הבית, הכרטיס בתוך מאמר בבלוג והשורה בדף ההרשמה.
// ההגדרות – על המשחק המוכן עצמו (idea_packs: home, promo, free_players), ונערכות בניהול ← רשימות רעיונות ← "הקפצה ופרסום"
const ideas = require('./ideas');
const groups = require('./packGroups');

const HOME_MAX = 4;

// שאלה אחת לטעימה: שאלה אמריקאית מהמשחק – זו שנבחרה, או הראשונה. התשובה נשלחת איתה (זו טעימה, לא משחק)
function teaser(pack) {
  const pick = pack.promo.tease_id;
  if (pick === 0) return null;
  const list = ideas.packQuestions(pack.id).filter((q) => q.type === 'choice' && q.options.every((o) => o.text && !o.media));   // הטעימה בדף היא טקסט בלבד
  const q = list.find((x) => x.id === pick) || list[0];
  if (!q) return null;
  const best = Math.max(...q.options.map((o) => Number(o.percent) || 0));
  return { text: q.text, options: q.options.map((o) => o.text), right: q.options.findIndex((o) => (Number(o.percent) || 0) === best) };
}

const view = (p) => ({
  id: p.id, title: p.promo.title || p.title, name: p.title, text: p.promo.text ?? p.description, cta: p.promo.cta || '',
  label: p.boost_label, free_players: p.free_players, questions: p.question_count || 0, tease: teaser(p), 
  cover: p.promo.cover || '', cover_view: p.promo.cover_view || null, category: p.category, about: p.description,   // בלי תמונה שנבחרה – לפי הנושא (PackCover.jsx)
});

// כמה משחקים תחת כותרת אחת – כרטיס אחד: { id: 'g1', games: [...] }
const home = () => groups.collect(ideas.listPacks({ activeOnly: true, kind: 'game' }).filter((p) => p.on_home && p.question_count)).slice(0, HOME_MAX)
  .map((x) => {
    if (x.pack) return view(x.pack);
    // התמונה: מה שנבחר לכותרת, ואם לא נבחר – של המשחק הראשון שנבחרה לו תמונה
    const from = x.group.cover ? x.group : x.games.find((p) => p.promo.cover)?.promo;
    return { id: `g${x.group.id}`, title: x.group.title, name: x.group.title, text: x.group.text, label: x.games[0].boost_label, games: x.games.map(view), cover: from?.cover || '', cover_view: from?.cover_view || null };
  });

// משחק מוכן פעיל אחד, גם אחרי שהפרסום בדף הבית נגמר (מאמר נשאר באתר כל השנה)
function card(id) {
  const p = ideas.getPack(id);
  return p && p.active && p.kind === 'game' && p.question_count ? view(p) : null;
}

module.exports = { home, card, view };
