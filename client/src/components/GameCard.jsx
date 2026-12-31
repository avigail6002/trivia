import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { STATUS, baseType, isBoomKind, kindOf } from '../admin/heat.js';
import { groupChapters } from '../admin/flow.jsx';
import { PLAN_LABEL, screenUrl } from './format.js';
import GameLogo from './GameLogo.jsx';
import JoinCode from './JoinCode.jsx';
import { LogoIcon } from './Logo7Boom.jsx';
import { topicCover } from './PackCover.jsx';

const count = (n, one, many) => (n === 1 ? one : <><b>{n}</b> {many}</>);

// כרטיס של משחק שלי (pages/Games.jsx). d – פרטי המשחק המלאים (null – עוד נטענים). onPublish – רק למנהלת
export default function GameCard({ game: g, details: d, showOwner = false, showId = false, onPublish = null, onDelete }) {
  const items = d?.items || [];
  const chapters = items.length ? groupChapters(items) : [];
  const photo = topicCover(g.name);
  return (
    <article className="my-game">
      <header>
        <span className={`mg-pic ${d?.settings?.logo ? 'is-own' : ''}`}>
          {d?.settings?.logo ? <GameLogo file={d.settings.logo} view={d.settings.logo_view} />
            : photo ? <img src={photo} alt="" loading="lazy" /> : <LogoIcon size={46} />}
        </span>
        <div className="mg-title">
          <h3><Link to={`/games/${g.id}/edit`}>{g.name}</Link></h3>
          <p>
            <span className={`mg-status is-${g.status}`}>{STATUS[g.status]}</span>
            {g.plan && <span>{PLAN_LABEL[g.plan] || g.plan}{g.max_players ? `, עד ${g.max_players}` : ''}</span>}
            {showId && <span>#{g.id}</span>}
          </p>
          {showOwner && g.owner_email && <p className="owner-email" dir="ltr" title="בעל המשחק">{g.owner_email}</p>}
        </div>
      </header>

      <HeatPath chapters={chapters} />
      <p className="mg-facts">
        {g.question_count ? <span>{count(g.question_count, 'שאלה אחת', 'שאלות')}</span> : <span>עוד אין שאלות</span>}
        {chapters.length > 0 && <span>{count(chapters.length, 'פרק אחד', 'פרקים')}</span>}
        {g.unfinished > 0 && g.status === 'draft' && <Link className="needs-edit" to={`/games/${g.id}/edit`}>✎ {g.unfinished === 1 ? 'שאלה אחת מחכה לתשובה' : `${g.unfinished} שאלות מחכות לתשובה`}</Link>}
        {g.player_count > 0 && <span>{count(g.player_count, 'משתתף אחד', 'משתתפים')}</span>}
        <span className="mg-code">קוד <JoinCode code={g.join_code} /></span>
      </p>

      <footer>
        <Link className="rc-take" to={`/host/${g.id}`}>לוח המנחה</Link>
        <Link className="mg-edit" to={`/games/${g.id}/edit`}>עריכה</Link>
        <More name={g.name}>
          <a href={screenUrl(g.id, d?.screen_key)} target="_blank" rel="noreferrer">מסך ההקרנה</a>
          <Link to={`/games/${g.id}/report`}>יומן ותוצאות</Link>
          {onPublish && items.length > 0 && <button type="button" onClick={onPublish}>פרסום כמשחק מוכן</button>}
          <button type="button" className="is-del" onClick={onDelete}>מחיקה</button>
        </More>
      </footer>
    </article>
  );
}

// מהלך המשחק: כל שאלה היא מקטע, מהקור בתחילת הפרק אל החום שלפני הבום
const STOPS = ['#8CCBEF', '#CFE4EC', '#FBDDA0', '#FFB04A', '#FF7A1F'];
const mix = (t) => {
  const at = t * (STOPS.length - 1); const k = Math.min(Math.floor(at), STOPS.length - 2);
  return `color-mix(in srgb, ${STOPS[k + 1]} ${Math.round((at - k) * 100)}%, ${STOPS[k]})`;
};
function HeatPath({ chapters }) {
  if (!chapters.length) return <div className="mg-path is-empty" aria-hidden="true"><span><i /></span></div>;
  return (
    <div className="mg-path" aria-hidden="true">
      {chapters.map((ch) => (
        <span key={ch.number} style={{ flexGrow: ch.items.length }}>
          {ch.items.map((it, i) => {
            const type = it.question?.type ?? it.type;
            if (isBoomKind(kindOf(type, it.mode ?? it.question?.mode))) return <em key={i}>{baseType(type) === 'mines' ? '💣' : '💥'}</em>;
            return <i key={i} style={{ background: mix(ch.items.length > 1 ? i / (ch.items.length - 1) : 0) }} />;
          })}
        </span>
      ))}
    </div>
  );
}

// הפעולות שלא צריך בכל יום: תפריט קטן. נסגר בבחירה, בלחיצה מחוץ לו וב-Escape
export function More({ name, children }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const btn = useRef(null);
  const id = useId();
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div className="mg-more" ref={box}>
      <button type="button" ref={btn} className="mg-dots" aria-expanded={open} aria-controls={id} aria-label={`עוד פעולות: ${name}`} onClick={() => setOpen((o) => !o)}><i /><i /><i /></button>
      {open && <div className="mg-menu" id={id} onClick={() => setOpen(false)}>{children}</div>}
    </div>
  );
}
