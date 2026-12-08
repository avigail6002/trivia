// כניסה והרשמה עם Google (OAuth 2.0 / OpenID Connect, זרימת authorization code בצד השרת).
//
// הגדרות (.env):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET – מ-Google Cloud Console (APIs & Services → Credentials → OAuth client ID, סוג Web application)
//   GOOGLE_REDIRECT_URI – (רשות) ברירת מחדל: PUBLIC_URL + /api/auth/google/callback. חייבת להופיע ב-Authorized redirect URIs
// בלי שני הראשונים הכפתור לא מוצג באתר.
//
// ה-id_token מתקבל ישירות מ-Google בשרת (עם הסוד, ב-TLS), ולכן לפי OpenID Connect Core 3.1.3.7 אפשר לוותר על בדיקת החתימה;
// בודקים מנפיק, קהל (aud), תוקף ושהמייל אומת ב-Google.
const crypto = require('node:crypto');
const mailer = require('./mailer');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
// GOOGLE_TOKEN_URL – רק בבדיקות האוטומטיות (שרת Google מדומה), ונקרא רק כש-NODE_ENV=test
const TOKEN_URL = (process.env.NODE_ENV === 'test' && process.env.GOOGLE_TOKEN_URL) || 'https://oauth2.googleapis.com/token';
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
const TIMEOUT_MS = 10000;

const env = (k) => String(process.env[k] || '').trim();
const configured = () => Boolean(env('GOOGLE_CLIENT_ID') && env('GOOGLE_CLIENT_SECRET'));
const redirectUri = () => env('GOOGLE_REDIRECT_URI') || `${mailer.publicUrl()}/api/auth/google/callback`;

class GoogleError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

const newState = () => crypto.randomBytes(24).toString('hex');

// הכתובת שאליה מפנים את הדפדפן
function authUrl(state) {
  const q = new URLSearchParams({
    client_id: env('GOOGLE_CLIENT_ID'),
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  return `${AUTH_URL}?${q}`;
}

function decodeJwtPayload(jwt) {
  const part = String(jwt || '').split('.')[1];
  if (!part) throw new GoogleError('google_token', 'id_token חסר');
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

// code → { sub, email, name }. זורק GoogleError עם קוד לסיבה (נרשם ביומן הכניסות)
async function profileFromCode(code) {
  let res;
  try {
    res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({
        code: String(code || ''),
        client_id: env('GOOGLE_CLIENT_ID'),
        client_secret: env('GOOGLE_CLIENT_SECRET'),
        redirect_uri: redirectUri(),
        grant_type: 'authorization_code',
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new GoogleError('google_token', `החיבור ל-Google נכשל: ${err.message}`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id_token) throw new GoogleError('google_token', `Google דחתה את הקוד (${res.status} ${data.error || ''})`);

  const t = decodeJwtPayload(data.id_token);
  if (!ISSUERS.includes(t.iss)) throw new GoogleError('google_token', 'מנפיק לא צפוי');
  if (t.aud !== env('GOOGLE_CLIENT_ID')) throw new GoogleError('google_token', 'הטוקן לא הונפק לאתר הזה');
  if (!t.exp || t.exp * 1000 < Date.now() - 60000) throw new GoogleError('google_token', 'הטוקן פג תוקף');
  if (!t.sub) throw new GoogleError('google_token', 'חסר מזהה משתמש');
  if (!t.email || t.email_verified !== true) throw new GoogleError('google_unverified', 'המייל בחשבון Google לא מאומת');
  return { sub: String(t.sub), email: String(t.email).toLowerCase(), name: String(t.name || t.given_name || '').trim().slice(0, 80) };
}

module.exports = { configured, redirectUri, authUrl, newState, profileFromCode, GoogleError };
