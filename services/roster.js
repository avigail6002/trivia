// רישום מראש: שחקנים שבעל המשחק הוסיף למשחק לפני שהתקשרו (טבלת game_invites).
// בכוונה לא ב-game_players: מי שעוד לא התקשר לא נספר במשתתפים, בהדחות, בהגרלות ובמגבלת החבילה.
// כשהוא מתקשר ומקיש את קוד המשחק הוא מצטרף כרגיל (game.joinGame), והמערכת כבר מכירה את שמו והאייקון שלו
const fs = require('node:fs');
const path = require('node:path');
const { db, AVATAR_DIR } = require('../db');
const game = require('./game');
const { avatarOf, normPhone, iconOf, avatarErrors, ownName, seenBy, setOwnName, byName } = require('./players');
const ICONS = require('../shared/icons.json');

const { GameError } = game;
const MAX_INVITES = 500;                                 // רשומים מראש במשחק אחד
const isAutoName = (name) => /^שחקן \d{1,4}$/.test(name); // השם שנקבע בהתקשרות ראשונה (game.playerByPhone)

// המשחקים של שחקן: כאלה שהצטרף אליהם (joined) או שרק נרשם אליהם מראש
const gamesOf = (playerId) => db.prepare(`
  SELECT g.id, g.owner_id, g.status,
    EXISTS (SELECT 1 FROM game_players WHERE game_id = g.id AND player_id = $p) AS joined
  FROM games g
  WHERE g.id IN (SELECT game_id FROM game_players WHERE player_id = $p
    UNION SELECT game_id FROM game_invites WHERE player_id = $p)`).all({ p: playerId });

// הקשר של שחקן לחשבון: mine – נמצא במשחק של החשבון; shared – נמצא (גם) במשחק של חשבון אחר
function relationOf(playerId, owner) {
  const games = gamesOf(playerId);
  return { games, mine: games.some((g) => g.owner_id === owner), shared: games.some((g) => g.owner_id !== owner) };
}

const ownerOf = (gameId) => db.prepare('SELECT owner_id FROM games WHERE id = ?').get(gameId)?.owner_id ?? null;

// מי שנרשם מראש ועוד לא התקשר (ללוח המנחה). team – השיבוץ המוקדם לקבוצה (שאלות קבוצתיות), null = בלי
const waiting = (gameId) => db.prepare(`
  SELECT p.*, (SELECT t.team FROM game_teams t WHERE t.game_id = $g AND t.player_id = p.id) AS team
  FROM game_invites i JOIN players p ON p.id = i.player_id
  WHERE i.game_id = $g AND NOT EXISTS (SELECT 1 FROM game_players WHERE game_id = $g AND player_id = p.id)
  `).all({ g: gameId }).map((p) => seenBy(ownerOf(gameId), p)).sort(byName).map((p) => ({
  id: p.id, name: p.name, phone: p.phone, avatar: avatarOf(p), avatar_text: p.avatar_text || '', avatar_color: p.avatar_color || '',
  team: p.team || null,
}));

// השחקנים במשחק (גם אלה שעוד לא התקשרו) שבחרו אייקון מהרשימה. מי שיש לו תמונה – האייקון שלו לא מוצג, ולכן פנוי
const iconHolders = (gameId) => db.prepare(`
  SELECT * FROM players WHERE id IN (SELECT player_id FROM game_players WHERE game_id = $g UNION SELECT player_id FROM game_invites WHERE game_id = $g)`)
  .all({ g: gameId }).map((p) => seenBy(ownerOf(gameId), p)).filter((p) => !p.avatar_file && p.avatar_text).map((p) => ({ id: p.id, name: p.name, icon: iconOf(p.avatar_text)?.e })).filter((p) => p.icon);

// האייקונים שתפוסים בידי שחקנים אחרים: אימוג'י → שם השחקן. במשחקים של השחקן שעוד לא הסתיימו, ובמשחק gameId
// owner – רק במשחקים של החשבון; null = מנהלת (כל המשחקים)
function takenIcons(playerId, { owner = null, gameId = null } = {}) {
  const ids = gamesOf(playerId).filter((g) => g.status !== 'ended' && (owner == null || g.owner_id === owner)).map((g) => g.id);
  if (gameId) ids.push(gameId);
  return new Map([...new Set(ids)].flatMap(iconHolders).filter((p) => p.id !== playerId).map((p) => [p.icon, p.name]));
}

const idsOf = (v) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];

