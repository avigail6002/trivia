// זיהוי סוג קובץ מדיה לפי הבייטים הראשונים שלו (לא לפי שם הקובץ ולא לפי הסוג שהדפדפן הצהיר).
// רק תמונות / וידאו / אודיו אמיתיים. HTML, SVG, סקריפטים וכל דבר אחר – null.
// הסיומת נקבעת כאן לפי התוכן, וכך קובץ שהועלה לעולם לא יוגש כדף אינטרנט
const fs = require('node:fs');

const HEAD_BYTES = 64;

const ascii = (buf, start, end) => buf.toString('latin1', start, end);

// claimed: הסוג הראשי שהדפדפן הצהיר ('video' / 'audio' / 'image') – משמש רק כדי להכריע בין וידאו לאודיו
// במכלים שמתאימים לשניהם (WebM, Ogg, MP4). לעולם לא מאפשר סוג שלא זוהה בתוכן
function sniffMedia(buf, claimed = '') {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const b = buf;
  const wantsAudio = claimed === 'audio';

  // ---------- תמונות ----------
  if (b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a) return { kind: 'image', ext: '.png', mime: 'image/png' };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { kind: 'image', ext: '.jpg', mime: 'image/jpeg' };
  if (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a') return { kind: 'image', ext: '.gif', mime: 'image/gif' };
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return { kind: 'image', ext: '.webp', mime: 'image/webp' };

  // ---------- אודיו ----------
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WAVE') return { kind: 'audio', ext: '.wav', mime: 'audio/wav' };
  if (ascii(b, 0, 4) === 'fLaC') return { kind: 'audio', ext: '.flac', mime: 'audio/flac' };
  if (ascii(b, 0, 3) === 'ID3') return { kind: 'audio', ext: '.mp3', mime: 'audio/mpeg' };
  // ADTS (AAC גולמי): 12 ביטים של סנכרון ושכבה 00
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return { kind: 'audio', ext: '.aac', mime: 'audio/aac' };
  // MP3 בלי תגית ID3: סנכרון מסגרת (11 ביטים), גרסה ושכבה תקינות
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x18) !== 0x08 && (b[1] & 0x06) !== 0x00) {
    return { kind: 'audio', ext: '.mp3', mime: 'audio/mpeg' };
  }

  // ---------- מכלים: Ogg, WebM, ISO-BMFF (MP4 / MOV / M4A / AVIF) ----------
  if (ascii(b, 0, 4) === 'OggS') {
    const video = !wantsAudio && b.includes('theora', 0, 'latin1');
    return video ? { kind: 'video', ext: '.ogv', mime: 'video/ogg' } : { kind: 'audio', ext: '.ogg', mime: 'audio/ogg' };
  }
  if (b.readUInt32BE(0) === 0x1a45dfa3) {
    return wantsAudio ? { kind: 'audio', ext: '.webm', mime: 'audio/webm' } : { kind: 'video', ext: '.webm', mime: 'video/webm' };
  }
  if (ascii(b, 4, 8) === 'ftyp') {
    const brand = ascii(b, 8, 12);
    if (brand === 'avif' || brand === 'avis') return { kind: 'image', ext: '.avif', mime: 'image/avif' };
    if (brand === 'M4A ' || brand === 'M4B ' || brand === 'M4P ') return { kind: 'audio', ext: '.m4a', mime: 'audio/mp4' };
    if (brand === 'qt  ') return { kind: 'video', ext: '.mov', mime: 'video/quicktime' };
    if (/^(isom|iso\d|mp4\d|mp41|mp42|avc1|dash|M4V |M4VH|M4VP|MSNV|3gp\d|3g2\w|f4v |mmp4)$/.test(brand)) {
      return wantsAudio ? { kind: 'audio', ext: '.m4a', mime: 'audio/mp4' } : { kind: 'video', ext: '.mp4', mime: 'video/mp4' };
    }
  }
  return null;
}

// קריאת תחילת קובץ מהדיסק
function readHead(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(HEAD_BYTES);
    const n = fs.readSync(fd, buf, 0, HEAD_BYTES, 0);
    return buf.subarray(0, n);
  } finally {
    fs.closeSync(fd);
  }
}

// הסיומות שמותר להגיש מתיקיית המדיה (תואם לסיומות ש-sniffMedia מחזירה)
const SAFE_EXT = new Set(['.png', '.jpg', '.gif', '.webp', '.avif', '.wav', '.flac', '.mp3', '.aac', '.ogg', '.ogv', '.webm', '.m4a', '.mov', '.mp4',
  '.jpeg', '.m4v', '.oga']);

module.exports = { sniffMedia, readHead, SAFE_EXT };
