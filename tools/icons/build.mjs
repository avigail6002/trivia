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
const { I, P } = globalThis.K7;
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
  r: ['#FF7A5C', '#E4524A', '#C92B2B', 0, 0, 0, 1], v: ['#AFC0FA', '#7F95EC', '#4A62C9', 0, 0, 0, 1], n: ['#C98F5E', '#AA7147', '#8A5230', 0, 0, 0, 1],
  y: ['#CBD6E2', '#A8B7C6', '#8394A9', 0, 0, 0, 1], p: ['#FFD9BD', '#FFBC94', '#F79468', 0, 0, 0, 1], t: ['#F7DDB0', '#ECC58E', '#E0AC6C', 0, 0, 0, 1], g: ['#FFEB7A', '#F9D54C', '#F2BE1E', 0, 0, 0, 1],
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
// הרקעים: רק צבעי 7-בום. לכל ציור – רקע שהוא בולט עליו (ציור חם על כחול, ציור קר על כתום או זהב), ואף פעם לא כמו השכן ברשימה
const DISC = { royal: '#2B62AE', ice: '#2F8CCB', night: '#3D5190', fire: '#CC4E12', gold: '#DC9A2A' };
const ON = { cold: ['fire', 'gold'], warm: ['royal', 'ice', 'night'], green: ['ice', 'gold', 'royal'], brown: ['ice', 'royal', 'gold'], red: ['ice', 'royal', 'gold'], indigo: ['gold', 'fire'], peach: ['royal', 'ice', 'night'], grey: ['fire', 'gold', 'royal'], light: ['fire', 'royal', 'gold', 'ice', 'night'] };
const FAMILY = { i: 'cold', c: 'cold', f: 'warm', a: 'warm', g: 'warm', e: 'green', n: 'brown', s: 'brown', r: 'red', v: 'indigo', p: 'peach', y: 'grey', b: 'light' };
const FIXED = { fire: 'royal', ice: 'fire', fox: 'royal', wolf: 'fire', cat: 'night', tiger: 'ice', dog: 'royal', bear: 'gold', snowhill: 'fire', mountain: 'royal', bolt: 'night', sun: 'ice', cloud: 'royal', star: 'royal' };
const discOf = {};
{
  const used = {}; let last = '';
  for (const k of [...ART, ...new Set(Object.values(EXTRA))]) {
    if (discOf[k]) continue;
    const fam = P[k].slice(1).map(([c]) => FAMILY[c]).find(Boolean) || 'light';
    const best = FIXED[k] || ON[fam].filter((d) => d !== last).sort((x, y) => (used[x] || 0) - (used[y] || 0))[0];
    used[best] = (used[best] || 0) + 1; last = best; discOf[k] = DISC[best];
  }
}
const disc = (key) => {
  const { body, defs } = draw(P[key].slice(1), { ink: INK, player: true });
  const S = 0.68 * 48 / 24, o = (48 - 24 * S) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><defs><radialGradient id="z" cx=".35" cy=".25" r=".9"><stop stop-color="${lighten(discOf[key], .24)}"/><stop offset=".62" stop-color="${discOf[key]}"/></radialGradient>${defs}</defs><circle cx="24" cy="24" r="24" fill="url(#z)"/><g transform="translate(${o} ${o}) scale(${S})">${body}</g></svg>`;
};
const out = path.join(root, 'client/src/assets/player');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
ICONS.forEach((ic, i) => fs.writeFileSync(path.join(out, `${ic.n}.svg`), disc(ART[i])));
const extra = {};
for (const [e, k] of Object.entries(EXTRA)) { const n = ART.indexOf(k); if (n >= 0) extra[e] = String(ICONS[n].n); else { extra[e] = k; fs.writeFileSync(path.join(out, `${k}.svg`), disc(k)); } }
// אותו צבע גם ב-icons.json (המסגרת במסך הבחירה, והצבע של שחקן שבחר אייקון)
const iconsFile = path.join(root, 'shared/icons.json');
fs.writeFileSync(iconsFile, ICONS.reduce((t, ic, i) => t.replace(new RegExp(`("n": ${ic.n}, "e": "[^"]+", "c": ")#[0-9A-Fa-f]{6}`), `$1${discOf[ART[i]]}`), fs.readFileSync(iconsFile, 'utf8')));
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

