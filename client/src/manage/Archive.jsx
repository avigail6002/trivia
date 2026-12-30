import SearchField from '../components/SearchField.jsx';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api.js';
import SelectStrip from '../components/SelectStrip.jsx';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Modal from '../components/Modal.jsx';
import { LoadMore, usePaged } from '../components/Paged.jsx';
import { PAY_METHOD, PRODUCT_KIND, PURCHASE_STATUS, SIGNUP_METHOD, fmtDate, fmtDateTime, shekel } from '../components/format.js';
import { TicketThread } from '../components/TicketThread.jsx';
import { QTYPES } from '../admin/heat.js';
import { MailTable } from './MailLog.jsx';
import MultiSelect, { ALL, multiParam, optionsOf } from '../components/MultiSelect.jsx';

// ארכיון (מנהלת): כל מה שנמחק באתר נשמר כאן – לקוחות, משחקים, שאלות, פניות, שחקנים, קופונים, חבילות, רשימות רעיונות,
// המיילים של לקוחות שנמחקו והתשלומים שלהם. אפשר לצפות, לשחזר (חוזר בדיוק כמו שהיה, עם אותם מזהים),
// או לבחור כמה (או את כל התוצאות) ולמחוק לצמיתות. לקוח שנמחק – כל מה שלו נמחק איתו ונכנס לכאן, ושחזור שלו מחזיר הכול.
// ?tab=… – הלשונית, ?account=… – רק מה שנמחק עם לקוח מסוים (המזהה המקורי)

const TABS = {
  account: { label: 'לקוחות', one: 'לקוח', empty: 'עוד לא נמחק אף לקוח' },
  game: { label: 'משחקים', one: 'משחק', empty: 'עוד לא נמחק אף משחק' },
  game_run: { label: 'ריצות משחק', one: 'ריצת משחק', empty: 'עוד לא נמחקה אף ריצה שמורה (התוצאות של כל ריצה נשמרות במשחק באיפוס)' },
  question: { label: 'שאלות', one: 'שאלה', empty: 'עוד לא נמחקה אף שאלה' },
  ticket: { label: 'פניות', one: 'פנייה', empty: 'אין פניות בארכיון (פניות עוברות לכאן עם הלקוח שלהן)' },
  player: { label: 'שחקנים', one: 'שחקן', empty: 'עוד לא נמחק אף שחקן' },
  coupon: { label: 'קופונים', one: 'קופון', empty: 'עוד לא נמחק אף קופון' },
  product: { label: 'חבילות', one: 'חבילה', empty: 'עוד לא נמחקה אף חבילה' },
  idea_pack: { label: 'רשימות רעיונות', one: 'רשימת רעיונות', empty: 'עוד לא נמחקה אף רשימה' },
  idea_question: { label: 'פריטים ברשימות', one: 'פריט ברשימה', empty: 'עוד לא נמחק אף פריט' },
  mail: { label: 'מיילים', one: 'מייל', empty: 'אין מיילים בארכיון (המיילים של לקוח עוברים לכאן כשהוא נמחק)' },
  payment: { label: 'תשלומים', one: 'תשלום', empty: 'אין תשלומים של לקוחות שנמחקו' },
};
const REASON = { admin: 'נמחק על ידך', customer: 'הלקוח מחק', account: 'נמחק עם הלקוח' };
const GAME_STATUS = { draft: 'טיוטה', live: 'פעיל', ended: 'הסתיים' };
// המונים שמוצגים בשורה, לפי הסדר: [יחיד, רבים]
const COUNT_TEXT = {
  games: ['משחק אחד', 'משחקים'], questions: ['שאלה אחת', 'שאלות'], tickets: ['פנייה אחת', 'פניות'], mails: ['מייל אחד', 'מיילים'],
  purchases: ['תשלום אחד', 'תשלומים'], players: ['משתתף אחד', 'משתתפים'], answers: ['תשובה אחת', 'תשובות'], messages: ['הודעה אחת', 'הודעות'],
  files: ['קובץ אחד', 'קבצים'], uses: ['שימוש אחד', 'שימושים'], runs: ['ריצה שמורה', 'ריצות שמורות'],
};
const EMPTY = { q: '', reason: ALL, from: '', to: '' };
const stop = (e) => e.stopPropagation();
const countsText = (c = {}) => Object.entries(COUNT_TEXT).filter(([k]) => c[k]).map(([k, [one, many]]) => (c[k] === 1 ? one : `${c[k]} ${many}`)).join(' · ');

