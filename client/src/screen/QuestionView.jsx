import { useMemo, useRef } from 'react';
import { useAutoFit } from './hooks.js';
import Field, { Mark } from './Field.jsx';
import { firstName, fmt, hash01, heatColor, isFire, spread, unit01 } from './heat.js';
import { GalleryStrip, OptionCard, QuestionText, TimedMedia, TopBar } from './parts.jsx';
import { PollAnswer, pollPrompt } from './PollView.jsx';

// מידות בעיצוב (rem) – תואמות לבלוק "קריאות במקרן" ב-screen.css
export const TOP = 11.6; // גובה הרצועה העליונה + שוליים (‎--top‎)
export const PANEL_W = 38; // לוח התשובה בחשיפה (בצד ימין)
export const GAL_W = 12; // רצועת היציע (בצד שמאל)
const TRAY_H = 14.6; // מגש העונים בתחתית
const CROWD = 12; // מעל מספר שחקנים זה – תצוגה צפופה: כיתוב קצר (בלי זמן תגובה לכל שחקן), כדי שהשם והניקוד יישארו גדולים

// גובה הכיתוב מתחת לאייקון (rem): שם בלבד / שם + תגית. תואם ל-‎.sx-ft-name‎ ו-‎.sx-ft-tag‎
const nameH = (av, crowd) => (crowd ? 1.8 : 0.6 + Math.max(1.7, av * 0.27) * 1.2);
const labelH = (av, crowd) => (crowd ? 4.3 : nameH(av) + 0.8 + Math.max(1.7, av * 0.26) * 2.35);
// רוחב תא: התגית הרחבה ביותר היא "🔥 1,234"
const cellW = (av, crowd) => (crowd ? Math.max(av + 1.4, 7) : Math.max(av + 2.4, Math.max(1.7, av * 0.26) * 5.5));
// במגש, בתצוגה צפופה: תא ברוחב השם
const trayW = (av, crowd) => Math.max(av + (crowd ? 0.4 : 2.4), 6);

// שלבי החשיפה (מספר ה-phase):
// 0 – התשובה נחשפת בלוח; האייקונים עדיין במגש
// 1 – במגש: מי שקלע 100% ("אש") מקבל V וחגיגה; לשאר – רק אחוז הדיוק, בלי V
// 2 – אחרי 2 שניות: כולם צפים לפי הניקוד בשאלה הנוכחית
// 3 – קו הקרח עולה ומקפיא את המודחים (גם ההדחה – לפי הניקוד בשאלה)
// 4 – המודחים נסדקים ונופלים (או עוברים ליציע)
// 5 – סיכום
export const REVEAL_SCHEDULE = [1100, 3100, 5900, 8100, 9700];

// סידור בשורות ממורכזות בתוך מלבן: האייקונים הכי גדולים שנכנסים בלי לגלוש (הכול מוקטן יחד ב-scale).
// cell – גודל תא ב-k=1, כולל הכיתוב. עם הרבה עונים נכנסות עוד שורות; העונה הראשון בשורה התחתונה.
// even – חלוקה שווה בין השורות (לא בזמן המענה: שם כל תשובה חדשה הייתה מזיזה את כולם)
function packRows(keys, { x0, x1, y0, y1 }, cell, avPx, kMax, even) {
  const n = keys.length;
  const pos = new Map();
  if (!n) return { k: kMax, pos };
  const W = x1 - x0, H = y1 - y0;
  let k = kMax, cols, rows;
  for (; ; k -= 0.02) {
    cols = Math.max(1, Math.floor(W / (cell.w * k)));
    rows = Math.ceil(n / cols);
    if (rows * cell.h * k <= H || k <= 0.2) break;
  }
  if (even) cols = Math.ceil(n / rows);
  const inMax = Math.min(n, cols);
  const stepW = Math.min(cell.w * k * 1.3, W / inMax);
  const stepH = Math.min(cell.h * k * 1.15, H / rows); // גם בגודל המינימלי – דוחסים את השורות, לא גולשים
  const top = y0 + (H - rows * stepH) / 2 + (stepH - cell.h * k) / 2 + (avPx * k) / 2; // מרכז האייקון בשורה העליונה
  keys.forEach((key, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, n - row * cols);
    pos.set(key, { x: (x0 + x1) / 2 + ((i % cols) - (inRow - 1) / 2) * stepW, y: top + (rows - 1 - row) * stepH });
  });
  return { k, pos };
}

// שדה הניקוד: כמה שורות צריך לכל היותר (השורדים והמודחים בשורות נפרדות, ולכן ‎+1‎)
const maxRows = (n, av, crowd, w) => Math.ceil(n / Math.max(1, Math.floor(w / cellW(av, crowd)))) + 1;

