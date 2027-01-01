import Logo7Boom from '../components/Logo7Boom.jsx';
import GameLogo from '../components/GameLogo.jsx';
import { FIRE_ICE, backdropUrl } from './backdrops.js';
import WAIT_PAGE from '../../../shared/wait-page.json';
import '../styles/wait.css';

// דף ההמתנה: מכסה את מסך ההקרנה בזמן ההתארגנות (kind: before), בעצירה באמצע (break), ומסך הסיום אחרי המנצחים (end).
// page – הטקסטים המלאים (state.wait_page, מהשרת: נוסח המשחק על גבי הנוסח הכללי).
// כל המידות יחסיות לרוחב הדף עצמו, ולכן אותו רכיב משמש גם לתצוגה המקדימה בעריכה (components/WaitEdit.jsx)
export default function WaitPage({ kind, page, settings, phone, code }) {
  const { title, text, backdrop } = page[kind];
  const join = kind === 'before' && page.join && phone && code;
  const back = backdrop || settings?.backdrop || '';
  return (
    <div className="wt" role="status">
      <div className="wt-bg" style={{ backgroundImage: `url(${backdropUrl(back) || FIRE_ICE})` }} aria-hidden />
      <div className="wt-in">
        <div className="wt-logo"><Logo7Boom animated="loop" rest={4000} height={300} /></div>
        <h1>{title}</h1>
        {text && <p>{text}</p>}
        {join && (
          <dl className="wt-join">
            <div><dt>מתקשרים</dt><dd dir="ltr">{phone}</dd></div>
            <div><dt>ומקישים קוד</dt><dd dir="ltr">{code}</dd></div>
          </dl>
        )}
      </div>
      {kind === 'end' && page.site && <div className="wt-site" dir="ltr">{WAIT_PAGE.site}</div>}
      {settings?.logo && <GameLogo file={settings.logo} view={settings.logo_view} className="wt-own" alt="הלוגו של המשחק" />}
    </div>
  );
}
