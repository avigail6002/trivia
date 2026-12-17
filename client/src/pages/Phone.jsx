import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

// סימולטור טלפון: שולח לשרת את אותן בקשות שימות המשיח שולחת, ומציג מה הטלפון היה משמיע.
// כך אפשר לבדוק משחק שלם בלי טלפון ובלי חיבור לימות.

// פענוח תשובת השרת לפקודות
function parseResponse(text) {
  const out = { say: [], read: null, hangup: false, raw: text };
  for (const part of text.split('&').filter(Boolean)) {
    const eq = part.indexOf('=');
    const cmd = part.slice(0, eq);
    const rest = part.slice(eq + 1);
    if (cmd === 'id_list_message') out.say.push(...rest.split('.').map(stripType));
    else if (cmd === 'go_to_folder' && rest === 'hangup') out.hangup = true;
    else if (cmd === 'read') {
      const sep = rest.lastIndexOf('=');
      const ops = rest.slice(sep + 1).split(',');
      out.read = {
        messages: rest.slice(0, sep).split('.').map(stripType),
        name: ops[0], max: Number(ops[2]) || 20, min: Number(ops[3]) || 1, sec: Number(ops[4]) || 7,
        digits: ops[9] ? ops[9].split('.') : null, empty: ops[12],
      };
    }
  }
  return out;
}
const stripType = (m) => m.replace(/^[a-z]-/, '');
// הודעות שגיאה / כפילות מהשרת (ניחוש כפול, הקשה לא תקינה, אורך שגוי) – מודגשות ביומן
const WARN = /כבר|אינה תקינה|לא תקין|לא נקלט|נסה שוב|נסו שוב|בדיוק|שגוי|הסתיים/;

// שאלת מילה (docs/SPEC-modes.md §4): הלוח מהמסך (?g=<מספר המשחק>, למי שמחובר כבעל המשחק) –
// question.board / boom.board, ובסבב קבוצתי ישן team.tiles. מוחזר { tiles, length, latin } או null
function boardOf(s) {
  const b = s?.question?.board || s?.boom?.board
    || (Array.isArray(s?.boom?.tiles) ? { tiles: s.boom.tiles, length: s.boom.length } : null)
    || (Array.isArray(s?.team?.tiles) ? { tiles: s.team.tiles, length: s.team.length } : null);
  return b && Array.isArray(b.tiles) && b.length ? b : null;
}
const FINALS = { 'מ': 'ם', 'נ': 'ן', 'צ': 'ץ', 'פ': 'ף', 'כ': 'ך' };

