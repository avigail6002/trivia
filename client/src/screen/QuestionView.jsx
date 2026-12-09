import { useMemo, useRef } from 'react';
import { useAutoFit } from './hooks.js';
import Field, { Mark } from './Field.jsx';
import { fmt, hash01, heatColor, isFire, spread, trayLayout, unit01 } from './heat.js';
import { GalleryStrip, OptionCard, QuestionText, TimedMedia, TopBar } from './parts.jsx';
import { PollAnswer, pollPrompt } from './PollView.jsx';

// מידות בעיצוב (rem)
const TOP = 9.4; // גובה הרצועה העליונה + שוליים
const PANEL_W = 38; // לוח התשובה בחשיפה (בצד ימין)
const GAL_W = 10.5; // רצועת היציע (בצד שמאל)
const TRAY_H = 12.5; // מגש העונים בתחתית
const TRAY_K = 0.62; // קנה מידה של אייקון במגש
const NAME_H = 4.8; // שם + תווית מתחת לאווטאר

// שלבי החשיפה (מספר ה-phase):
// 0 – התשובה נחשפת בלוח; האייקונים עדיין במגש
// 1 – במגש: מי שקלע 100% ("אש") מקבל V וחגיגה; לשאר – רק אחוז הדיוק, בלי V
// 2 – אחרי 2 שניות: מסתדרים לפי הניקוד המצטבר בפרק (בלי שלב ביניים לפי הדיוק בשאלה)
// 3 – קו הקרח עולה ומקפיא את המודחים
// 4 – המודחים נסדקים ונופלים (או עוברים ליציע)
// 5 – סיכום
export const REVEAL_SCHEDULE = [1100, 3100, 5900, 8100, 9700];

// מגש העונים: כמה שיותר גדול, אבל תמיד בתוך המסגרת. עם הרבה עונים – האייקונים מוקטנים ונכנסות עוד שורות.
// השורות ממורכזות אנכית במגש; העונה הראשון בשורה התחתונה
function fitTray(keys, { x0, x1, bottom }, avPx, rem) {
  const n = keys.length;
  const frameH = TRAY_H * rem - 1.2 * rem;             // גובה פנימי (בלי המסגרת והכותרת)
  const mid = bottom - (TRAY_H * rem) / 2;
  let k = TRAY_K, stepW, stepH, perRow, rows;
  for (; ; k -= 0.02) {
    // הגודל של אייקון + שם + תווית, כולם מוקטנים יחד (scale)
    stepW = (avPx + 4.2 * rem) * k;
    stepH = (avPx + 5.2 * rem) * k;
    perRow = Math.max(1, Math.floor((x1 - x0) / stepW) + 1);
    rows = Math.max(1, Math.ceil(n / perRow));
    if (rows * stepH <= frameH || k <= 0.2) break;
  }
  if (rows * stepH > frameH) stepH = frameH / rows;     // גם בגודל המינימלי – דוחסים את השורות, לא גולשים
  const yBottom = mid + ((rows - 1) / 2) * stepH - 0.6 * rem * (k / TRAY_K);
  const pos = trayLayout(keys, { x0, x1, y1: yBottom }, { w: stepW, h: stepH });
  return { k, pos };
}

export function avFor(n) {
  return n <= 8 ? 6.6 : n <= 12 ? 6 : n <= 18 ? 5.2 : n <= 28 ? 4.4 : 3.6;
}

export function useGallery(state, exclude) {
  const mode = state.game.settings?.eliminated_mode;
  const list = state.players.filter((p) => (p.status === 'gallery' || (mode === 'gallery' && p.status === 'eliminated')) && !exclude?.has(p.id));
  return { show: mode === 'gallery' || list.length > 0, list };
}

