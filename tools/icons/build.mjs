// בונה את האייקונים מתוך library.js:
//   1. client/src/assets/player/<מספר>.svg – אייקוני השחקנים (עיגול צבעוני), לפי shared/icons.json
//   2. tools/icons/tmp/*.svg – קלט לגופן האייקונים (build-font.sh)
// הרצה: node tools/icons/build.mjs && bash tools/icons/build-font.sh
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './library.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../..');
const { I, P, BG } = globalThis.K7;
const ICONS = JSON.parse(fs.readFileSync(path.join(root, 'shared/icons.json'), 'utf8'));
const plain = (s) => s.replace(/\ufe0f/g, '');

// המספר ב-icons.json → הציור
export const ART = `fire ice cube volcano snowman comet snowhill sun snowcloud bolt drop thermo wave sunrise wind tornado rainbow moon star cloud
lion tiger bear panda koala fox wolf dog cat mouse hamster rabbit hedgehog cow sheep frog monkey giraffe zebra elephant rhino hippo camel kangaroo deer owl eagle duck parrot penguin rooster turtle croc dolphin whale octopus crab fish butterfly bee
tree pine palm cactus flower tulip rose clover leaf mushroom
apple orange lemon melon grapes berry cherry pineapple kiwi coconut pretzel donut cookie cone
rocket plane train car boat balloon gift gem crown bell books pencil telescope compass trophy bulb
mountain anchor violin trumpet kite wheat key bird`.split(/\s+/);
// אימוג'ים שאינם ברשימה הממוספרת ומופיעים בהדגמות
const EXTRA = { '🌟': 'star', '🐎': 'horse', '🕯': 'candle', '🍯': 'honey', '🎯': 'bullseye', '🐟': 'fish', '🕊': 'bird', '🦩': 'flamingo', '🐞': 'ladybug' };
if (ART.length !== ICONS.length || new Set(ART).size !== ART.length) throw new Error(`ART ${ART.length} / ICONS ${ICONS.length}`);

// ---------- צבעים ----------
const G = {
  f: ['#FFD45E', '#FF9A24', '#F0520C', .2, 0, .7, 1], i: ['#A8E4FF', '#4DB4F0', '#2468D8', 0, 0, 1, 1], e: ['#8ED07A', '#5FAE69', '#2F8A57', 0, 0, 0, 1],
  r: ['#FF7A5C', '#E4524A', '#C92B2B', 0, 0, 0, 1], v: ['#B49AF2', '#8F71DB', '#6A48C4', 0, 0, 0, 1], n: ['#C98F5E', '#AA7147', '#8A5230', 0, 0, 0, 1],
  y: ['#CBD6E2', '#A8B7C6', '#8394A9', 0, 0, 0, 1], p: ['#FFBFD0', '#F79AB4', '#EE7597', 0, 0, 0, 1], t: ['#F7DDB0', '#ECC58E', '#E0AC6C', 0, 0, 0, 1], g: ['#FFEB7A', '#F9D54C', '#F2BE1E', 0, 0, 0, 1],
};
const grad = (k) => { const [a, b, c, x1, y1, x2, y2] = G[k]; return `<linearGradient id="${k}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`; };
const GU = '<linearGradient id="u" gradientUnits="userSpaceOnUse" x1="3" y1="3" x2="21" y2="21"><stop stop-color="#7FD3FC"/><stop offset="1" stop-color="#2F7BE6"/></linearGradient>';
// flat – בלי הדרגה (לדפדפנים שלא מציירים הדרגות בגופן)
function draw(layers, { ink, player, flat, thin }) {
  const used = new Set();
  const g = (k) => { if (flat) return G[k][1]; used.add(k); return `url(#${k})`; };
  const w = thin ? .62 : player ? 1.35 : 1.7;
  const st = (stroke, width) => `stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`;
  const body = layers.map(([c, d]) => {
    const p = (a) => `<path d="${d}" ${a}/>`;
    if (c === 'l') return p(`fill="none" ${st(ink, w)}`);
    if (c === 'd') return p(`fill="${ink}"`);
    if (c === 'w') return p(`fill="none" ${st('#fff', thin ? .8 : 1.3)}`);
    if (c === 'k') return p('fill="#FFF0B8"');
    if (c === 'live') return p('fill="#2FB36A"');
    if (c === 'a2') return p(`fill="none" ${st(player ? '#E8590C' : '#FF7A14', 2)}`);
    if (c === 'g2') return p(`fill="none" ${st('#8FA3BD', 1.2)}`);
    if (c === 'i') { if (player) return p(`fill="none" ${st('#fff', 2.3)}`); if (flat) return p(`fill="none" ${st('#3E9BE0', 2)}`); used.add('u'); return p(`fill="none" ${st('url(#u)', 2)}`); }
    if (c === 'fl') return p(`fill="none" ${st('currentColor', 2)}`);
    if (c === 'a') return p(player ? `fill="${g('f')}" ${st(ink, thin ? .55 : 1.1)}` : `fill="${g('f')}"`);
    if (c === 'f') return p(`fill="${g('f')}" ${player ? st(ink, w) : st('#C2470B', 1.1)}`);
    if (c === 'b') return player ? p(`fill="#FFF9EC" ${st(ink, w)}`) : p('fill="#8FA3BD" fill-opacity=".22"') + p(`fill="none" ${st(ink, w)}`);
    const k = { c: 'i', s: 't' }[c] || c;
    if (!G[k]) throw new Error(`layer ${c}`);
    return p(`fill="${g(k)}" ${st(ink, w)}`);
  }).join('');
  return { body, defs: [...used].map((k) => (k === 'u' ? GU : grad(k))).join('') };
}

