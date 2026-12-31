import { useEffect, useMemo, useRef } from 'react';
import Avatar from '../components/Avatar.jsx';
import FitText from '../components/FitText.jsx';
import { bandOf, hash01, heatColor } from './heat.js';
import { CountUp, useNow, usePhase } from './hooks.js';
import { OptionCard, OwnLogo, QuestionText } from './parts.jsx';
import { sound } from './sound.js';
import { confetti } from './confetti.js';
import { Face, FullName, nameInside, SquadLogo } from './SquadBadge.jsx';
import { bestGrid, fmtPts, laneLayout, squadName, squadMark } from './squads.js';
import '../styles/squads.css';

// ===== מסכי "משחק קבוצות" (state.squad – הסצנה הנוכחית, state.squads – הקבוצות והניקוד) =====
// view: roster (לובי / הצגת הקבוצות) · answer (מענה) · reveal (חשיפה – מסלולי הקבוצות) · table (טבלת הקבוצות)
//       pick (בחירת שחקני הגמר) · end (סוף הפרק) · podium (סוף הערב)
// הבום עצמו (מספר / מילה / מוקשים) – המסכים הרגילים, עם סימן הקבוצה על כל אייקון.

const KIND = {
  choice: { icon: '🔘', label: 'אמריקאית' },
  poll: { icon: '📊', label: 'סקר' },
  estimate: { icon: '📊', label: 'סקר · הערכה' },
  number: { icon: '🔢', label: 'מספר' },
  word: { icon: '🔤', label: 'מילה' },
};
const RIBBON_VIEWS = ['answer', 'reveal', 'pick'];

const NONE = [];
const LATE = [4200];
export default function SquadStage({ state, serverNow, vp }) {
  const sq = state.squad;
  // חשיפה במשחק חי: הנקודות של השאלה מצטרפות לסכום רק ברגע שהן נחשפות
  const lateKey = sq.view === 'reveal' && sq.late ? `late:${sq.no}` : null;
  const shown = usePhase(lateKey || 'none', lateKey ? LATE : NONE) >= 1;
  const list = useMemo(() => {
    const all = state.squads?.list || [];
    if (!lateKey || shown) return all;
    const got = new Map(sq.teams.map((t) => [t.key, t.points]));
    return all.map((s) => ({ ...s, total: s.total - (got.get(s.key) || 0) }));
  }, [state.squads, lateKey, shown, sq.teams]);
  const members = useMemo(() => {
    const m = new Map(list.map((s) => [s.key, []]));
    state.players.forEach((p) => { if (p.squad && m.has(p.squad.key)) m.get(p.squad.key).push(p); });
    return m;
  }, [state.players, list]);
  let view = null;
  if (sq.view === 'roster') view = <RosterView state={state} sq={sq} list={list} members={members} vp={vp} />;
  else if (sq.view === 'answer') view = <AnswerView key={`a:${sq.no}:${sq.kind}`} state={state} sq={sq} list={list} />;
  else if (sq.view === 'reveal') view = <RevealView key={`r:${sq.no}`} state={state} sq={sq} list={list} members={members} />;
  else if (sq.view === 'table' || sq.view === 'end') view = <TableView key={`t:${sq.view}:${sq.no}`} state={state} sq={sq} list={list} />;
  else if (sq.view === 'pick') view = <PickView key="pick" state={state} sq={sq} list={list} members={members} serverNow={serverNow} />;
  else if (sq.view === 'podium') view = <PodiumView key="podium" state={state} sq={sq} list={list} members={members} />;
  return (
    <div className={`sq-stage sq-v-${sq.view}`}>
      <SquadTop state={state} sq={sq} list={list} serverNow={serverNow} />
      {RIBBON_VIEWS.includes(sq.view) && <SquadRibbon list={list} />}
      {view}
    </div>
  );
}

