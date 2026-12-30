import SearchField from '../components/SearchField.jsx';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import Modal from '../components/Modal.jsx';
import { LoadMore, usePaged } from '../components/Paged.jsx';
import { fmtDate, fmtDateTime } from '../components/format.js';
import MAIL from '../../../shared/mail-templates.json';
import MultiSelect, { ALL, isOnly, multiParam, only, optionsOf } from '../components/MultiSelect.jsx';

// יומן המיילים שנשלחו (מנהלת): כל מייל שהמערכת שלחה – למי, מתי, מה נשלח בדיוק והאם הצליח.
// חיפוש וסינון, ותצוגה מקובצת: שרשורים (כל פנייה היא שרשור; מיילים שלא שייכים לפנייה – לפי הנמען), לפי נמען, לפי סוג או לפי יום.
// מייל שנכשל – "שליחה שוב" (לאחד, או לכל מה שנכשל). מיילים לא נמחקים: של לקוח שנמחק – בארכיון (?archive=1).
// מהפנייה ומכרטיס הלקוח מגיעים לכאן עם ?ticket= / ?account= (וגם ?thread= / ?email= / ?customer=, ?status=pending)

export const MAIL_TYPE = Object.fromEntries(MAIL.templates.map((t) => [t.id, t.title]));

// הגדרות השליחה (Brevo): { configured, from, support }
function useMailStatus() {
  const [st, setSt] = useState(null);
  useEffect(() => { api('/api/admin/mail').then(setSt).catch(() => {}); }, []);
  return st;
}

// שורת מצב קטנה: מאיפה המיילים יוצאים ולאן מגיעות הפניות – או מה חסר כדי שיישלחו
function MailSetup({ st }) {
  if (!st) return null;
  return st.configured ? (
    <p className="mail-setup">✉ נשלחים דרך Brevo מ-<b dir="ltr">{st.from}</b> · פניות מגיעות ל-<b dir="ltr">{st.support || '—'}</b></p>
  ) : (
    <div className="alert alert-info">
      ✉ שליחת המיילים עוד לא הוגדרה – ממלאים <code>BREVO_API_KEY</code> ו-<code>MAIL_FROM_EMAIL</code> בקובץ ההגדרות (.env) ומפעילים מחדש את השרת.
      עד אז המיילים רק נרשמים ביומן השרת.
    </div>
  );
}

function MailTestButton({ st }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!st?.configured) return null;
  const test = async () => {
    setBusy(true);
    try {
      const r = await api('/api/admin/mail/test', { method: 'POST' });
      toast(`מייל בדיקה נשלח ל-${r.to}`);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={test}>שליחת מייל בדיקה</button>;
}
const INTERNAL = ['ticket_admin', 'test'];   // מיילים אלייך ולא ללקוחות
const STATUS = {
  sent: { label: '✓ נשלח', cls: 'auth-ok' },
  failed: { label: '✗ נכשל', cls: 'auth-fail' },
  logged: { label: 'לא נשלח בפועל', cls: '', tip: 'שליחת המיילים לא הייתה מוגדרת – המייל רק נרשם ביומן השרת' },
};
// מה שנכשל מתחלק לשניים: עוד לא נשלח שוב (pending), או שכבר טופל (resent). בארכיון – נכשל אחד
const STATUS_FILTER = { sent: 'נשלח', pending: 'נכשל ועוד לא נשלח שוב', resent: 'נכשל וכבר טופל', logged: 'לא נשלח בפועל (השליחה לא הוגדרה)' };
const ARCHIVE_STATUS = { sent: 'נשלח', failed: 'נכשל', logged: STATUS_FILTER.logged };
const VIEWS = { list: 'רשימה', thread: 'שרשורים', to: 'לפי נמען', template: 'לפי סוג', day: 'לפי יום' };
const ARCHIVE_VIEWS = { customer: 'לפי לקוח שנמחק', ...VIEWS };
const VIEW_HINT = {
  thread: 'כל פנייה היא שרשור אחד: ההתראות אלייך, המענים, הקופון ובקשת המשוב. מיילים שלא שייכים לפנייה – שרשור לכל נמען.',
  to: 'כל המיילים לכל כתובת.',
  template: 'כמה נשלח מכל סוג.',
  day: 'כמה נשלח בכל יום.',
  customer: 'כל המיילים של כל לקוח שנמחק – גם הפניות שלו.',
};
const GROUP_HEAD = { thread: 'שרשור', to: 'נמען', template: 'סוג המייל', day: 'יום', customer: 'הלקוח שנמחק' };
// פתיחת קבוצה: הסינון של המיילים שבה
const GROUP_FILTER = {
  thread: (id) => ({ thread: id }), to: (id) => ({ email: id }), template: (id) => ({ template: id }), day: (id) => ({ day: id }),
  customer: (id) => ({ customer: id }),
};
const AUTO_WHY = { ticket_admin: 'הלקוח כתב בפנייה', reset: 'הלקוח ביקש איפוס סיסמה' };
const EMPTY = { q: '', template: ALL, audience: ALL, status: ALL, from: '', to: '' };
const SCOPES = ['ticket', 'account', 'thread', 'email', 'customer'];

const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dayOf(d); };
const weekday = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('he-IL', { weekday: 'long' }); };
const threadLabel = (key) => (key.startsWith('ticket:') ? `פנייה #${key.slice(7)}` : key.replace(/^to:/, ''));
const stop = (e) => e.stopPropagation();
export const failedText = (n) => (n === 1 ? 'אחד נכשל' : `${n} נכשלו`);
const logUrl = (params) => `/admin/mail-log?${new URLSearchParams(params)}`;
// הסינון מהטופס → הסינון בשרת
const serverFilter = (f) => ({ ...f, q: f.q.trim(), template: multiParam(f.template), audience: multiParam(f.audience), status: multiParam(f.status) });
const statusFrom = (s) => (s === 'failed' ? only('pending', 'resent') : STATUS_FILTER[s] ? only(s) : ALL);

