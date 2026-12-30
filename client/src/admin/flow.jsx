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

// רצף הערב: אריח אחיד לכל שאלה – האייקון אומר מה הסוג, והמספר זהה למספר ברשימה שמתחת.
// לכל פרק שורה משלו, ובסוף מקרא רק לסוגים שיש במשחק הזה
export function FlowStrip({ items = [], chapters = [], onPick }) {
  const titles = Object.fromEntries((chapters || []).map((c) => [String(c.number), c.title]));
  let no = 0;
  // האייקון: בום, שדה מוקשים וניחוש קבוצתי לפי האופן; השאר לפי סוג השאלה
  const iconOf = (it) => { const t = qtype(it); return isBoomKind(t) || isTeamKind(t) ? t : baseType(rawType(it)); };
  const kinds = [...new Map(items.map((it) => { const k = QTYPES[iconOf(it)]; return [k?.icon, k]; })).values()].filter(Boolean);
  return (
    <div className="flow-strip" role="group" aria-label="רצף המשחק">
      {groupChapters(items).map((g) => (
        <div className="flow-row" key={g.number}>
          <span className="flow-chapter"><b>פרק {g.number}</b>{titles[String(g.chapter ?? g.number)] && <span>{titles[String(g.chapter ?? g.number)]}</span>}</span>
          <div className="flow-dots">
            {g.items.map((it) => {
              no += 1;
              const i = no - 1;
              return (
                <button
                  key={it.key ?? `${it.position}-${i}`} type="button"
                  className={`flow-dot ${it.played ? 'played' : ''}`}
                  title={`${no}. ${itemLabel(it)}${it.question?.text ? ' – ' + it.question.text : ''}`}
                  onClick={() => onPick?.(i, it)}
                >
                  <span aria-hidden="true">{QTYPES[iconOf(it)]?.icon}</span><b>{no}</b>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <p className="flow-legend">{kinds.map((k) => <span key={k.label}>{k.icon} {k.label}</span>)}</p>
    </div>
  );
}
