// כותרות אבטחה לכל התשובות (במקום חבילת helmet – אותן כותרות, בלי תלות נוספת)
//
// CSP של האתר: סקריפטים רק מהאתר עצמו, גופנים וסגנונות מ-Google Fonts, ואי אפשר להטמיע את האתר באתר אחר (clickjacking).
// style-src כולל 'unsafe-inline': סגנונות inline (React, תצוגה מקדימה של המיילים). הסיכון שם נמוך – סקריפטים חסומים בכל מקרה.
// אם משהו באתר נשבר אחרי ההפעלה – לבדוק בקונסול של הדפדפן איזה מקור נחסם, ולהוסיף רק אותו

const HSTS = 'max-age=31536000; includeSubDomains';

// דפים שהאתר עצמו מטמיע ב-iframe – ההדמיה של המסך בדף הבית. מותר להטמיע אותם רק באותו אתר; כל שאר הדפים – בשום מקום
const SELF_FRAMED = new Set(['/screen/reel']);
const selfFramed = (req) => SELF_FRAMED.has(String(req.path || '').replace(/\/+$/, ''));

function sitePolicy(req) {
  // WebSocket לאותו שרת (socket.io). 'self' מכסה את זה בדפדפנים חדשים; הכתובת המפורשת – לדפדפנים ישנים
  const host = String(req.headers.host || '').replace(/[^a-zA-Z0-9.:-]/g, '');
  const ws = host ? ` wss://${host} ws://${host}` : '';
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: data:",
    `connect-src 'self'${ws}`,
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    selfFramed(req) ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
  ].join('; ');
}

// לכל תשובה של האתר וה-API
function site({ hsts = false } = {}) {
  return (req, res, next) => {
    res.setHeader('Content-Security-Policy', sitePolicy(req));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', selfFramed(req) ? 'SAMEORIGIN' : 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    if (hsts) res.setHeader('Strict-Transport-Security', HSTS);
    next();
  };
}

// קבצים שמשתמשים העלו (/media, /avatars, /brand-assets): גם אם קובץ זדוני יעבור איכשהו – הוא לא ירוץ כדף באתר
function upload(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // sandbox: גם פתיחה ישירה של הקובץ בדפדפן לא מריצה סקריפט ולא נחשבת לאתר שלנו. הצגה כ-<img> / <video> לא מושפעת
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
}

module.exports = { site, upload, sitePolicy };
