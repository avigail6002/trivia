export const BOOST_DEFAULT = 'מומלץ עכשיו';

// התווית על כרטיס שהוקפץ לראש (משחק מוכן / רשימת רעיונות)
export default function BoostTag({ label }) {
  return <span className="boost-tag">{label || BOOST_DEFAULT}</span>;
}
