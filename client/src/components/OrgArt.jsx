// הציור של הפרסומת למוסדות: מסך גדול, ומתחתיו קבוצות – עמודות של נקודות (שחקנים) בצבע של כל קבוצה, כמו במסך המשחק
const GROUPS = [['#4FB3E8', 8], ['#FFC247', 12], ['#5BC98C', 6], ['#FF7A2F', 10], ['#A98BEA', 7]];
const BOTTOM = 372;

export default function OrgArt() {
  return (
    <svg className="org-art" viewBox="0 0 190 400" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="org-bg" gradientUnits="userSpaceOnUse" cx="95" cy="80" r="330"><stop stopColor="#2B5C94" /><stop offset=".55" stopColor="#15294A" /><stop offset="1" stopColor="#0E1A30" /></radialGradient>
        <linearGradient id="org-beam" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#FFE3A3" stopOpacity=".34" /><stop offset="1" stopColor="#FFE3A3" stopOpacity="0" /></linearGradient>
        <linearGradient id="org-edge" x1="0" y1="0" x2="1" y2="0"><stop stopColor="#4FB3E8" /><stop offset=".5" stopColor="#FFC247" /><stop offset="1" stopColor="#FF5A0A" /></linearGradient>
        <radialGradient id="org-shine" cx=".35" cy=".3" r=".7"><stop stopColor="#fff" stopOpacity=".75" /><stop offset=".45" stopColor="#fff" stopOpacity=".1" /><stop offset="1" stopColor="#000" stopOpacity=".18" /></radialGradient>
      </defs>
      {/* הרקע גדול מהציור, כדי שימלא את הבאנר בכל גובה בלי לחתוך את העמודות */}
      <rect x="-300" y="-300" width="790" height="1000" fill="url(#org-bg)" />
      <path d="M38 118 L152 118 L236 520 L-46 520 Z" fill="url(#org-beam)" />
      <rect x="30" y="38" width="130" height="80" rx="9" fill="#0A1426" stroke="url(#org-edge)" strokeWidth="3" />
      <text x="95" y="98" textAnchor="middle" fontFamily="Heebo, sans-serif" fontWeight="900" fontSize="58" fill="#FFC247">?</text>
      {GROUPS.map(([color, n], g) => {
        const x = 31 + g * 32;
        return (
          <g key={color}>
            {Array.from({ length: n }, (_, i) => (
              <g key={i}><circle cx={x} cy={BOTTOM - i * 19} r="8.5" fill={color} /><circle cx={x} cy={BOTTOM - i * 19} r="8.5" fill="url(#org-shine)" /></g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}
