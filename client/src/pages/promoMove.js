// המעבר מפרסומת הצד אל הדף שלה: הפרסומת עצמה גדלה והופכת לכרטיס של המשחק, והדף מתחלף סביבה בעדינות (View Transitions).
// דפדפן בלי תמיכה, או מי שביקש פחות תנועה – מעבר רגיל. ה-CSS: ‎.ln-root .pr-ad ו-‎::view-transition-…(promo) ב-landing.css
export function openPromo(ad, targetId, go) {
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { go(); return; }
  ad.style.viewTransitionName = 'promo';
  let card = null;
  const done = () => { if (card) card.style.viewTransitionName = ''; ad.style.viewTransitionName = ''; document.documentElement.classList.remove('is-promo-move'); };
  document.documentElement.classList.add('is-promo-move');
  try {
    const t = document.startViewTransition(() => new Promise((resolve) => {
      go();
      const until = Date.now() + 1500;
      const look = () => {
        card = document.getElementById(targetId);
        if (!card && Date.now() < until) { setTimeout(look, 16); return; }
        ad.style.viewTransitionName = '';
        if (card) card.style.viewTransitionName = 'promo';
        setTimeout(resolve, 60);   // הגלילה אל הכרטיס כבר קרתה
      };
      look();
    }));
    t.ready.catch(() => {});
    t.finished.then(done, done);
  } catch { done(); }
}