export default function Archive() {
  const toast = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const tab = TABS[params.get('tab')] ? params.get('tab') : 'account';
  const account = params.get('account') || '';
  const [f, setF] = useState(EMPTY);
  const [sel, setSel] = useState(() => new Set());
  const [open, setOpen] = useState(null);   // רשומה פתוחה בחלון הצפייה
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);   // תוצאות שחזור עם פריטים שלא חזרו

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const filtered = JSON.stringify(f) !== JSON.stringify(EMPTY);
  const filter = { q: f.q.trim(), reason: multiParam(f.reason), from: f.from, to: f.to, ...(account ? { account } : {}) };
  const url = tab === 'mail'
    ? `/api/admin/mails?${new URLSearchParams({ archived: '1', q: filter.q, from: f.from, to: f.to, ...(account ? { account } : {}) })}`
    : `/api/admin/archive?${new URLSearchParams({ tab, ...filter })}`;
  const paged = usePaged(url, { delay: 250, onError: (m) => toast(m, 'error') });
  const data = paged.data;
  const [summary, setSummary] = useState(null);
  useEffect(() => { if (data?.summary && tab !== 'mail') setSummary(data.summary); }, [data, tab]);
  useEffect(() => { api('/api/admin/archive?tab=account&limit=1').then((r) => setSummary(r.summary)).catch(() => {}); }, []);
  // החלפת לשונית / סינון – הבחירה מתאפסת
  useEffect(() => { setSel(new Set()); }, [url]);

  const reload = () => {
    paged.reload();
    api('/api/admin/archive?tab=account&limit=1').then((r) => setSummary(r.summary)).catch(() => {});
  };
  const switchTab = (t) => setParams({ tab: t, ...(account ? { account } : {}) });
  const items = data?.items || [];
  const total = data?.total ?? 0;
  const toggle = (id) => setSel((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allShown = items.length > 0 && items.every((x) => sel.has(x.id));
  const toggleShown = () => setSel((cur) => {
    const n = new Set(cur);
    for (const x of items) if (allShown) n.delete(x.id); else n.add(x.id);
    return n;
  });
  const selectAll = async () => {
    try {
      const qs = tab === 'mail' ? { tab, q: filter.q, from: f.from, to: f.to, ...(account ? { account } : {}) } : { tab, ...filter };
      const r = await api(`/api/admin/archive/ids?${new URLSearchParams(qs)}`);
      setSel(new Set(r.ids));
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const restore = async (ids) => {
    setBusy(true);
    try {
      const r = await api('/api/admin/archive/restore', { method: 'POST', body: { ids } });
      const kept = r.restored.flatMap((x) => x.kept || []);
      const skipped = r.restored.filter((x) => Object.keys(x.skipped || {}).length);
      const one = r.restored.length === 1 ? r.restored[0] : null;
      toast(!r.restored.length ? 'לא שוחזר כלום'
        : one ? `שוחזר בהצלחה: ${one.title}${one.kind === 'account' ? ' – עם כל מה ששייך לו' : ''}`
          : `שוחזרו בהצלחה ${r.restored.length} פריטים – בדיוק כמו שהיו`, r.restored.length ? 'ok' : 'error');
      if (r.failed.length || kept.length || skipped.length) setReport({ failed: r.failed, kept, skipped });
      setSel(new Set());
      setOpen(null);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
      reload();
    }
  };

  // מחיקה לצמיתות. בלקוחות – אפשר גם בלי מה שנמחק איתם (הם נשארים בלשוניות שלהם)
  const purge = async (ids) => {
    const n = ids.length;
    const what = n === 1 ? TABS[tab].one : `${n} ${TABS[tab].label}`;
    const choice = await confirm({
      title: `למחוק לצמיתות ${n === 1 ? `את ה${TABS[tab].one}` : what}?`,
      text: 'המחיקה לצמיתות סופית: אי אפשר לשחזר אחריה.',
      body: tab === 'account' ? (
        <p className="hint">
          &quot;עם כל מה שלהם&quot; – גם המשחקים, השאלות, הפניות והמיילים שנמחקו עם {n === 1 ? 'הלקוח' : 'הלקוחות'}.
          {' '}&quot;רק {n === 1 ? 'הלקוח' : 'הלקוחות'}&quot; – כל אלה נשארים בארכיון, בלשוניות שלהם. התשלומים לא נמחקים כאן (לשונית &quot;תשלומים&quot;).
        </p>
      ) : tab === 'payment' ? <p className="hint">התשלומים יוסרו גם מהמכירות ומסיכומי ההכנסות.</p> : null,
      ok: tab === 'account' ? 'מחיקה לצמיתות – עם כל מה שלהם' : 'מחיקה לצמיתות',
      extra: tab === 'account' ? { label: n === 1 ? 'רק הלקוח' : 'רק הלקוחות', value: 'only' } : undefined,
      tone: 'danger',
    });
    if (!choice) return;
    setBusy(true);
    try {
      const r = await api('/api/admin/archive/purge', { method: 'POST', body: { tab, ids, related: choice === true, confirm: 'PURGE' } });
      const done = tab === 'mail' ? r.mails : tab === 'payment' ? r.payments : r.entries;
      toast(`נמחקו לצמיתות: ${done}${r.mails && tab !== 'mail' ? ` (וגם ${r.mails} מיילים)` : ''}`);
      setSel(new Set());
      setOpen(null);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
      reload();
    }
  };

  const ids = [...sel];
  const canRestore = !['mail', 'payment'].includes(tab);
  const count = (t) => (summary && summary[t] ? ` (${summary[t]})` : '');

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ארכיון</h1>
          <p className="subtitle">כל מה שנמחק נשמר כאן – אפשר לצפות, לשחזר, או לבחור ולמחוק לצמיתות</p>
        </div>
      </div>

      <div className="seg archive-tabs" role="tablist" aria-label="מה בארכיון">
        {Object.entries(TABS).map(([k, t]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => switchTab(k)}>
            {t.label}{count(k)}
          </button>
        ))}
      </div>

      {account && (
        <div className="alert alert-info mail-scope">
          <span>מוצג רק מה שנמחק עם <b>{data?.items?.[0]?.owner_name || data?.items?.[0]?.archived_name || `לקוח #${account}`}</b></span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setParams({ tab })}>✕ כל הארכיון</button>
        </div>
      )}
      {tab === 'payment' && (
        <div className="alert alert-info">
          💰 התשלומים של לקוחות שנמחקו נשארים במכירות ובסיכומי ההכנסות כל עוד לא מחקת אותם כאן לצמיתות.
        </div>
      )}

      <div className="card toolbar ticket-filters">
        <SearchField placeholder="חיפוש: שם, מייל, טקסט, קוד או מספר" aria-label="חיפוש בארכיון" value={f.q} onChange={(q) => setF((x) => ({ ...x, q }))} found={data?.total} />
        {!['mail', 'payment'].includes(tab) && (
          <MultiSelect options={optionsOf(REASON)} value={f.reason} onChange={(reason) => setF((x) => ({ ...x, reason }))} all="כל המחיקות" many="סוגי מחיקה" />
        )}
        {tab !== 'payment' && (
          <>
            <label className="field-inline"><span>מתאריך</span><input type="date" value={f.from} onChange={set('from')} aria-label="מתאריך" /></label>
            <label className="field-inline"><span>עד</span><input type="date" value={f.to} onChange={set('to')} aria-label="עד תאריך" /></label>
          </>
        )}
        {filtered && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setF(EMPTY)}>ניקוי הסינון</button>}
      </div>

      <div className="card table-card">
        <SelectStrip count={sel.size} label={sel.size === 1 ? 'פריט אחד מסומן' : `${sel.size} מסומנים`} idle={!data ? 'טוען…' : total === 1 ? 'פריט אחד' : `${total} פריטים`} onClear={() => setSel(new Set())}>
          {sel.size < total && <button type="button" className="btn btn-ghost btn-sm" onClick={selectAll}>בחירת כל {total} התוצאות</button>}
          {canRestore && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => restore(ids)}>♻ שחזור</button>}
          <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => purge(ids)}>🗑 מחיקה לצמיתות</button>
        </SelectStrip>
      <div className="table-wrap">
        {!data ? <p className="subtitle">טוען…</p>
          : !items.length ? <div className="empty">{filtered || account ? 'אין תוצאות שמתאימות לסינון' : TABS[tab].empty}</div>
            : tab === 'mail' ? <MailTable rows={items} selected={sel} onToggle={toggle} onToggleAll={toggleShown} onChanged={reload} />
              : tab === 'payment' ? <PaymentTable rows={items} sel={sel} toggle={toggle} allShown={allShown} toggleShown={toggleShown} onOpen={setOpen} />
                : <EntryTable tab={tab} rows={items} sel={sel} toggle={toggle} allShown={allShown} toggleShown={toggleShown} onOpen={setOpen} />}
        {data && items.length > 0 && <LoadMore {...paged} count={items.length} total={total} />}
      </div>
      </div>

      <EntryViewer id={open} onClose={() => setOpen(null)} busy={busy} onRestore={(id) => restore([id])}
        onPurge={(id) => purge([id])} onOpen={setOpen} />
      <RestoreReport report={report} onClose={() => setReport(null)} />
    </>
  );
}

