import { useMemo, useRef } from 'react';
import { useAutoFit } from './hooks.js';
import Field, { Mark } from './Field.jsx';
import { FIRE_LABEL_W, FIRE_Y, bandOf, fmt, hash01, heatColor, isFire, isLatinWord, keysOf, placeByHeight, shortName, unit01, wordFromKeys } from './heat.js';
import { FireLine, FireWord, GalleryStrip, HeatWord, LetterPad, OptionCard, QuestionText, TimedMedia, TopBar, WordSlots } from './parts.jsx';
import { OptionPreload, OptionTour, MediaOptions, hasOptMedia, isPlayable } from './OptionMedia.jsx';
import { PollAnswer, pollPrompt } from './PollView.jsx';
import { useMist } from './RealScene.jsx';
import GlassBlades from './GlassBlades.jsx';
import { KeyHint, PRE_STAGES, PreDock, hasPreTimer } from './PreView.jsx';

// מידות בעיצוב (rem) – תואמות לבלוק "קריאות במקרן" ב-screen.css
export const TOP = 11.6; // גובה הרצועה העליונה + שוליים (‎--top‎)
export const PANEL_W = 38; // לוח התשובה בחשיפה (בצד ימין)
export const GAL_W = 12; // רצועת היציע (בצד שמאל)
const TRAY_H = 14.6; // מגש העונים בתחתית
const MAX_SCORE = 1000; // הניקוד המרבי לשאלה (85% דיוק + 15% מהירות) – הגובה של קו האש
const CROWD = 12; // מעל מספר שחקנים זה – תצוגה צפופה: כיתוב קצר (בלי זמן תגובה לכל שחקן), כדי שהשם והניקוד יישארו גדולים

// גובה הכיתוב מתחת לאייקון (rem): שם בלבד / שם + תגית. תואם ל-‎.sx-ft-name‎ ו-‎.sx-ft-tag‎
const nameH = (av, crowd) => (crowd ? 1.8 : 0.6 + Math.max(1.7, av * 0.27) * 1.2);
const labelH = (av, crowd) => (crowd ? 4.3 : nameH(av) + 0.8 + Math.max(1.7, av * 0.26) * 2.35);
// רוחב תא: התגית הרחבה ביותר היא "🔥 1,234"
const cellW = (av, crowd) => (crowd ? Math.max(av + 1.4, 7) : Math.max(av + 2.4, Math.max(1.7, av * 0.26) * 5.5));
// במגש, בתצוגה צפופה: תא ברוחב השם
const trayW = (av, crowd) => Math.max(av + (crowd ? 0.4 : 2.4), 6);
const NAME_GAP = 0.4; // רווח בין שמות של שכנים (rem)

// שלבי החשיפה (מספר ה-phase):
// 0 – התשובה נחשפת בלוח; האייקונים עדיין במגש
// 1 – במגש: מי שקלע 100% ("אש") מקבל V וחגיגה; לשאר – רק אחוז הדיוק, בלי V
// 2 – אחרי 2 שניות: כולם צפים לגובה הקבוע של הניקוד שלהם בשאלה (מתוך 1000), ולמעלה מופיע קו האש = 100%
// 3 – קו הקרח עולה מלמטה עד שהוא תופס את המודחים (רק אם יש הדחה)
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

