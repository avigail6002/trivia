import Avatar from '../components/Avatar.jsx';
import FitText from '../components/FitText.jsx';
import { useNow } from './hooks.js';

// טבלת השחקנים המחוברים עכשיו בטלפון (מסך ההקרנה, קיצור O). בלי מספרי טלפון – זה מוצג לכל הקהל
const STATUS = {
  active: { icon: '🟢', label: 'במשחק' },
  eliminated: { icon: '❄', label: 'הודח' },
  gallery: { icon: '🪑', label: 'ביציע' },
  spectator: { icon: '👀', label: 'צופה' },
};

export function sinceText(ms, now) {
  if (!ms) return '';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return 'עכשיו';
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} דק׳` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} שע׳`;
}

export default function OnlinePanel({ players, onClose }) {
  const now = useNow(5000);
  const list = [...players].sort((a, b) => Number(b.online) - Number(a.online) || String(a.name).localeCompare(String(b.name), 'he'));
  const on = players.filter((p) => p.online).length;
  return (
    <div className="sx-online" onClick={onClose} role="dialog" aria-label="מחוברים עכשיו">
      <div className="sx-online-in" onClick={(e) => e.stopPropagation()}>
        <div className="sx-online-head">
          <h2>📞 מחוברים עכשיו</h2>
          <span className="sx-online-count"><b>{on}</b> מתוך {players.length} שחקנים</span>
          <button type="button" className="sx-rm-btn" onClick={onClose}>סגירה <kbd>Esc</kbd></button>
        </div>
        <ol className="sx-online-list">
          {list.map((p) => {
            const st = STATUS[p.status] || STATUS.active;
            return (
              <li key={p.id} className={p.online ? 'is-on' : 'is-off'}>
                <span className="sx-online-dot" aria-label={p.online ? 'מחובר' : 'לא מחובר'} />
                <Avatar avatar={p.avatar || {}} name={p.name} size={40} />
                <span className="sx-online-txt">
                  <FitText as="b" className="sx-online-name" min={0.6}>{p.name}</FitText>
                  <small>{p.online ? `מחובר · ${sinceText(p.online_since, now)}` : 'לא בשיחה'}</small>
                </span>
                <span className="sx-online-st">{st.icon} {st.label}</span>
              </li>
            );
          })}
          {!players.length && <li className="is-empty">עוד לא הצטרפו שחקנים</li>}
        </ol>
      </div>
    </div>
  );
}
