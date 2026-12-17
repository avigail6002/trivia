import { Fragment } from 'react';
import { ELIM_PER_CHAPTER, MODES, QTYPES, baseType, isBoomKind, isOpenKind, isTeamKind, kindOf, modeOf } from './heat.js';

// "הסוג בפועל" של פריט: שאלת מספר / מילה לפי האופן שלה במשחק (בום / ניחוש אישי / ניחוש קבוצתי) – docs/SPEC-modes.md §3
const rawType = (it) => it?.question?.type ?? it?.type;
const rawMode = (it) => it?.mode ?? it?.question?.mode;
const qtype = (it) => kindOf(rawType(it), rawMode(it));
// שם הפריט לתצוגה: בשאלת מספר / מילה – גם האופן
const itemLabel = (it) => {
  const t = rawType(it);
  if (!isOpenKind(t)) return QTYPES[qtype(it)]?.label || '';
  return `${QTYPES[baseType(t)].label} · ${MODES[modeOf(t, rawMode(it))].label}`;
};

// חלוקה לפרקים: לפי השדה chapter של כל פריט (פרקים מפורשים מהעורך).
// פריטים בלי chapter (משחק ישן) – כל שאלת בום סוגרת פרק, והשאלה שאחריה פותחת פרק חדש
export function groupChapters(list = []) {
  if (list.length && list.every((it) => Number.isInteger(it.chapter))) {
    const groups = [];
    list.forEach((it) => {
      const last = groups[groups.length - 1];
      if (last && last.chapter === it.chapter) last.items.push(it);
      else groups.push({ number: groups.length + 1, chapter: it.chapter, items: [it] });
    });
    return groups.map((g) => ({ ...g, ...chapterStatus(g.items) }));
  }
  const groups = [{ number: 1, items: [] }];
  list.forEach((it, i) => {
    groups[groups.length - 1].items.push(it);
    if (isBoomKind(qtype(it)) && i < list.length - 1) groups.push({ number: groups.length + 1, items: [] });
  });
  return groups.map((g) => ({ ...g, ...chapterStatus(g.items) }));
}

// מצב פרק: כמה שאלות הדחה (עד הבום האחרון), כמה בומים, האם נגמר בבום, ואזהרות ידידותיות.
// elim=false – פרק בלי הדחות: כל בום הוא דו־קרב בין שחקנים מוגרלים, אין דרישות מבנה.
// שאלה קבוצתית אינה שאלת הדחה ואינה בום: לא נספרת ב-elimQs / questions (נספרת לחוד ב-teams)
export function chapterStatus(items = [], elim = true) {
  const boomIdx = items.map((it, i) => (isBoomKind(qtype(it)) ? i : -1)).filter((i) => i >= 0);
  const booms = boomIdx.length;
  const lastBoom = booms ? boomIdx[booms - 1] : -1;
  const scored = (it) => !isBoomKind(qtype(it)) && !isTeamKind(qtype(it));   // שאלה רגילה (מנוקדת בפרק)
  const elimQs = items.filter((it, i) => scored(it) && i < lastBoom).length;
  const questions = items.filter(scored).length;
  const teams = items.filter((it) => isTeamKind(qtype(it))).length;
  const teamOnly = items.length > 0 && teams === items.length;   // פרק קבוצתי: בלי הדחות ובלי מנצח בפרק
  const endsWithBoom = items.length > 0 && isBoomKind(qtype(items[items.length - 1]));
  const after = lastBoom >= 0 ? items.slice(lastBoom + 1) : [];
  const teamsAfter = after.filter((it) => isTeamKind(qtype(it))).length;   // שאלות קבוצתיות אחרי הבום האחרון
  const warnings = [];
  const out = { elimQs, questions, teams, teamOnly, booms, lastBoom, endsWithBoom, teamsAfter };
  if (!items.length || !elim || teamOnly) return { ...out, ok: items.length > 0, warnings };
  if (!booms) {
    warnings.push('בפרק עם הדחות צריך שאלת בום 💥 (או שדה מוקשים 💣) – אליה מכוונות ההדחות. בלעדיה לא יהיו הדחות, והמנצח בפרק ייקבע לפי הניקוד (או סמנו "בלי הדחות").');
  } else {
    if (elimQs === 0) warnings.push('אין שאלות הדחה לפני הבום האחרון – כל השחקנים יגיעו ישר אליו.');
    else if (elimQs < ELIM_PER_CHAPTER) warnings.push(`יש רק ${elimQs} שאלות הדחה לפני הבום האחרון (מומלץ ${ELIM_PER_CHAPTER}) – ההדחות יהיו חדות יותר בכל שאלה.`);
    else if (elimQs > ELIM_PER_CHAPTER) warnings.push(`יש ${elimQs} שאלות הדחה (מומלץ ${ELIM_PER_CHAPTER}) – הפרק יהיה ארוך יותר.`);
    if (teamsAfter) {
      warnings.push(`${teamsAfter === 1 ? 'ניחוש קבוצתי נמצא' : `${teamsAfter} ניחושים קבוצתיים נמצאים`} אחרי הבום האחרון – הבום כבר לא יכריע את הפרק (הוא יהפוך לדו־קרב בונוס). מומלץ להזיז ${teamsAfter === 1 ? 'אותו' : 'אותם'} לפני הבום, או לפרק נפרד.`);
    }
    if (after.length > teamsAfter) warnings.push('אחרי הבום האחרון יש עוד שאלות: בהן כבר אין הדחות, והמנצח בפרק ייקבע לפי הניקוד בפרק.');
  }
  return { ...out, ok: warnings.length === 0, warnings };
}