// מיקומי היציע: עמודה צרה בצד שמאל
export function galleryItems(list, vp, top) {
  const { rem, h } = vp;
  const n = list.length;
  if (!n) return [];
  const y0 = top + 6.4 * rem, y1 = h - 3 * rem;
  const step = 5.4 * rem;
  const rows = Math.max(1, Math.floor((y1 - y0) / step) + 1);
  const cols = Math.ceil(n / rows);
  const colW = (9 * rem) / (cols + 1); // הרצועה: 1.4rem מהשמאל, ברוחב 9rem
  const rowStep = cols > 1 ? Math.min(step, (y1 - y0) / Math.max(1, Math.ceil(n / cols) - 1)) : Math.min(step, (y1 - y0) / Math.max(1, n - 1));
  // עם הרבה מודחים – האייקונים קטנים מספיק כדי לא לגלוש מהרצועה ולא לעלות זה על זה
  const k = Math.max(0.16, Math.min(cols > 1 ? 0.42 : 0.56, (colW * 0.95) / (6 * rem), (rowStep * 0.95) / (6 * rem)));
  return list.map((p, i) => ({
    p, av: 6, k, x: 1.4 * rem + colW * (1 + (i % cols)), y: y0 + Math.floor(i / cols) * rowStep, cls: 'is-gal', name: cols === 1, z: 1,
  }));
}

