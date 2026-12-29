import { Suspense, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useGameState } from '../live.js';
import { lazyPage } from '../lazyPage.jsx';
import { RequireAdmin } from '../auth.jsx';
import ScreenStage from '../screen/ScreenStage.jsx';
import DemoBar from '../screen/DemoBar.jsx';
import ScreenRemote from '../screen/ScreenRemote.jsx';
import Logo7Boom from '../components/Logo7Boom.jsx';
import { SCENARIOS as BASE_SCENARIOS, useDemo } from '../screen/demo.js';
import { DRAW_SCENARIOS } from '../screen/demoDraw.jsx';
import { TEAM_SCENARIOS } from '../screen/demoTeams.jsx';
import { SQUAD_SCENARIOS } from '../screen/demoSquads.jsx';
import { MODE_SCENARIOS, SOLO_SCENARIOS } from '../screen/demoSolo.jsx';
import DemoHub from '../screen/DemoHub.jsx';
import MinesDemo from '../screen/MinesDemo.jsx';
import { useLeft } from '../screen/hooks.js';
import { normalizeSnapshot } from '../screen/normalize.js';
import { sound } from '../screen/sound.js';
import '../styles/screen.css';
import Loading from '../components/Loading.jsx';

// /screen/demo-draw – הדמיית הגרלה (פרק בלי הדחות) · /screen/demo-teams – "אש נגד קרח" במסך החי (?per=2–60)
// /screen/demo-squads – משחק קבוצות (2–12 קבוצות) · /screen/demo-solo – משחק יחידים עם שאלת סיום לבחירה · /screen/demos – כל ההדמיות
// /screen/demo-modes?q=number|word&mode=boom|individual|team – שאלה אחת, שלושה אופנים (ציבורי: דף "השאלות המיוחדות" ו"איך זה נראה" בעורך)
// /screen/demo-fireice(-word) – ניחוש קבוצתי (ניחוש אחד לשחקן, ממוצע הקבוצה) – אותה הדמיה, גם עם ‎#q= מהניהול
const SCENARIOS = { ...BASE_SCENARIOS, ...DRAW_SCENARIOS, ...TEAM_SCENARIOS, ...SQUAD_SCENARIOS, ...SOLO_SCENARIOS, ...MODE_SCENARIOS };
// הדמיות התפיסה החדשה (יחידים / קבוצות מרובות) – כרגע למנהלת בלבד. הקישור: ניהול מערכת ← משחקים ← הדמיות מסך.
// לא מחובר/ת – לדף הכניסה (ומשם חזרה לכאן); לקוח – לאזור האישי
const ADMIN_DEMOS = new Set(['demos', 'demo-squads', 'demo-solo']);
// הרעיון הראשון של "אש נגד קרח" (מירוץ: מנחשים שוב ושוב, פגיעה מנצחת) – עצמאית, בלי שרת. החוק בפועל – demo-fireice
const FireIceDemo = lazyPage(() => import('../screen/FireIceDemo.jsx'));
// /screen/reel – ההדמיה המהירה של דף הבית (נטענת בנפרד: כוללת גם את שדה המוקשים ואש נגד קרח)
const Reel = lazyPage(() => import('../screen/Reel.jsx'));

// מסך ההקרנה באולם. נפתח עם מפתח המסך (?k=) בלי כניסה, ולא מציג תשובות עד החשיפה.
// /screen/demo, /screen/demo50 – מצבי הדגמה עם נתונים מדומים, ללא שרת.
export default function Screen() {
  const { id } = useParams();
  if (ADMIN_DEMOS.has(id)) {
    return <RequireAdmin>{id === 'demos' ? <DemoHub /> : <DemoScreen key={id} scenario={SCENARIOS[id]} />}</RequireAdmin>;
  }
  if (id === 'reel') return <Suspense fallback={null}><Reel /></Suspense>;
  if (id === 'demo-mines') return <MinesDemo />;   // הדמיית רעיון: "שדה מוקשים" (עצמאית, בלי שרת)
  if (id === 'demo-fireice-race' || id === 'demo-fireice-race-word') {
    return <Suspense fallback={null}><FireIceDemo key={id} content={id === 'demo-fireice-race-word' ? 'word' : 'full'} /></Suspense>;
  }
  return SCENARIOS[id] ? <DemoScreen key={id} scenario={SCENARIOS[id]} /> : <LiveScreen id={id} />;
}

