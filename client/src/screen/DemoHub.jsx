import '../styles/squads.css';

// ===== /screen/demos – כל הדמיות מסך ההקרנה במקום אחד =====
// משחק יחידים (כמו היום + שאלת סיום פרק לבחירה) · משחק קבוצות (2–12 קבוצות, עד 60 שחקנים בכל קבוצה)

const SOLO = [
  { href: '/screen/demo', icon: '🎬', t: 'הערב המלא', d: 'שאלות, הדחות ובום מספר – המשחק של היום' },
  { href: '/screen/demo-solo?boom=number', icon: '🔢', t: 'בום מספר', d: 'מתחממים ומתקררים עד שפוגעים במספר הסודי' },
  { href: '/screen/demo-solo?boom=word', icon: '🔤', t: 'בום מילה – חדש', d: '"המטרה": המשבצות באמצע, מי שמתחמם מתקרב אליהן' },
  { href: '/screen/demo-solo?boom=mines', icon: '💣', t: 'שדה מוקשים', d: 'תשובה נכונה – ממשיכים, מוקש – קופאים' },
];

const SIZES = [
  { teams: 2, per: 3, t: 'מעט', d: '2 קבוצות × 3 שחקנים' },
  { teams: 4, per: 8, t: 'ערב רגיל', d: '4 קבוצות × 8 שחקנים' },
  { teams: 8, per: 20, t: 'אולם מלא', d: '8 קבוצות × 20 שחקנים' },
  { teams: 12, per: 60, t: 'המקסימום', d: '12 קבוצות × 60 שחקנים = 720' },
];

const VARIANTS = [
  { q: 'teams=4&per=8&boom=number&pick=best&x=2', t: 'בום מספר · 2 מצטיינים מכל קבוצה' },
  { q: 'teams=6&per=12&boom=word&pick=draw&x=2', t: 'בום מילה · הגרלה של 2 מכל קבוצה' },
  { q: 'teams=3&per=10&boom=mines&pick=list&x=2', t: 'שדה מוקשים · מרשימה של המנחה' },
  { q: 'teams=12&per=60&boom=word&pick=best&x=1', t: 'בום מילה · 12 נציגים (אחד מכל קבוצה)' },
  { q: 'teams=4&per=40&boom=mines&pick=draw&x=3', t: 'שדה מוקשים · 12 שחקני גמר' },
  { q: 'teams=4&per=20&boom=number&pick=draw&x=4', t: 'בום מספר · 16 שחקני גמר (המקסימום)' },
];

// קפיצה ישירה למסך מסוים (בגודל "ערב רגיל")
const SCREENS = [
  ['lobby', 'לובי והתחלקות'], ['q1-open', 'מענה – אמריקאית'], ['q1-rev', 'חשיפה – מסלולי הקבוצות'], ['q1-table', 'טבלת הקבוצות'],
  ['q2-rev', 'חשיפת סקר'], ['q4-open', 'מענה – מילה'], ['pick', 'בחירת שחקני הגמר'], ['boom', 'הגמר'], ['end', 'סוף הפרק'], ['podium', 'בימת הקבוצות'],
];

export default function DemoHub() {
  return (
    <div className="dh" dir="rtl">
      <header className="dh-head">
        <h1>הדמיות מסך ההקרנה</h1>
        <p>בכל הדמיה: רווח / חיצים – מעבר בין השלבים · P – ריצה עצמית · F – מסך מלא · H – כל הקיצורים</p>
      </header>

      <section className="dh-sec">
        <h2>👤 משחק יחידים</h2>
        <p className="dh-sub">כמו היום. בסוף הפרק – שאלת סיום לבחירה: בום מספר, בום מילה או שדה מוקשים.</p>
        <div className="dh-grid">
          {SOLO.map((c) => (
            <a key={c.href} className="dh-card" href={c.href}>
              <span className="dh-ic">{c.icon}</span>
              <b>{c.t}</b>
              <small>{c.d}</small>
            </a>
          ))}
        </div>
      </section>

      <section className="dh-sec">
        <h2>👥 משחק קבוצות</h2>
        <p className="dh-sub">
          כל שחקן עונה פעם אחת · הניקוד של הקבוצה = הממוצע של החברים בה (מי שלא ענה – 0) · בסוף הפרק נציגי הקבוצות עולים לגמר,
          והבונוס הולך לקבוצה של המנצח/ת. בתוך ההדמיה אפשר לשנות הכול מהבוררים שבפינה.
        </p>
        <div className="dh-grid">
          {SIZES.map((c) => (
            <a key={c.d} className="dh-card is-squad" href={`/screen/demo-squads?teams=${c.teams}&per=${c.per}`}>
              <span className="dh-ic">{c.teams}×{c.per}</span>
              <b>{c.t}</b>
              <small>{c.d}</small>
            </a>
          ))}
        </div>
        <h3>שאלת הסיום ובחירת שחקני הגמר</h3>
        <div className="dh-list">
          {VARIANTS.map((v) => <a key={v.q} href={`/screen/demo-squads?${v.q}`}>{v.t}</a>)}
        </div>
        <h3>קפיצה למסך מסוים</h3>
        <div className="dh-list">
          {SCREENS.map(([id, t]) => <a key={id} href={`/screen/demo-squads?teams=4&per=8&step=${id}&play=0`}>{t}</a>)}
        </div>
      </section>

      <section className="dh-sec">
        <h2>🔥 עוד הדמיות</h2>
        <div className="dh-list">
          <a href="/screen/demo-teams">אש נגד קרח (במסך החי)</a>
          <a href="/screen/demo-fireice">אש נגד קרח – רעיון</a>
          <a href="/screen/demo-mines">שדה מוקשים – רעיון</a>
          <a href="/screen/demo50">50 שחקנים</a>
          <a href="/screen/reel">ההדמיה המהירה של דף הבית</a>
        </div>
      </section>
    </div>
  );
}