// השחקן לפי שורה של שם וטלפון: קיים או חדש. מחזיר { id, avatar: { text, color } } או { error }
// avatar.locked – השחקן נמצא גם במשחקים של חשבון אחר, ולכן לא משנים לו את האייקון
// owner – החשבון שמוסיף; null = מנהלת (בלי הגבלות). gameOwner – בעל המשחק: השם והאייקון נשמרים אצלו אם המספר רשום גם אצל אחרים
function playerFromRow(row, owner, gameOwner) {
  const name = String(row?.name || '').trim().replace(/\s+/g, ' ');
  const phone = normPhone(row?.phone);
  if (!/^0\d{8,9}$/.test(phone)) return { error: 'מספר הטלפון לא תקין' };
  if (!name) return { error: 'חסר שם' };
  if (name.length > 40) return { error: 'השם ארוך מדי' };
  const avatar = { text: String(row?.avatar_text ?? '').trim(), color: String(row?.avatar_color ?? '').trim() };
  const [badAvatar] = avatarErrors(avatar.text, avatar.color);
  if (badAvatar) return { error: badAvatar };
  const p = db.prepare('SELECT * FROM players WHERE phone = ?').get(phone);
  if (!p) return { id: Number(db.prepare('INSERT INTO players (phone, name) VALUES (?, ?)').run(phone, name).lastInsertRowid), avatar };

  const rel = relationOf(p.id, gameOwner);
  if (gameOwner != null && !rel.mine && rel.shared) {
    // רשום אצל חשבון אחר: מקבל אצל החשבון הזה שם ואייקון משלו. לא מגלים את הפרטים שנקבעו שם, ולא משנים אותם
    setOwnName(gameOwner, p.id, { name });
    return { id: p.id, avatar };
  }
  if (owner != null && !rel.mine) {
    // לא נמצא באף משחק (למשל משחק שנמחק): נרשם מחדש בשם שהוקלד, בלי הפרטים הקודמים
    db.prepare(`UPDATE players SET name = ?, avatar_text = '', avatar_color = '', avatar_file = NULL WHERE id = ?`).run(name, p.id);
    db.prepare('DELETE FROM player_names WHERE owner_id = ? AND player_id = ?').run(owner, p.id);
    return { id: p.id, oldAvatar: p.avatar_file, avatar };
  }
  const own = ownName(gameOwner, p.id);
  if (own) return own.name === name ? { id: p.id, avatar } : { id: p.id, keptName: own.name, avatar };
  avatar.locked = owner != null && rel.shared;
  if (isAutoName(p.name) && (owner == null || !rel.shared)) db.prepare('UPDATE players SET name = ? WHERE id = ?').run(name, p.id);
  else if (p.name !== name) return { id: p.id, keptName: p.name, avatar };
  return { id: p.id, avatar };
}

// האייקונים והצבעים מקובץ השחקנים: wants – [{ id, name, phone, text, color, locked }] (ריק = לא לשנות).
// אייקון שתפוס אצל שחקן אחר במשחק לא ניתן (הערה ב-notes). מחזיר { changed: מזהי השחקנים ששונו, files: תמונות שהוחלפו באייקון }
function applyAvatars(gameId, wants, notes) {
  const owner = ownerOf(gameId);
  const note = (w, text) => notes.push({ name: w.name, phone: w.phone, note: text });
  const list = [];
  const byIcon = new Map();   // אימוג'י → מי שמבקש אותו
  for (const w of wants) {
    if (!w.text && !w.color) continue;
    if (w.locked) { note(w, 'השחקן משתתף גם במשחקים של חשבונות אחרים, ולכן האייקון שלו לא שונה'); continue; }
    list.push(w);
    const icon = iconOf(w.text);
    if (!icon) continue;
    w.text = icon.e;
    if (byIcon.has(icon.e)) refuse(w, icon, byIcon.get(icon.e).name);
    else byIcon.set(icon.e, w);
  }
  // מי שהאייקון שלו לא מתחלף בקובץ הזה – האייקון שלו תפוס. בקשה שנדחתה משאירה לשחקן את האייקון הישן, ולכן בודקים שוב
  const holders = iconHolders(gameId);
  for (let again = true; again;) {
    again = false;
    for (const h of holders) {
      const w = byIcon.get(h.icon);
      if (!w || w.id === h.id) continue;
      if (list.some((x) => x.id === h.id && x.text && x.text !== h.icon)) continue;   // עובר לאייקון אחר
      refuse(w, iconOf(h.icon), h.name);
      byIcon.delete(h.icon);
      again = true;
    }
  }
  function refuse(w, icon, holder) {
    note(w, `האייקון ${icon.e} כבר תפוס במשחק (${holder})`);
    w.text = '';
    if (w.color.toUpperCase() === icon.c.toUpperCase()) w.color = '';   // הצבע של האייקון
  }

  const changed = [];
  const files = [];
  for (const w of list) {
    if (!w.text && !w.color) continue;
    const own = ownName(owner, w.id);
    if (own) {
      setOwnName(owner, w.id, { name: own.name, avatar_text: w.text || own.avatar_text, avatar_color: w.color || own.avatar_color });
      changed.push(w.id);
      continue;
    }
    const p = db.prepare('SELECT avatar_text, avatar_color, avatar_file FROM players WHERE id = ?').get(w.id);
    const file = iconOf(w.text) ? null : p.avatar_file;   // אייקון מהרשימה מחליף תמונה
    if (p.avatar_file && !file) files.push(p.avatar_file);
    db.prepare('UPDATE players SET avatar_text = ?, avatar_color = ?, avatar_file = ? WHERE id = ?')
      .run(w.text || p.avatar_text || '', w.color || p.avatar_color || '', file, w.id);
    changed.push(w.id);
  }
  return { changed, files };
}