export default function QuestionView({ state, phase, left, serverNow, vp }) {
  const { question: q, stage, chapter } = state;
  const type = q.type;
  const poll = type === 'poll';
  const revealed = stage === 'revealed';
  const estStage = stage === 'est_open' || stage === 'est_closed';
  const kind = poll ? (estStage || revealed ? 'estimate' : 'vote') : 'answer';
  const outMode = state.game.settings?.eliminated_mode !== 'gallery';
  const ph = revealed ? phase : -1;
  // שאלה / תשובות ארוכות: התוכן מוקטן עד שנכנס כולו במסגרת (בלי חיתוך)
  const cardRef = useRef(null);
  const bodyRef = useRef(null);
  const panelRef = useRef(null);
  useAutoFit(cardRef, bodyRef);
  useAutoFit(panelRef);

  const pmap = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players]);
  const itemNo = chapter?.item_no ?? null;
  const elimIds = useMemo(() => {
    if (!revealed) return new Set();
    if (state.elimination) return new Set(state.elimination.eliminated);
    return new Set(state.players.filter((p) => itemNo != null && p.eliminated_at === itemNo && p.status !== 'active').map((p) => p.id));
  }, [revealed, state.elimination, state.players, itemNo]);

  // המשתתפים בשאלה הזו: הפעילים + מי שהודח בה עצמה
  const inQ = state.players.filter((p) => p.status === 'active' || elimIds.has(p.id));
  const resp = state.responses.filter((r) => r.kind === kind && pmap.has(r.player_id));
  const respMap = new Map(resp.map((r) => [r.player_id, r]));
  // זמן התגובה: מי שענה הכי מהר מקבל ברק
  const fastestMs = resp.reduce((m, r) => (r.ms > 0 && r.ms < m ? r.ms : m), Infinity);
  const trayOrder = [...resp].sort((a, b) => (a.ms ?? 0) - (b.ms ?? 0)).map((r) => r.player_id).filter((id) => inQ.some((p) => p.id === id));

  const gal = useGallery(state, ph >= 0 && ph < 4 ? elimIds : null);
  const { rem, w: W, h: H } = vp;
  const top = TOP * rem;
  const galW = gal.show ? GAL_W * rem : 0;
  const av = avFor(inQ.length);
  const avPx = av * rem;

  // ניקוד מצטבר בפרק
  const rankMap = new Map((state.elimination?.ranking || []).map((r) => [r.player_id, r.chapter_score]));
  const scoreOf = (id) => rankMap.get(id) ?? pmap.get(id)?.chapter_score ?? 0;

  const layout = useMemo(() => {
    const items = new Map();
    let iceY = null;
    // מגש (לפני החשיפה, ובשני שלביה הראשונים – כולל סימון ה-V)
    if (ph < 2) {
      const { k, pos } = fitTray(trayOrder, { x0: galW + 4 * rem, x1: W - 4 * rem, bottom: H - 1.8 * rem }, avPx, rem);
      trayOrder.forEach((id, i) => { const pt = pos.get(id); if (pt) items.set(id, { ...pt, k, delay: 0, i }); });
      return { items, iceY };
    }
    // שדה הגבהים
    const box = {
      x0: galW + 2.4 * rem + avPx / 2 + rem,
      x1: W - PANEL_W * rem - 2.4 * rem - avPx / 2 - rem,
      y0: top + avPx / 2 + 4.6 * rem, // מקום לכיתוב בראש השדה
      y1: H - avPx / 2 - NAME_H * rem - 1.2 * rem,
    };
    const yOf = (v) => box.y0 + (1 - v) * (box.y1 - box.y0);
    const homeX = (id) => box.x0 + hash01(`x${id}`) * (box.x1 - box.x0);
    const sep = { w: avPx + 2.2 * rem, h: avPx + NAME_H * rem + 0.4 * rem };
    // לפי הניקוד בפרק (מינימום למטה, מקסימום למעלה)
    const scores = inQ.map((p) => scoreOf(p.id));
    const mn = Math.min(...scores), mx = Math.max(...scores);
    const norm = (s) => (mx > mn ? (s - mn) / (mx - mn) : 0.5);
    const surv = inQ.filter((p) => !elimIds.has(p.id));
    const elim = inQ.filter((p) => elimIds.has(p.id));
    const byScore = [...inQ].sort((a, b) => scoreOf(b.id) - scoreOf(a.id));
    const delayOf = (id) => byScore.findIndex((p) => p.id === id) * 55;
    if (!elim.length || !surv.length) {
      const pos = spread(inQ.map((p) => ({ key: p.id, wx: homeX(p.id), wy: yOf(norm(scoreOf(p.id))) })), box, sep);
      pos.forEach((pt, id) => items.set(id, { x: pt.x, y: pt.y, k: 1, delay: delayOf(id) }));
      return { items, iceY };
    }
    // רווח מובטח בין השורדים למודחים, כדי שקו הקרח יעבור ביניהם
    const span = box.y1 - box.y0;
    const gapN = Math.min(0.4, (avPx + NAME_H * rem + 1.6 * rem) / span);
    const survMin = Math.min(...surv.map((p) => norm(scoreOf(p.id))));
    const lo = Math.min(0.92, Math.max(survMin, gapN + 0.06));
    const vS = (s) => { const v = norm(s); return survMin >= 1 ? 1 : lo + ((1 - lo) * (v - survMin)) / (1 - survMin); };
    const elimMax = Math.max(...elim.map((p) => norm(scoreOf(p.id))));
    const hiE = Math.max(0, lo - gapN);
    const vE = (s) => { const v = norm(s); return elimMax > hiE && elimMax > 0 ? (v * hiE) / elimMax : v; };
    const posS = spread(surv.map((p) => ({ key: p.id, wx: homeX(p.id), wy: yOf(vS(scoreOf(p.id))) })), { ...box, y1: yOf(lo) }, sep);
    const posE = spread(elim.map((p) => ({ key: p.id, wx: homeX(p.id), wy: yOf(vE(scoreOf(p.id))) })), { ...box, y0: yOf(hiE) }, sep);
    posS.forEach((pt, id) => items.set(id, { x: pt.x, y: pt.y, k: 1, delay: delayOf(id) }));
    posE.forEach((pt, id) => items.set(id, { x: pt.x, y: pt.y, k: 1, delay: delayOf(id) }));
    const survBottom = Math.max(...[...posS.values()].map((p) => p.y)) + avPx / 2 + NAME_H * rem;
    const elimTop = Math.min(...[...posE.values()].map((p) => p.y)) - avPx / 2;
    iceY = (survBottom + elimTop) / 2;
    return { items, iceY };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ph >= 2 ? 2 : ph, W, H, rem, galW, avPx, state.players, state.responses, state.elimination, kind]);

  // בניית האייקונים
  const items = [];
  inQ.forEach((p) => {
    const pt = layout.items.get(p.id);
    if (!pt) return;
    const r = respMap.get(p.id);
    const acc = unit01(r?.accuracy);
    const isElim = elimIds.has(p.id);
    const fire = !!r && isFire(acc);
    let cls = ph < 2 ? 'is-tray' : '';
    let badge = null, tag = null, x = pt.x, y = pt.y, k = pt.k, delay = pt.delay, z = isElim ? 2 : 3;
    if (ph >= 1) {
      // V רק למי שקלע 100% ("אש"). כל השאר – גם רותח – בלי V
      if (fire) badge = <Mark ok delay={ph === 1 ? 150 : 0} />;
      if (ph === 1) {
        if (fire) { cls += ' is-fire'; z = 4; }
        tag = !r ? null
          : fire
            ? <span className="sx-ft-tag is-fire" style={{ '--d': '200ms' }}>🔥 <b>אש</b>{r.points != null && <small>+{fmt(r.points)}</small>}<RespTime ms={r.ms} fast={r.ms === fastestMs} /></span>
            : <span className="sx-ft-tag" style={{ '--c': heatColor((acc ?? 0) * 100), '--d': '200ms' }}><b>{Math.round((acc ?? 0) * 100)}%</b>{r.points != null && <small>+{fmt(r.points)}</small>}<RespTime ms={r.ms} fast={r.ms === fastestMs} /></span>;
      } else {
        tag = <span key="cs" className={`sx-ft-tag is-score ${fire ? 'is-fire-score' : ''}`} style={{ '--d': `${delay + 500}ms` }}>{fire && <i className="sx-ft-fire" aria-label="אש">🔥</i>}<b>{fmt(scoreOf(p.id))}</b>{r && <RespTime ms={r.ms} fast={r.ms === fastestMs} />}</span>;
      }
    }
    if (isElim && ph >= 3) cls += ' is-iced';
    if (isElim && ph >= 3) delay = 0;
    if (isElim && ph >= 4) {
      if (outMode) cls += ' is-fall';
      else return; // עובר ליציע – מוצג ברשימת היציע
    }
    items.push({ p, x, y, av, k, cls, delay, z, badge, tag, name: true });
  });

  // יציע
  const galList = ph >= 4 && !outMode ? [...gal.list.filter((p) => !elimIds.has(p.id)), ...inQ.filter((p) => elimIds.has(p.id))] : gal.list;
  if (gal.show) {
    galleryItems(galList, vp, top).forEach((g, i) => {
      const fresh = elimIds.has(g.p.id);
      items.push({ ...g, delay: fresh ? 200 + i * 40 : 0, dur: fresh ? 1500 : undefined, badge: null, tag: null, cls: `is-gal${fresh ? ' is-iced' : ''}` });
    });
  }

  const showIce = ph >= 3 && layout.iceY != null;
  const elimList = inQ.filter((p) => elimIds.has(p.id));
  const caption = ph >= 2 ? 'ניקוד מצטבר בפרק' : null;
  const withMedia = q.media && q.media.mode === 'with' && !revealed ? q.media : null;

  return (
    <div className={`sx-q3 ${revealed ? 'is-rev' : 'is-open'}`}>
      <TopBar state={state} left={left} serverNow={serverNow} phase={phase} />
      {gal.show && <GalleryStrip n={galList.length} />}

      {!revealed && (
        <section ref={cardRef} className={`sx-qcard ${withMedia ? 'has-media' : ''}`} style={{ insetInlineEnd: galW ? `${GAL_W + 2.6}rem` : undefined }}>
          {withMedia && <TimedMedia key={`${q.id}:${state.opened_at}`} media={withMedia} openedAt={state.opened_at} serverNow={serverNow} className="sx-qmedia" />}
          <div className="sx-qcard-body" ref={bodyRef}>
            {poll && estStage ? pollPrompt(q) : <QuestionText q={q} />}
            <OpenBody q={q} stage={stage} />
          </div>
        </section>
      )}
      {!revealed && <div className="sx-tray3" style={{ left: galW ? `${GAL_W + 2.2}rem` : undefined }}><span className={`sx-tray3-h ${stage === 'closed' || stage === 'est_closed' ? 'is-closed' : ''}`}>{trayLabel(type, stage)}</span>{!trayOrder.length && <span className="sx-tray3-empty">ממתינים לתשובה הראשונה<i>.</i><i>.</i><i>.</i></span>}</div>}

      {revealed && (
        <aside className="sx-panel" ref={panelRef}>
          <QuestionText q={q} small text={poll ? pollPrompt(q, true) : undefined} />
          <AnswerBlock q={q} state={state} />
          {ph >= 4 && (
            <div className="sx-elim-sum">
              {elimList.length ? (
                <>
                  <div className="sx-elim-h">{outMode ? '❄ הודחו' : '❄ עברו ליציע'}</div>
                  <div className="sx-elim-names">{elimList.map((p, i) => <span key={p.id}>{p.name}{i < elimList.length - 1 ? ',' : ''}</span>)}</div>
                </>
              ) : <div className="sx-elim-h is-safe">כולם ממשיכים!</div>}
            </div>
          )}
        </aside>
      )}

      <Field items={items}>
        {caption && <div key={caption} className="sx-caption" style={{ left: `${(galW + (W - PANEL_W * rem)) / 2}px` }}>{caption}</div>}
        {layout.iceY != null && (
          <div className={`sx-ice ${showIce ? 'is-up' : ''}`} style={{ top: `${layout.iceY}px` }}>
            <i className="sx-ice-edge" />
          </div>
        )}
      </Field>
    </div>
  );
}