export default function Phone() {
  const [params] = useSearchParams();
  const [phone, setPhone] = useState(() => '05' + String(Math.floor(10000000 + Math.random() * 89999999)));
  const [callId, setCallId] = useState(null);
  const [log, setLog] = useState([]);
  const [read, setRead] = useState(null);
  const [typed, setTyped] = useState('');
  const [left, setLeft] = useState(0);
  const [token, setToken] = useState('');
  const values = useRef({});
  const timer = useRef();
  const logEnd = useRef();
  const code = params.get('code');
  const gameId = params.get('g');
  const [board, setBoard] = useState(null);

  useEffect(() => logEnd.current?.scrollIntoView({ block: 'nearest' }), [log]);
  useEffect(() => () => clearInterval(timer.current), []);
  // בכל בקשת הקשה – הלוח של השאלה הנוכחית (אם זו שאלת מילה)
  useEffect(() => {
    if (!read || !gameId) { setBoard(null); return undefined; }
    let off = false;
    fetch(`/api/screen/${encodeURIComponent(gameId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => { if (!off) setBoard(boardOf(s)); })
      .catch(() => { if (!off) setBoard(null); });
    return () => { off = true; };
  }, [read, gameId]);

  const send = async (id, extra = {}) => {
    const q = new URLSearchParams({
      ApiCallId: id, ApiPhone: phone, ApiDID: '0770000000', ApiExtension: 'trivia', ...extra,
    });
    for (const [k, v] of Object.entries(values.current)) q.append(k, v);
    if (token) q.set('token', token);
    const res = await fetch('/yemot?' + q);
    return res.text();
  };

  const handle = (text) => {
    const r = parseResponse(text);
    const lines = [...r.say, ...(r.read ? r.read.messages : [])].filter(Boolean);
    setLog((l) => [...l, ...lines.map((t) => ({ who: WARN.test(t) ? 'warn' : 'sys', t })), { who: 'raw', t: text }]);
    clearInterval(timer.current);
    if (r.hangup || !r.read) {
      setRead(null);
      setCallId(null);
      setLog((l) => [...l, { who: 'end', t: 'השיחה הסתיימה' }]);
      return;
    }
    setRead(r.read);
    setTyped('');
    let s = r.read.sec;
    setLeft(s);
    timer.current = setInterval(() => {
      s -= 1;
      setLeft(s);
      if (s <= 0) {
        // כמו בימות: אם הוקשו מספיק ספרות לפני שנגמר הזמן – הן נשלחות; אחרת ערך ריק
        const t = typedRef.current;
        submit(r.read, t && t.length >= (r.read.min || 1) ? t : '', true);
      }
    }, 1000);
  };

  const call = async () => {
    const id = 'sim-' + Date.now();
    values.current = {};
    setCallId(id);
    setLog([{ who: 'end', t: `מתקשר מ־${phone}` }]);
    handle(await send(id));
  };

  const submit = async (r, digits, timeout = false) => {
    clearInterval(timer.current);
    const value = digits === '' ? r.empty || 'None' : digits;
    values.current[r.name] = value;
    if (!timeout || digits !== '') setLog((l) => [...l, { who: 'me', t: `הקשתי ${digits}` }]);
    setRead(null);
    handle(await send(callIdRef.current));
  };

  const callIdRef = useRef(null);
  callIdRef.current = callId;
  const typedRef = useRef('');
  typedRef.current = typed;

  // הקשה רב-ספרתית: מצטברת עד המקסימום (שליחה אוטומטית) או עד סולמית, כמו בימות
  const press = (d) => {
    if (!read) return;
    if (read.digits && !read.digits.includes(d)) return;
    const next = typed + d;
    if (next.length >= read.max) submit(read, next);
    else setTyped(next);
  };
  const canSend = Boolean(read && typed && typed.length >= (read.min || 1));
  const pressHash = () => { if (canSend) submit(read, typed); };
  const pressStar = () => { if (read) setTyped(''); };
  const multi = Boolean(read && read.max > 1);
  // שאלת מילה: הלוח (9 אותיות) ידוע וההקשה היא בדיוק N ספרות – כל ספרה = אות
  const tiles = board?.tiles?.length === 9 ? board.tiles : null;
  const wordMode = Boolean(tiles && read && !read.digits && read.min === read.max && read.max === (board.length || read.max) && read.max > 1);
  const wordPreview = wordMode ? Array.from({ length: read.max }, (_, i) => {
    const d = typed[i];
    if (!d) return '';
    const t = d >= '1' && d <= '9' ? tiles[Number(d) - 1] : null;
    if (!t) return '?';
    return i === read.max - 1 && !board.latin ? FINALS[t] || t : t;
  }) : null;

  const hangup = async () => {
    clearInterval(timer.current);
    if (callId) await send(callId, { hangup: 'yes' });
    setRead(null);
    setCallId(null);
    setLog((l) => [...l, { who: 'end', t: 'ניתקתי' }]);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea')) return;
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === '#' || e.key === 'Enter') { e.preventDefault(); pressHash(); }
      else if (e.key === '*' || e.key === 'Escape') pressStar();
      else if (e.key === 'Backspace' && read) setTyped((t) => t.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="phone-page">
      <div className="phone">
        <div className="phone-head">
          <b>סימולטור טלפון</b>
          {code && <span>קוד המשחק: {code}</span>}
        </div>
        <div className="phone-screen">
          {log.map((m, i) => m.who === 'raw'
            ? <div key={i} className="ph-raw" dir="ltr">{m.t}</div>
            : <div key={i} className={`ph-${m.who}`}>{m.t}</div>)}
          <div ref={logEnd} />
        </div>
        {read && (
          <div className="ph-prompt">
            <div className="ph-prompt-text">🔊 {read.messages.filter(Boolean).join(' · ') || 'ממתין להקשה'}</div>
            <div className="ph-prompt-meta">
              <span className={`ph-left ${left <= 3 ? 'urgent' : ''}`}>{left}״</span>
              <span>
                {read.digits ? `מותר: ${read.digits.join(' ')}`
                  : wordMode ? `הקישו בדיוק ${read.max} ספרות (1–9) – לפי סדר האותיות`
                  : read.min === read.max ? `${read.max} ספרות` : `${read.min}–${read.max} ספרות, ואז #`}
              </span>
            </div>
            {wordPreview && (
              <div className="ph-word" dir={board.latin ? 'ltr' : 'rtl'}>
                {wordPreview.map((ch, i) => <span key={i} className={ch === '?' ? 'is-bad' : ch ? 'is-on' : ''}>{ch || '·'}</span>)}
              </div>
            )}
            <div className="ph-typed" dir="ltr">
              {typed || <span className="ph-ph">{multi ? '_'.repeat(Math.min(read.max, 9)) : '_'}</span>}
            </div>
          </div>
        )}
        <div className="keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((d) => {
            const allowed = d === '#' ? canSend : d === '*' ? Boolean(read && typed) : !read?.digits || read.digits.includes(d);
            const onClick = d === '#' ? pressHash : d === '*' ? pressStar : () => press(d);
            return (
              <button
                key={d} disabled={!read || !allowed}
                className={`${read?.digits?.includes(d) ? 'hot' : ''} ${d === '#' && canSend && multi ? 'send' : ''}`}
                title={d === '#' ? 'סיום ההקשה' : d === '*' ? 'מחיקה' : undefined}
                onClick={onClick}
              >{d}{wordMode && d >= '1' && d <= '9' && <span className="ph-key-l">{tiles[Number(d) - 1]}</span>}</button>
            );
          })}
        </div>
        <p className="ph-help">אפשר להקליד במקלדת: ספרות, <kbd>#</kbd>/<kbd>Enter</kbd> לסיום, <kbd>*</kbd> למחיקה.</p>
        <div className="phone-actions">
          {callId
            ? <button className="btn btn-danger" onClick={hangup}>ניתוק</button>
            : <button className="btn btn-gold" onClick={call}>חיוג</button>}
        </div>
        <details className="phone-settings">
          <summary>הגדרות</summary>
          <label>מספר המתקשר<input type="text" dir="ltr" value={phone} disabled={Boolean(callId)} onChange={(e) => setPhone(e.target.value)} /></label>
          <label>token (אם הוגדר YEMOT_TOKEN)<input type="text" dir="ltr" value={token} onChange={(e) => setToken(e.target.value)} /></label>
        </details>
      </div>
    </div>
  );
}
