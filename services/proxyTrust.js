// מאילו תחנות ביניים מקבלים את כתובת הגולש (X-Forwarded-For), בשביל req.ip והגבלת הניסיונות.
// התחנה הצמודה (Railway) – תמיד. מעבר לה – רק הכתובות שהתפרסמו של Cloudflare (cloudflare.com/ips).
// בלי זה כל הגולשים שמגיעים דרך Cloudflare היו נראים ככתובת אחת, ואחד היה חוסם את כולם
const net = require('node:net');

const V4 = ['173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18', '190.93.240.0/20',
  '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22'];
const V6 = ['2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32'];
const list = new net.BlockList();
for (const [ranges, type] of [[V4, 'ipv4'], [V6, 'ipv6']]) {
  for (const r of ranges) { const [ip, bits] = r.split('/'); list.addSubnet(ip, Number(bits), type); }
}

function isCloudflare(addr) {
  const ip = String(addr || '').replace(/^::ffff:/i, '');
  const v = net.isIP(ip);
  return Boolean(v) && list.check(ip, v === 6 ? 'ipv6' : 'ipv4');
}

// כשהתחנה הצמודה מעבירה רק את הכתובת של Cloudflare, הגולש עצמו כתוב ב-CF-Connecting-IP.
// סומכים על הכותרת רק כשהבקשה באמת הגיעה מ-Cloudflare (היא כותבת אותה מחדש בכל בקשה)
function realIp(req, res, next) {
  if (isCloudflare(req.ip)) {
    const ip = String(req.headers['cf-connecting-ip'] || '').trim();
    if (net.isIP(ip)) Object.defineProperty(req, 'ip', { value: ip, configurable: true });
  }
  next();
}

module.exports = { realIp, isCloudflare, trust: (addr, hop) => hop === 0 || isCloudflare(addr) };