// ---------- הרצועה העליונה ----------
function SquadTop({ state, sq, list, serverNow }) {
  const ch = state.chapter;
  const k = KIND[sq.kind];
  const total = state.players.length;
  const answered = sq.view === 'answer' ? Object.values(sq.answered || {}).reduce((a, b) => a + b, 0) : null;
  const title = {
    roster: !sq.joining ? 'הקבוצות של הערב' : !state.yemotPhone ? 'מי כבר איתנו?'
      : <span className="sq-dial">☎ <bdi dir="ltr">{state.yemotPhone}</bdi>{state.game.join_code && <> · קוד <bdi dir="ltr">{state.game.join_code}</bdi></>}</span>,
    reveal: 'מי הכי מדויקת?', table: 'טבלת הקבוצות', end: 'סוף הפרק', pick: 'עולים לגמר', podium: 'סוף הערב',
  }[sq.view];
  return (
    <header className="sx-top sq-top">
      <div className="sx-top-r">
        <div className="sx-qnum">
          {ch && <small>פרק {ch.number}</small>}
          {sq.no ? <><b>{sq.no}</b><span>/ {sq.of}</span></> : <b className="sx-qnum-boom">👥</b>}
        </div>
        <div className="sx-chips">
          <span className="sx-chip sq-chip">משחק קבוצות · {list.length} קבוצות</span>
          {k && <span className="sx-chip">{k.icon} {k.label}</span>}
        </div>
        <OwnLogo className="is-top" />
      </div>
      <div className="sx-top-c">
        {answered != null
          ? (
            <div className="sx-count sq-count">
              <div className="sx-count-line"><span>{sq.kind === 'poll' ? 'הצביעו' : 'ענו'}</span><b key={answered} className="sx-bump">{answered}</b><span>מתוך {total}</span></div>
              <div className="sx-count-bar"><i style={{ width: `${total ? (answered / total) * 100 : 0}%` }} /></div>
            </div>
          )
          : <div className="sq-title">{title}</div>}
        {sq.joining && <div className="sq-title-sub">שם מואר = מחובר</div>}
      </div>
      <div className="sx-top-l">
        {sq.view === 'answer' && sq.end_at && <AnswerRing sq={sq} serverNow={serverNow} />}
        {sq.view !== 'answer' && <div className="sq-top-note">{sq.joining
          ? <><b>{state.players.filter((p) => p.online !== false).length}</b> מחוברים{sq.waiting?.length > 0 && ` מתוך ${state.players.length + sq.waiting.length}`}</>
          : `${state.players.length} שחקנים`}</div>}
      </div>
    </header>
  );
}

function AnswerRing({ sq, serverNow }) {
  const tick = useNow(200);
  const now = serverNow ? serverNow() : tick;
  const total = Math.max(1, sq.end_at - sq.start_at);
  const leftMs = Math.max(0, sq.end_at - now);
  const sec = Math.ceil(leftMs / 1000);
  return (
    <div className={`sx-ring ${sec <= 3 ? 'is-urgent' : ''} ${sec === 0 ? 'is-zero' : ''}`}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="sx-ring-bg" cx="50" cy="50" r="44" />
        <circle className="sq-ring-fg" cx="50" cy="50" r="44" pathLength="1" style={{ strokeDashoffset: 1 - leftMs / total }} />
      </svg>
      <b key={sec}>{sec}</b>
    </div>
  );
}

// ---------- סרגל המיקומים: הקבוצות לפי הניקוד, תמיד למעלה ----------
const RIBBON_MAX = 12;   // יותר מזה – המובילות. כולן מופיעות בטבלה
function SquadRibbon({ list }) {
  const n = Math.min(list.length, RIBBON_MAX);
  const order = [...list].sort((a, b) => b.total - a.total || a.i - b.i);
  const rank = new Map(order.map((s, i) => [s.key, i]));
  const gap = 0.6;
  const w = Math.min(19, (116.8 - gap * (n - 1)) / n);
  const names = w >= 16;
  const off = (116.8 - (n * w + (n - 1) * gap)) / 2;   // באמצע
  return (
    <div className={`sq-ribbon ${w < 11 ? 'is-tight' : ''}`} style={{ '--w': `${w}rem` }}>
      {list.filter((s) => rank.get(s.key) < n).map((s) => {
        const r = rank.get(s.key);
        return (
          <div key={s.key} className={`sq-rb ${r === 0 && s.total > 0 ? 'is-lead' : ''}`} style={{ right: `${off + r * (w + gap)}rem`, '--sq': s.color }}>
            {w >= 11 && <span className="sq-rb-rank">{r + 1}</span>}
            <SquadLogo squad={s} />
            {names && <b className="sq-rb-name">{s.name}</b>}
            <span className="sq-rb-pts"><CountUp to={s.total} /></span>
          </div>
        );
      })}
    </div>
  );
}

// שמות מלאים בגודל שנקרא מסוף האולם. כשאין מקום לכולם – מתחלפים בדפים
const BIG_NAME = 3.4;
const NAME = 2.4;
const SMALL_NAME = 2.1;
function namesGrid(n, w, h) {
  const at = (size) => ({ size, cols: Math.max(1, Math.floor(w / (size * 6.4))), rows: Math.max(1, Math.floor(h / (size * 1.28))) });
  for (let s = BIG_NAME; s >= NAME; s -= 0.2) { const g = at(s); if (g.cols * g.rows >= n) return g; }
  const g = at(NAME);
  return n > g.cols * g.rows * 6 ? at(SMALL_NAME) : g;
}
function Names({ people, w, h, ms = 4500 }) {
  const n = people.length;
  const g = namesGrid(n, w, h);
  const size = g.cols * g.rows;
  const pages = Math.ceil(n / size) || 1;
  const now = useNow(500, pages > 1);
  const start = useRef(Date.now());
  const page = Math.floor((now - start.current) / ms) % pages;
  const from = Math.max(0, page) * size;
  return (
    <div key={from} className="sq-names" style={{ '--n': g.cols, '--fs': `${g.size}rem` }}>
      {people.slice(from, from + size).map((p) => <span key={p.id} title={p.name}>{p.name}</span>)}
    </div>
  );
}

