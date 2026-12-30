import { useState } from 'react';
import { Link } from 'react-router';
import BoostTag from '../components/BoostTag.jsx';
import { coverSrc } from '../components/PackCover.jsx';
import { fmtDate } from '../components/format.js';
import { groupPhoto } from './PackGroupForm.jsx';

const until = (day) => (day ? ` עד ${fmtDate(`${day}T00:00`)}` : '');

// איפה מוצג ועד מתי
function promoNote(p) {
  const over = p.boost_until && p.home && !p.on_home && p.active && !p.boosted;
  const where = [p.boosted && 'בראש הרשימה', p.home && 'בדף הבית'].filter(Boolean).join(' ו');
  if (over) return `הפרסום הסתיים ב-${fmtDate(`${p.boost_until}T00:00`)}`;
  return `${where}${until(p.boost_until)}${p.active ? '' : ' · יוצג כשהוא יופעל'}`;
}

// כותרות שכווצו נשארות כך גם אחרי רענון (בדפדפן הזה)
const KEY = 'pack-groups-shut';
const loadShut = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const saveShut = (ids) => { try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* אין אחסון */ } };

// השורות → גושים: משחק בודד, או כותרת משותפת עם כל המשחקים שלה (גם מה שלא מפורסם), במקום של הראשון שבה
function toBlocks(rows, groups) {
  const out = [];
  const seen = new Set();
  for (const p of rows) {
    const g = groups.find((x) => x.id === p.promo?.group);
    if (!g) { out.push({ key: `p${p.id}`, rows: [p], active: p.active, boosted: p.boosted }); continue; }
    if (seen.has(g.id)) continue;
    seen.add(g.id);
    out.push({ key: `g${g.id}`, group: g, rows: rows.filter((x) => x.promo?.group === g.id), active: p.active, boosted: p.boosted });
  }
  return out;
}
const same = (a, b) => a && b && a.boosted === b.boosted && a.active === b.active;
const moved = (list, from, to) => { const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); return next; };

