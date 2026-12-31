// תקרת השחקנים: משחק רגיל – עד 100, בלי קשר לחבילה, לקופון, למי שהפעיל אותו או למה שרשום במסד.
// משחק מורחב (services/bigGames.js) – לפי מספר השחקנים שהמנהלת קבעה לו
const { db } = require('../db');
const { max_players: MAX_PLAYERS } = require('../shared/game-limits.json');

const bigCapacity = (gameId) => db.prepare('SELECT capacity FROM big_games WHERE game_id = ?').get(Number(gameId))?.capacity ?? null;
const capOf = (gameId) => bigCapacity(gameId) ?? MAX_PLAYERS;
// מספר משתתפים של חבילה / קופון, לא יותר מהתקרה (null נשאר null)
const clamp = (n) => (n == null ? null : Math.min(n, MAX_PLAYERS));
const TOO_MANY = `אפשר עד ${MAX_PLAYERS} משתתפים במשחק`;

module.exports = { MAX_PLAYERS, bigCapacity, capOf, clamp, TOO_MANY };