// מוסיף למשחק שחקנים מראש: rows – [{name, phone, avatar_text, avatar_color, team}] (האייקון והצבע לא חובה; ריק = לא לשנות),
// ids – שחקנים שכבר רשומים (לקוח – רק מהמשחקים שלו).
// team (שאלות קבוצתיות): 'fire' | 'ice' – שיבוץ מראש; 'auto' / ריק – לפי אופן החלוקה כשהשחקן מצטרף. בשורה – לשחקן שלה,
// ובפרמטר team – לשחקנים שב-ids
function addToGame(g, { rows, ids, team = null } = {}, owner = null) {
  if (g.status === 'ended') throw new GameError('המשחק הסתיים. אפשר להוסיף שחקנים רק למשחק שעוד לא הסתיים');
  const list = Array.isArray(rows) ? rows : [];
  const chosen = idsOf(ids);
  if (!list.length && !chosen.length) throw new GameError('לא נבחרו שחקנים');
  if (list.length + chosen.length > MAX_INVITES) throw new GameError(`אפשר להוסיף עד ${MAX_INVITES} שחקנים בבת אחת`);
  const out = { added: 0, already: 0, kept: [], errors: [], notes: [] };
  const oldAvatars = [];
  const wants = new Map();   // שחקן → האייקון והצבע שבקובץ (השורה הראשונה שלו)
  let changed = [];
  game.tx(() => {
    const invite = (id) => {
      const added = !game.getGamePlayer(g.id, id)
        && db.prepare('INSERT OR IGNORE INTO game_invites (game_id, player_id) VALUES (?, ?)').run(g.id, id).changes > 0;
      if (added) out.added += 1; else out.already += 1;
    };
    // שיבוץ לקבוצה (fire / ice). בזמן סבב קבוצתי – קבוצה קיימת לא משתנה
    const placeTeam = (id, t, name = '', phone = '') => {
      if (t !== 'fire' && t !== 'ice') return;
      if (!game.setTeamFor(g.id, id, t)) out.notes.push({ name, phone, note: 'הקבוצה לא שונתה – יש סבב קבוצתי פעיל' });
    };
    for (const id of chosen) {
      const exists = db.prepare('SELECT 1 FROM players WHERE id = ?').get(id);
      if (!exists || (owner != null && !relationOf(id, owner).mine)) out.errors.push({ name: '', phone: '', error: 'השחקן לא נמצא' });
      else { invite(id); placeTeam(id, team); }
    }
    for (const row of list) {
      const r = playerFromRow(row, owner, g.owner_id);
      const name = String(row?.name || '').trim();
      const phone = String(row?.phone || '').trim();
      if (r.error) { out.errors.push({ name, phone, error: r.error }); continue; }
      if (r.keptName) out.kept.push({ name, phone, kept: r.keptName });
      if (r.oldAvatar) oldAvatars.push(r.oldAvatar);
      invite(r.id);
      placeTeam(r.id, row?.team, name, phone);
      if (!wants.has(r.id)) wants.set(r.id, { id: r.id, name, phone, ...r.avatar });
    }
    const avatars = applyAvatars(g.id, [...wants.values()], out.notes);
    changed = avatars.changed;
    oldAvatars.push(...avatars.files);
    const { n } = db.prepare('SELECT COUNT(*) AS n FROM game_invites WHERE game_id = ?').get(g.id);
    if (n > MAX_INVITES) throw new GameError(`אפשר לרשום מראש עד ${MAX_INVITES} שחקנים במשחק`);
  });
  removeAvatars(oldAvatars);
  game.wakeDraft(g.id);   // הוספת שחקנים = פעילות במשחק
  for (const id of new Set([g.id, ...changed.flatMap((p) => gamesOf(p).map((x) => x.id))])) game.notify(id);
  return out;
}