function trayLabel(type, stage) {
  if (stage === 'closed' || stage === 'est_closed') return '⏱ הזמן נגמר';
  if (type === 'poll') return stage === 'est_open' ? '🎯 העריכו' : '🗳 הצביעו';
  return '📞 ענו';
}

function OpenBody({ q, stage }) {
  if (q.type === 'number') {
    return (
      <div className="sx-numhint">
        {q.unit && <span className="sx-unit">{q.unit}</span>}
        <span className="sx-keyhint">הקישו מספר וסיימו בסולמית <b>#</b></span>
      </div>
    );
  }
  if (q.type === 'poll' && (stage === 'est_open' || stage === 'est_closed')) {
    return <div className="sx-numhint"><span className="sx-keyhint">הקישו אחוז (0–100) וסיימו בסולמית <b>#</b></span></div>;
  }
  const opts = q.options || [];
  return (
    <div className={`sx-optgrid ${opts.length > 2 ? 'is-2col' : ''}`}>
      {opts.map((o, i) => <OptionCard key={o.n} o={o} i={i} />)}
    </div>
  );
}

function AnswerBlock({ q, state }) {
  if (q.type === 'number') {
    return (
      <div className="sx-truth">
        <small>התשובה הנכונה</small>
        <b dir="ltr">{q.answer_value != null ? Number(q.answer_value).toLocaleString('en-US') : '—'}</b>
        {q.unit && <span>{q.unit}</span>}
      </div>
    );
  }
  if (q.type === 'poll') return <PollAnswer q={q} poll={state.poll} />;
  const opts = q.options || [];
  return (
    <div className="sx-optlist3">
      {opts.map((o, i) => <OptionCard key={o.n} o={o} i={i} revealed={o.percent != null} />)}
    </div>
  );
}

// זמן תגובה ליד התוצאה: 3.4״ (והמהיר ביותר – ⚡)
function RespTime({ ms, fast }) {
  if (!(ms > 0)) return null;
  return <em className={fast ? 'sx-ft-time is-fast' : 'sx-ft-time'}>{fast ? '⚡' : '⏱'}{(ms / 1000).toFixed(1)}״</em>;
}
