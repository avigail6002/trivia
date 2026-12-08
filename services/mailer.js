// שליחת מיילים: דרך Resend (RESEND_API_KEY + MAIL_FROM), ובלי מפתח – הדפסה ליומן השרת (פיתוח ובדיקות)
const publicUrl = () => String(process.env.PUBLIC_URL || 'http://localhost:5173').replace(/\/+$/, '');
const resetUrl = (token) => `${publicUrl()}/reset/${token}`;

async function send({ to, subject, text, html, link = '' }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`[mail] to=${to} subject=${subject}${link ? ' link=' + link : ''}`);
    return { ok: true, logged: true };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.MAIL_FROM || '7-בום <no-reply@example.com>', to: [to], subject, text, html }),
    });
    if (!res.ok) {
      console.error('שליחת מייל נכשלה', res.status, (await res.text()).slice(0, 300));
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    console.error('שליחת מייל נכשלה', err.message);
    return { ok: false };
  }
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function sendReset(account, token) {
  const link = resetUrl(token);
  const name = account.name || '';
  return send({
    to: account.email,
    subject: 'איפוס סיסמה – 7-בום',
    link,
    text: `שלום ${name},\nלאיפוס הסיסמה היכנסו לקישור (תקף לשעה אחת):\n${link}\n\nאם לא ביקשתם איפוס – אפשר להתעלם מההודעה.`,
    html: `<div dir="rtl"><p>שלום ${esc(name)},</p><p>לאיפוס הסיסמה לחצו על הקישור (תקף לשעה אחת):</p>`
      + `<p><a href="${esc(link)}">${esc(link)}</a></p><p>אם לא ביקשתם איפוס – אפשר להתעלם מההודעה.</p></div>`,
  });
}

module.exports = { send, sendReset, resetUrl, publicUrl };