// ---------- 3. תמונות השער של המשחקים המוכנים (components/PackCover.jsx) ----------
const W = 360, H = 176;
const LAND = {
  hills: (a, b) => `<path d="M0 128C60 92 120 96 180 120s120 20 180-14v82H0z" fill="${a}"/><path d="M0 150c70-24 150-20 210-4s110 8 150-6v48H0z" fill="${b}"/>`,
  sea: (a, b) => `<path d="M0 118c30-12 60-12 90 0s60 12 90 0 60-12 90 0 60 12 90 0v70H0z" fill="${a}"/><path d="M0 146c30-12 60-12 90 0s60 12 90 0 60-12 90 0 60 12 90 0v42H0z" fill="${b}"/>`,
  dunes: (a, b) => `<path d="M0 132C70 84 130 96 200 128s120 6 160-22v82H0z" fill="${a}"/><path d="M0 146c50 4 110-14 170-4s120 18 190-6v52H0z" fill="${b}"/>`,
  table: (a, b) => `<path d="M0 140h360v48H0z" fill="${b}"/><path d="M0 140h360v7H0z" fill="${a}"/>`,
  rays: (a, b) => `<g fill="${a}" opacity=".55">${[...Array(12)].map((_, i) => { const t = i * Math.PI / 6 + .1, u = t + .22; return `<path d="M180 92L${(180 + Math.cos(t) * 300).toFixed(0)} ${(92 + Math.sin(t) * 300).toFixed(0)}L${(180 + Math.cos(u) * 300).toFixed(0)} ${(92 + Math.sin(u) * 300).toFixed(0)}z"/>`; }).join('')}</g><path d="M0 152c90-20 270-20 360 0v36H0z" fill="${b}"/>`,
};
// [רקע עליון, רקע תחתון, אור, נוף, צבע רחוק, צבע קרוב, [ציור, x, y, גודל, סיבוב]…] – הציורים לפי הסדר, האחרון מקדימה
const COVERS = {
  shvat: ['#1E4F6E', '#F2A65A', '#FFE0A0', 'hills', '#4E8C5C', '#2E6B47', ['tree', 40, 36, 112], ['wheat', 262, 62, 88, 10], ['pom', 134, 72, 86], ['grapes', 206, 88, 72, -8]],
  species: ['#4A2A5E', '#D9665B', '#FFC98A', 'table', '#C98A4A', '#8A5230', ['palm', 24, 22, 122], ['wheat', 288, 50, 92, 12], ['pom', 212, 72, 82], ['grapes', 128, 58, 98, -6]],
  shvatkids: ['#2F8FC4', '#BFE6EE', '#FFF3B8', 'hills', '#7CC06E', '#4E9E54', ['sun', 262, 10, 82], ['tree', 46, 44, 106], ['apple', 158, 92, 60], ['bird', 226, 84, 66, -6]],
  duo: ['#14406E', '#7A2414', '#FFB46A', 'rays', '#FFFFFF22', '#0F1C33', ['ice', 54, 34, 108, -8], ['fire', 192, 24, 124, 6]],
  family: ['#5B2F86', '#E06A6A', '#FFD79A', 'table', '#F2B45A', '#B5652E', ['balloon', 40, 14, 96, -8], ['trophy', 262, 62, 86], ['donut', 206, 92, 56], ['gift', 116, 54, 98]],
  simcha: ['#6B1F3C', '#C2703A', '#FFE2A0', 'table', '#F3E3C4', '#C9A877', ['violin', 40, 24, 116, -14], ['rose', 278, 62, 82, 8], ['candle', 206, 64, 84], ['crown', 130, 78, 74]],
  world: ['#123A66', '#3FA6C9', '#D8F4FF', 'sea', '#2A86B8', '#175A8C', ['plane', 262, 14, 74, 62], ['mountain', 34, 48, 112], ['boat', 226, 82, 78], ['compass', 144, 50, 86]],
  tanach: ['#22305E', '#B07A3E', '#FFE3A6', 'dunes', '#C99A5C', '#94652F', ['trumpet', 36, 60, 88, -16], ['candle', 264, 58, 92], ['books', 134, 40, 116]],
  smart: ['#0F4C52', '#2FA08C', '#EAFFC8', 'rays', '#FFFFFF1C', '#0B3A40', ['key', 44, 66, 84, -28], ['telescope', 234, 54, 102], ['bulb', 128, 24, 118]],
  israel: ['#2B6CB0', '#F5C26B', '#FFF0B8', 'dunes', '#D9A45A', '#B4773A', ['mountain', 226, 22, 116], ['palm', 30, 20, 124], ['camel', 138, 60, 104]],
  kids: ['#3B49A8', '#E88AA8', '#FFE9B0', 'hills', '#8C7AD0', '#5E4FA8', ['kite', 258, 20, 84, 8], ['balloon', 48, 18, 88, -6], ['duck', 224, 90, 68], ['rocket', 128, 18, 120, 14]],
  numbers: ['#7A2E12', '#F08A2C', '#FFF0C0', 'rays', '#FFFFFF24', '#5A1F0C', ['star', 40, 70, 72, -12], ['comet', 246, 28, 92], ['bullseye', 122, 30, 116]],
  purim: ['#46206E', '#D0467A', '#FFD98A', 'table', '#F7C65A', '#A84A2A', ['trumpet', 256, 46, 92, 14], ['cookie', 226, 100, 52], ['gift', 42, 54, 96], ['crown', 124, 38, 112, -4]],
  pesach: ['#101E48', '#2F6FB0', '#CFE8FF', 'sea', '#3A8FCB', '#1C5C9C', ['moon', 268, 12, 70], ['wheat', 40, 46, 104, -8], ['wave', 122, 28, 134]],
  trees: ['#1F5B4C', '#D7C86A', '#FFFBD0', 'hills', '#4F9A52', '#2C6E43', ['pine', 26, 30, 116], ['butterfly', 254, 24, 66, 12], ['mushroom', 236, 92, 66], ['tulip', 146, 44, 108]],
  animals: ['#175E63', '#E59A48', '#FFE9B4', 'hills', '#6FA04C', '#3F7A40', ['kangaroo', 28, 36, 108], ['butterfly', 278, 20, 56, 12], ['turtle', 244, 88, 76], ['parrot', 138, 38, 112]],
  general: ['#1C2C62', '#6E4BB8', '#E8D8FF', 'rays', '#FFFFFF1C', '#131E46', ['books', 40, 62, 92], ['compass', 252, 62, 82], ['trophy', 126, 26, 118]],
  boom: ['#13233F', '#8A2E12', '#FFC06A', 'rays', '#FFFFFF1C', '#0E1729', ['ice', 40, 58, 84], ['bolt', 250, 50, 90, 8], ['star', 124, 28, 116]],
};
const covers = path.join(root, 'client/src/assets/covers');
fs.rmSync(covers, { recursive: true, force: true }); fs.mkdirSync(covers, { recursive: true });
for (const [name, [top, bot, light, land, far, near, ...art]] of Object.entries(COVERS)) {
  const ids = new Set();
  const items = art.map(([key, x, y, size, turn = 0], i) => {
    let { body, defs } = draw(P[key].slice(1), { ink: '#1A2A48', player: true, thin: true });
    if (key === 'ice') body = draw(P[key].slice(1), { ink: INK, player: false }).body.replace(/url\(#u\)/g, '#DDF3FF');
    for (const m of defs.matchAll(/<linearGradient[^>]*id="(\w)".*?<\/linearGradient>/g)) ids.add(m[0]);
    const s = size / 24;
    return `<ellipse cx="${x + size / 2}" cy="${y + size * .93}" rx="${size * .36}" ry="${size * .055}" fill="#0B1424" opacity="${(land === 'rays' && i < art.length - 1) || y + size < 112 ? 0 : .22}"/><g transform="translate(${x} ${y}) rotate(${turn} ${size / 2} ${size / 2}) scale(${s.toFixed(3)})">${body}</g>`;
  }).join('');
  fs.writeFileSync(path.join(covers, `${name}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice"><defs><linearGradient id="bg" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bot}"/></linearGradient><radialGradient id="lt" cx=".52" cy=".55" r=".5"><stop stop-color="${light}" stop-opacity=".75"/><stop offset="1" stop-color="${light}" stop-opacity="0"/></radialGradient>${[...ids].join('')}</defs><path d="M0 0h${W}v${H}H0z" fill="url(#bg)"/><path d="M0 0h${W}v${H}H0z" fill="url(#lt)"/>${LAND[land](far, near)}${items}</svg>`);
}
console.log(ICONS.length, 'player icons,', map.size, 'glyphs');
