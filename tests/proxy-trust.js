// כתובת הגולש מאחורי תחנות ביניים (services/proxyTrust). הפעלה: node tests/proxy-trust.js
const express = require('express');
const { trust } = require('../services/proxyTrust');

const app = express();
app.set('trust proxy', trust);
app.get('/', (req, res) => res.send(req.ip));
const srv = app.listen(0, async () => {
  let bad = 0;
  const is = async (name, xff, want) => {
    const got = await (await fetch(`http://127.0.0.1:${srv.address().port}/`, { headers: xff ? { 'x-forwarded-for': xff } : {} })).text();
    const ok = got.replace('::ffff:', '') === want;
    if (!ok) bad += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  →  ${got}`}`);
  };
  await is('בלי Cloudflare: הכתובת שהתחנה הצמודה ראתה', '82.80.1.2', '82.80.1.2');
  await is('בלי Cloudflare: כתובת מזויפת לא עובדת', '1.1.1.1, 82.80.1.2', '82.80.1.2');
  await is('דרך Cloudflare: הגולש עצמו', '82.80.1.2, 162.158.10.20', '82.80.1.2');
  await is('דרך Cloudflare: גולש אחר – כתובת אחרת', '82.80.9.9, 162.158.10.20', '82.80.9.9');
  await is('דרך Cloudflare: כתובת מזויפת לא עובדת', '1.1.1.1, 82.80.1.2, 162.158.10.20', '82.80.1.2');
  await is('דרך Cloudflare ב-IPv6', '2a00:a040::5, 2606:4700::1', '2a00:a040::5');
  console.log(bad ? `${bad} נכשלו` : '6/6 עברו');
  srv.close(() => process.exit(bad ? 1 : 0));
});