// סיכום מילולי של רצף המשחק: "2 פרקים · 14 שאלות"
export function modeSummary(items = []) {
  if (!items.length) return '';
  const groups = groupChapters(items);
  const booms = items.filter((it) => isBoomKind(qtype(it))).length;
  const teams = items.filter((it) => isTeamKind(qtype(it))).length;
  const parts = [];
  if (groups.length > 1 || booms) parts.push(groups.length === 1 ? 'פרק אחד' : `${groups.length} פרקים`);
  parts.push(items.length === 1 ? 'שאלה אחת' : `${items.length} שאלות`);
  if (teams) parts.push(teams === 1 ? '🔥❄ ניחוש קבוצתי אחד' : `🔥❄ ${teams} ניחושים קבוצתיים`);
  if (!booms) parts.push('בלי בום');
  return parts.join(' · ');
}

// פס תצוגה מקדימה של רצף המשחק: אייקון לכל פריט, מפרידים בין פרקים
export function FlowStrip({ items = [], chapters = [], current = -1, compact = false, onPick }) {
  const titles = Object.fromEntries((chapters || []).map((c) => [String(c.number), c.title]));
  // מספר פרק לכל פריט – לפי החלוקה לפרקים (השדה chapter אם קיים, אחרת לפי הבומים)
  const withCh = groupChapters(items).flatMap((g) => g.items.map((it) => ({ it, c: g.number })));
  let k = 0;
  return (
    <div className={`flow-strip ${compact ? 'compact' : ''}`} aria-label="רצף המשחק">
      {withCh.map(({ it, c }, i) => {
        const t = qtype(it);
        const m = QTYPES[t];
        const newChapter = i === 0 || withCh[i - 1].c !== c;
        if (newChapter) k = 0;
        const iconOnly = isBoomKind(t) || isTeamKind(t);   // בום / שדה מוקשים / ניחוש קבוצתי – אייקון במקום מספר
        if (!iconOnly) k += 1;
        const chTitle = titles[String(c)];
        return (
          <Fragment key={it.key ?? `${it.position}-${i}`}>
            {newChapter && (
              <span className="flow-chapter">
                {compact ? `פ${c}` : (chTitle || `פרק ${c}`)}
              </span>
            )}
            <button
              type="button"
              className={`flow-dot type-${t} ${isTeamKind(t) ? 'is-team' : ''} ${it.played ? 'played' : ''} ${i === current ? 'current' : ''}`}
              title={`${i + 1}. ${itemLabel(it)}${it.question?.text ? ' – ' + it.question.text : ''}`}
              onClick={onPick ? () => onPick(i, it) : undefined}
              tabIndex={onPick ? 0 : -1}
            >
              {iconOnly ? m.icon : <span className="flow-n">{k}</span>}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}
