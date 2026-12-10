// רישום מראש: שחקנים שבעל המשחק הוסיף למשחק לפני שהתקשרו (טבלת game_invites).
// בכוונה לא ב-game_players: מי שעוד לא התקשר לא נספר במשתתפים, בהדחות, בהגרלות ובמגבלת החבילה.
// כשהוא מתקשר ומקיש את קוד המשחק הוא מצטרף כרגיל (game.joinGame), והמערכת כבר מכירה את שמו והאייקון שלו
const fs = require('node:fs');
const path = require('node:path');
const { db, AVATAR_DIR } = require('../db');
const game = require('./game');
const { avatarOf, normPhone } = require('./players');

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

// מי שנרשם מראש ועוד לא התקשר (ללוח המנחה)
const waiting = (gameId) => db.prepare(`
  SELECT p.* FROM game_invites i JOIN players p ON p.id = i.player_id
  WHERE i.game_id = $g AND NOT EXISTS (SELECT 1 FROM game_players WHERE game_id = $g AND player_id = p.id)
  ORDER BY p.name`).all({ g: gameId }).map((p) => ({
  id: p.id, name: p.name, phone: p.phone, avatar: avatarOf(p), avatar_text: p.avatar_text || '', avatar_color: p.avatar_color || '',
}));

const idsOf = (v) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];

// השחקן לפי שורה של שם וטלפון: קיים או חדש. מחזיר { id } או { error }
// owner – החשבון שמוסיף; null = מנהלת (בלי הגבלות)
function playerFromRow(row, owner) {
  const name = String(row?.name || '').trim().replace(/\s+/g, ' ');
  const phone = normPhone(row?.phone);
  if (!/^0\d{8,9}$/.test(phone)) return { error: 'מספר הטלפון לא תקין' };
  if (!name) return { error: 'חסר שם' };
  if (name.length > 40) return { error: 'השם ארוך מדי' };
  const p = db.prepare('SELECT * FROM players WHERE phone = ?').get(phone);
  if (!p) return { id: Number(db.prepare('INSERT INTO players (phone, name) VALUES (?, ?)').run(phone, name).lastInsertRowid) };

  const rel = relationOf(p.id, owner);
  if (owner != null && !rel.mine) {
    // פרטיות: לא מגלים ללקוח את השם והאייקון שנקבעו אצל לקוח אחר
    if (rel.shared) return { error: 'המספר כבר רשום בחשבון אחר ולכן אי אפשר להוסיף אותו מראש. כשיתקשר ויקיש את הקוד הוא יצטרף כרגיל' };
    // לא נמצא באף משחק (למשל משחק שנמחק): נרשם מחדש בשם שהוקלד, בלי הפרטים הקודמים
    db.prepare(`UPDATE players SET name = ?, avatar_text = '', avatar_color = '', avatar_file = NULL WHERE id = ?`).run(name, p.id);
    return { id: p.id, oldAvatar: p.avatar_file };
  }
  if (isAutoName(p.name) && (owner == null || !rel.shared)) db.prepare('UPDATE players SET name = ? WHERE id = ?').run(name, p.id);
  else if (p.name !== name) return { id: p.id, keptName: p.name };
  return { id: p.id };
}