// ---------- לובי / הצגת הקבוצות ----------
// כל השמות של כל הקבוצות יחד: כמה כרטיסים בשורה וכמה טורי שמות בכרטיס, כך שהאותיות הכי גדולות שאפשר
const LINE = 1.3;        // גובה שורה, ביחס לגודל האות
const NAME_W = 6.3;      // רוחב של שם ביחס לגודל האות. שם ארוך מוקטן קצת, ומעבר לזה נחתך
const NAME_LEN = 12;
function rosterLayout(n, per, vp) {
  const AREA = { w: Math.max(80, vp.w / vp.rem - 2), h: Math.max(36, vp.h / vp.rem - 16.4) };   // בין הרצועה העליונה לכפתורים שלמטה
  let best = null;
  for (let cols = 1; cols <= Math.min(n, 10); cols++) {
    const cw = AREA.w / cols;
    const ch = AREA.h / Math.ceil(n / cols);
    const head = Math.min(4.6, Math.max(2.4, ch * 0.2));
    for (let k = 1; k <= 8; k++) {
      const rows = Math.ceil(per / k);
      const size = Math.min(2.8, (ch - head - 1.5) / rows / LINE, (cw - 1.4) / k / NAME_W);
      if (!best || size > best.size) best = { size, cols, cw, ch, head, k, rows, line: Math.min(size * 1.7, (ch - head - 1.5) / rows) };
    }
  }
  return best;
}
const byName = (a, b) => a.name.localeCompare(b.name, 'he', { numeric: true });