// מסיר מהמשחק שחקנים שנרשמו מראש ועוד לא התקשרו (מי שכבר הצטרף – נשאר, כי יש לו תוצאות במשחק)
function removeFromGame(g, ids) {
  let removed = 0;
  game.tx(() => {
    for (const id of idsOf(ids)) {
      if (game.getGamePlayer(g.id, id)) continue;
      const n = db.prepare('DELETE FROM game_invites WHERE game_id = ? AND player_id = ?').run(g.id, id).changes;
      if (n) db.prepare('DELETE FROM game_teams WHERE game_id = ? AND player_id = ?').run(g.id, id);   // גם השיבוץ המוקדם לקבוצה
      removed += n;
    }
  });
  game.notify(g.id);
  return { removed };
}

// בחירת אייקונים אוטומטית: לכל שחקן ב-ids – אייקון אקראי מהרשימה שפנוי בכל המשחקים שלו (כמו בחירה ידנית).
// מי שיש לו תמונה – נשאר עם התמונה. replace=false – מי שכבר יש לו אייקון מהרשימה שומר עליו; true – מקבל אייקון חדש.
// מעדיפים אייקון שאינו בשימוש גם במשחקים שהסתיימו, כדי שגם בדוחות לא יהיו שני שחקנים עם אותו אייקון.
// owner: null = מנהלת. gameId – המשחק שמוצג (האייקון יהיה פנוי גם בו). view – החשבון שרואים את השמות שלו. מחזיר { assigned, kept, image, locked, full }
function autoIcons(ids, { owner = null, gameId = null, replace = false, view = owner } = {}) {
  const names = gameId ? ownerOf(gameId) : view;
  const out = { assigned: 0, kept: 0, image: 0, locked: 0, full: 0 };
  const changed = new Set();
  game.tx(() => {
    const targets = [];
    for (const id of idsOf(ids)) {
      const p = seenBy(names, db.prepare('SELECT * FROM players WHERE id = ?').get(id));
      if (!p) continue;
      const rel = relationOf(id, owner);
      if (owner != null && (!rel.mine || (rel.shared && !p.own_name))) { if (rel.mine) out.locked += 1; continue; }
      if (p.avatar_file) { out.image += 1; continue; }
      if (!replace && iconOf(p.avatar_text)) { out.kept += 1; continue; }
      targets.push({ id, own: Boolean(p.own_name), games: p.own_name ? rel.games.filter((x) => x.owner_id === names) : rel.games });
    }
    // החלפה: קודם משחררים את האייקונים הקיימים, כדי שלא יחסמו זה את זה
    const general = db.prepare('UPDATE players SET avatar_text = ?, avatar_color = ? WHERE id = ?');
    const set = (t, text, color) => (t.own
      ? setOwnName(names, t.id, { name: ownName(names, t.id).name, avatar_text: text, avatar_color: color }) : general.run(text, color, t.id));
    if (replace) for (const t of targets) set(t, '', '');
    for (const t of shuffle(targets)) {
      const taken = takenIcons(t.id, { owner, gameId });
      const free = ICONS.filter((ic) => !taken.has(ic.e));
      if (!free.length) { out.full += 1; continue; }
      const used = new Set(t.games.flatMap((g) => iconHolders(g.id)).filter((h) => h.id !== t.id).map((h) => h.icon));
      const best = free.filter((ic) => !used.has(ic.e));
      const pool = best.length ? best : free;
      const icon = pool[Math.floor(Math.random() * pool.length)];
      set(t, icon.e, icon.c);
      out.assigned += 1;
      for (const g of t.games) changed.add(g.id);
    }
  });
  for (const gid of changed) game.notify(gid);
  return out;
}

