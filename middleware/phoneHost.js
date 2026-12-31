// כתובת שירות של Railway (*.up.railway.app): רק השיחות מימות המשיח ובדיקת הבריאות. כל השאר – 404.
// Host כמו שהגיע, ולא req.hostname (שמושפע מ-X-Forwarded-Host)
const SERVICE = /\.up\.railway\.app\.?(:\d+)?$/i;
const OPEN = /^\/(yemot|api\/health)\/?$/;
module.exports = (req, res, next) => {
  if (!SERVICE.test(req.headers.host || '') || OPEN.test(req.path)) return next();
  return res.status(404).type('text').set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }).send('Not found');
};
