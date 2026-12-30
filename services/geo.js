// מאיזו מדינה הכתובת – בלי שירות חיצוני: רשימה מקומית (geo-country.bin.gz) שנטענת לזיכרון בכניסה הראשונה.
// המקור: ‎@ip-location-db/geo-whois-asn-country‎ (נחלת הכלל, CC0). רמת הדיוק היא מדינה; עיר לפי כתובת לא אמינה, ולכן לא מוצגת.
// המבנה: מספר הטווחים ב-IPv4 וב-IPv6, ואחריהם הטווחים לפי הסדר: תחילת הטווח (4 / 6 בתים) ושתי אותיות של המדינה ("--" = לא ידוע)
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const zlib = require('node:zlib');

let data = null;
function load() {
  if (data) return data;
  const raw = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'geo-country.bin.gz')));
  const v4 = raw.readUInt32BE(0);
  data = { raw, v4: { at: 8, n: v4, key: 4 }, v6: { at: 8 + v4 * 6, n: raw.readUInt32BE(4), key: 6 } };
  return data;
}

function find({ at, n, key }, raw, value) {
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (raw.readUIntBE(at + mid * (key + 2), key) <= value) lo = mid; else hi = mid - 1;
  }
  const row = at + lo * (key + 2);
  if (!n || raw.readUIntBE(row, key) > value) return '';
  const cc = raw.toString('latin1', row + key, row + key + 2);
  return cc === '--' ? '' : cc;
}

// 48 הסיביות הראשונות של כתובת IPv6
function head6(ip) {
  const [a, b = ''] = ip.split('%')[0].split('::');
  const left = a ? a.split(':') : [];
  const right = b ? b.split(':') : [];
  const parts = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return parts.slice(0, 3).reduce((sum, p) => sum * 65536 + parseInt(p || '0', 16), 0);
}

// קוד המדינה בשתי אותיות (IL), או '' כשלא ידוע
function countryOf(ip) {
  try {
    const s = String(ip || '').replace(/^::ffff:(?=\d+\.)/i, '');
    const kind = net.isIP(s);
    if (!kind) return '';
    const { raw, v4, v6 } = load();
    return kind === 4 ? find(v4, raw, s.split('.').reduce((sum, p) => sum * 256 + Number(p), 0)) : find(v6, raw, head6(s));
  } catch (err) {
    console.error('geo', err.message);
    return '';
  }
}

module.exports = { countryOf };