// איפוס נקודות של שחקנים בכל המשחקים שהצטרפו אליהם (game.resetPoints בכל משחק). owner – רק במשחקים של החשבון; null = מנהלת (כל המשחקים).
// משחק שבאמצע שאלה או בום – מדלגים עליו (busy: שמות המשחקים). מחזיר { reset: כמה שחקנים אופסו, games: בכמה משחקים, busy }
function resetPoints(ids, { owner = null } = {}) {
  const byGame = new Map();   // משחק → השחקנים שלו מתוך ids
  for (const id of idsOf(ids)) {
    for (const g of gamesOf(id)) {
      if (g.joined && (owner == null || g.owner_id === owner)) byGame.set(g.id, [...(byGame.get(g.id) || []), id]);
    }
  }
  const out = { reset: 0, games: 0, busy: [] };
  const players = new Set();
  for (const [gid, pids] of byGame) {
    let r;
    try {
      r = game.resetPoints(gid, pids);
    } catch (err) {
      if (!(err instanceof GameError)) throw err;
      out.busy.push(game.getGame(gid)?.name || `משחק ${gid}`);
      continue;
    }
    if (r.players.length) out.games += 1;
    for (const p of r.players) players.add(p);
  }
  out.reset = players.size;
  return out;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function removeAvatars(files) {
  for (const f of files) if (f) fs.rm(path.join(AVATAR_DIR, path.basename(f)), { force: true }, () => {});
}

// מחיקה מרובה של שחקנים. withResults – גם מי ששיחק (התשובות והניקוד שלו יוצאים מהמשחקים). owner: null = מנהלת
// מי שבאמצע משחק פעיל או בשיחה לא נמחק – המחיקה הייתה משבשת את המשחק.
// מחיקה = העברה לארכיון של המנהלת, עם ההשתתפות והתשובות (services/archive.js); התמונה נשארת בדיסק עד מחיקה לצמיתות.
// by – החשבון שמחק
function deletePlayers(ids, { owner = null, withResults = false, by = null } = {}) {
  const out = { deleted: 0, skipped: [] };
  const changed = new Set();
  game.tx(() => {
    for (const id of idsOf(ids)) {
      const p = db.prepare('SELECT * FROM players WHERE id = ?').get(id);
      const rel = relationOf(id, owner);
      if (!p || (owner != null && !rel.mine)) { out.skipped.push({ id, name: '', reason: 'השחקן לא נמצא' }); continue; }
      const skip = (reason) => out.skipped.push({ id, name: p.name, reason });
      // רשום גם אצל חשבון אחר ועוד לא התקשר למשחקים של החשבון הזה: יוצא רק מהם
      const mine = rel.games.filter((g) => g.owner_id === owner);
      if (owner != null && rel.shared && !mine.some((g) => g.joined)) {
        for (const g of mine) { removeFromGame(g, [id]); changed.add(g.id); }
        db.prepare('DELETE FROM player_names WHERE owner_id = ? AND player_id = ?').run(owner, id);
        out.deleted += 1;
        continue;
      }
      if (owner != null && rel.shared) { skip('משתתף גם במשחקים של חשבונות אחרים'); continue; }
      if (rel.games.some((g) => g.joined && g.status === 'live')) { skip('משתתף במשחק פעיל. אפשר למחוק אחרי סיום המשחק'); continue; }
      if (rel.games.some((g) => game.onlineOf(g.id).has(id))) { skip('נמצא עכשיו בשיחה'); continue; }
      if (!withResults && db.prepare('SELECT 1 FROM answers WHERE player_id = ? LIMIT 1').get(id)) { skip('שיחק, והתוצאות שלו שמורות'); continue; }
      archivePlayer(id, { reason: owner == null ? 'admin' : 'customer', by, owner: owner == null ? null : by });
      out.deleted += 1;
      for (const g of rel.games) changed.add(g.id);
    }
  });
  for (const gid of changed) game.notify(gid);
  return out;
}

// שחקן לארכיון: ההשתתפות, התשובות והרישום מראש נמחקים איתו (ON DELETE CASCADE) ונשמרים בעותק.
// פרק שהוא ניצח בו: הבונוס יוצא מטבלת הערב (המנצח מתאפס); בשחזור – חוזרים גם המנצח וגם הבונוס
function archivePlayer(id, opts) {
  const won = db.prepare('SELECT id FROM chapters WHERE winner_id = ?').all(id).map((r) => r.id);
  const archiveId = require('./archive').move('player', id, opts);
  for (const c of won) db.prepare('UPDATE chapters SET winner_bonus = 0 WHERE id = ?').run(c);
  return archiveId;
}

module.exports = { gamesOf, relationOf, takenIcons, waiting, addToGame, removeFromGame, deletePlayers, archivePlayer, autoIcons, resetPoints };