function LiveScreen({ id }) {
  // מפתח המסך מגיע בקישור מלוח המנחה (?k=…). בלעדיו – רק בעל המשחק המחובר רואה את המסך
  const [params] = useSearchParams();
  const k = params.get('k') || '';
  const { state, error, serverNow: liveNow } = useGameState(`/api/screen/${id}${k ? `?k=${encodeURIComponent(k)}` : ''}`, id, k);
  const snap = useMemo(() => normalizeSnapshot(state), [state]);
  // מוקפא: השעון "עומד" ברגע ההקפאה, כך שכל הטיימרים על המסך קופאים
  const pausedAt = snap?.paused?.at ?? null;
  const serverNow = useMemo(() => (pausedAt ? () => pausedAt : liveNow), [pausedAt, liveNow]);
  const left = useLeft(snap, serverNow);
  if (!snap) {
    return (
      <div className="sx-root sx-loading">
        <div className="sx-bg" aria-hidden><i /><i /><i /></div>
        <div className="sx-loading-in">
          <div className="sx-logo"><Logo7Boom animated="loop" height={64} /></div>
          <p>{error || <Loading inline />}</p>
        </div>
      </div>
    );
  }
  return <ScreenStage state={snap} left={left} serverNow={serverNow} overlay={<ScreenRemote id={id} />} />;
}

// צילומים אמיתיים במקום האייקונים המצוירים (בסקיצה: לפי סדר השחקנים)
const PHOTOS = ['lion', 'owl', 'books', 'clock', 'parrot', 'guitar', 'penguin', 'giraffe', 'camera', 'apple', 'flamingo', 'pome', 'chest'];
// שאלת התמונה בהדגמה: צילום אמיתי במקום הציור (id 204 – העכביש המצויר)
const BEE = { text: 'כמה רגליים יש לדבורה?', opts: ['6', '8', '10', '4'], media: { url: '/real/bee.webp', caption: 'רמז: גם לנמלה ולפרפר יש אותו מספר' } };
const realQuestion = (q) => (q?.id !== 204 ? q : {
  ...q, text: q.text && BEE.text, options: q.options.map((o, i) => ({ ...o, text: BEE.opts[i] })), media: q.media && { ...q.media, ...BEE.media },
});
const realPlayers = (s) => ({ ...s, question: realQuestion(s.question), players: s.players.map((p) => ({ ...p, avatar: { url: `/real/${PHOTOS[(p.id - 1) % PHOTOS.length]}.webp`, text: null, color: null } })) });

function DemoScreen({ scenario }) {
  // בהדגמה: צלילים ומנגינה פועלים כברירת מחדל (הדפדפן מפעיל אותם בלחיצה / הקשה הראשונה)
  // (נקבע כבר בציור הראשון – לפני שהרכיבים הפנימיים, כמו כפתורי הצליל, מתחילים לפעול)
  useState(() => sound.demoDefaults());
  useEffect(() => { sound.unlock(); }, []);
  // תרחיש עם בקר משלו (demo-teams – מונע זמן); אחרת הבקר הרגיל. קבוע לכל תרחיש (DemoScreen נבנה מחדש לפי key)
  const useScenario = scenario.useDemo || useDemo;
  const demo = useScenario(scenario);
  const [query] = useSearchParams();
  const real = query.get('look') === 'real';   // סקיצה: המראה הריאליסטי (RealScene.jsx)
  const mist = query.get('look') === 'mist';   // סקיצה: המראה הערפילי (MistScene.jsx)
  const snap = useMemo(() => { const s = normalizeSnapshot(demo.state); return real ? realPlayers(s) : s; }, [demo.state, real]);
  const left = useLeft(snap, demo.now);
  const Overlay = scenario.Overlay;   // שכבה של תרחיש (למשל סצנת ההגרלה ב-demo-draw)
  const [params] = useSearchParams();
  const bar = params.get('bar') !== '0';   // ?bar=0 – בלי סרגל ההדגמה ובלי שכבת התרחיש (לצילומי מסך)
  return (
    <ScreenStage
      state={snap} left={left} serverNow={demo.now} real={real} mist={mist}
      overlay={Overlay && bar ? <Overlay demo={demo} /> : null} demoBar={bar ? <DemoBar demo={demo} /> : null}
    />
  );
}