// גודל האייקון (rem): הכי גדול שבו כל השחקנים נכנסים לשדה (w×h ב-rem) יחד עם השם והניקוד
export function avFor(n, w, h) {
  const crowd = n > CROWD;
  let av = n <= 4 ? 9 : n <= 8 ? 8 : 7.4;
  // אייקון רחב מדי היה מקטין את כל המגש (שתי שורות), ואיתו את השמות
  if (n > 30) av = Math.min(av, 5.6);
  while (av > 3.4 && maxRows(n, av, crowd, w) * (av + labelH(av, crowd) + 0.5) + 2.4 > h) av -= 0.2;
  return Math.round(av * 10) / 10;
}

// כשאין מקום לפיזור חופשי לפי הניקוד: שורות לפי הדירוג – המוביל למעלה, בלי חפיפות.
// ids – מהניקוד הגבוה לנמוך; y0 – מרכז האייקונים בשורה הראשונה
function rankRows(ids, { x0, x1, y0 }, cols, stepW, stepH) {
  const pos = new Map();
  ids.forEach((id, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, ids.length - row * cols);
    pos.set(id, { x: (x0 + x1) / 2 + ((inRow - 1) / 2 - (i % cols)) * stepW, y: y0 + row * stepH });
  });
  return pos;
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
  const y0 = top + 8.2 * rem, y1 = h - 5 * rem;
  // עמודה אחת: עם שמות, אייקונים גדולים. יותר מודחים – כמה עמודות, בלי שמות
  const named = n <= Math.floor((y1 - y0) / (7.6 * rem)) + 1;
  const step = (named ? 7.6 : 4.8) * rem;
  const cols = named ? 1 : Math.ceil(n / Math.max(1, Math.floor((y1 - y0) / step) + 1));
  const colW = (10.4 * rem) / (cols + 1); // הרצועה: 1.4rem מהשמאל, ברוחב 10.4rem
  const rowStep = Math.min(step, (y1 - y0) / Math.max(1, Math.ceil(n / cols) - 1));
  // עם הרבה מודחים – האייקונים קטנים מספיק כדי לא לגלוש מהרצועה ולא לעלות זה על זה
  const k = Math.max(0.16, Math.min(named ? 0.72 : 0.6, (colW * 0.95) / (6 * rem), (rowStep * 0.95) / (6 * rem)));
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
  // שטח השדה בחשיפה: משמאל ללוח התשובה, מתחת לכיתוב
  const fieldW = W - PANEL_W * rem - galW - 4.8 * rem;
  const fieldH = H - top - 6 * rem;
  const crowd = inQ.length > CROWD;
  const av = avFor(inQ.length, fieldW / rem, fieldH / rem);
  const avPx = av * rem;

  // הניקוד בשאלה הנוכחית (מי שלא ענה – 0)
  const scoreOf = (id) => respMap.get(id)?.points ?? 0;

  const layout = useMemo(() => {
    const items = new Map();
    let iceY = null;
    // מגש (לפני החשיפה, ובשני שלביה הראשונים – כולל סימון ה-V)
    if (ph < 2) {
      // בזמן המענה – במגש שבתחתית; בתחילת החשיפה – על כל השטח הפנוי שליד לוח התשובה (בגדול, עם אחוז הדיוק)
      const { k, pos } = ph < 0
        ? packRows(
          trayOrder,
          { x0: galW + 4 * rem, x1: W - 4 * rem, y0: H - (TRAY_H - 0.2) * rem, y1: H - 1.6 * rem },
          { w: trayW(av, crowd) * rem, h: (av + nameH(av, crowd)) * rem }, avPx, Math.min(1.15, 7.4 / av),
        )
        : packRows(
          trayOrder,
          { x0: galW + 2.4 * rem, x1: galW + 2.4 * rem + fieldW, y0: top + 1.6 * rem, y1: H - 1.4 * rem },
          { w: (crowd ? cellW(av, true) : Math.max(av + 3, 12.5)) * rem, h: (av + labelH(av, crowd) + 0.6) * rem }, avPx, Math.min(1.5, 10 / av), true,
        );
      trayOrder.forEach((id, i) => { const pt = pos.get(id); if (pt) items.set(id, { ...pt, k, delay: 0, i }); });
      return { items, iceY };
    }
    // שדה הגבהים
    const label = labelH(av, crowd) * rem;
    const box = {
      x0: galW + 2.4 * rem + avPx / 2 + rem,
      x1: W - PANEL_W * rem - 2.4 * rem - avPx / 2 - rem,
      y0: top + avPx / 2 + 5 * rem, // מקום לכיתוב בראש השדה ולסימון ה-✓ שמעל האייקון
      y1: H - avPx / 2 - label - rem,
    };
    const yOf = (v) => box.y0 + (1 - v) * (box.y1 - box.y0);
    const homeX = (id) => box.x0 + hash01(`x${id}`) * (box.x1 - box.x0);
    const sep = { w: cellW(av, crowd) * rem, h: avPx + label + 0.5 * rem };
    // לפי הניקוד בשאלה (מינימום למטה, מקסימום למעלה)
    const scores = inQ.map((p) => scoreOf(p.id));
    const mn = Math.min(...scores), mx = Math.max(...scores);
    const norm = (s) => (mx > mn ? (s - mn) / (mx - mn) : 0.5);
    const surv = inQ.filter((p) => !elimIds.has(p.id));
    const elim = inQ.filter((p) => elimIds.has(p.id));
    const byScore = [...inQ].sort((a, b) => scoreOf(b.id) - scoreOf(a.id));
    // מהמוביל ומטה, בזה אחר זה. עם הרבה שחקנים – מהר יותר, כדי שכולם יגיעו למקומם לפני קו הקרח
    const stagger = Math.min(55, 1400 / byScore.length);
    const delayOf = (id) => Math.round(byScore.findIndex((p) => p.id === id) * stagger);
    const put = (pos) => pos.forEach((pt, id) => items.set(id, { x: pt.x, y: pt.y, k: 1, delay: delayOf(id) }));
    // קו הקרח: בין תחתית הכיתוב של השורד הנמוך לראש המודח הגבוה. שיני הקרח בולטות 1.1rem מעל הקו – לא לעלות על הניקוד
    const iceBetween = (posS, posE) => {
      const low = Math.max(...[...posS.values()].map((p) => p.y)) + avPx / 2 + label;
      const high = Math.min(...[...posE.values()].map((p) => p.y)) - avPx / 2;
      return Math.max((low + high) / 2, low + 1.6 * rem);
    };
    // פריסה צפופה: שורות לפי הדירוג, והמודחים בשורות נפרדות למטה
    const inRows = () => {
      const cols = Math.max(1, Math.floor(fieldW / sep.w));
      const ids = (list) => byScore.filter((p) => list.includes(p)).map((p) => p.id);
      const rowsS = Math.ceil(surv.length / cols), rowsE = Math.ceil(elim.length / cols);
      // חלוקה שווה בין השורות (4+4 ולא 7+1)
      const perS = Math.ceil(surv.length / Math.max(1, rowsS)), perE = Math.ceil(elim.length / Math.max(1, rowsE));
      const stepW = Math.min(sep.w * 1.35, (box.x1 - box.x0) / Math.max(1, Math.max(perS, perE) - 1));
      const gap = rowsS && rowsE ? 2.4 * rem : 0;
      const stepH = Math.min(sep.h * 1.25, (box.y1 - box.y0 - gap) / Math.max(1, rowsS + rowsE - 1));
      const y0 = box.y0 + Math.max(0, (box.y1 - box.y0 - gap - stepH * (rowsS + rowsE - 1)) / 2);
      const posS = rankRows(ids(surv), { ...box, y0 }, perS, stepW, stepH);
      const posE = rankRows(ids(elim), { ...box, y0: y0 + rowsS * stepH + gap }, perE, stepW, stepH);
      put(posS);
      put(posE);
      return posS.size && posE.size ? iceBetween(posS, posE) : null;
    };
    if (!elim.length || !surv.length) {
      const pos = spread(inQ.map((p) => ({ key: p.id, wx: homeX(p.id), wy: yOf(norm(scoreOf(p.id))) })), box, sep);
      if (pos.overlap) inRows();
      else put(pos);
      return { items, iceY };
    }
    // רווח מובטח בין השורדים למודחים, כדי שקו הקרח יעבור ביניהם
    const span = box.y1 - box.y0;
    const gapN = Math.min(0.75, (avPx + label + 2.4 * rem) / span);
    const survMin = Math.min(...surv.map((p) => norm(scoreOf(p.id))));
    const lo = Math.min(0.92, Math.max(survMin, gapN + 0.06));
    const vS = (s) => { const v = norm(s); return survMin >= 1 ? 1 : lo + ((1 - lo) * (v - survMin)) / (1 - survMin); };
    const elimMax = Math.max(...elim.map((p) => norm(scoreOf(p.id))));
    const hiE = Math.max(0, lo - gapN);
    const vE = (s) => { const v = norm(s); return elimMax > hiE && elimMax > 0 ? (v * hiE) / elimMax : v; };
    const posS = spread(surv.map((p) => ({ key: p.id, wx: homeX(p.id), wy: yOf(vS(scoreOf(p.id))) })), { ...box, y1: yOf(lo) }, sep);
    const posE = spread(elim.map((p) => ({ key: p.id, wx: homeX(p.id), wy: yOf(vE(scoreOf(p.id))) })), { ...box, y0: yOf(hiE) }, sep);
    if (posS.overlap || posE.overlap) return { items, iceY: inRows() };
    put(posS);
    put(posE);
    return { items, iceY: iceBetween(posS, posE) };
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
  const caption = ph >= 2 ? 'הניקוד בשאלה' : null;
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
                  {/* הרבה מודחים – שמות פרטיים בלבד (כמו על האייקונים), כדי שלא יקטינו את כל הלוח */}
                  <div className="sx-elim-names">{elimList.map((p, i) => <span key={p.id}>{elimList.length > 6 ? firstName(p.name) : p.name}{i < elimList.length - 1 ? ',' : ''}</span>)}</div>
                </>
              ) : <div className="sx-elim-h is-safe">כולם ממשיכים!</div>}
            </div>
          )}
        </aside>
      )}

      <Field items={items} className={crowd ? 'is-crowd' : ''}>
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