function SelHead({ allShown, toggleShown }) {
  return <th className="sel"><input type="checkbox" checked={allShown} onChange={toggleShown} aria-label="סימון כל השורות המוצגות" /></th>;
}
function SelCell({ id, sel, toggle }) {
  return (
    <td className="sel" onClick={stop}>
      <input type="checkbox" checked={sel.has(id)} onChange={() => toggle(id)} aria-label="סימון" />
    </td>
  );
}

// ---------- הרשומות בארכיון ----------
function EntryTable({ tab, rows, sel, toggle, allShown, toggleShown, onOpen }) {
  const owned = !['coupon', 'product', 'idea_pack', 'idea_question', 'account'].includes(tab);
  return (
    <table className="table archive-table">
      <thead>
        <tr>
          <SelHead allShown={allShown} toggleShown={toggleShown} />
          <th>נמחק</th><th>{TABS[tab].one}</th>{owned && <th>לקוח</th>}<th>מה נשמר</th><th>איך נמחק</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((x) => (
          <tr key={x.id} className={`is-link ${sel.has(x.id) ? 'is-selected' : ''}`} onClick={() => onOpen(x.id)}>
            <SelCell id={x.id} sel={sel} toggle={toggle} />
            <td className="nowrap">{fmtDateTime(x.archived_at)}</td>
            <td>
              <button type="button" className="link-btn archive-title" onClick={(e) => { stop(e); onOpen(x.id); }}>{x.title || '(בלי שם)'}</button>
              {x.info && <div className="sub-note" dir="auto">{x.info}</div>}
            </td>
            {owned && <td><Owner x={x} /></td>}
            <td className="sub-note">{countsText(x.counts) || '—'}{x.counts?.status && <div>{GAME_STATUS[x.counts.status] || x.counts.status}</div>}</td>
            <td>
              <span className={`badge archive-reason is-${x.reason}`}>{REASON[x.reason] || x.reason}</span>
              {x.actor_email && x.reason !== 'account' && <div className="sub-note" dir="ltr">{x.actor_email}</div>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Owner({ x }) {
  if (!x.account_id && !x.owner_email) return '—';
  return (
    <>
      {x.owner_exists
        ? <Link to={`/admin/customers/${x.account_id}`} onClick={stop}>{x.owner_name || x.owner_email}</Link>
        : <b>{x.owner_name || x.owner_email}</b>}
      {!x.owner_exists && x.account_id && <> <span className="badge mail-gone">נמחק</span></>}
      {x.owner_name && <div className="sub-note" dir="ltr">{x.owner_email}</div>}
    </>
  );
}

// ---------- תשלומים של לקוחות שנמחקו ----------
function PaymentTable({ rows, sel, toggle, allShown, toggleShown, onOpen }) {
  return (
    <table className="table archive-table">
      <thead>
        <tr>
          <SelHead allShown={allShown} toggleShown={toggleShown} />
          <th>מתי</th><th>הלקוח שנמחק</th><th>חבילה</th><th>סכום</th><th>סטטוס</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p.id} className={sel.has(p.id) ? 'is-selected' : ''}>
            <SelCell id={p.id} sel={sel} toggle={toggle} />
            <td className="nowrap">{fmtDateTime(p.at)}<div className="sub-note">#{p.id}</div></td>
            <td>
              {p.archive_id
                ? <button type="button" className="link-btn" onClick={() => onOpen(p.archive_id)}>{p.owner_name || p.owner_email}</button>
                : <span className="sub-note">לקוח #{p.account_id}</span>}
              {p.owner_name && <div className="sub-note" dir="ltr">{p.owner_email}</div>}
            </td>
            <td>{p.product_name}{p.coupon_code && <div className="sub-note">קופון <span dir="ltr">{p.coupon_code}</span></div>}</td>
            <td className="nowrap">{shekel(p.paid_agorot)}{p.pay_method && <div className="sub-note">{PAY_METHOD[p.pay_method] || p.pay_method}</div>}</td>
            <td>{PURCHASE_STATUS[p.status] || p.status}{p.has_receipt && <div className="sub-note">📎 אסמכתא</div>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------- צפייה ברשומה אחת ----------
function EntryViewer({ id, onClose, busy, onRestore, onPurge, onOpen }) {
  const [e, setE] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!id) return;
    setE(null);
    setError('');
    api(`/api/admin/archive/${id}`).then(setE).catch((err) => setError(err.message));
  }, [id]);
  const t = e ? TABS[e.kind] : null;
  return (
    <Modal open={Boolean(id)} onClose={onClose} wide className="archive-viewer"
      title={e ? `${t.one} בארכיון: ${e.title || '(בלי שם)'}` : 'ארכיון'}
      footer={e && (
        <>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onRestore(e.id)}>♻ שחזור</button>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => onPurge(e.id)}>🗑 מחיקה לצמיתות</button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>סגירה</button>
        </>
      )}>
      {error ? <div className="alert alert-error" role="alert">{error}</div> : !e ? <p className="subtitle">טוען…</p> : (
        <>
          <dl className="kv archive-meta">
            <dt>נמחק</dt><dd>{fmtDateTime(e.archived_at)} · {REASON[e.reason] || e.reason}{e.actor_email && e.reason !== 'account' ? <> (<span dir="ltr">{e.actor_email}</span>)</> : ''}</dd>
            {e.batch && <><dt>נמחק עם</dt><dd><button type="button" className="link-btn" onClick={() => onOpen(e.batch.id)}>{e.batch.title}</button> <span className="sub-note" dir="ltr">{e.batch.info}</span></dd></>}
            {e.kind !== 'account' && (e.owner_name || e.owner_email) && <><dt>לקוח</dt><dd><Owner x={e} /></dd></>}
          </dl>
          {e.reason === 'account' && <p className="hint">שחזור של {t.one} לבד אפשרי רק אחרי שהלקוח חוזר – ושחזור הלקוח מחזיר גם אותו.</p>}
          <EntryBody e={e} onOpen={onOpen} />
        </>
      )}
    </Modal>
  );
}

const rowsOf = (e, table) => e.data?.rows?.[table] || [];
const mainRow = (e) => rowsOf(e, { account: 'accounts', game: 'games', question: 'questions', ticket: 'tickets', player: 'players',
  coupon: 'coupons', product: 'products', idea_pack: 'idea_packs', idea_question: 'idea_questions', game_run: 'game_runs' }[e.kind])[0] || {};
const parseJson = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const RUN_HOW = { reset: 'איפוס לטיוטה', restart: 'התחלה מחדש (עם אותם שחקנים)' };

function EntryBody({ e, onOpen }) {
  const r = mainRow(e);
  if (e.kind === 'account') return <AccountBody e={e} r={r} onOpen={onOpen} />;
  if (e.kind === 'ticket') return <TicketBody e={e} r={r} />;
  if (e.kind === 'game') {
    return (
      <dl className="kv">
        <dt>שם</dt><dd>{r.name}</dd>
        <dt>קוד</dt><dd><span dir="ltr">{r.join_code}</span></dd>
        <dt>מצב</dt><dd>{GAME_STATUS[r.status] || r.status}</dd>
        <dt>נוצר</dt><dd>{fmtDateTime(r.created_at)}</dd>
        <dt>שאלות</dt><dd>{rowsOf(e, 'game_questions').length}</dd>
        <dt>משתתפים</dt><dd>{rowsOf(e, 'game_players').length} (ועוד {rowsOf(e, 'game_invites').length} רשומים מראש)</dd>
        <dt>תשובות</dt><dd>{rowsOf(e, 'answers').length} · פרקים: {rowsOf(e, 'chapters').length}</dd>
        {rowsOf(e, 'game_runs').length > 0 && <><dt>ריצות קודמות</dt><dd>{rowsOf(e, 'game_runs').length} (התוצאות שנשמרו באיפוס – חוזרות עם המשחק)</dd></>}
      </dl>
    );
  }
  if (e.kind === 'game_run') return <RunBody r={r} />;
  if (e.kind === 'question' || e.kind === 'idea_question') return <QuestionBody e={e} r={r} />;
  if (e.kind === 'player') {
    return (
      <dl className="kv">
        <dt>שם</dt><dd>{r.avatar_text ? `${r.avatar_text} ` : ''}{r.name}</dd>
        <dt>טלפון</dt><dd><span dir="ltr">{r.phone}</span></dd>
        <dt>נוסף</dt><dd>{fmtDateTime(r.created_at)}</dd>
        <dt>השתתף</dt><dd>{rowsOf(e, 'game_players').length} משחקים · {rowsOf(e, 'answers').length} תשובות</dd>
      </dl>
    );
  }
  if (e.kind === 'coupon') {
    const benefit = r.kind === 'free' ? 'חינם' : r.kind === 'percent' ? `${r.value}% הנחה` : `${shekel(r.value)} הנחה`;
    return (
      <dl className="kv">
        <dt>קוד</dt><dd><span dir="ltr">{r.code}</span></dd>
        <dt>הטבה</dt><dd>{benefit}</dd>
        <dt>שימושים</dt><dd>{r.used_count}{r.max_uses ? ` מתוך ${r.max_uses}` : ''}</dd>
        <dt>תוקף</dt><dd>{r.valid_from || r.valid_until ? `${r.valid_from ? fmtDate(r.valid_from) : '…'} – ${r.valid_until ? fmtDate(r.valid_until) : '…'}` : 'ללא הגבלה'}</dd>
        {r.note && <><dt>הערה</dt><dd>{r.note}</dd></>}
        <dt>נוצר</dt><dd>{fmtDateTime(r.created_at)}</dd>
      </dl>
    );
  }
  if (e.kind === 'product') {
    return (
      <dl className="kv">
        <dt>שם</dt><dd>{r.name}</dd>
        <dt>סוג</dt><dd>{PRODUCT_KIND[r.kind] || r.kind}</dd>
        <dt>מחיר</dt><dd>{shekel(r.price_agorot)}</dd>
        <dt>משתתפים</dt><dd>{r.max_players}</dd>
        {r.description && <><dt>תיאור</dt><dd>{r.description}</dd></>}
      </dl>
    );
  }
  if (e.kind === 'idea_pack') {
    const qs = rowsOf(e, 'idea_questions');
    return (
      <>
        <dl className="kv">
          <dt>כותרת</dt><dd>{r.title}</dd>
          {r.description && <><dt>תיאור</dt><dd>{r.description}</dd></>}
          {r.category && <><dt>קטגוריה</dt><dd>{r.category}</dd></>}
        </dl>
        {qs.length > 0 && <ol className="archive-list">{qs.map((q) => <li key={q.id}>{q.text}</li>)}</ol>}
      </>
    );
  }
  return null;
}

// ריצה שמורה של משחק: פרטי הריצה וטבלת הערב כפי שהייתה ברגע האיפוס
function RunBody({ r }) {
  const rep = parseJson(r.report, {});
  const players = rep.players || [];
  return (
    <>
      <dl className="kv">
        <dt>משחק</dt><dd>{rep.game?.name || `#${r.game_id}`}</dd>
        <dt>ריצה</dt><dd>{r.run_no} · {RUN_HOW[r.how] || r.how}</dd>
        <dt>שוחק</dt><dd>{r.started_at ? fmtDateTime(r.started_at) : '—'}{r.ended_at ? ` – ${fmtDateTime(r.ended_at)}` : ''}</dd>
        <dt>נשמר</dt><dd>{fmtDateTime(r.saved_at)}</dd>
        <dt>מה נשמר</dt><dd>{r.players} שחקנים · {r.answers} תשובות · {r.chapters} פרקים</dd>
      </dl>
      {players.length > 0 && (
        <section className="archive-related">
          <h3>טבלת הערב</h3>
          <ol className="archive-list">{players.map((p) => <li key={p.id}>{p.name} – {Math.round(Number(p.evening_score) || 0).toLocaleString('he-IL')} נק׳{p.chapter_wins ? ` · 🏆${p.chapter_wins}` : ''}</li>)}</ol>
        </section>
      )}
    </>
  );
}

function AccountBody({ e, r, onOpen }) {
  const byKind = {};
  for (const x of e.related || []) (byKind[x.kind] ||= []).push(x);
  return (
    <>
      <dl className="kv">
        <dt>שם</dt><dd>{r.name || '—'}</dd>
        <dt>מייל</dt><dd><span dir="ltr">{r.email}</span></dd>
        {r.phone && <><dt>טלפון</dt><dd><span dir="ltr">{r.phone}</span></dd></>}
        <dt>נרשם</dt><dd>{fmtDateTime(r.created_at)} · {SIGNUP_METHOD[r.signup_method] || r.signup_method}</dd>
        <dt>כניסה אחרונה</dt><dd>{r.last_login ? fmtDateTime(r.last_login) : 'אף פעם'} · {r.login_count} כניסות</dd>
      </dl>
      {['game', 'question', 'ticket'].map((k) => byKind[k]?.length > 0 && (
        <section key={k} className="archive-related">
          <h3>{TABS[k].label} ({byKind[k].length})</h3>
          <ul className="archive-list">
            {byKind[k].slice(0, 30).map((x) => (
              <li key={x.id}>
                <button type="button" className="link-btn" onClick={() => onOpen(x.id)}>{x.title || '(בלי שם)'}</button>
                {countsText(x.counts) && <span className="sub-note"> · {countsText(x.counts)}</span>}
              </li>
            ))}
          </ul>
          {byKind[k].length > 30 && <Link to={`/admin/archive?tab=${k}&account=${e.ref_id}`} onClick={() => onOpen(null)}>לכל ה-{byKind[k].length}</Link>}
        </section>
      ))}
      <section className="archive-related">
        <h3>מיילים ({e.mails})</h3>
        {e.mails > 0
          ? <Link to={`/admin/mail-log?archive=1&customer=${encodeURIComponent(r.email)}`}>לכל המיילים של הלקוח בארכיון</Link>
          : <p className="hint">לא נשלחו ללקוח מיילים</p>}
      </section>
      <section className="archive-related">
        <h3>תשלומים ({e.payments?.length || 0})</h3>
        {e.payments?.length ? (
          <>
            <p className="hint">התשלומים נשארים במכירות ובהכנסות. שחזור הלקוח מקשר אותם אליו שוב.</p>
            <ul className="archive-list">
              {e.payments.map((p) => (
                <li key={p.id}>{fmtDate(p.at)} · {p.product_name} · <b>{shekel(p.paid_agorot)}</b> · {PURCHASE_STATUS[p.status] || p.status}</li>
              ))}
            </ul>
          </>
        ) : <p className="hint">אין תשלומים</p>}
      </section>
    </>
  );
}

function TicketBody({ e, r }) {
  const files = new Map();
  for (const fl of rowsOf(e, 'ticket_files')) {
    if (!files.has(fl.message_id)) files.set(fl.message_id, []);
    files.get(fl.message_id).push(fl);
  }
  const messages = rowsOf(e, 'ticket_messages').map((m) => ({ ...m, emailed: Boolean(m.emailed), files: files.get(m.id) || [] }));
  return (
    <>
      <dl className="kv">
        <dt>נושא</dt><dd>{r.subject}</dd>
        <dt>נפתחה</dt><dd>{fmtDateTime(r.created_at)}{r.closed_at ? ` · נסגרה ${fmtDateTime(r.closed_at)}` : ''}</dd>
      </dl>
      <TicketThread messages={messages} viewer="admin" customerName={e.owner_name} fileBase={`/api/admin/archive/${e.id}/files`} />
    </>
  );
}

function QuestionBody({ e, r }) {
  let options = [];
  try { options = JSON.parse(r.options || '[]'); } catch { options = []; }
  return (
    <>
      <dl className="kv">
        <dt>סוג</dt><dd>{QTYPES[r.type]?.label || r.type}</dd>
        {r.category && <><dt>קטגוריה</dt><dd>{r.category}</dd></>}
        {r.answer_value != null && <><dt>התשובה</dt><dd>{r.answer_value} {r.unit}</dd></>}
        {e.kind === 'question' && <><dt>בשימוש</dt><dd>{rowsOf(e, 'game_questions').length} משחקים · {rowsOf(e, 'answers').length} תשובות</dd></>}
      </dl>
      <p className="archive-text" dir="auto">{r.text}</p>
      {Array.isArray(options) && options.length > 0 && (
        <ul className="archive-list">
          {options.map((o, i) => (
            <li key={i}>{o.text || o.word || `${o.range_min ?? ''}–${o.range_max ?? ''}`}{o.percent != null ? <span className="sub-note"> · {o.percent}%</span> : ''}{o.ok === false ? ' 💣' : ''}</li>
          ))}
        </ul>
      )}
    </>
  );
}

// מה לא חזר בשחזור: פריטים שנשארו בארכיון, ושורות שהאב שלהן כבר לא קיים (שחקן / שאלה שנמחקו בינתיים)
const TABLE_TEXT = { answers: 'תשובות', game_questions: 'שאלות במשחק', game_players: 'משתתפים', game_invites: 'רשומים מראש', game_teams: 'שיבוצים לקבוצות',
  chapter_players: 'מצב שחקנים בפרקים', idea_questions: 'פריטים' };
function RestoreReport({ report, onClose }) {
  return (
    <Modal open={Boolean(report)} onClose={onClose} title="תוצאות השחזור" footer={<button type="button" className="btn btn-primary" onClick={onClose}>סגירה</button>}>
      {report && (
        <>
          {report.failed.length > 0 && (
            <>
              <h3>לא שוחזרו</h3>
              <ul className="archive-list">{report.failed.map((x) => <li key={x.id}><b>{x.title}</b> – {x.error}</li>)}</ul>
            </>
          )}
          {report.kept.length > 0 && (
            <>
              <h3>נשארו בארכיון</h3>
              <ul className="archive-list">{report.kept.map((x) => <li key={x.id}><b>{x.title}</b> – {x.error}</li>)}</ul>
            </>
          )}
          {report.skipped.length > 0 && (
            <>
              <h3>שוחזרו חלקית</h3>
              <p className="hint">חלק מהנתונים שייכים לשחקנים או לשאלות שכבר לא קיימים באתר, ולכן לא חזרו:</p>
              <ul className="archive-list">
                {report.skipped.map((x) => (
                  <li key={x.id}><b>{x.title}</b> – {Object.entries(x.skipped).map(([t, n]) => `${n} ${TABLE_TEXT[t] || t}`).join(', ')}</li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Modal>
  );
}
