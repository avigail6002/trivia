import { bandOf, QTYPES, typeOf } from '../admin/heat.js';

// תג חום: צבע לפי מדרגת הטמפרטורה, עם האחוז ושם המדרגה
export function HeatChip({ percent, showName = true, text, className = '', title }) {
  const b = bandOf(percent);
  return (
    <span
      className={`heat-chip ${className}`}
      style={{ background: b.color, color: b.ink }}
      title={title ?? (text ? `${text} · ${percent}%` : b.name)}
    >
      {text && <span className="heat-chip-text">{text}</span>}
      <b>{percent}%</b>
      {showName && <span className="heat-chip-name">{b.name}</span>}
    </span>
  );
}

// תג סוג שאלה (אמריקאית / מספרית / סקר / בום)
export function TypeBadge({ type, short = false }) {
  const k = typeOf(type);
  const t = QTYPES[k] || QTYPES.choice;
  return <span className={`type-badge type-${k}`} title={t.desc}>{t.icon}{short ? '' : ` ${t.label}`}</span>;
}