// ---------- 1. אייקוני השחקנים ----------
const INK = '#14233F';
const lighten = (hex, k) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + 255 * k).toString(16).padStart(2, '0')).join('')}`;
const disc = (key) => {
  const { body, defs } = draw(P[key].slice(1), { ink: INK, player: true });
  const S = 0.68 * 48 / 24, o = (48 - 24 * S) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><defs><radialGradient id="z" cx=".35" cy=".25" r=".9"><stop stop-color="${lighten(BG[key], .24)}"/><stop offset=".62" stop-color="${BG[key]}"/></radialGradient>${defs}</defs><circle cx="24" cy="24" r="24" fill="url(#z)"/><g transform="translate(${o} ${o}) scale(${S})">${body}</g></svg>`;
};
const out = path.join(root, 'client/src/assets/player');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
ICONS.forEach((ic, i) => fs.writeFileSync(path.join(out, `${ic.n}.svg`), disc(ART[i])));
const extra = {};
for (const [e, k] of Object.entries(EXTRA)) { const n = ART.indexOf(k); if (n >= 0) extra[e] = String(ICONS[n].n); else { extra[e] = k; fs.writeFileSync(path.join(out, `${k}.svg`), disc(k)); } }
fs.writeFileSync(path.join(root, 'client/src/components/playerIconExtra.json'), `${JSON.stringify(extra)}\n`);

// ---------- 2. הקלט לגופן ----------
const UI = {
  '💥': 'boom', '💣': 'mines', '🎯': 'target', '🔘': 'choice', '🔢': 'number', '🔤': 'word', '📊': 'poll', '🗳': 'poll', '🔥': 'fire', '❄': 'ice', '👥': 'people', '👤': 'person', '🎲': 'draw',
  '⏱': 'timer', '🕑': 'timer', '⏳': 'hourglass', '🏆': 'trophy', '👑': 'crown', '🚪': 'exit', '🪑': 'seat', '🔀': 'mix', '🎮': 'game', '📞': 'phone', '☎': 'phone', '🔊': 'sound', '🔇': 'mute', '🎵': 'note',
  '🖼': 'image', '🎨': 'palette', '✉': 'mail', '🛡': 'shield', '💰': 'money', '💬': 'chat', '🔒': 'lock', '🔐': 'lock', '⚙': 'gear', '🎟': 'ticket', '😴': 'rest', '🌱': 'sprout', '👀': 'eye', '🗑': 'trash', '📎': 'clip',
  '⚠': 'warn', '🏦': 'bank', '🎁': 'gift', '🏁': 'flag', '😀': 'pick', '🎭': 'pick', '⚡': 'bolt', '✋': 'palm2', '🖥': 'screen', '👋': 'newp', '📍': 'pin', '⏭': 'skip', '⏩': 'skip', '⏮': 'prev', '⏸': 'hand', '⏹': 'stop',
  '📌': 'pushpin', '📝': 'memo', '🔁': 'repeat', '🎉': 'party', '🗄': 'cabinet', '🗂': 'folders', '📄': 'doc', '📋': 'clipboard', '❓': 'question', '📈': 'trend', '🔍': 'search', '🔎': 'search', '💳': 'card', '👆': 'point',
  '👍': 'thumb', '👌': 'okay', '🏅': 'medal', '🧹': 'broom', '🖨': 'printer', '🎛': 'sliders', '🎬': 'film', '⛔': 'noentry', '🟢': 'live', '⚪': 'idle', '🏫': 'school', '❅': 'flake', '❆': 'flake',
};
const map = new Map();
ICONS.forEach((ic, i) => map.set(plain(ic.e), [P[ART[i]], true]));
for (const [e, k] of Object.entries(EXTRA)) map.set(e, [P[k], true]);
for (const [e, k] of Object.entries(UI)) { if (!I[k]) throw new Error(k); map.set(e, [I[k], false]); }
for (const flat of [false, true]) {
  const dir = path.join(here, 'tmp', flat ? 'flat' : 'full');
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  for (const [e, [d, player]] of map) {
    const { body, defs } = draw(d.slice(1), { ink: player ? INK : 'currentColor', player, flat });
    fs.writeFileSync(path.join(dir, `emoji_u${e.codePointAt(0).toString(16)}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs>${defs}</defs>${body}</svg>`);
  }
}
fs.writeFileSync(path.join(here, 'tmp/range.txt'), [...map.keys()].map((e) => `U+${e.codePointAt(0).toString(16).toUpperCase()}`).join(', '));

console.log(ICONS.length, 'player icons,', map.size, 'glyphs');
