// כותרת משותפת לכמה משחקים מוכנים ("ט"ו בשבט"): בדף הבית הם כרטיס אחד שבוחרים בו משחק, ובדף המשחקים של הלקוחות – מקטע אחד.
// ההגדרות ב-app_settings (pack_groups), והשיוך על המשחק עצמו (idea_packs.promo.group). משחק נמצא בכותרת אחת לכל היותר
const settings = require('./settings');
const ideas = require('./ideas');
const { db } = require('../db');

const KEY = 'pack_groups';
const MAX_GAMES = 8;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const text = (v, max) => String(v ?? '').trim().slice(0, max);

const all = () => settings.getJson(KEY, []) || [];
const get = (id) => all().find((g) => g.id === Number(id)) || null;
const members = (id, packs) => packs.filter((p) => p.promo.group === id);

function setGroup(pack, id) {
  const promo = { ...ideas.getPack(pack.id).promo };
  if (id) promo.group = id; else delete promo.group;
  db.prepare('UPDATE idea_packs SET promo = ? WHERE id = ?').run(JSON.stringify(promo), pack.id);
}

// לניהול: כל כותרת עם המשחקים שלה, לפי הסדר שהלקוחות רואים
function list() {
  const packs = ideas.listPacks({ activeOnly: false, kind: 'game' });
  return all().map((g) => {
    const games = members(g.id, packs);
    const one = games[0];
    return {
      ...g, on: games.some((p) => p.boosted), home: games.some((p) => p.home), until: one?.boost_until || '', label: one?.boost_label || '',
      games: games.map((p) => ({ id: p.id, title: p.title, active: p.active })),
    };
  });
}

// cover – התמונה בפרסומת הצד: שם מהגלריה, 'theme' (התמונה של העיצוב), תמונה שהועלתה, או ריק – אוטומטי (promos.js). לא נשלח – נשאר מה שהיה
// { title, text, theme, cover, ids, on, home, until, label } – id ריק: כותרת חדשה. ההקפצה, דף הבית, התאריך והתגית חלים על כל המשחקים שבה.
// משחק שיצא מהכותרת יורד גם מההקפצה ומדף הבית (אחרת הוא היה נשאר שם לבדו)
function save(id, body = {}) {
  const cur = id ? get(id) : null;
  if (id && !cur) throw fail('הכותרת לא נמצאה', 404);
  const title = text(body.title, 60);
  if (!title) throw fail('חסרה כותרת');
  const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(Number))];
  if (ids.length < 2 || ids.length > MAX_GAMES) throw fail(`בחרו בין 2 ל-${MAX_GAMES} משחקים`);
  const packs = ids.map((x) => ideas.getPack(x));
  if (packs.some((p) => !p || p.kind !== 'game')) throw fail('אחד המשחקים לא נמצא. רעננו את הדף ונסו שוב');
  const groups = all();
  const g = {
    id: cur ? cur.id : Math.max(0, ...groups.map((x) => x.id)) + 1, title, text: text(body.text, 200),
    theme: ideas.PROMO_THEMES.includes(body.theme) ? body.theme : ideas.PROMO_THEMES[0],
    cover: body.cover === undefined ? cur?.cover || '' : ideas.coverValue(body.cover),
  };
  const boost = { on: Boolean(body.on), home: Boolean(body.home), until: body.until, label: body.label };
  require('./game').tx(() => {
    for (const p of members(g.id, ideas.listPacks({ activeOnly: false, kind: 'game' }))) {
      if (!ids.includes(p.id)) { ideas.setBoost(p.id, { on: false, home: false }); setGroup(p, null); }
    }
    // מוקפץ חדש נכנס ראשון – מהסוף להתחלה, כדי שהסדר ביניהם יישמר
    const fresh = packs.some((p) => !p.boosted);
    for (const p of [...packs].reverse()) { ideas.setBoost(p.id, boost); setGroup(p, g.id); }
    // הצטרף משחק שלא היה מוקפץ – כל הכותרת עולה לראש יחד, בסדר שנשלח (ids)
    if (boost.on && fresh) {
      const top = db.prepare(`SELECT MIN(boost_sort) AS m FROM idea_packs WHERE kind = 'game'`).get().m ?? 1;
      ids.forEach((x, i) => db.prepare('UPDATE idea_packs SET boost_sort = ? WHERE id = ?').run(top - ids.length + i, x));
    }
    settings.setJson(KEY, cur ? groups.map((x) => (x.id === g.id ? g : x)) : [...groups, g]);
  });
  return list().find((x) => x.id === g.id);
}

// ביטול הכותרת: המשחקים נשארים מפורסמים כרגיל, ויורדים מההקפצה ומדף הבית
function remove(id) {
  const cur = get(id);
  if (!cur) throw fail('הכותרת לא נמצאה', 404);
  require('./game').tx(() => {
    for (const p of members(cur.id, ideas.listPacks({ activeOnly: false, kind: 'game' }))) { ideas.setBoost(p.id, { on: false, home: false }); setGroup(p, null); }
    settings.setJson(KEY, all().filter((x) => x.id !== cur.id));
  });
  return cur;
}

// משחקים לפי הסדר → פריטים: משחק בודד, או כותרת עם כמה משחקים (במקום של הראשון שבה). כותרת שנשאר בה משחק אחד – משחק רגיל
function collect(packs) {
  const groups = new Map(all().map((g) => [g.id, g]));
  const seen = new Set();
  const out = [];
  for (const p of packs) {
    const g = groups.get(p.promo.group);
    const games = g ? members(g.id, packs) : [];
    if (games.length < 2) { out.push({ pack: p }); continue; }
    if (seen.has(g.id)) continue;
    seen.add(g.id);
    out.push({ group: g, games });
  }
  return out;
}

module.exports = { list, save, remove, get, collect };