// שדה הניקוד: כל שחקן בגובה קבוע לפי הניקוד שלו מתוך 1000 (0 למטה, 1000 על קו האש), בלי קשר לשאר השחקנים.
// players: [{ id, score, out }]. גודל האייקון נבחר כך שכולם יישארו כמה שיותר קרוב לגובה שלהם:
// כשהרבה שחקנים באותו גובה (למשל כולם צדקו) – אייקונים קטנים יותר, כדי שייכנסו זה לצד זה ולא ייערמו
function scoreField(players, { rem, W, H, galW, avMax, soft }) {
  const build = (av) => {
    const crowd = players.length > CROWD || av < 6.4;
    const avPx = av * rem;
    const label = labelH(av, crowd) * rem;
    const box = {
      x0: galW + (3.4 + FIRE_LABEL_W) * rem + avPx / 2,
      x1: W - PANEL_W * rem - 3.4 * rem - avPx / 2,
      y0: FIRE_Y * rem,
      y1: H - avPx / 2 - label - rem,
    };
    const sep = { w: cellW(av, crowd) * rem, h: avPx + label + 0.5 * rem };
    const yOf = (score) => box.y0 + (1 - Math.max(0, Math.min(1, score / MAX_SCORE))) * (box.y1 - box.y0);
    const want = (p) => ({ key: p.id, wx: box.x0 + hash01(`x${p.id}`) * (box.x1 - box.x0), wy: yOf(p.score) });
    return { av, crowd, avPx, label, box, sep, want, pos: placeByHeight(players.map(want), box, sep) };
  };
  // מהניקוד הגבוה לנמוך, ובשוויון – המודחים אחרונים: כך מיקום השורדים לא תלוי במודחים, והם לא זזים כשהקרח עולה
  players = [...players].sort((a, b) => b.score - a.score || a.out - b.out || a.id - b.id);
  let best = null;
  for (let av = avMax; av >= Math.min(3.4, avMax); av -= 0.4) {
    const f = build(Math.round(av * 10) / 10);
    const span = f.box.y1 - f.box.y0;
    const cost = (f.pos.shift.avg + 0.4 * f.pos.shift.max) / span + 0.3 * (1 - av / avMax);
    if (!best || cost < best.cost - 1e-6) best = { ...f, cost };
  }
  const { box, sep, avPx, label, want } = best;

  // קו הקרח: השורדים נשארים בגובה שלהם, והקו עולה עד מתחת לשורד הנמוך ביותר ותופס את כל המודחים
  const stay = players.filter((p) => !p.out);
  const out = players.filter((p) => p.out);
  if (!stay.length || !out.length) return { ...best, iced: best.pos, iceY: null };
  // שיני הקרח בולטות 1.1rem מעל הקו; במראה הערפילי הקו חד וישר, ולכן הוא עובר מתחת לשם ולניקוד ולא דרכם
  const teeth = soft ? label + 1.1 * rem : 1.4 * rem;
  const under = avPx / 2 + 0.5 * rem; // מהקו למרכז האייקון של מודח שצמוד אליו
  // מקום לכל שורות המודחים מתחת לקו: הקרח דוחף מעט למעלה רק שורדים נמוכים שאין מתחתיהם מספיק מקום
  const rows = Math.ceil(out.length / (Math.floor((box.x1 - box.x0) / sep.w) + 1));
  const room = Math.min(teeth + under + avPx / 2 + (rows - 1) * sep.h, 0.8 * (box.y1 - box.y0));
  const posS = placeByHeight(stay.map(want), { ...box, y1: box.y1 - room }, sep);
  const low = Math.max(...[...posS.values()].map((p) => p.y)) + avPx / 2;
  const high = Math.min(...out.map((p) => best.pos.get(p.id).y)) - avPx / 2;
  const iceY = high - low >= label + 2.6 * rem
    ? Math.max((low + label + high) / 2, low + label + 1.6 * rem) // יש רווח – הקו באמצע, מתחת לשם ולניקוד של השורד
    : Math.max(low + teeth, high - 0.5 * rem); // צפוף – צמוד מתחת לאייקון של השורד (השם והניקוד שלו מעל הקרח)
  const posE = placeByHeight(out.map(want), { ...box, y0: Math.min(box.y1, iceY + under) }, sep, posS);
  return { ...best, iced: new Map([...posS, ...posE]), iceY };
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
  const word = type === 'word';
  const revealed = stage === 'revealed';
  const pre = PRE_STAGES.includes(stage); // show / options / est_show: השאלה מוצגת, אבל עוד לא מקישים
  const estStage = stage === 'est_open' || stage === 'est_closed' || stage === 'est_show';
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
  const soft = useMist();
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

  const field = useMemo(() => {
    if (!revealed || !inQ.length) return null;
    return scoreField(inQ.map((p) => ({ id: p.id, score: scoreOf(p.id), out: elimIds.has(p.id) })), { rem, W, H, galW, avMax: av, soft });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed, W, H, rem, galW, av, state.players, state.responses, state.elimination, kind]);
  const inField = ph >= 2 && field;

  const layout = useMemo(() => {
    const items = new Map();
    // מגש (לפני החשיפה, ובשני שלביה הראשונים – כולל סימון ה-V)
    if (ph < 2) {
      // בזמן המענה – במגש שבתחתית; בתחילת החשיפה – על כל השטח הפנוי שליד לוח התשובה (בגדול, עם אחוז הדיוק)
      // רוחב התא (ב-k=1) – השם מתחת לאייקון לא עובר אותו, כדי לא לעלות על השכן
      const cw = ph < 0 ? trayW(av, crowd) : crowd ? cellW(av, true) : Math.max(av + 3, 12.5);
      const { k, pos } = ph < 0
        ? packRows(
          trayOrder,
          { x0: galW + 4 * rem, x1: W - 4 * rem, y0: H - (TRAY_H - 0.2) * rem, y1: H - 1.6 * rem },
          { w: cw * rem, h: (av + nameH(av, crowd)) * rem }, avPx, Math.min(1.15, 7.4 / av),
        )
        : packRows(
          trayOrder,
          { x0: galW + 2.4 * rem, x1: galW + 2.4 * rem + fieldW, y0: top + 1.6 * rem, y1: H - 1.4 * rem },
          { w: cw * rem, h: (av + labelH(av, crowd) + 0.6) * rem }, avPx, Math.min(1.5, 10 / av), true,
        );
      trayOrder.forEach((id, i) => { const pt = pos.get(id); if (pt) items.set(id, { ...pt, k, delay: 0, i, nw: cw - NAME_GAP }); });
      return items;
    }
    // שדה הניקוד
    if (!field) return items;
    // מהמוביל ומטה, בזה אחר זה. עם הרבה שחקנים – מהר יותר, כדי שכולם יגיעו למקומם לפני קו הקרח
    const byScore = [...inQ].sort((x, y) => scoreOf(y.id) - scoreOf(x.id));
    const stagger = Math.min(55, 1400 / byScore.length);
    byScore.forEach((p, i) => {
      const pt = (ph >= 3 ? field.iced : field.pos).get(p.id);
      const delay = Math.round(i * stagger);
      items.set(p.id, { ...pt, k: 1, delay: ph >= 3 ? 0 : delay, tagDelay: delay + 500, nw: cellW(field.av, field.crowd) - NAME_GAP });
    });
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.min(ph, 3), field, W, H, rem, galW, avPx, state.players, state.responses, kind]);

  // בניית האייקונים
  const items = [];
  inQ.forEach((p) => {
    const pt = layout.get(p.id);
    if (!pt) return;
    const r = respMap.get(p.id);
    const acc = unit01(r?.accuracy);
    const isElim = elimIds.has(p.id);
    const fire = !!r && isFire(acc);
    let cls = ph < 2 ? 'is-tray' : '';
    let badge = null, tag = null, x = pt.x, y = pt.y, k = pt.k, delay = pt.delay, z = isElim ? 2 : 7; // השורדים מעל שכבת הקרח (z 6), המודחים מתחתיה
    if (ph >= 1) {
      // V רק למי שקלע 100% ("אש"). כל השאר – גם רותח – בלי V
      if (fire) badge = <Mark ok delay={ph === 1 ? 150 : 0} />;
      if (ph === 1) {
        if (fire) { cls += ' is-fire'; z = 8; }
        tag = !r ? null
          : fire
            ? <span className="sx-ft-tag is-fire" style={{ '--d': '200ms' }}>🔥 <b>אש</b>{r.points != null && <small>+{fmt(r.points)}</small>}<RespTime ms={r.ms} fast={r.ms === fastestMs} /></span>
            : <span className="sx-ft-tag" style={{ '--c': heatColor((acc ?? 0) * 100), '--d': '200ms' }}><b>{r.percent ?? Math.round((acc ?? 0) * 100)}%</b>{r.points != null && <small>+{fmt(r.points)}</small>}<RespTime ms={r.ms} fast={r.ms === fastestMs} /></span>;
        // שאלת מילה: מעל התגית – המילה שניחש, בצבע החום שלה (בלי לגלות אילו אותיות נכונות)
        const guess = word && r ? r.text || (r.value != null ? wordFromKeys(r.value, q.board?.tiles) : '') : '';
        if (guess) tag = <><HeatWord text={guess} pct={r.percent ?? Math.round((acc ?? 0) * 100)} className="sx-ft-word" />{tag}</>;
      } else {
        tag = <span key="cs" className={`sx-ft-tag is-score ${fire ? 'is-fire-score' : ''}`} style={{ '--d': `${pt.tagDelay}ms` }}>{fire && <i className="sx-ft-fire" aria-label="אש">🔥</i>}<b>{fmt(scoreOf(p.id))}</b>{r && !(inField && field.crowd) && <RespTime ms={r.ms} fast={r.ms === fastestMs} />}</span>;
      }
    }
    if (isElim && ph >= 3) cls += ' is-iced';
    if (isElim && ph >= 4) {
      if (outMode) cls += ' is-fall';
      else return; // עובר ליציע – מוצג ברשימת היציע
    }
    // fz: מתי לוח ההדחה, שעולה מלמטה, מגיע לשחקן (שניות)
    const fz = isElim && inField && field.iceY != null ? 0.15 + 0.95 * Math.max(0, Math.min(1, (H - y) / Math.max(1, H - field.iceY))) : undefined;
    items.push({ fz, p, x, y, av: inField ? field.av : av, k, cls, delay, z, badge, tag, name: true, nw: pt.nw });
  });

  // יציע
  const galList = ph >= 4 && !outMode ? [...gal.list.filter((p) => !elimIds.has(p.id)), ...inQ.filter((p) => elimIds.has(p.id))] : gal.list;
  if (gal.show) {
    galleryItems(galList, vp, top).forEach((g, i) => {
      const fresh = elimIds.has(g.p.id);
      items.push({ ...g, delay: fresh ? 200 + i * 40 : 0, dur: fresh ? 1500 : undefined, badge: null, tag: null, cls: `is-gal${fresh ? ' is-iced' : ''}` });
    });
  }

  const iceY = field?.iceY ?? null;
  const showIce = ph >= 3 && iceY != null;
  const elimList = inQ.filter((p) => elimIds.has(p.id));
  const caption = ph >= 2 ? 'הניקוד בשאלה' : null;
  // סבב התשובות (תשובות עם אודיו / וידאו): כל תשובה בגדול, אחת אחרי השנייה. המדיה של השאלה עצמה לא מתנגנת יחד איתו
  const touring = stage === 'options' && Boolean(state.pre?.tour);
  const optSound = hasOptMedia(q.options) && q.options.some(isPlayable);
  const withMedia = q.media && q.media.mode === 'with' && !revealed && !touring && !(optSound && q.media.kind !== 'image') ? q.media : null;

  return (
    <div className={`sx-q3 ${revealed ? 'is-rev' : 'is-open'}`}>
      <TopBar state={state} left={left} serverNow={serverNow} phase={phase} />
      <OptionPreload list={q.preload} />
      {gal.show && <GalleryStrip n={galList.length} />}

      {!revealed && (
        <section ref={cardRef} className={`sx-qcard ${touring ? 'is-tour' : ''} ${withMedia ? 'has-media' : ''} ${pre ? 'is-pre' : ''}`} style={{ insetInlineEnd: galW ? `${GAL_W + 2.6}rem` : undefined }}>
          {/* מפתח קבוע לשאלה (לא לפי שלב / opened_at): הווידאו/אודיו לא מתחיל מחדש במעבר show→options→open */}
          {withMedia && <TimedMedia key={q.id} media={withMedia} openedAt={pre ? null : state.opened_at} serverNow={serverNow} className="sx-qmedia" />}
          <div className="sx-qcard-body" ref={bodyRef}>
            {/* data-flip: כשהאפשרויות נוספות, השאלה גולשת למקומה החדש במקום לקפוץ */}
            {poll && estStage ? pollPrompt(q) : <div className="sx-qflip" data-flip={`qt:${q.id}`}><QuestionText q={q} /></div>}
            <OpenBody q={q} stage={stage} state={state} serverNow={serverNow} />
          </div>
        </section>
      )}
      {/* הטיימר – רק בשלב האחרון לפני המענה (לא בשאלה שאחריה עוד יבואו האפשרויות) */}
      {!revealed && pre && hasPreTimer(state) && <PreDock key={stage} state={state} serverNow={serverNow} />}

      {!revealed && !pre && <div className="sx-tray3" style={{ left: galW ? `${GAL_W + 2.2}rem` : undefined }}><span className={`sx-tray3-h ${stage === 'closed' || stage === 'est_closed' ? 'is-closed' : ''}`}>{trayLabel(type, stage, state.all_answered)}</span>{!trayOrder.length && <span className="sx-tray3-empty">ממתינים לתשובה הראשונה<i>.</i><i>.</i><i>.</i></span>}</div>}

      {revealed && (
        <aside className="sx-panel" ref={panelRef}>
          <QuestionText q={q} small text={poll ? pollPrompt(q, true) : undefined} />
          <AnswerBlock q={q} state={state} />
          {ph >= 4 && (
            <div className="sx-elim-sum">
              {elimList.length ? (
                <>
                  <div className="sx-elim-h">{outMode ? '❄ הודחו' : '❄ עברו ליציע'}</div>
                  {/* הרבה מודחים – שם פרטי ואות ראשונה של המשפחה, כדי שלא יקטינו את כל הלוח */}
                  <div className={`sx-elim-names ${elimList.length > 6 ? 'is-short' : ''}`}>{elimList.map((p, i) => <span key={p.id}>{elimList.length > 6 ? shortName(p.name) : `${p.name}${i < elimList.length - 1 ? ',' : ''}`}</span>)}</div>
                </>
              ) : <div className="sx-elim-h is-safe">כולם ממשיכים!</div>}
            </div>
          )}
        </aside>
      )}

      <Field items={items} className={`${(inField ? field.crowd : crowd) ? 'is-crowd' : ''} ${revealed ? 'is-sized' : ''}`}>
        {ph >= 2 && <FireLine left={galW} />}
        {caption && <div key={caption} className="sx-caption" style={{ left: `${(galW + (W - PANEL_W * rem)) / 2}px` }}>{caption}</div>}
        {iceY != null && soft && ['back', 'front'].map((part) => (
          <GlassBlades key={part} part={part} up={showIce} left={galW} top={iceY} width={W - galW - (PANEL_W + 0.6) * rem} height={H} rem={rem} />
        ))}
        {iceY != null && !soft && (
          <div className={`sx-ice ${showIce ? 'is-up' : ''}`} style={{ left: galW, top: `${iceY}px` }}>
            <i className="sx-ice-edge" />
          </div>
        )}
      </Field>
    </div>
  );
}

