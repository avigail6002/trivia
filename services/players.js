// אייקון השחקן: תמונה שהועלתה, או טקסט קצר (ראשי תיבות / מילה שבחר) על רקע צבעוני
// שחקן בלי אייקון ובלי צבע שבחרו לו: העיגול של 7-בום, כמו האייקונים (הטבעת מצוירת ב-Avatar.jsx)
const PALETTE = ['#22365A'];

const fs = require('node:fs');
const path = require('node:path');
const { db, AVATAR_DIR } = require('../db');
const ICONS = require('../shared/icons.json');

const avatarUrl = (file) => (file ? '/avatars/' + file : null);

// הטקסט שבאייקון כשאין תמונה ולא נבחרה מילה: מה שמזהה את השחקן הכי ברור –
// שם קצר במלואו, אחרת השם הפרטי, ורק בשם פרטי ארוך מאוד – ראשי תיבות. "שחקן 1234" (רישום אוטומטי) → 1234
const ICON_MAX = 6;
function initials(name) {
  const s = String(name || '').trim().replace(/\s+/g, ' ');
  const auto = s.match(/^שחקן (\d+)$/);
  if (auto) return auto[1];
  const words = s.split(' ').filter(Boolean);
  if (!words.length) return '?';
  if (Array.from(s).length <= ICON_MAX) return s;
  if (Array.from(words[0]).length <= ICON_MAX) return words[0];
  return words.length > 1 ? Array.from(words[0])[0] + Array.from(words[1])[0] : Array.from(words[0]).slice(0, 2).join('');
}

const defaultColor = (id) => PALETTE[Math.abs(Number(id) || 0) % PALETTE.length];

function avatarOf(p) {
  return {
    url: avatarUrl(p.avatar_file),
    text: (p.avatar_text && String(p.avatar_text).trim()) || initials(p.name),
    color: p.avatar_color || defaultColor(p.id),
  };
}

// האייקון מהרשימה (shared/icons.json) שהטקסט הוא האימוג'י שלו, או null
const plain = (s) => String(s ?? '').replace(/\ufe0f/g, '').trim();
const ICON_BY_EMOJI = new Map(ICONS.map((i) => [plain(i.e), i]));
const iconOf = (text) => ICON_BY_EMOJI.get(plain(text)) || null;

// בדיקת המילה והצבע של האייקון. מחזיר רשימת שגיאות
const AVATAR_TEXT_MAX = 12;
function avatarErrors(text, color) {
  const errors = [];
  if (Array.from(text).length > AVATAR_TEXT_MAX) errors.push(`הטקסט באייקון ארוך מדי (עד ${AVATAR_TEXT_MAX} תווים)`);
  if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) errors.push('צבע האייקון חייב להיות בפורמט ‎#RRGGBB');
  return errors;
}

// מספר טלפון אחיד: 972501234567 / +972-50-... / 0501234567 → 0501234567
function normPhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  if (d.length === 9 && !d.startsWith('0')) d = '0' + d;
  return d;
}

// ---------- הפרדה בין לקוחות: השם, האייקון והתמונה של שחקן – לכל חשבון בנפרד (טבלת player_names) ----------
const LOOK = ['name', 'avatar_text', 'avatar_color', 'avatar_file'];
const one = (id) => db.prepare('SELECT * FROM players WHERE id = ?').get(id);
const isAdminId = (owner) => db.prepare('SELECT role FROM accounts WHERE id = ?').get(owner)?.role === 'admin';
const ownName = (owner, id) => (owner == null ? null
  : db.prepare('SELECT name, avatar_text, avatar_color, avatar_file FROM player_names WHERE owner_id = ? AND player_id = ?').get(owner, id) || null);
const othersOf = (owner, id) => db.prepare('SELECT owner_id FROM player_names WHERE player_id = ? AND owner_id IS NOT ?').all(id, owner).map((r) => r.owner_id);
const isAutoName = (name) => /^שחקן (\d{1,4}|אנונימי)$/.test(name);   // השם שנקבע בהתקשרות ראשונה (game.playerByPhone)
const autoName = (phone) => { const d = String(phone || '').replace(/\D/g, ''); return d ? `שחקן ${d.slice(-4)}` : 'שחקן אנונימי'; };

