import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useGameState } from '../live.js';
import ScreenStage from '../screen/ScreenStage.jsx';
import DemoBar from '../screen/DemoBar.jsx';
import ScreenRemote from '../screen/ScreenRemote.jsx';
import Logo7Boom from '../components/Logo7Boom.jsx';
import { SCENARIOS, useDemo } from '../screen/demo.js';
import { useLeft } from '../screen/hooks.js';
import { normalizeSnapshot } from '../screen/normalize.js';
import { sound } from '../screen/sound.js';
import '../styles/screen.css';

// מסך ההקרנה באולם. נפתח עם מפתח המסך (?k=) בלי כניסה, ולא מציג תשובות עד החשיפה.
// /screen/demo, /screen/demo50 – מצבי הדגמה עם נתונים מדומים, ללא שרת.
export default function Screen() {
  const { id } = useParams();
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
          <div className="sx-logo"><Logo7Boom animated height={64} /></div>
          <p>{error || 'טוען…'}</p>
        </div>
      </div>
    );
  }
  return <ScreenStage state={snap} left={left} serverNow={serverNow} overlay={<ScreenRemote id={id} />} />;
}

function DemoScreen({ scenario }) {
  // בהדגמה: צלילים ומנגינה פועלים כברירת מחדל (הדפדפן מפעיל אותם בלחיצה / הקשה הראשונה)
  // (נקבע כבר בציור הראשון – לפני שהרכיבים הפנימיים, כמו כפתורי הצליל, מתחילים לפעול)
  useState(() => sound.demoDefaults());
  useEffect(() => { sound.unlock(); }, []);
  const demo = useDemo(scenario);
  const snap = useMemo(() => normalizeSnapshot(demo.state), [demo.state]);
  const left = useLeft(snap, demo.now);
  return <ScreenStage state={snap} left={left} serverNow={demo.now} demoBar={<DemoBar demo={demo} />} />;
}