// כניסת השחקנים: מי שמחובר – השם שלו מואר בצבע הקבוצה, ומי שעוד לא התקשר (או התנתק) – עמום
function RosterView({ state, sq, list, members, vp }) {
  const people = useMemo(() => {
    const m = new Map(list.map((s) => [s.key, (members.get(s.key) || []).map((p) => ({ id: p.id, name: p.name, on: !sq.joining || p.online !== false }))]));
    (sq.waiting || []).forEach((p) => m.get(p.squad)?.push({ ...p, on: false }));
    m.forEach((l) => l.sort(byName));   // לפי א״ב: כל אחד מוצא את עצמו, והשם לא זז כשאחרים נכנסים
    return m;
  }, [list, members, sq.waiting, sq.joining]);
  const g = rosterLayout(list.length, Math.max(1, ...[...people.values()].map((l) => l.length)), vp);
  const joined = state.players.length;
  const last = useRef(joined);
  useEffect(() => {
    if (joined > last.current) sound.play('bubble');
    last.current = joined;
  }, [joined]);
  return (
    <div className={`sq-roster ${sq.joining ? 'is-joining' : ''}`} style={{ '--cols': g.cols, '--cw': `${g.cw}rem`, '--ch': `${g.ch}rem`, '--head': `${g.head}rem`, '--fs': `${g.size}rem`, '--k': g.k, '--rows': g.rows, '--line': `${g.line}rem` }}>
      <div className="sq-roster-grid">
        {list.map((s, i) => {
          const all = people.get(s.key);
          const on = all.filter((p) => p.on).length;
          return (
            <section key={s.key} className="sq-card" style={{ '--sq': s.color, '--d': `${i * 70}ms` }}>
              <header>
                <SquadLogo squad={s} />
                <b className="sq-card-n">{s.name}</b>
                <span className="sq-card-c"><b key={on} className="sx-bump">{on}</b>{on < all.length && g.cw >= 26 && <small>/{all.length}</small>}</span>
              </header>
              <div className="sq-people">
                {all.map((p) => (
                  <span key={p.id} className={p.on ? 'is-on' : ''} title={p.name}>
                    <i style={{ fontSize: `${Math.max(0.8, Math.min(1, NAME_LEN / [...p.name].length))}em` }}>{p.name}</i>
                  </span>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

// ---------- מענה: השאלה למעלה, ולמטה – כמה ענו בכל קבוצה ----------
function AnswerView({ state, sq, list }) {
  const q = sq.q || {};
  const n = list.length;
  const g = bestGrid(n, 116.8, n <= 3 ? 8.6 : n <= 6 ? 15 : 13, 3.4);
  const total = Object.values(sq.answered || {}).reduce((a, b) => a + b, 0);
  const last = useRef(total);
  useEffect(() => {
    if (total > last.current) sound.play('pop');
    last.current = total;
  }, [total]);
  return (
    <div className={`sq-answer is-${sq.kind}`} style={{ '--gh': `${g.rows * g.h}rem` }}>
      <div className="sq-q">
        {sq.kind === 'estimate'
          ? <QuestionText q={{ id: `e${sq.no}` }} text={`כמה אחוזים בחרו ב״${q.options?.[(q.ask || 1) - 1]?.text}״?`} />
          : <QuestionText q={{ id: `q${sq.no}`, text: q.text }} />}
        {(sq.kind === 'choice' || sq.kind === 'poll') && (
          <div className="sq-opts">
            {(q.options || []).map((o, i) => <OptionCard key={i} o={{ n: i + 1, text: o.text }} i={i} inert />)}
          </div>
        )}
        {sq.kind === 'estimate' && <div className="sq-hint"><b>__%</b> מקישים מספר 0–100 וסולמית <span dir="ltr">#</span></div>}
        {sq.kind === 'number' && <div className="sq-hint">מקישים מספר וסולמית <span dir="ltr">#</span>{q.unit ? <> · התשובה ב<b>{q.unit}</b></> : null}</div>}
        {sq.kind === 'word' && (
          <div className="sq-wordq">
            <div className="sq-wsq" dir="rtl">{Array.from({ length: q.length || 0 }, (_, i) => <span key={i}>?</span>)}</div>
            <div className="sq-pad">
              {(q.tiles || []).map((t, k) => <div key={k} className="sq-ptile"><small>{k + 1}</small><b>{t}</b></div>)}
            </div>
            <div className="sq-hint is-side">מקישים את מספרי האותיות לפי הסדר · {q.length} ספרות</div>
          </div>
        )}
        <div className="sq-rule">כל אחד עונה פעם אחת · <b>הניקוד של הקבוצה = הממוצע של כל החברים בה</b> (מי שלא עונה – 0)</div>
      </div>
      <Progress g={g} list={list.map((s) => ({ ...s, answered: sq.answered?.[s.key] || 0, present: sq.members?.[s.key] || 0 }))} />
    </div>
  );
}

// כמה ענו בכל קבוצה, מתוך מי שמחובר עכשיו. list: [{ ...קבוצה, answered, present }]
function Progress({ list, g }) {
  return (
    <div className="sq-prog" style={{ '--gh': `${g.rows * g.h}rem`, '--cols': g.cols, '--tw': `${g.w}rem`, '--th': `${g.h}rem` }}>
      {list.map((s) => {
        const f = s.present ? Math.min(1, s.answered / s.present) : 0;
        return (
          <div key={s.key} className={`sq-pt ${f >= 1 ? 'is-full' : ''}`} style={{ '--sq': s.color, '--f': f }}>
            <span className="sq-pt-logo">
              <svg viewBox="0 0 100 100" aria-hidden>
                <circle className="sq-pt-bg" cx="50" cy="50" r="45" />
                <circle className="sq-pt-fg" cx="50" cy="50" r="45" pathLength="1" style={{ strokeDashoffset: 1 - f }} />
              </svg>
              <SquadLogo squad={s} />
            </span>
            <span className="sq-pt-t">
              <b>{s.name}</b>
              <span><b key={s.answered} className="sx-bump">{s.answered}</b>/{s.present} {f >= 1 ? '✓' : ''}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
// במסך השאלה הרגיל: במקום המגש של העונים
export function SquadProgress({ list, height }) {
  const n = list.length;
  const w = Math.min(19, 112 / n);
  return <Progress list={list} g={n <= 8 ? { cols: n, rows: 1, w, h: w / 3 } : bestGrid(n, 112, height, 3.4)} />;   // עד 8 – שורה אחת
}

// ---------- חשיפה: "מסלולי הקבוצות" ----------
// שורה לכל קבוצה: סרגל קרבה מ-0 (קפוא, ימין) עד 100% (אש, שמאל). כל חבר – נקודה / אייקון לפי הקרבה שלו,
// סמן הלוגו – על הממוצע, ובקצה – הנקודות שהקבוצה קיבלה. בסוף השורות מתמיינות לפי הנקודות.
const LANES_MAX = 12;
const REVEAL = [500, 2300, 3900, 5700];
function RevealView({ state, sq, list, members }) {
  const phase = usePhase(`rev:${sq.no}`, REVEAL);
  const n = list.length;
  const per = Math.max(1, sq.per || 1);
  const areaH = 34;
  const L = laneLayout(n, per, areaH);
  const teams = new Map(sq.teams.map((t) => [t.key, t]));
  const sorted = [...list].sort((a, b) => (teams.get(b.key)?.points ?? 0) - (teams.get(a.key)?.points ?? 0) || a.i - b.i);
  const rank = new Map(sorted.map((s, i) => [s.key, i]));
  const top = sorted[0]?.key;
  useEffect(() => {
    if (phase === 0) sound.play('reveal');
    if (phase === 1) sound.play('swoosh');
    if (phase === 2) sound.play('whoosh');
    if (phase === 3) sound.play('points');
    if (phase === 4) { sound.play('crown'); }
  }, [phase]);
  const idW = L.names ? 18.5 : 7.6;
  return (
    <div className="sq-reveal" style={{ '--lane': `${L.lane}rem`, '--gap': `${L.gap}rem`, '--msz': `${L.size}rem`, '--idw': `${idW}rem` }}>
      <RevealHead sq={sq} phase={phase} />
      {n > LANES_MAX ? <RevealTiles list={list} teams={teams} rank={rank} phase={phase} areaH={areaH + 3} /> : <><div className="sq-scale">
        <span className="is-cold"><i>❄ קפוא · </i>0%</span>
        <span className="is-fire">100%<i> · אש 🔥</i></span>
        <span className="sq-scale-pts">נקודות</span>
      </div>
      <div className="sq-lanes" style={{ height: `${areaH}rem` }}>
        {list.map((s, i) => {
          const t = teams.get(s.key);
          if (!t) return null;
          const r = phase >= 4 ? rank.get(s.key) : i;
          const ms = members.get(s.key) || [];
          const accOf = new Map(t.members.map((m) => [m.id, m.acc]));
          const missing = t.members.filter((m) => m.acc == null).length;
          const isTop = phase >= 4 && s.key === top;
          return (
            <div key={s.key} className={`sq-lane ${isTop ? 'is-top' : ''} is-${L.member}`} style={{ top: `${r * (L.lane + L.gap)}rem`, '--sq': s.color }}>
              <div className="sq-lane-id">
                <SquadLogo squad={s} />
                {L.names && (
                  <span className="sq-lane-name">
                    <b>{s.name}</b>
                    {sq.kind === 'choice' && t.split && <SplitBar neutral={!!state.game?.settings?.backdrop} split={t.split} heats={sq.q.options.map((o) => o.percent)} />}
                    {sq.kind !== 'choice' && <small>{t.answered}/{ms.length} ענו</small>}
                  </span>
                )}
                {isTop && <span className="sq-lane-crown">🏆</span>}
              </div>
              <div className="sq-track">
                <i className="sq-track-bg" />
                {missing > 0 && phase >= 1 && <span className="sq-miss" title="לא ענו">✕ {missing}</span>}
                {ms.map((p, j) => {
                  const acc = accOf.get(p.id);
                  if (acc == null) return null;
                  const y = 0.24 + hash01(p.id) * 0.52;
                  const jx = (hash01(`x${p.id}`) - 0.5) * L.size * (L.member === 'avatar' ? 1.3 : 2);
                  return (
                    <span
                      key={p.id}
                      className="sq-m"
                      style={{ right: at(phase >= 1 ? acc : 0, 'var(--msz)'), top: `${y * 100}%`, '--jx': `${jx.toFixed(2)}rem`, '--c': heatColor(acc * 100), transitionDelay: `${Math.min(900, j * (900 / Math.max(1, ms.length)))}ms`, opacity: phase >= 1 ? undefined : 0 }}
                    >
                      {L.member === 'avatar' && <Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={44} />}
                    </span>
                  );
                })}
                <span className={`sq-avg ${t.avg > 0.55 ? 'is-hi' : ''}`} style={{ right: at(phase >= 2 ? t.avg : 0, 'var(--lg)'), opacity: phase >= 2 ? 1 : 0 }}>
                  <i />
                  <SquadLogo squad={s} />
                  <b>{Math.round(t.avg * 100)}%</b>
                </span>
              </div>
              <div className="sq-lane-pts">
                <b className={phase >= 3 ? 'is-on' : ''}>{phase >= 3 ? <>+<CountUp to={t.points} dur={1100} /></> : '·'}</b>
                {L.lane >= 4.2 && t.sub && <small>{t.sub}</small>}
              </div>
            </div>
          );
        })}
      </div></>}
    </div>
  );
}

// הרבה קבוצות: במקום מסלול לכל קבוצה – אריח עם הדיוק הממוצע והנקודות. בסוף האריחים מסתדרים מהגבוהה לנמוכה
function RevealTiles({ list, teams, rank, phase, areaH }) {
  const g = { ...bestGrid(list.length, 116.8, areaH, 3, 5) };
  g.w = 116.8 / g.cols;   // על כל הרוחב, כדי שהשמות ייכנסו
  return (
    <div className="sq-tiles" style={{ '--tw': `${g.w}rem`, '--th': `${g.h}rem`, width: `${g.cols * g.w}rem`, height: `${g.rows * g.h}rem` }}>
      {list.map((s, i) => {
        const t = teams.get(s.key);
        if (!t) return null;
        const at = phase >= 4 ? rank.get(s.key) : i;
        return (
          <div key={s.key} className={`sq-tile ${phase >= 4 && at === 0 ? 'is-top' : ''}`} style={{ '--sq': s.color, right: `${(at % g.cols) * g.w}rem`, top: `${Math.floor(at / g.cols) * g.h}rem` }}>
            <SquadLogo squad={s} />
            <span className="sq-tile-t"><b>{s.name}</b><span className="sq-tile-bar"><i style={{ width: phase >= 1 ? `${t.avg * 100}%` : 0 }} /></span></span>
            <strong>{phase >= 3 ? <>+<CountUp to={t.points} dur={1100} /></> : phase >= 2 ? `${Math.round(t.avg * 100)}%` : ''}</strong>
          </div>
        );
      })}
    </div>
  );
}

// מיקום על המסלול: 0 בקצה הימני (קפוא), 1 בקצה השמאלי (אש) – בלי לחרוג מהמסלול (size – גודל הסמן)
const at = (v, size) => `calc(${size} / 2 + ${(Math.max(0, Math.min(1, v)) * 100).toFixed(2)}% - ${Math.max(0, Math.min(1, v)).toFixed(3)} * ${size})`;

// איך הקבוצה התחלקה בין התשובות (אמריקאית)
function SplitBar({ split, heats, neutral }) {
  const sum = split.reduce((a, b) => a + b, 0) || 1;
  return (
    <span className="sq-split">
      {split.map((c, i) => (c ? <i key={i} style={{ flexGrow: c / sum, background: neutral ? (heats[i] >= 100 ? '#E9B949' : '#66747A') : heatColor(heats[i] ?? 0) }} title={`${i + 1}: ${c}`} /> : null))}
    </span>
  );
}

const MEDIA_NAME = { audio: 'קטע קול', video: 'סרטון' };
function RevealHead({ sq, phase }) {
  const q = sq.q || {};
  if (sq.kind === 'choice') {
    return (
      <div className="sq-rhead is-choice">
        <QuestionText q={{ id: `rq${sq.no}`, text: q.text }} small />
        {q.options?.some((o) => o.media?.kind === 'image') ? (
          <div className="sq-imgs">
            {q.options.map((o, i) => (
              <div key={i} className={o.percent >= 100 ? 'is-ok' : ''}>{o.media?.kind === 'image' ? <img src={o.media.url} alt="" /> : <span>{o.text}</span>}<b>{i + 1}</b><em>{o.percent}%</em></div>
            ))}
          </div>
        ) : (
          <div className="sq-opts is-mini">
            {(q.options || []).map((o, i) => <OptionCard key={i} o={{ n: i + 1, text: o.text || MEDIA_NAME[o.media?.kind] || '', percent: o.percent }} i={i} revealed />)}
          </div>
        )}
      </div>
    );
  }
  if (sq.kind === 'poll' || sq.kind === 'estimate') {
    const ask = (q.ask || 1) - 1;
    return (
      <div className="sq-rhead is-poll">
        <QuestionText q={{ id: `rq${sq.no}`, text: `כמה אחוזים בחרו ב״${q.options?.[ask]?.text}״?` }} small />
        <div className="sq-pollbars">
          {(q.options || []).map((o, i) => (
            <div key={i} className={`sq-pb ${i === ask ? 'is-ask' : ''}`}>
              <span className="sq-pb-t">{o.text}</span>
              <span className="sq-pb-bar"><i style={{ width: `${phase >= 0 ? q.percents?.[i] ?? 0 : 0}%` }} /></span>
              <b>{q.percents?.[i] ?? 0}%</b>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (sq.kind === 'number') {
    return (
      <div className="sq-rhead is-number">
        <QuestionText q={{ id: `rq${sq.no}`, text: q.text }} small />
        <div className="sq-truth"><small>התשובה</small><b dir="ltr">{fmtPts(q.answer)}</b>{q.unit && <span>{q.unit}</span>}</div>
      </div>
    );
  }
  return (
    <div className="sq-rhead is-word">
      <QuestionText q={{ id: `rq${sq.no}`, text: q.text }} small />
      <div className="sq-wsq is-on" dir="rtl">{[...(q.word || '')].map((ch, i) => <span key={i} style={{ '--i': i }}>{ch}</span>)}</div>
    </div>
  );
}

// ---------- טבלת הקבוצות ("מרוץ עמודות") ----------
const TABLE = [700, 2000, 3400];
function TableView({ state, sq, list }) {
  const phase = usePhase(`tb:${sq.view}:${sq.no}`, TABLE);
  const rows = new Map(sq.rows.map((r) => [r.key, r]));
  const n = list.length;
  const before = [...list].sort((a, b) => (rows.get(b.key)?.before ?? 0) - (rows.get(a.key)?.before ?? 0) || a.i - b.i);
  const after = [...list].sort((a, b) => (rows.get(b.key)?.after ?? 0) - (rows.get(a.key)?.after ?? 0) || a.i - b.i);
  const rb = new Map(before.map((s, i) => [s.key, i]));
  const ra = new Map(after.map((s, i) => [s.key, i]));
  const max = Math.max(1, ...sq.rows.map((r) => r.after));
  const hero = sq.hero;
  const areaH = hero ? 32 : n > 8 ? 41 : 44;
  // מעל 12 קבוצות – בשני טורים או בשלושה, כדי שהשורות יישארו קריאות
  const cols = n > 20 ? 3 : n > 12 ? 2 : 1;
  const inCol = Math.ceil(n / cols);
  const rh = Math.min(7.4, areaH / inCol);
  useEffect(() => {
    if (phase === 0) sound.play(hero ? 'chapter' : 'swoosh');
    if (phase === 1) sound.play('points');
    if (phase === 2) sound.play('whoosh');
    if (phase === 3 && after[0]) sound.play('crown');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  useEffect(() => {
    if (!hero) return undefined;
    const t = setTimeout(() => confetti({ x: 0.5, y: 0.25, count: 160 }), 300);
    return () => clearTimeout(t);
  }, [hero]);
  const heroP = hero ? state.players.find((p) => p.id === hero.id) : null;
  return (
    <div className={`sq-table ${hero ? 'has-hero' : ''}`} style={{ '--rh': `${rh}rem` }}>
      <div className="sq-table-h">
        {sq.title && <b>{sq.title}</b>}
        {sq.sub && <span>{sq.sub}</span>}
      </div>
      {hero && heroP && (
        <div className="sq-hero" style={{ '--sq': heroP.squad?.color }}>
          <span className="sq-hero-av"><Face p={heroP} inside={false} size={120} /></span>
          <div className="sq-hero-t">
            <small>{hero.label}</small>
            <b>{heroP.name}</b>
            <span>‎+{fmtPts(hero.bonus)} ל{squadName(heroP.squad)} {squadMark(heroP.squad)}</span>
          </div>
        </div>
      )}
      <div className={`sq-bars ${cols > 1 ? `is-cols is-c${cols}` : ''}`} style={{ height: `${inCol * rh}rem`, '--n': cols }}>
        {list.map((s) => {
          const r = rows.get(s.key) || { before: 0, after: 0 };
          const idx = phase >= 2 ? ra.get(s.key) : rb.get(s.key);
          const val = phase >= 1 ? r.after : r.before;
          const d = r.after - r.before;
          const lead = phase >= 3 && ra.get(s.key) === 0;
          return (
            <div key={s.key} className={`sq-bar ${lead ? 'is-lead' : ''}`} style={{ top: `${(idx % inCol) * rh}rem`, '--col': Math.floor(idx / inCol), '--sq': s.color }}>
              <span className="sq-bar-rank">{idx + 1}</span>
              <SquadLogo squad={s} />
              <b className="sq-bar-name">{s.name}</b>
              <span className="sq-bar-track"><i style={{ width: `${(val / max) * 100}%` }} /></span>
              <span className="sq-bar-val"><CountUp to={val} dur={1100} /></span>
              {d > 0 && phase >= 1 && <span className="sq-bar-d">+{fmtPts(d)}</span>}
              {lead && <span className="sq-bar-crown">👑</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- בחירת שחקני הגמר ----------
// best – המצטיין/ים מכל קבוצה · draw – הגרלה בתוך כל קבוצה · list – נבחרו על ידי המנחה
const PICK_SUB = {
  best: (x, part) => (part ? `מ-${part} הקבוצות המובילות עולה מי שצבר הכי הרבה נקודות בפרק` : x === 1 ? 'מכל קבוצה עולה מי שצבר הכי הרבה נקודות בפרק' : `מכל קבוצה עולים ${x} שצברו הכי הרבה נקודות בפרק`),
  draw: (x) => (x === 1 ? 'מכל קבוצה מגרילים שחקן אחד' : `מכל קבוצה מגרילים ${x} שחקנים`),
  list: () => 'המנחה בחר/ה מי עולה לגמר',
};
const PICK_ROW_AT = 6400;
function PickView({ state, sq, list, members, serverNow }) {
  const tick = useNow(90);
  const now = serverNow ? serverNow() : tick;
  const el = now - sq.start_at;
  const row = el >= PICK_ROW_AT;
  const pmap = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players]);
  const all = list.length;
  list = list.filter((s) => sq.teams.some((t) => t.key === s.key));   // רק הקבוצות שיש להן נציג
  const n = list.length;
  const g = bestGrid(n, 116.8, 41.5, sq.x > 2 ? 1.9 : 1.45);
  const settle = (i) => 2200 + i * (2600 / Math.max(1, n));   // מתי הקבוצה ה-i "נעצרת"
  const settled = list.filter((_, i) => el >= settle(i)).length;
  const lastSettled = useRef(0);
  const roll = Math.floor(el / 110);
  const lastRoll = useRef(roll);
  useEffect(() => { sound.play('drum'); }, []);
  useEffect(() => {
    if (sq.mode === 'draw' && !row && roll !== lastRoll.current && settled < n) sound.play('tick');
    lastRoll.current = roll;
  }, [roll, row, settled, n, sq.mode]);
  useEffect(() => {
    if (settled > lastSettled.current) sound.play('land');
    if (settled === n && lastSettled.current < n) setTimeout(() => sound.play('chime'), 200);
    lastSettled.current = settled;
  }, [settled, n]);
  useEffect(() => { if (row) sound.play('boomIntro'); }, [row]);
  const finalists = sq.finalists.map((id) => pmap.get(id)).filter(Boolean);
  const fav = finalists.length <= 4 ? 16 : finalists.length <= 8 ? 14 : finalists.length <= 12 ? 12 : 8;
  return (
    <div className={`sq-pick ${row ? 'is-row' : ''}`}>
      <div className="sq-pick-sub">{PICK_SUB[sq.mode](sq.x, n < all ? n : 0)}</div>
      {!row && (
        <div className={`sq-pick-grid ${n > 9 ? 'is-many' : ''}`} style={{ '--cols': g.cols, '--cw': `${g.w}rem`, '--ch': `${g.h}rem` }}>
          {list.map((s, i) => {
            const t = sq.teams.find((x) => x.key === s.key);
            const ms = members.get(s.key) || [];
            const done = el >= settle(i);
            return (
              <section key={s.key} className={`sq-pcard ${done ? 'is-done' : ''} ${n <= 9 && t.picked.length === 1 ? 'is-solo' : ''}`} style={{ '--sq': s.color }}>
                <header><SquadLogo squad={s} /><b>{s.name}</b></header>
                <div className="sq-pslots" style={{ '--x': t.picked.length }}>
                  {t.picked.map((pid, j) => {
                    let p = pmap.get(pid);
                    if (!done && sq.mode === 'draw' && ms.length) p = ms[(roll * 7 + j * 3 + i * 5) % ms.length];
                    return (
                      <div key={j} className={`sq-pslot ${done ? 'is-in' : ''}`}>
                        <span className="sq-pslot-av"><Face p={{ ...p, squad: s }} mini /></span>
                        {(n > 9 || t.picked.length > 1 || !nameInside({ ...p, squad: s })) && <FitText className="sq-pslot-n" min={0.75}>{p?.name || ''}</FitText>}
                        {sq.mode === 'best' && t.scores && <small>{fmtPts(t.scores[j])} נק׳ בפרק</small>}
                        {sq.mode === 'list' && done && <small>✓ נבחר/ה</small>}
                        {done && <span className="sq-pslot-star">{sq.mode === 'draw' ? '🎲' : sq.mode === 'best' ? '⭐' : '✓'}</span>}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {row && (
        <div className="sq-frow" style={{ '--fav': `${fav}rem` }}>
          <div className="sq-frow-h">💥 {finalists.length} שחקנים עולים לגמר</div>
          <div className="sq-frow-list">
            {finalists.map((p, i) => (
              <div key={p.id} className="sq-fin" style={{ '--d': `${i * 90}ms`, '--sq': p.squad?.color }}>
                <span className="sq-fin-av"><Face p={p} size={120} /></span>
                {!nameInside(p) && <FullName className="sq-fin-n" name={p.name} />}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- סוף הערב: בימת הקבוצות ----------
function PodiumView({ state, sq, list, members }) {
  const phase = usePhase('podium', [600, 1600, 2600, 3800]);
  const order = [...list].sort((a, b) => b.total - a.total || a.i - b.i);
  const [first, second, third] = order;
  const rest = order.slice(3, 15);
  useEffect(() => {
    if (phase === 1 && third) sound.play('pop');
    if (phase === 2) sound.play('points');
    if (phase === 3) { sound.play('fanfare'); confetti({ x: 0.5, y: 0.35, count: 220, spread: 120 }); setTimeout(() => confetti({ rain: true, count: 180 }), 700); }
  }, [phase, third]);
  const team = first ? members.get(first.key) || [] : [];
  const many = rest.length > 5;              // הרבה קבוצות – בימה נמוכה יותר ומקום לשתי שורות למטה
  const block = (s, place, h, ph) => (s ? (
    <div className={`sq-pod is-p${place} ${phase >= ph ? 'is-in' : ''}`} style={{ '--sq': s.color, '--h': `${h}rem` }}>
      <SquadLogo squad={s} className="is-huge" />
      <b className="sq-pod-name">{s.name}</b>
      <span className="sq-pod-pts">{fmtPts(s.total)}</span>
      <div className="sq-pod-block"><span>{place}</span></div>
    </div>
  ) : null);
  return (
    <div className={`sq-podium ${many ? 'is-many' : ''}`}>
      <div className="sq-podium-stage">
        {block(second, 2, many ? 8 : 10.5, 2)}
        {block(first, 1, many ? 11 : 14.5, 3)}
        {block(third, 3, many ? 5.5 : 7.5, 1)}
      </div>
      {phase >= 3 && first && (
        <div className="sq-podium-team" style={{ '--sq': first.color }}>
          <span>🏆 {sq.title || `${squadName(first)} ניצחה בערב!`}</span>
          <div className="sq-podium-mem">
            <Names people={team} w={104} h={3.6} ms={3200} />
          </div>
        </div>
      )}
      {rest.length > 0 && (
        <div className="sq-podium-rest">
          {rest.map((s, i) => (
            <span key={s.key} style={{ '--sq': s.color }}><em>{i + 4}</em><SquadLogo squad={s} /><b>{s.name}</b><small>{fmtPts(s.total)}</small></span>
          ))}
        </div>
      )}
    </div>
  );
}

export { KIND as SQUAD_KIND, bandOf as squadBandOf };