// לפי הסדר שהלקוחות רואים: המפורסמים למעלה (המוקפצים בראשם), ואחריהם מה שלא מפורסם, באפור. מסדרים בחצים או בגרירה, בתוך כל חלק;
// כותרת משותפת זזה עם כל המשחקים שלה, ובתוכה מסדרים אותם ביניהם. fixed – רשימה מסוננת, בלי סידור
export default function PackTable({ title, rows, fixed = false, onReorder, onToggle, onEdit, onCover, onBoost, onRemove, groups = [], onGroup, onUngroup }) {
  const [drag, setDrag] = useState(null);   // { block, row } – row ריק: כל הגוש
  const [shut, setShut] = useState(loadShut);
  const [flipped, setFlipped] = useState(null);   // הכותרת שנפתחה עכשיו – השורות שלה נכנסות בהבלחה
  if (!rows.length) return null;
  const blocks = toBlocks(rows, groups);
  const live = rows.filter((p) => p.active).length;
  const firstOff = blocks.findIndex((b) => !b.active);
  const flip = (id) => { setFlipped(id); setShut((s) => { const next = s.includes(id) ? s.filter((x) => x !== id) : [...s, id]; saveShut(next); return next; }); };

  const canBlock = (a, b) => !fixed && a !== b && same(blocks[a], blocks[b]);
  const canRow = (b, x, y) => !fixed && x !== y && same(blocks[b].rows[x], blocks[b].rows[y]);
  const send = (list) => onReorder(list.flatMap((b) => b.rows));
  const moveBlock = (from, to) => canBlock(from, to) && send(moved(blocks, from, to));
  const moveRow = (b, from, to) => canRow(b, from, to) && send(blocks.map((x, i) => (i === b ? { ...x, rows: moved(x.rows, from, to) } : x)));

  // היעד של גרירה: בתוך אותה כותרת – שורה; אחרת – גוש שלם
  const inRows = (b, r) => drag.row != null && drag.block === b && r != null;
  const dropOk = (b, r) => drag && (inRows(b, r) ? canRow(b, drag.row, r) : drag.row == null && canBlock(drag.block, b));
  const dropOn = (b, r) => ({
    onDragOver: (e) => { if (dropOk(b, r)) e.preventDefault(); },
    onDrop: (e) => { e.preventDefault(); if (dropOk(b, r)) { if (inRows(b, r)) moveRow(b, drag.row, r); else moveBlock(drag.block, b); } setDrag(null); },
  });
  const order = (name, id, from, up, down) => (
    <td className="pack-order">
      <span className="pack-handle" draggable={!fixed} title="גרירה לשינוי הסדר" aria-hidden
        onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); setDrag(from); }} onDragEnd={() => setDrag(null)}>⠿</span>
      <button type="button" className="icon-btn" title="למעלה" aria-label={`${name} – למעלה`} disabled={!up} onClick={up || undefined}>▲</button>
      <button type="button" className="icon-btn" title="למטה" aria-label={`${name} – למטה`} disabled={!down} onClick={down || undefined}>▼</button>
    </td>
  );

  const packRow = (p, b, r, group) => {
    const inside = Boolean(group);
    const up = inside ? canRow(b, r, r - 1) && (() => moveRow(b, r, r - 1)) : canBlock(b, b - 1) && (() => moveBlock(b, b - 1));
    const down = inside ? canRow(b, r, r + 1) && (() => moveRow(b, r, r + 1)) : canBlock(b, b + 1) && (() => moveBlock(b, b + 1));
    const asGroup = inside && p.boosted === group.on && p.home === group.home;   // ההבלטה כמו של הכותרת – כתובה פעם אחת, בכותרת
    const dragging = drag && drag.block === b && (inside ? drag.row === r || drag.row == null : true);
    return (
      <tr key={p.id} {...dropOn(b, inside ? r : null)}
        className={[!p.active ? 'row-off' : p.boosted && !inside && 'row-boosted', inside && 'row-in-group', inside && flipped === group.id && 'row-in', inside && r === blocks[b].rows.length - 1 && 'is-last', dragging && 'is-dragging'].filter(Boolean).join(' ')}>
        {order(p.title, String(p.id), { block: b, row: inside ? r : null }, up, down)}
        <td className="pack-name">
          {p.kind === 'game' && (
            <button type="button" className="pack-thumb" title="שינוי התמונה" aria-label={`${p.title} – שינוי התמונה`} onClick={() => onCover(p)}>
              <img src={coverSrc(p, p.promo?.cover)} alt="" loading="lazy" /><span>שינוי</span>
            </button>
          )}
          <Link className="q-text" to={`/admin/ideas/${p.id}`}>{p.title}</Link>
          {(p.boosted || p.home) && !asGroup && (
            <div className="pack-boost">
              <BoostTag label={p.boost_label} />
              <small>{promoNote(p)}</small>
            </div>
          )}
          {p.free_players > 0 && <span className="badge free-badge">חינם, עד {p.free_players} משתתפים</span>}
          {p.description && <div className="sub-note">{p.description}</div>}
        </td>
        <td className="pack-extra">{p.tags
          ? <span className="pack-tags">{p.tags.topic.map((t) => <span key={t} className="badge badge-cat">{t}</span>)}{p.tags.who.map((t) => <span key={t} className="badge is-who">{t}</span>)}{!p.tags.topic.length && !p.tags.who.length && '—'}</span>
          : p.category ? <span className="badge badge-cat">{p.category}</span> : '—'}</td>
        <td className="pack-extra">{p.question_count || 0}</td>
        <td>
          <label className="switch">
            <input type="checkbox" checked={p.active} onChange={() => onToggle(p)} aria-label={`${p.title} – מפורסם`} />
            <span>{p.active ? 'מפורסם' : 'לא מפורסם'}</span>
          </label>
        </td>
        <td className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onBoost(p)}>{p.kind === 'game' ? 'הקפצה ופרסום' : 'הקפצה'}</button>
          <Link className="btn btn-outline btn-sm" to={`/admin/ideas/${p.id}`}>{p.kind === 'game' ? 'שאלות ועריכה' : 'שאלות'}</Link>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(p)}>{p.kind === 'game' ? 'פרטים ותגיות' : 'שם ותיאור'}</button>
          <button type="button" className="btn btn-danger btn-sm" onClick={() => onRemove(p)}>מחיקה</button>
        </td>
      </tr>
    );
  };

  const groupRow = (block, b) => {
    const g = block.group;
    const open = !shut.includes(g.id);
    const off = g.games.filter((x) => !x.active).length;
    const where = [g.on && 'בראש דף המשחקים', g.home && 'בדף הבית'].filter(Boolean).join(' וגם ');
    return (
      <tr key={block.key} className={`row-group ${open ? 'is-open' : ''} ${drag && drag.block === b && drag.row == null ? 'is-dragging' : ''}`} {...dropOn(b, null)}>
        {order(g.title, block.key, { block: b, row: null }, canBlock(b, b - 1) && (() => moveBlock(b, b - 1)), canBlock(b, b + 1) && (() => moveBlock(b, b + 1)))}
        <td className="pack-name" colSpan={4}>
          <button type="button" className="pack-thumb" title="התמונה בפרסומת" aria-label={`${g.title} – התמונה בפרסומת`} onClick={() => onGroup(g, true)}>
            <img src={groupPhoto(g, block.rows)} alt="" loading="lazy" /><span>שינוי</span>
          </button>
          <button type="button" className="group-flip" aria-expanded={open} onClick={() => flip(g.id)}>
            <i aria-hidden="true" /><b>{g.title}</b><span>{g.games.length} משחקים{off ? `, ${off === g.games.length ? 'כולם לא מפורסמים' : off === 1 ? 'אחד לא מפורסם' : `${off} לא מפורסמים`}` : ''}</span>
          </button>
          <div className="pack-boost">
            {where ? <><BoostTag label={g.label} /><small>{where}{until(g.until)}</small></> : <small>בלי הקפצה</small>}
          </div>
        </td>
        <td className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onGroup(g)}>עריכת הכותרת</button>
          <button type="button" className="btn btn-danger btn-sm" onClick={() => onUngroup(g)}>ביטול הכותרת</button>
        </td>
      </tr>
    );
  };

  return (
    <section className="pack-group" aria-label={title}>
      <h2>{title}</h2>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>סדר</th><th>כותרת</th><th>{rows[0].kind === 'game' ? 'תגיות' : 'קטגוריה'}</th><th>שאלות</th><th>פרסום</th><th /></tr></thead>
          <tbody>
            {blocks.flatMap((block, b) => [
              b === 0 && firstOff !== 0 && <tr key="on" className="pack-split"><td colSpan={6}>מפורסמים ({live})</td></tr>,
              b === firstOff && <tr key="off" className="pack-split"><td colSpan={6}>עוד לא מפורסמים ({rows.length - live})</td></tr>,
              block.group && groupRow(block, b),
              ...(block.group && shut.includes(block.group.id) ? [] : block.rows.map((p, r) => packRow(p, b, r, block.group))),
            ])}
          </tbody>
        </table>
      </div>
    </section>
  );
}