// השחקן (שורה מ-players) כמו שהחשבון owner רואה אותו. אין לחשבון שורה משלו – שם אוטומטי ובלי אייקון, אף פעם לא פרטים של אחרים.
// owner = null: הפרטים הכלליים – למנהלת בלבד
function seenBy(owner, p) {
  if (!p || owner == null) return p;
  const own = ownName(owner, p.id) || (isAdminId(owner) ? null : { name: autoName(p.phone), avatar_text: '', avatar_color: '', avatar_file: null });
  return own ? { ...p, ...own, own_name: true } : p;
}
// שינוי הפרטים אצל owner (patch: name / avatar_text / avatar_color / avatar_file). הפרטים הכלליים מתעדכנים רק כשאין חשבון אחר שמכיר את השחקן.
// owner = null (המנהלת, ברשימת כל השחקנים): הפרטים הכלליים, וגם אצל החשבון היחיד שמכיר אותו
function setLook(owner, id, patch) {
  const others = othersOf(owner, id);
  if (owner != null) {
    // תמונה שהחשבון הסיר לא נשארת בפרטים הכלליים
    const was = 'avatar_file' in patch && ownName(owner, id)?.avatar_file;
    if (was && was !== patch.avatar_file) db.prepare('UPDATE players SET avatar_file = NULL WHERE id = ? AND avatar_file = ?').run(id, was);
    const v = { ...seenBy(owner, one(id)), ...patch };
    db.prepare(`INSERT INTO player_names (owner_id, player_id, ${LOOK.join(', ')}) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (owner_id, player_id) DO UPDATE SET ${LOOK.map((c) => `${c} = excluded.${c}`).join(', ')}`)
      .run(owner, id, v.name, v.avatar_text || '', v.avatar_color || '', v.avatar_file || null);
  }
  const keys = LOOK.filter((k) => k in patch);
  const set = keys.map((k) => `${k} = ?`).join(', ');
  const vals = keys.map((k) => patch[k]);
  if (owner == null || !others.length) db.prepare(`UPDATE players SET ${set} WHERE id = ?`).run(...vals, id);
  if (owner == null && others.length === 1) db.prepare(`UPDATE player_names SET ${set} WHERE player_id = ?`).run(...vals, id);
}
// השחקן הצטרף למשחק של owner: יש לו שורה אצל החשבון, בלי לקחת פרטים מחשבון אחר.
// המנהלת: שחקן שהיא רשמה מראש ואינו של אף לקוח – בפרטים שהיא קבעה
function ensureOwn(owner, id) {
  if (owner == null || ownName(owner, id)) return;
  const p = one(id);
  if (isAdminId(owner) && !othersOf(owner, id).length) return setLook(owner, id, Object.fromEntries(LOOK.map((k) => [k, p[k]])));
  setLook(owner, id, { name: autoName(p.phone), avatar_text: '', avatar_color: '', avatar_file: null });
}
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
// תמונה שאף חשבון כבר לא משתמש בה נמחקת מהדיסק
function dropFiles(files) {
  for (const f of new Set(files)) {
    if (!f || db.prepare('SELECT 1 FROM players WHERE avatar_file = $f UNION SELECT 1 FROM player_names WHERE avatar_file = $f').get({ f })) continue;
    fs.rm(path.join(AVATAR_DIR, path.basename(f)), { force: true }, () => {});
  }
}

// נתונים מלפני ההפרדה (בעליית השרת, ואחרי שחזור מהארכיון): לכל שחקן שורה אצל כל חשבון שהוא במשחקים שלו.
// הפרטים הקיימים נשארים אצל החשבון הראשון שהכיר אותו ואצל המנהלת; אצל השאר – שם אוטומטי, גם בריצות השמורות
function separate() {
  const runs = db.prepare(`SELECT value FROM app_settings WHERE key = 'player_names_runs'`).get() ? []
    : db.prepare('SELECT r.id, r.report, r.top, r.started_at, g.owner_id FROM game_runs r JOIN games g ON g.id = r.game_id WHERE g.owner_id IS NOT NULL').all()
      .map((r) => { try { return { ...r, report: JSON.parse(r.report), top: JSON.parse(r.top || '[]') }; } catch { return null; } }).filter(Boolean);
  const links = db.prepare(`SELECT g.owner_id AS owner, x.player_id AS id, MIN(x.t) AS t FROM (
      SELECT game_id, player_id, joined_at AS t FROM game_players UNION ALL SELECT game_id, player_id, created_at FROM game_invites) x
    JOIN games g ON g.id = x.game_id WHERE g.owner_id IS NOT NULL GROUP BY 1, 2`).all();
  for (const r of runs) for (const p of r.report.players || []) if (one(p.id)) links.push({ owner: r.owner_id, id: p.id, t: r.started_at });
  links.sort((a, b) => String(a.t || '').localeCompare(String(b.t || '')));
  const first = !db.prepare(`SELECT 1 FROM app_settings WHERE key = 'player_names_runs'`).get();
  if (first && links.length && !db.isTransaction) require('../db').backup();   // לפני שמשנים נתונים קיימים
  const tx = db.isTransaction ? null : db.exec('BEGIN IMMEDIATE') || true;
  try {
    for (const { owner, id } of links) {
      if (ownName(owner, id)) continue;
      const p = one(id);
      const keep = isAdminId(owner) || !othersOf(owner, id).length;
      db.prepare(`INSERT INTO player_names (owner_id, player_id, ${LOOK.join(', ')}) VALUES (?, ?, ?, ?, ?, ?)`)
        .run(owner, id, ...(keep ? [p.name, p.avatar_text || '', p.avatar_color || '', p.avatar_file || null] : [autoName(p.phone), '', '', null]));
    }
    for (const r of runs) {
      const swap = new Map();
      for (const p of r.report.players || []) {
        const own = ownName(r.owner_id, p.id);
        if (!own || !isAutoName(own.name) || own.name === p.name) continue;
        swap.set(p.name, own.name);
        p.name = own.name;
        p.avatar = avatarOf({ id: p.id, ...own });
      }
      if (!swap.size) continue;
      const walk = (v) => (typeof v === 'string' ? swap.get(v) ?? v : Array.isArray(v) ? v.map(walk)
        : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
      r.report.team_rounds = walk(r.report.team_rounds);
      db.prepare('UPDATE game_runs SET report = ?, top = ? WHERE id = ?').run(JSON.stringify(r.report), JSON.stringify(walk(r.top)), r.id);
    }
    db.prepare(`INSERT OR IGNORE INTO app_settings (key, value) VALUES ('player_names_runs', '1')`).run();
    if (tx) db.exec('COMMIT');
  } catch (err) {
    if (tx) db.exec('ROLLBACK');
    throw err;
  }
}
separate();

module.exports = { seenBy, setLook, ensureOwn, ownName, isAutoName, autoName, separate, dropFiles, byName, PALETTE, avatarOf, avatarUrl, initials, defaultColor, normPhone, iconOf, avatarErrors, AVATAR_TEXT_MAX };
