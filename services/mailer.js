// שליחת מיילים מהמערכת דרך Brevo (API של מיילים טרנזקציוניים).
//
// הגדרות (.env):
//   BREVO_API_KEY    – מפתח API מ-Brevo (SMTP & API → API Keys). בלעדיו המיילים רק מודפסים ליומן השרת (פיתוח ובדיקות)
//   MAIL_FROM_EMAIL  – כתובת השולח. חייבת להיות שולח מאומת ב-Brevo (Senders, Domains)
//   MAIL_FROM_NAME   – שם השולח (ברירת מחדל: 7-בום)
//   MAIL_REPLY_TO    – (רשות) לאן יגיע "השב" של הנמען. ברירת מחדל: CONTACT_EMAIL
//   CONTACT_EMAIL    – הכתובת שמקבלת את הפניות מהאתר (בלעדיה – הכתובת הראשונה ב-ADMIN_EMAIL)
//   PUBLIC_URL       – כתובת האתר, לקישורים שבמיילים
//   BREVO_API_URL    – (בדיקות בלבד) כתובת אחרת ל-API של Brevo, לשרת מדומה
const templates = require('./mailTemplates');
const coupons = require('./coupons');
const mailLog = require('./mailLog');

const BREVO_URL = String(process.env.BREVO_API_URL || '').trim() || 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 10000;

const env = (k) => String(process.env[k] || '').trim();
const publicUrl = () => (env('PUBLIC_URL') || 'http://localhost:5173').replace(/\/+$/, '');
const resetUrl = (token) => `${publicUrl()}/reset/${token}`;
const supportEmail = () => env('CONTACT_EMAIL') || env('ADMIN_EMAIL').split(/[,;\s]+/).find(Boolean) || '';

// האם השליחה מוגדרת (לתצוגה באזור הניהול)
const status = () => ({
  provider: 'brevo',
  configured: Boolean(env('BREVO_API_KEY') && env('MAIL_FROM_EMAIL')),
  from: env('MAIL_FROM_EMAIL'),
  support: supportEmail(),
});

// שליחה. מחזיר { ok, logId } – כישלון לא זורק שגיאה (הפעולה עצמה כבר נשמרה, המייל הוא תוספת).
// כל ניסיון נרשם ביומן המיילים (services/mailLog); logId – הרשומה שם. log – ההקשר לרישום:
//   { template, accountId, ticketId, refId: ההודעה בפנייה, by: המנהלת ששלחה, secrets: [טקסטים להסתרה ביומן – קוד איפוס, סיסמה],
//     resendOf: המייל שנכשל ונשלח כאן שוב }
async function send({ to, toName = '', subject, text, html, link = '', log = {} }) {
  if (!to) return { ok: false };
  const r = await deliver({ to, toName, subject, text, html, link });
  const logId = mailLog.record({
    ...log, to, toName, subject, text, html,
    status: r.logged ? 'logged' : r.ok ? 'sent' : 'failed', error: r.error, providerId: r.id,
  });
  return { ok: r.ok, logId, ...(r.logged ? { logged: true } : {}) };
}

