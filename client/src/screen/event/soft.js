import { useMemo } from 'react';

// הצבעים של הקבוצות במסך האירוע: אותו גוון, רך ובהיר (פסטל)
const MIX = 0.54;
export function soft(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const [r, g, b] = [0, 2, 4].map((i) => { const v = parseInt(m[1].slice(i, i + 2), 16); return Math.round(v + (250 - v) * MIX); });
  const warm = r - 12 > g && g > b + 20 ? (g > 200 ? 6 : 16) : 0;   // צהוב שקוף על כהה נוטה לירוק, וכתום נוטה לצהוב: מחממים מעט
  return `#${[r, g - warm, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
export function useSoft(state, on) {
  return useMemo(() => {
    if (!on) return state;
    const map = new Map(state.squads.list.map((s) => [s.key, soft(s.color)]));
    const tint = (s) => (s && map.has(s.key) ? { ...s, color: map.get(s.key) } : s);
    return { ...state, squads: { ...state.squads, list: state.squads.list.map(tint) }, players: state.players.map((p) => (p.squad ? { ...p, squad: tint(p.squad) } : p)) };
  }, [state, on]);
}