export default function MailLog() {
  const toast = useToast();
  const mailSt = useMailStatus();
  const [params, setParams] = useSearchParams();
  const archive = params.get('archive') === '1';
  const scope = Object.fromEntries(SCOPES.map((k) => [k, params.get(k) || '']).filter(([, v]) => v));
  const scoped = Object.keys(scope).length > 0;
  const conversation = Boolean(scope.thread || scope.ticket);   // שרשור אחד: מהישן לחדש, כמו התכתבות
  const [f, setF] = useState(() => ({ ...EMPTY, q: params.get('q') || '', status: statusFrom(params.get('status')) }));
  const [picked, setView] = useState(() => (archive ? 'customer' : VIEWS[params.get('group')] ? params.get('group') : 'list'));
  const views = archive ? ARCHIVE_VIEWS : VIEWS;
  const view = views[picked] ? picked : 'list';
  const [bulk, setBulk] = useState(false);
  // מעבר לשרשור אחד (למשל מ"לכל השרשור" במייל) – רשימה
  useEffect(() => { if (conversation) setView('list'); }, [conversation, scope.thread, scope.ticket]);

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const filtered = JSON.stringify(f) !== JSON.stringify(EMPTY);
  const filter = { ...serverFilter(f), ...scope, ...(archive ? { archived: '1' } : {}) };
  const query = new URLSearchParams({
    ...filter, ...(view !== 'list' ? { group: view } : {}), ...(conversation && view === 'list' ? { order: 'asc' } : {}),
  });
  const paged = usePaged(`/api/admin/mails?${query}`, { delay: 250, onError: (m) => toast(m, 'error') });
  // עד שהתשובה של התצוגה החדשה מגיעה – עדיין מוחזקות השורות של הקודמת (רשימה ↔ קבוצות): לא מציגים אותן בתבנית הלא נכונה
  const data = paged.data && (paged.data.by || 'list') === view ? paged.data : null;
  const summary = paged.data?.summary;
  const reload = paged.reload;
  const first = data?.items[0];
  const scopeName = scope.ticket ? `פנייה #${scope.ticket}`
    : scope.thread ? threadLabel(scope.thread)
      : scope.account ? (view === 'list' && first ? first.account_name || first.to_email : 'הלקוח')
        : scope.customer || scope.email;

  const switchTab = (toArchive) => {
    setParams(toArchive ? { archive: '1' } : {});
    setF((x) => ({ ...x, status: ALL }));   // בארכיון הסטטוסים אחרים
    setView(toArchive ? 'customer' : 'list');
  };

  // שליחה חוזרת לכל מה שנכשל (עד 20 בכל לחיצה – השרת מחזיר כמה עוד ממתינים)
  const resendAll = async () => {
    setBulk(true);
    try {
      const r = await api('/api/admin/mails/resend-failed', { method: 'POST' });
      const parts = [r.sent ? `${r.sent} נשלחו שוב` : '', r.failed ? `${r.failed} נכשלו שוב` : ''].filter(Boolean).join(', ');
      toast(`${parts || 'לא נשלח כלום'}${r.left ? ` · עוד ${r.left} ממתינים` : ''}`, r.failed ? 'error' : 'ok');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBulk(false);
      reload();
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>מיילים שנשלחו</h1>
          <p className="subtitle">כל מייל שהמערכת שולחת – למי, מתי ומה נשלח בדיוק. מיילים לא נמחקים: של לקוח שנמחק – בארכיון</p>
        </div>
        <div className="actions">
          <MailTestButton st={mailSt} />
          <Link className="btn btn-ghost btn-sm" to="/admin/mail">עריכת נוסח המיילים</Link>
        </div>
      </div>
      <MailSetup st={mailSt} />

      <div className="seg mail-tabs" role="tablist" aria-label="מיילים או ארכיון">
        <button type="button" role="tab" aria-selected={!archive} className={archive ? '' : 'on'} onClick={() => switchTab(false)}>✉ מיילים</button>
        <button type="button" role="tab" aria-selected={archive} className={archive ? 'on' : ''} onClick={() => switchTab(true)}>
          🗄 ארכיון{summary?.archived ? ` (${summary.archived})` : ''}
        </button>
      </div>

      {archive && (
        <div className="alert alert-info">
          🗄 כאן המיילים של לקוחות שהחשבון שלהם נמחק – המיילים שנשלחו אליהם וההתראות אלייך על הפניות שלהם.
          {' '}הם נשמרים עד שתמחקי אותם לצמיתות – ב<Link to="/admin/archive?tab=mail">דף הארכיון</Link>, שם גם משחזרים לקוח עם כל המיילים שלו.
        </div>
      )}

      {!archive && summary?.pending > 0 && !isOnly(f.status, 'pending') && (
        <div className="alert alert-warn mail-pending">
          <span>⚠ <b>{summary.pending === 1 ? 'מייל אחד נכשל' : `${summary.pending} מיילים נכשלו`}</b> ועוד לא {summary.pending === 1 ? 'נשלח' : 'נשלחו'} שוב</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setF({ ...EMPTY, status: only('pending') })}>הצגה</button>
          <button type="button" className="btn btn-primary btn-sm" disabled={bulk} onClick={resendAll}>
            {bulk ? 'שולח…' : `↻ שליחה שוב ${summary.pending === 1 ? 'עכשיו' : `לכל ה-${summary.pending}`}`}
          </button>
        </div>
      )}

      {!archive && summary && !scoped && (
        <div className="stat-grid">
          <button type="button" className="card stat stat-btn" onClick={() => setF({ ...EMPTY, from: daysAgo(0) })}>
            <small>נשלחו היום</small><b>{summary.today}</b>
          </button>
          <button type="button" className="card stat stat-btn" onClick={() => setF({ ...EMPTY, from: daysAgo(7) })}>
            <small>ב-7 הימים האחרונים</small><b>{summary.week}</b>
          </button>
          <button type="button" className="card stat stat-btn" onClick={() => setF({ ...EMPTY, status: only('pending') })}>
            <small>נכשלו ועוד לא נשלחו שוב</small><b className={summary.pending ? 'text-warn' : ''}>{summary.pending}</b>
          </button>
        </div>
      )}

      {isOnly(f.status, 'pending') && !archive && summary?.pending > 0 && (
        <div className="mail-bulk">
          <button type="button" className="btn btn-primary btn-sm" disabled={bulk} onClick={resendAll}>
            {bulk ? 'שולח…' : `↻ שליחה שוב ${summary.pending === 1 ? 'עכשיו' : `לכל ה-${summary.pending}`}`}
          </button>
          <span className="hint">אותו מייל בדיוק, לאותה כתובת. איפוס סיסמה – עם קישור חדש.</span>
        </div>
      )}

      {scoped && (
        <div className="alert alert-info mail-scope">
          <span>מוצגים רק המיילים של <b>{scopeName}</b>{conversation && view === 'list' ? ' – מהישן לחדש, כמו התכתבות' : ''}</span>
          {scope.ticket && !archive && <Link className="btn btn-ghost btn-sm" to={`/admin/tickets/${scope.ticket}`}>לפנייה</Link>}
          {scope.account && <Link className="btn btn-ghost btn-sm" to={`/admin/customers/${scope.account}`}>לכרטיס הלקוח</Link>}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setParams(archive ? { archive: '1' } : {})}>
            ✕ {archive ? 'כל הארכיון' : 'כל המיילים'}
          </button>
        </div>
      )}

      <div className="card toolbar ticket-filters">
        <SearchField placeholder="חיפוש: מייל, שם, נושא, תוכן או מספר פנייה" aria-label="חיפוש מיילים" value={f.q} onChange={(q) => setF((x) => ({ ...x, q }))} found={data?.total} />
        <MultiSelect options={MAIL.templates.map((t) => ({ value: t.id, label: t.title }))} value={f.template} onChange={(template) => setF((x) => ({ ...x, template }))} all="כל סוגי המיילים" many="סוגי מיילים" />
        <MultiSelect options={[{ value: 'customer', label: 'מיילים ללקוחות' }, { value: 'internal', label: 'מיילים אלייך (התראות ובדיקות)' }]} value={f.audience} onChange={(audience) => setF((x) => ({ ...x, audience }))} all="ללקוחות ואלייך" many="נמענים" pair />
        <MultiSelect options={optionsOf(archive ? ARCHIVE_STATUS : STATUS_FILTER)} value={f.status} onChange={(status) => setF((x) => ({ ...x, status }))} all="כל הסטטוסים" many="סטטוסים" />
        <label className="field-inline"><span>מתאריך</span><input type="date" value={f.from} onChange={set('from')} aria-label="מתאריך" /></label>
        <label className="field-inline"><span>עד</span><input type="date" value={f.to} onChange={set('to')} aria-label="עד תאריך" /></label>
        {filtered && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setF(EMPTY)}>ניקוי הסינון</button>}
      </div>

      <div className="mail-views">
        <span className="hint">תצוגה:</span>
        <div className="seg small" role="group" aria-label="תצוגה">
          {Object.entries(views).map(([k, l]) => (
            <button key={k} type="button" className={view === k ? 'on' : ''} aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>
          ))}
        </div>
        {VIEW_HINT[view] && <span className="hint">{VIEW_HINT[view]}</span>}
      </div>

      <div className="card table-wrap">
        {!data ? <p className="subtitle">טוען…</p>
          : !data.items.length ? (
            <div className="empty">
              {filtered || scoped ? 'אין מיילים שמתאימים לסינון' : archive ? 'הארכיון ריק – עוד לא נמחק חשבון של לקוח שקיבל מיילים' : 'עוד לא נשלחו מיילים'}
            </div>
          ) : view === 'list'
            ? <MailTable rows={data.items} hide={scope.ticket || scope.thread?.startsWith('ticket:') ? ['ticket'] : []} onChanged={reload} />
            : <GroupTable key={`${view}-${archive}`} by={view} groups={data.items} filter={filter} onChanged={reload} />}
        {data && data.items.length > 0 && <LoadMore {...paged} count={data.items.length} total={data.total} />}
      </div>
    </>
  );
}