// מוסיף למשחק שחקנים מראש: rows – [{name, phone}], ids – שחקנים שכבר רשומים (לקוח – רק מהמשחקים שלו)
function addToGame(g, { rows, ids } = {}, owner = null) {
  if (g.status === 'ended') throw new GameError('המשחק הסתיים. אפשר להוסיף שחקנים רק למשחק שעוד לא הסתיים');
  const list = Array.isArray(rows) ? rows : [];
  const chosen = idsOf(ids);
  if (!list.length && !chosen.length) throw new GameError('לא נבחרו שחקנים');
  if (list.length + chosen.length > MAX_INVITES) throw new GameError(`אפשר להוסיף עד ${MAX_INVITES} שחקנים בבת אחת`);
  const out = { added: 0, already: 0, kept: [], errors: [] };
  const oldAvatars = [];
  game.tx(() => {
    const invite = (id) => {
      const added = !game.getGamePlayer(g.id, id)
        && db.prepare('INSERT OR IGNORE INTO game_invites (game_id, player_id) VALUES (?, ?)').run(g.id, id).changes > 0;
      if (added) out.added += 1; else out.already += 1;
    };
    for (const id of chosen) {
      const exists = db.prepare('SELECT 1 FROM players WHERE id = ?').get(id);
      if (!exists || (owner != null && !relationOf(id, owner).mine)) out.errors.push({ name: '', phone: '', error: 'השחקן לא נמצא' });
      else invite(id);
    }
    for (const row of list) {
      const r = playerFromRow(row, owner);
      const name = String(row?.name || '').trim();
      const phone = String(row?.phone || '').trim();
      if (r.error) { out.errors.push({ name, phone, error: r.error }); continue; }
      if (r.keptName) out.kept.push({ name, phone, kept: r.keptName });
      if (r.oldAvatar) oldAvatars.push(r.oldAvatar);
      invite(r.id);
    }
    const { n } = db.prepare('SELECT COUNT(*) AS n FROM game_invites WHERE game_id = ?').get(g.id);
    if (n > MAX_INVITES) throw new GameError(`אפשר לרשום מראש עד ${MAX_INVITES} שחקנים במשחק`);
  });
  removeAvatars(oldAvatars);
  game.wakeDraft(g.id);   // הוספת שחקנים = פעילות במשחק
  game.notify(g.id);
  return out;
}

// מסיר מהמשחק שחקנים שנרשמו מראש ועוד לא התקשרו (מי שכבר הצטרף – נשאר, כי יש לו תוצאות במשחק)
function removeFromGame(g, ids) {
  let removed = 0;
  game.tx(() => {
    for (const id of idsOf(ids)) {
      if (game.getGamePlayer(g.id, id)) continue;
      removed += db.prepare('DELETE FROM game_invites WHERE game_id = ? AND player_id = ?').run(g.id, id).changes;
    }
  });
  game.notify(g.id);
  return { removed };
}

function removeAvatars(files) {
  for (const f of files) if (f) fs.rm(path.join(AVATAR_DIR, path.basename(f)), { force: true }, () => {});
}

// מחיקה מרובה של שחקנים. withResults – גם מי ששיחק (התשובות והניקוד שלו נמחקים). owner: null = מנהלת
// מי שבאמצע משחק פעיל או בשיחה לא נמחק – המחיקה הייתה משבשת את המשחק
function deletePlayers(ids, { owner = null, withResults = false } = {}) {
  const out = { deleted: 0, skipped: [] };
  const files = [];
  const changed = new Set();
  game.tx(() => {
    for (const id of idsOf(ids)) {
      const p = db.prepare('SELECT * FROM players WHERE id = ?').get(id);
      const rel = relationOf(id, owner);
      if (!p || (owner != null && !rel.mine)) { out.skipped.push({ id, name: '', reason: 'השחקן לא נמצא' }); continue; }
      const skip = (reason) => out.skipped.push({ id, name: p.name, reason });
      if (owner != null && rel.shared) { skip('משתתף גם במשחקים של חשבונות אחרים'); continue; }
      if (rel.games.some((g) => g.joined && g.status === 'live')) { skip('משתתף במשחק פעיל. אפשר למחוק אחרי סיום המשחק'); continue; }
      if (rel.games.some((g) => game.onlineOf(g.id).has(id))) { skip('נמצא עכשיו בשיחה'); continue; }
      if (!withResults && db.prepare('SELECT 1 FROM answers WHERE player_id = ? LIMIT 1').get(id)) { skip('שיחק, והתוצאות שלו שמורות'); continue; }
      db.prepare('UPDATE chapters SET winner_bonus = 0 WHERE winner_id = ?').run(id);
      db.prepare('DELETE FROM players WHERE id = ?').run(id);   // ההשתתפות, התשובות והרישום מראש – ON DELETE CASCADE
      out.deleted += 1;
      files.push(p.avatar_file);
      for (const g of rel.games) changed.add(g.id);
    }
  });
  removeAvatars(files);
  for (const gid of changed) game.notify(gid);
  return out;
}

module.exports = { gamesOf, relationOf, waiting, addToGame, removeFromGame, deletePlayers };