async function deliver({ to, toName, subject, text, html, link }) {
  const key = env('BREVO_API_KEY');
  const from = env('MAIL_FROM_EMAIL');
  if (!key || !from) {
    console.log(`[mail] to=${to} subject=${subject}${link ? ' link=' + link : ''}`);
    return { ok: true, logged: true };
  }
  const replyTo = env('MAIL_REPLY_TO') || env('CONTACT_EMAIL');
  try {
    const res = await fetch(BREVO_URL, {
      method: 'POST',
      headers: { 'api-key': key, accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: { email: from, name: env('MAIL_FROM_NAME') || '7-בום' },
        to: [toName ? { email: to, name: toName } : { email: to }],
        ...(replyTo ? { replyTo: { email: replyTo } } : {}),
        subject,
        htmlContent: html,
        textContent: text,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      console.error('שליחת מייל נכשלה (Brevo)', res.status, detail);
      return { ok: false, error: `Brevo ${res.status}: ${detail}` };
    }
    const body = await res.json().catch(() => ({}));
    return { ok: true, id: body && body.messageId ? String(body.messageId) : '' };
  } catch (err) {
    console.error('שליחת מייל נכשלה (Brevo)', err.message);
    return { ok: false, error: err.message };
  }
}

// ---------- תבנית אחידה לכל המיילים ----------
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const withBreaks = (s) => esc(s).replace(/\n/g, '<br>');

// ראש המייל לפי ההגדרה בניהול (ניהול מערכת ← מיילים): הטקסט "7-בום", או הלוגו שהועלה (data/brand, נגיש ב-/brand-assets).
// h – הגדרה לתצוגה מקדימה (לפני שמירה); בלי – השמורה
const logoUrl = (file) => `${publicUrl()}/brand-assets/${encodeURIComponent(file)}`;
function header(h = templates.header()) {
  const bg = templates.headerBg(h);
  const open = `<div style="background:${bg};padding:16px 24px;border-bottom:4px solid #FF7A00">`;
  if (h.mode === 'image' && h.file && h.width && h.height) {
    const height = h.size;
    const width = Math.round((h.width * height) / h.height);
    return `${open}<img src="${esc(logoUrl(h.file))}" width="${width}" height="${height}" alt="7-בום" style="display:block;border:0;outline:none;height:${height}px;width:${width}px;max-width:100%"></div>`;
  }
  return `${open}<b style="color:${h.bg === 'light' ? '#1B2A41' : '#FFD23F'};font-size:22px">7-בום</b></div>`;
}

// { greeting, lines: [...], code: { label, value } (קוד במסגרת בולטת), after: [שורות אחרי הקוד], quote: טקסט חופשי (הודעה),
//   button: { label, url }, footnote } → { text, html }
function compose({ greeting = '', lines = [], code = null, after = [], quote = '', button = null, footnote = '', hdr = undefined }) {
  const text = [
    greeting, ...lines, code && `\n${code.label} ${code.value}\n`, ...after, quote && `\n${quote}\n`,
    button && `${button.label}: ${button.url}`, footnote && `\n${footnote}`,
  ].filter(Boolean).join('\n');

  const p = (s) => `<p style="margin:0 0 14px">${withBreaks(s)}</p>`;
  const html = `<!DOCTYPE html><html lang="he" dir="rtl"><body style="margin:0;background:#F3F5FA;padding:24px 12px">
<div dir="rtl" style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#1E2233;text-align:right">
  ${header(hdr)}
  <div style="padding:24px">
    ${greeting ? p(greeting) : ''}
    ${lines.map(p).join('')}
    ${code ? `<div style="margin:4px 0 18px;padding:14px 16px;border:2px dashed #FF7A00;border-radius:12px;background:#FFF8F0;text-align:center">
      <div style="font-size:14px;color:#5E6478;margin-bottom:6px">${esc(code.label)}</div>
      <div dir="ltr" style="font-family:'Courier New',Courier,monospace;font-size:26px;font-weight:bold;letter-spacing:3px;color:#1B2A41">${esc(code.value)}</div>
    </div>` : ''}
    ${after.map(p).join('')}
    ${quote ? `<div style="margin:0 0 16px;padding:12px 16px;border-right:4px solid #FF7A00;background:#F7F8FC;border-radius:8px">${withBreaks(quote)}</div>` : ''}
    ${button ? `<p style="margin:20px 0"><a href="${esc(button.url)}" style="display:inline-block;background:#1B2A41;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:bold">${esc(button.label)}</a></p>
    <p style="margin:0 0 14px;font-size:13px;color:#5E6478">אם הכפתור לא עובד, העתיקו את הקישור: <span dir="ltr">${esc(button.url)}</span></p>` : ''}
    ${footnote ? `<p style="margin:16px 0 0;font-size:13px;color:#5E6478">${withBreaks(footnote)}</p>` : ''}
  </div>
</div></body></html>`;
  return { text, html };
}

// ---------- המיילים של המערכת ----------
// הטקסטים נערכים מאזור הניהול (services/mailTemplates). לכל מייל: בנייה מהטקסטים והפרטים → { subject, ...compose }
// v – הפרטים: לכל מייל השדות שלו (vars ב-shared/mail-templates.json), ועוד url (הקישור בכפתור) ו-quote (הודעה במסגרת)
const BUILD = {
  reset: (t, v) => ({
    subject: t('subject'), greeting: t('greeting'), lines: [t('body')],
    button: { label: t('button'), url: v.url }, footnote: t('footnote'),
  }),
  ticket_reply: (t, v) => ({
    subject: t('subject'), greeting: t('greeting'), lines: [t('body')], quote: v.quote,
    button: { label: t('button'), url: v.url }, footnote: t('footnote'),
  }),
  // מענה לפנייה שנשלחה מ"צור קשר" בלי חשבון: אין התכתבות באתר. הכפתור (אם יש לו טקסט) – לטופס "צור קשר"
  guest_reply: (t, v) => ({
    subject: t('subject'), greeting: t('greeting'), lines: [t('body')], quote: v.quote,
    button: t('button') ? { label: t('button'), url: v.url } : null, footnote: t('footnote'),
  }),
  feedback: (t, v) => ({
    subject: t('subject'), greeting: t('greeting'), lines: [t('body')],
    button: { label: t('button'), url: v.url }, footnote: t('footnote'),
  }),
  ticket_admin: (t, v) => ({
    subject: t(v.is_new === false ? 'subject_more' : 'subject_new'), lines: [t(v.is_new === false ? 'body_more' : 'body_new')], quote: v.quote,
    button: { label: t('button'), url: v.url }, footnote: t('footnote'),
  }),
  area_invite: (t, v) => ({
    subject: t('subject'), greeting: t('greeting'), lines: [t('body')],
    button: { label: t('button'), url: v.url }, footnote: t('footnote'),
  }),
  // נכללות רק השורות של מה שהשתנה: email – כתובת חדשה; password – מחרוזת (נשלחת) או true (רק הודעה שהוחלפה)
  account_changed: (t, v) => ({
    subject: t('subject'), greeting: t('greeting'),
    lines: [
      t('body'),
      v.email ? t('email_line') : '',
      typeof v.password === 'string' ? t('password_line') : v.password ? t('password_changed_line') : '',
    ],
    button: { label: t('button'), url: v.url }, footnote: t('footnote'),
  }),
  // הקוד במסגרת; שורת התוקף רק לקופון עם תאריך תפוגה
  coupon: (t, v) => ({
    subject: t('subject'), greeting: t('greeting'), lines: [t('body')],
    code: { label: t('code_label'), value: v.code },
    after: [v.valid_until ? t('valid_line') : '', t('howto')],
    button: { label: t('button'), url: v.url }, footnote: t('footnote'),
  }),
  test: (t) => ({ subject: t('subject'), lines: [t('body')] }),
};

// בניית מייל (גם לתצוגה מקדימה באזור הניהול). overrides – טיוטת טקסטים שעוד לא נשמרה
function build(id, vars = {}, overrides = null, hdr = undefined) {
  const m = BUILD[id](templates.texts(id, vars, overrides), vars);
  const lines = m.lines.filter(Boolean);
  const after = (m.after || []).filter(Boolean);
  return { subject: m.subject, ...compose({ ...m, lines, after, hdr }) };
}

// תצוגה מקדימה עם פרטים לדוגמה
function preview(id, overrides = null, hdr = undefined) {
  const v = templates.sample(id);
  const url = {
    reset: resetUrl('example-token'), ticket_reply: `${publicUrl()}/tickets/${v.id}`, feedback: `${publicUrl()}/tickets/${v.id}`,
    guest_reply: `${publicUrl()}/contact`,
    ticket_admin: `${publicUrl()}/admin/tickets/${v.id}`, account_changed: `${publicUrl()}/login`,
    coupon: `${publicUrl()}/account`, area_invite: `${publicUrl()}/share/example`,
  }[id];
  return build(id, { ...v, url }, overrides, hdr);
}

// by – המנהלת ששלחה (מניהול הלקוחות); בלי – הלקוח ביקש ("שכחתי סיסמה"). הקוד שבקישור מוסתר ביומן המיילים.
// resendOf – שליחה חוזרת של מייל איפוס שנכשל (עם קוד חדש – הקודם לא נשמר)
function sendReset(account, token, by = null, resendOf = null) {
  const url = resetUrl(token);
  return send({
    to: account.email, toName: account.name, link: url, ...build('reset', { name: account.name, url }),
    log: { template: 'reset', accountId: account.id, by, secrets: [token], resendOf },
  });
}

// הזמנה לאזור של מוסד. הקוד שבקישור מוסתר ביומן המיילים
const shareUrl = (token) => `${publicUrl()}/share/${token}`;
function sendAreaInvite(to, institution, token, by = null) {
  const url = shareUrl(token);
  return send({ to, link: url, ...build('area_invite', { institution, url }), log: { template: 'area_invite', accountId: null, by, secrets: [token] } });
}

// הודעה חדשה מהלקוח → לכתובת הפניות. messageId – ההודעה בפנייה (לסימון "נשלחה במייל" גם בשליחה חוזרת מהיומן)
function sendTicketToAdmin(ticket, body, { isNew, messageId = null }) {
  const to = supportEmail();
  if (!to) return Promise.resolve({ ok: false });
  const url = `${publicUrl()}/admin/tickets/${ticket.id}`;
  let who = ticket.account_name ? `${ticket.account_name} (${ticket.email})` : ticket.email;
  // פנייה מהאתר בלי חשבון: מסומן, עם הטלפון אם נכתב
  if (ticket.guest) who += ` – בלי חשבון${ticket.account_phone ? `, טלפון ${ticket.account_phone}` : ''}`;
  return send({
    to, link: url,
    ...build('ticket_admin', { who, id: ticket.id, subject: ticket.subject, topic: ticket.topic_label, quote: body, url, is_new: Boolean(isNew) }),
    log: { template: 'ticket_admin', ticketId: ticket.id, accountId: null, refId: messageId },
  });
}

// מענה של המנהלת → ללקוח. messageId – ההודעה בפנייה.
// פנייה בלי חשבון (מ"צור קשר" באתר): תבנית guest_reply – בלי קישור להתכתבות (אין לפונה חשבון), והכפתור לטופס באתר
function sendTicketReply(ticket, body, by = null, messageId = null) {
  const template = ticket.guest ? 'guest_reply' : 'ticket_reply';
  const url = ticket.guest ? `${publicUrl()}/contact` : `${publicUrl()}/tickets/${ticket.id}`;
  return send({
    to: ticket.email, toName: ticket.account_name, link: url,
    ...build(template, { name: ticket.account_name, id: ticket.id, subject: ticket.subject, quote: body, url }),
    log: { template, ticketId: ticket.id, accountId: ticket.account_id, refId: messageId, by },
  });
}

// בקשת משוב ללקוח של פנייה. הכפתור מוביל לפנייה באתר – המשוב נכתב שם ונשמר בפנייה.
// own – { שדה: טקסט }: הנוסח שהמנהלת התאימה ללקוח בחלון שבפנייה (mailTemplates.ownTexts); בלי – הנוסח השמור
const feedbackVars = (ticket) => ({
  name: ticket.account_name, id: ticket.id, subject: ticket.subject, url: `${publicUrl()}/tickets/${ticket.id}`,
});
const feedbackMail = (ticket, own = null) => build('feedback', feedbackVars(ticket), own ? { own } : null);

// הנוסח שייפתח לעריכה בחלון: { שדה: הטקסט השמור עם הפרטים של הלקוח }
function feedbackDraft(ticket) {
  const t = templates.texts('feedback', feedbackVars(ticket));
  return Object.fromEntries(templates.fieldsOf('feedback').map((f) => [f.id, t(f.id)]));
}

async function sendFeedback(ticket, own = null, by = null) {
  const mail = feedbackMail(ticket, own);
  const r = await send({
    to: ticket.email, toName: ticket.account_name, link: feedbackVars(ticket).url, ...mail,
    log: { template: 'feedback', ticketId: ticket.id, accountId: ticket.account_id, by },
  });
  return { ...r, mail };
}

// "יש לך קופון" – בסגירת פנייה שנוצר בה קופון, או מטופס הקופון. name – שם הלקוח (ריק = "שלום,").
// ticketId – הפנייה שהקופון נשלח ממנה (לשרשור ביומן המיילים); by – המנהלת ששלחה.
// הכפתור: קופון לחבילה אחת – פותח ישר את הקנייה שלה עם הקוד; אחרת – לדף החשבון
function sendCoupon(c, { to, name = '', ticketId = null, by = null }) {
  const base = `${publicUrl()}/account`;
  const url = c.product_ids.length === 1 ? `${base}?buy=${c.product_ids[0]}&code=${encodeURIComponent(c.code)}` : base;
  return send({
    to, toName: name, link: url,
    ...build('coupon', { name, code: c.code, benefit: coupons.benefitText(c), valid_until: coupons.validText(c.valid_until), url }),
    log: { template: 'coupon', ticketId, by },
  });
}

// המנהלת עדכנה את פרטי החשבון. changes: { email?: { from, to }, password?: סיסמה חדשה (נשלחת) או true (בלי לשלוח אותה) }
// נשלח לכתובת הנוכחית; בשינוי מייל – גם לכתובת הקודמת (שהבעלים יידע). הסיסמה מוסתרת ביומן המיילים
async function sendAccountChanged(account, changes, by = null) {
  if (!changes.email && !changes.password) return { ok: true };
  const mail = build('account_changed', {
    name: account.name, email: changes.email ? changes.email.to : '', password: changes.password, url: `${publicUrl()}/login`,
  });
  const log = { template: 'account_changed', accountId: account.id, by, secrets: typeof changes.password === 'string' ? [changes.password] : [] };
  const r = await send({ to: account.email, toName: account.name, ...mail, log });
  if (changes.email && changes.email.from !== account.email) await send({ to: changes.email.from, toName: account.name, ...mail, log });
  return r;
}

// מייל בדיקה מאזור הניהול. id – תבנית לדוגמה (עם פרטים לדוגמה ועם טיוטת הטקסטים), ברירת מחדל: מייל הבדיקה
function sendTest(to, id = 'test', overrides = null, by = null) {
  const mail = id === 'test' ? build('test', {}, overrides) : preview(id, overrides);
  return send({
    to, ...mail, subject: id === 'test' ? mail.subject : `[דוגמה] ${mail.subject}`,
    log: { template: 'test', accountId: null, by },
  });
}

// שליחה חוזרת של מייל שנכשל, מהיומן: אותו נושא ותוכן בדיוק, לאותה כתובת. נרשם כמייל חדש שמקושר לזה שנכשל.
// m – הרשומה ביומן (mailLog.get). איפוס סיסמה לא נשלח כך (הקוד לא נשמר) – ראו sendReset
function resend(m, by = null) {
  return send({
    to: m.to_email, toName: m.to_name, subject: m.subject, text: m.body_text, html: m.body_html,
    log: { template: m.template, accountId: m.account_id, ticketId: m.ticket_id, refId: m.ref_id, by, resendOf: m.id },
  });
}

module.exports = {
  sendAreaInvite, shareUrl,
  send, resend, compose, build, preview, status, publicUrl, resetUrl, supportEmail,
  sendReset, sendTicketToAdmin, sendTicketReply, sendCoupon, sendAccountChanged, sendTest,
  feedbackMail, feedbackDraft, sendFeedback,
};