// ---------- תצוגה מקובצת ----------
function GroupTable({ by, groups, filter, onChanged }) {
  const [open, setOpen] = useState(() => new Set());
  const toggle = (id) => setOpen((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const cols = by !== 'template' ? 5 : 4;
  return (
    <table className="table mail-groups">
      <thead>
        <tr><th aria-label="פתיחה" /><th>{GROUP_HEAD[by]}</th><th>מיילים</th>{by !== 'template' && <th>סוגים</th>}<th>פעילות אחרונה</th></tr>
      </thead>
      <tbody>
        {groups.map((g) => {
          const isOpen = open.has(g.id);
          return (
            <Fragment key={g.id}>
              <tr className={`is-link ${isOpen ? 'is-open' : ''}`} onClick={() => toggle(g.id)}>
                <td className="mail-caret-cell">
                  <button type="button" className="mail-caret" aria-expanded={isOpen} aria-label={isOpen ? 'סגירת הקבוצה' : 'פתיחת הקבוצה'}
                    onClick={(e) => { stop(e); toggle(g.id); }}>{isOpen ? '▾' : '◂'}</button>
                </td>
                <td><GroupLabel by={by} g={g} /></td>
                <td className="nowrap">
                  <b>{g.count}</b>
                  {g.failed > 0 && <> <span className="badge auth-fail" title={g.pending ? `${g.pending} עוד לא נשלחו שוב` : 'כולם נשלחו שוב'}>{failedText(g.failed)}</span></>}
                </td>
                {by !== 'template' && <td><span className="mail-types">{g.templates.map((t) => <TypeBadge key={t} template={t} />)}</span></td>}
                <td className="nowrap">
                  {fmtDateTime(g.last_at)}
                  {g.count > 1 && g.first_at.slice(0, 10) !== g.last_at.slice(0, 10) && <div className="sub-note">מאז {fmtDate(g.first_at)}</div>}
                </td>
              </tr>
              {isOpen && (
                <tr className="mail-group-body">
                  <td colSpan={cols}><GroupMails by={by} g={g} filter={filter} onChanged={onChanged} /></td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

function GroupLabel({ by, g }) {
  const l = g.last || {};
  if (by === 'template') return <TypeBadge template={g.id} />;
  if (by === 'day') return <b>{weekday(g.id)}, {fmtDate(g.id)}</b>;
  if (by === 'customer') {
    return (
      <>
        <b>{l.archived_name || g.id}</b> <span className="badge mail-gone">החשבון נמחק</span>
        <div className="sub-note"><span dir="ltr">{g.id}</span>{l.archived_at && <> · נמחק {fmtDate(l.archived_at)}</>}</div>
      </>
    );
  }
  if (by === 'thread' && g.id.startsWith('ticket:')) {
    const id = g.id.slice(7);
    const subject = `#${id} ${l.ticket_subject || ''}`.trim();
    return (
      <>
        <span className="mail-thread-kind">💬 פנייה </span>
        {l.ticket_exists ? <Link to={`/admin/tickets/${id}`} onClick={stop}>{subject}</Link> : <b>{subject}</b>}
        {!l.ticket_exists && <span className="sub-note"> (נמחקה)</span>}
        {(l.ticket_account_name || l.ticket_account_email) && (
          <div className="sub-note">{l.ticket_account_name} {l.ticket_account_email && <span dir="ltr">{l.ticket_account_email}</span>}</div>
        )}
      </>
    );
  }
  // נמען – גם שרשור של מיילים שלא שייכים לפנייה
  const email = by === 'to' ? g.id : g.id.replace(/^to:/, '');
  const linked = l.account_id && l.account_name != null;
  const name = l.account_name || l.to_name || l.archived_name;
  return (
    <>
      {by === 'thread' && <span className="mail-thread-kind">✉ </span>}
      {linked ? <Link to={`/admin/customers/${l.account_id}`} onClick={stop}>{l.account_name || email}</Link>
        : <b dir={name ? undefined : 'ltr'}>{name || email}</b>}
      {(name || linked) && <div className="sub-note" dir="ltr">{email}</div>}
    </>
  );
}

// המיילים של קבוצה פתוחה (באותו סינון). שרשור – מהישן לחדש
function GroupMails({ by, g, filter, onChanged }) {
  const toast = useToast();
  const q = new URLSearchParams({ ...filter, ...GROUP_FILTER[by](g.id), ...(by === 'thread' ? { order: 'asc' } : {}) });
  const paged = usePaged(`/api/admin/mails?${q}`, { onError: (m) => toast(m, 'error') });
  const { reload } = paged;
  const changed = useCallback(() => { reload(); onChanged?.(); }, [reload, onChanged]);
  if (!paged.items) return <p className="subtitle">טוען…</p>;
  const hide = by === 'template' ? ['type']
    : by === 'to' || (by === 'thread' && !g.id.startsWith('ticket:')) ? ['to']
      : by === 'thread' ? ['ticket'] : [];
  return (
    <>
      <MailTable rows={paged.items} hide={hide} onChanged={changed} />
      <LoadMore {...paged} count={paged.items.length} total={paged.data.total} />
    </>
  );
}

// שליחה חוזרת של מייל שנכשל. onDone – אחרי הניסיון (גם כשנכשל שוב: נוסף ניסיון חדש ליומן)
function useResend(onDone) {
  const toast = useToast();
  const [busy, setBusy] = useState(0);
  const resend = async (m) => {
    setBusy(m.id);
    try {
      const r = await api(`/api/admin/mails/${m.id}/resend`, { method: 'POST' });
      toast(r.sent ? `המייל נשלח שוב אל ${m.to_email}` : 'השליחה נכשלה שוב. אפשר לנסות שוב בעוד כמה דקות', r.sent ? 'ok' : 'error');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(0);
      onDone?.();
    }
  };
  return { busy, resend };
}

// ---------- טבלת מיילים (גם בכרטיס הלקוח ובארכיון). hide – עמודות להסתרה: type, to, ticket. onChanged – אחרי שליחה חוזרת.
// selected (Set) + onToggle + onToggleAll – עמודת סימון (בארכיון: בחירה למחיקה לצמיתות) ----------
export function MailTable({ rows, hide = [], onChanged, selected = null, onToggle, onToggleAll }) {
  const [open, setOpen] = useState(null);
  const { busy, resend } = useResend(onChanged);
  const show = (c) => !hide.includes(c);
  const allOn = Boolean(selected) && rows.length > 0 && rows.every((m) => selected.has(m.id));
  return (
    <>
      <table className="table mail-table">
        <thead>
          <tr>
            {selected && <th className="sel"><input type="checkbox" checked={allOn} onChange={onToggleAll} aria-label="סימון כל המיילים המוצגים" /></th>}
            <th>מתי</th>{show('type') && <th>סוג</th>}{show('to') && <th>נמען</th>}<th>נושא</th>{show('ticket') && <th>פנייה</th>}<th>סטטוס</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id} className={`is-link ${m.status === 'failed' && !m.resent_id ? 'is-failed' : ''} ${selected?.has(m.id) ? 'is-selected' : ''}`} onClick={() => setOpen(m.id)}>
              {selected && (
                <td className="sel" onClick={stop}>
                  <input type="checkbox" checked={selected.has(m.id)} onChange={() => onToggle(m.id)} aria-label="סימון" />
                </td>
              )}
              <td className="nowrap">
                {fmtDateTime(m.at)}
                {m.resend_of && <div className="sub-note">↻ שליחה חוזרת</div>}
              </td>
              {show('type') && <td><TypeBadge template={m.template} /></td>}
              {show('to') && <td><Recipient m={m} /></td>}
              <td>
                <button type="button" className="link-btn mail-subject" onClick={(e) => { stop(e); setOpen(m.id); }}>{m.subject || '(בלי נושא)'}</button>
                {m.preview && <div className="sub-note mail-preview">{m.preview}</div>}
              </td>
              {show('ticket') && <td><TicketCell m={m} /></td>}
              <td className="mail-status-cell">
                <StatusBadge status={m.status} error={m.error} />
                {m.can_resend && (
                  <button type="button" className="btn btn-outline btn-sm mail-resend" disabled={busy === m.id}
                    onClick={(e) => { stop(e); resend(m); }} title="אותו מייל בדיוק, לאותה כתובת">
                    {busy === m.id ? 'שולח…' : '↻ שליחה שוב'}
                  </button>
                )}
                {m.resent_id && <div className="sub-note"><ResentNote m={m} short /></div>}
                {m.status === 'failed' && !m.can_resend && !m.resent_id && !m.archived_at && m.masked && (
                  <div className="sub-note" title="הסיסמה שבמייל לא נשמרת ביומן, ולכן אי אפשר לשלוח אותו שוב. אפשר לקבוע ללקוח סיסמה חדשה מכרטיס הלקוח">
                    סיסמה חדשה – מכרטיס הלקוח
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <MailViewer id={open} onClose={() => setOpen(null)} onChanged={onChanged} />
    </>
  );
}

// המייל נכשל ונשלח שוב: מה קרה בניסיון הבא. short – בטבלה (הזמן במעבר עכבר)
function ResentNote({ m, short = false }) {
  const when = fmtDateTime(m.resent_at);
  return m.resent_status === 'failed'
    ? <span className="text-warn" title={when}>↻ נשלח שוב{short ? '' : ` ${when}`} – נכשל שוב</span>
    : <span title={when}>↻ נשלח שוב{short ? '' : ` ${when}`} ✓</span>;
}

function TicketCell({ m }) {
  if (!m.ticket_id) return '—';
  return (
    <>
      {m.ticket_exists ? <Link to={`/admin/tickets/${m.ticket_id}`} onClick={stop}>#{m.ticket_id}</Link> : <span>#{m.ticket_id} <small className="sub-note">(נמחקה)</small></span>}
      {m.ticket_subject && <div className="sub-note mail-ticket-subject" title={m.ticket_subject}>{m.ticket_subject}</div>}
    </>
  );
}

function Recipient({ m }) {
  const internal = INTERNAL.includes(m.template);
  const linked = m.account_id && m.account_name != null;
  const name = m.account_name || m.to_name || (internal ? '' : m.archived_name);
  return (
    <>
      {linked ? <Link to={`/admin/customers/${m.account_id}`} onClick={stop}>{m.account_name || m.to_email}</Link>
        : internal ? <b>אלייך</b> : name ? <b>{name}</b> : null}
      {m.archived_at && !internal && <> <span className="badge mail-gone">נמחק</span></>}
      {(linked || internal || name) ? <div className="sub-note" dir="ltr">{m.to_email}</div> : <span dir="ltr">{m.to_email}</span>}
    </>
  );
}

export function TypeBadge({ template }) {
  return <span className={`badge mail-type ${INTERNAL.includes(template) ? 'is-internal' : ''}`}>{MAIL_TYPE[template] || template || 'מייל'}</span>;
}

function StatusBadge({ status, error }) {
  const s = STATUS[status] || STATUS.sent;
  return <span className={`badge ${s.cls}`} title={error || s.tip || ''}>{s.label}</span>;
}

// ---------- מייל אחד: הפרטים ומה שנשלח בדיוק ----------
// אפשר לעבור בין המייל שנכשל לניסיון הבא שלו (ובחזרה). onChanged – אחרי שליחה חוזרת
export function MailViewer({ id, onClose, onChanged }) {
  const [cur, setCur] = useState(id);   // המייל המוצג (אפשר לעבור לניסיון הבא / הקודם)
  const [m, setM] = useState(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState('html');
  const [tick, setTick] = useState(0);   // טעינה מחדש אחרי שליחה חוזרת
  useEffect(() => { setCur(id); setM(null); }, [id]);
  useEffect(() => {
    if (!cur) return undefined;
    let live = true;
    setError('');
    api(`/api/admin/mails/${cur}`).then((r) => { if (live) setM(r); }).catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [cur, tick]);
  useEffect(() => { setM(null); setMode('html'); }, [cur]);
  const { busy, resend } = useResend(() => { setTick((n) => n + 1); onChanged?.(); });

  const internal = m && INTERNAL.includes(m.template);
  const name = m && (m.account_name || m.to_name || (internal ? '' : m.archived_name));
  const threadUrl = m && logUrl({ ...(m.archived_at ? { archive: '1' } : {}), thread: m.thread });
  return (
    <Modal open={Boolean(id)} title={m ? m.subject || '(בלי נושא)' : 'מייל'} onClose={onClose} className="mail-viewer"
      footer={<>
        {m?.can_resend && (
          <button type="button" className="btn btn-primary" disabled={busy === m.id} onClick={() => resend(m)}>
            {busy === m.id ? 'שולח…' : '↻ שליחה שוב'}
          </button>
        )}
        {m && (
          <Link className="btn btn-outline" to={threadUrl} onClick={onClose}>
            {m.ticket_id ? `לכל המיילים של פנייה #${m.ticket_id}` : 'לכל המיילים לכתובת הזו'}
          </Link>
        )}
        <button type="button" className="btn btn-ghost" onClick={onClose}>סגירה</button>
      </>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {!m ? (!error && <p className="subtitle">טוען…</p>) : (
        <>
          {m.archived_at && (
            <div className="alert alert-info">
              🗄 בארכיון: החשבון של {m.archived_name || m.archived_email} (<span dir="ltr">{m.archived_email}</span>) נמחק ב-{fmtDate(m.archived_at)}. המייל נשמר לצפייה.
            </div>
          )}
          <dl className="kv mail-meta">
            <dt>סוג</dt><dd><TypeBadge template={m.template} /></dd>
            <dt>נשלח אל</dt>
            <dd>
              {m.account_id && m.account_name != null
                ? <Link to={`/admin/customers/${m.account_id}`} onClick={onClose}>{m.account_name || m.to_email}</Link>
                : internal ? 'אלייך' : name}
              {' '}<span dir="ltr" className="sub-note">{m.to_email}</span>
            </dd>
            <dt>מתי</dt><dd>{fmtDateTime(m.at)}</dd>
            <dt>סטטוס</dt>
            <dd>
              <StatusBadge status={m.status} error={m.error} />
              {m.status === 'logged' && <span className="sub-note"> – {STATUS.logged.tip}</span>}
              {m.error && <div className="sub-note mail-error"><span dir="ltr">{m.error}</span></div>}
              {m.status === 'failed' && !m.can_resend && !m.resent_id && !m.archived_at && m.masked && (
                <div className="sub-note">אי אפשר לשלוח שוב: הסיסמה שבמייל לא נשמרת ביומן. אפשר לקבוע ללקוח סיסמה חדשה מכרטיס הלקוח.</div>
              )}
              {m.resent_id && (
                <div className="sub-note">
                  <ResentNote m={m} /> · <button type="button" className="link-btn" onClick={() => setCur(m.resent_id)}>לניסיון הבא</button>
                </div>
              )}
              {m.resend_of && (
                <div className="sub-note">↻ שליחה חוזרת של מייל שנכשל · <button type="button" className="link-btn" onClick={() => setCur(m.resend_of)}>למייל שנכשל</button></div>
              )}
            </dd>
            {m.ticket_id && (
              <>
                <dt>פנייה</dt>
                <dd>
                  {m.ticket_exists
                    ? <Link to={`/admin/tickets/${m.ticket_id}`} onClick={onClose}>#{m.ticket_id} {m.ticket_subject}</Link>
                    : <>#{m.ticket_id} {m.ticket_subject} <span className="sub-note">(הפנייה נמחקה)</span></>}
                </dd>
              </>
            )}
            <dt>נשלח על ידי</dt>
            <dd>
              {m.actor_id ? (m.actor_name || m.actor_email || 'מנהלת') : 'אוטומטית'}
              {!m.actor_id && AUTO_WHY[m.template] && <span className="sub-note"> – {AUTO_WHY[m.template]}</span>}
            </dd>
            {m.provider_id && <><dt>מזהה ב-Brevo</dt><dd><span dir="ltr" className="sub-note">{m.provider_id}</span></dd></>}
          </dl>
          {m.masked && <p className="hint">🔒 הקישור לאיפוס או הסיסמה שבמייל הוסתרו ביומן (••••••). הלקוח קיבל אותם כרגיל.</p>}
          <div className="seg small mail-mode" role="group" aria-label="תצוגת המייל">
            <button type="button" className={mode === 'html' ? 'on' : ''} aria-pressed={mode === 'html'} onClick={() => setMode('html')}>המייל</button>
            <button type="button" className={mode === 'text' ? 'on' : ''} aria-pressed={mode === 'text'} onClick={() => setMode('text')}>טקסט בלבד</button>
          </div>
          {mode === 'html'
            ? <iframe title="המייל כפי שנשלח" className="me-frame mail-frame" srcDoc={m.body_html} sandbox="" />
            : <pre className="mail-text">{m.body_text}</pre>}
        </>
      )}
    </Modal>
  );
}