function trayLabel(type, stage, all) {
  if (stage === 'closed' || stage === 'est_closed') return all ? '✓ כולם ענו' : '⏱ הזמן נגמר';
  if (type === 'poll') return stage === 'est_open' ? '🎯 העריכו' : '🗳 הצביעו';
  return '📞 ענו';
}

// גוף כרטיס השאלה לפי השלב
function OpenBody({ q, stage, state, serverNow }) {
  const pre = PRE_STAGES.includes(stage);
  // שאלת מילה (וגם בום מילה בשלב ההצגה): משבצות המילה ולוח 9 האותיות
  if (q.type === 'word' || q.board?.tiles?.length) return <WordOpen q={q} stage={stage} />;
  if (q.type === 'number') {
    return (
      <div className="sx-numhint">
        {q.unit && <span className="sx-unit">{q.unit}</span>}
        <KeyHint stage={stage} what={<>מספר ואחריו סולמית <b>#</b></>} />
      </div>
    );
  }
  if (q.type === 'poll' && (stage === 'est_open' || stage === 'est_closed' || stage === 'est_show')) {
    return <div className="sx-numhint"><KeyHint stage={stage} what={<>אחוז (0–100) ואחריו סולמית <b>#</b></>} /></div>;
  }
  const opts = q.options || [];
  if (stage === 'options' && state.pre?.tour) return <OptionTour q={q} pre={state.pre} serverNow={serverNow} paused={!!state.paused} />;
  if (!opts.length) return null; // show (לפני האפשרויות) / בום
  return (
    <>
      {hasOptMedia(opts) ? <MediaOptions opts={opts} inert={pre} /> : <div className={`sx-optgrid ${opts.length > 2 ? 'is-2col' : ''} ${pre ? 'is-inert' : ''}`}>
        {opts.map((o, i) => <OptionCard key={o.n} o={o} i={i} inert={pre} />)}
      </div>}
      <div className="sx-numhint sx-numhint-one"><KeyHint stage={stage} what="ספרה אחת" /></div>
    </>
  );
}

// שאלת מילה – בזמן המענה: הרמז (בכרטיס), משבצות ריקות ולוח האותיות. מקישים בדיוק n ספרות
function WordOpen({ q, stage }) {
  const b = q.board || {};
  const n = b.length || 0;
  return (
    <div className="sx-wordq">
      <div className="sx-wordq-side">
        <WordSlots n={n} latin={b.latin ?? isLatinWord(b.tiles)} label={`המילה · ${n} אותיות`} />
        <KeyHint stage={stage} what={<>{n} ספרות – לפי סדר האותיות</>} />
      </div>
      <LetterPad tiles={b.tiles} />
    </div>
  );
}

// שאלת מילה – בחשיפה: המילה מתהפכת במשבצות, ואיך מקישים אותה; מתחת – הניחושים (מקובצים לפי המילה), עם סימון לכל אות
const WORD_GROUPS = 5;
function WordAnswer({ q, state }) {
  const tiles = q.board?.tiles;
  const keys = keysOf(q.word, tiles);
  const groups = useMemo(() => {
    const m = new Map();
    for (const r of state.responses) {
      if (r.kind !== 'answer') continue;
      const text = r.text || (r.value != null ? wordFromKeys(r.value, tiles) : '');
      if (!text) continue;
      const pct = r.percent ?? Math.round((unit01(r.accuracy) ?? 0) * 100);
      const g = m.get(text) || { text, pct, n: 0 };
      g.n += 1;
      m.set(text, g);
    }
    return [...m.values()].sort((a, b) => b.pct - a.pct || b.n - a.n);
  }, [state.responses, tiles]);
  const shown = groups.slice(0, WORD_GROUPS);
  return (
    <>
      <div className="sx-truth sx-truth-word">
        <small>המילה</small>
        <FireWord word={q.word || ''} latin={q.board?.latin} />
        {keys && <span className="sx-truth-keys">מקישים <bdi dir="ltr">{keys.map((k) => k + 1).join(' ')}</bdi></span>}
      </div>
      {shown.length > 0 && (
        <div className="sx-wguess">
          <div className="sx-wguess-h">הניחושים</div>
          {shown.map((g, i) => (
            <div key={g.text} className="sx-wguess-row" style={{ '--c': heatColor(g.pct), '--p': g.pct / 100, '--i': i }}>
              <HeatWord text={g.text} pct={g.pct} />
              {g.n > 1 && <span className="sx-wguess-n" dir="ltr">×{g.n}</span>}
              <span className="sx-wguess-bar" aria-hidden><i /></span>
              <b>{g.pct}%</b>
              <small className="sx-wguess-band">{bandOf(g.pct)?.name}</small>
            </div>
          ))}
          {groups.length > shown.length && <div className="sx-wguess-more">ועוד {groups.length - shown.length} ניחושים שונים</div>}
        </div>
      )}
    </>
  );
}

function AnswerBlock({ q, state }) {
  if (q.type === 'word') return <WordAnswer q={q} state={state} />;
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
  if (hasOptMedia(opts)) return <MediaOptions opts={opts} revealed />;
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
