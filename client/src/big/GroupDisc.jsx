// העיגול של קבוצה: התמונה שלה, ובלי תמונה – המספר, בגוון של הקבוצה
export default function GroupDisc({ group, n, src = null, size = 56 }) {
  const img = src || (group.file && `/brand-assets/${encodeURIComponent(group.file)}`);
  return (
    <span className="gdisc" style={{ '--g': group.color, '--s': `${size}px` }} aria-hidden="true">
      {img ? <img src={img} alt="" /> : <b>{n ?? group.position}</b>}
    </span>
  );
}
