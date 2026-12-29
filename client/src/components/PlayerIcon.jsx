import ICONS from '../../../shared/icons.json';
import EXTRA from './playerIconExtra.json';

// הציורים של אייקוני השחקנים (נבנים ב-tools/icons, לפי המספר ב-shared/icons.json)
const FILES = import.meta.glob('../assets/player/*.svg', { eager: true, query: '?url&no-inline', import: 'default' });
const plain = (s) => String(s ?? '').replace(/\ufe0f/g, '').trim();
const file = (key) => FILES[`../assets/player/${key}.svg`];
const BY_EMOJI = new Map([
  ...Object.entries(EXTRA).map(([e, key]) => [e, file(key)]),
  ...ICONS.map((ic) => [plain(ic.e), file(ic.n)]),
]);

// הכתובת של הציור לאימוג'י שהשחקן בחר, או undefined (מילה, שם, אימוג'י שאינו ברשימה)
export const playerIcon = (text) => BY_EMOJI.get(plain(text));

export default function PlayerIcon({ icon, className = '' }) {
  return <img src={playerIcon(icon)} alt="" className={`p-icon ${className}`} draggable={false} />;
}
