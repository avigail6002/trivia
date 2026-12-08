import { Fragment } from 'react';
import { ELIM_PER_CHAPTER, QTYPES, typeOf } from './heat.js';

const qtype = (it) => typeOf(it?.question?.type ?? it?.type);

// פרקים נגזרים מהסדר: כל שאלת בום סוגרת פרק, והשאלה שאחריה פותחת פרק חדש
export function groupChapters(list = []) {
  const groups = [{ number: 1, items: [] }];
  list.forEach((it, i) => {
    groups[groups.length - 1].items.push(it);
    if (qtype(it) === 'boom' && i < list.length - 1) groups.push({ number: groups.length + 1, items: [] });
  });
  return groups.map((g) => ({ ...g, ...chapterStatus(g.items) }));
}

// מצב פרק: כמה שאלות הדחה, האם נגמר בבום, ואזהרות ידידותיות
export function chapterStatus(items = []) {
  const elim = items.filter((it) => qtype(it) !== 'boom').length;
  const booms = items.filter((it) => qtype(it) === 'boom').length;
  const endsWithBoom = items.length > 0 && qtype(items[items.length - 1]) === 'boom';
  const warnings = [];
  if (!items.length) return { elim, endsWithBoom, ok: false, warnings };
  if (!endsWithBoom) warnings.push('הפרק לא נגמר בשאלת בום 💥 – הוסיפו שאלת בום בסופו, אחרת לא יהיה מנצח בפרק ולא יהיו בו הדחות.');
  if (booms === 0 || endsWithBoom) {
    if (elim === 0) warnings.push('אין בפרק שאלות הדחה – כל השחקנים יגיעו ישר לבום.');
    else if (elim < ELIM_PER_CHAPTER) warnings.push(`יש רק ${elim} שאלות הדחה (מומלץ ${ELIM_PER_CHAPTER}) – ההדחות יהיו חדות יותר בכל שאלה.`);
    else if (elim > ELIM_PER_CHAPTER) warnings.push(`יש ${elim} שאלות הדחה (מומלץ ${ELIM_PER_CHAPTER}) – הפרק יהיה ארוך יותר.`);
  }
  return { elim, endsWithBoom, ok: warnings.length === 0, warnings };
}

// סיכום מילולי של רצף המשחק: "2 פרקים · 14 שאלות"
export function modeSummary(items = []) {
  if (!items.length) return '';
  const groups = groupChapters(items);
  const booms = items.filter((it) => qtype(it) === 'boom').length;
  const parts = [];
  if (groups.length > 1 || booms) parts.push(groups.length === 1 ? 'פרק אחד' : `${groups.length} פרקים`);
  parts.push(items.length === 1 ? 'שאלה אחת' : `${items.length} שאלות`);
  if (!booms) parts.push('בלי בום');
  return parts.join(' · ');
}

// פס תצוגה מקדימה של רצף המשחק: אייקון לכל פריט, מפרידים בין פרקים
export function FlowStrip({ items = [], chapters = [], current = -1, compact = false, onPick }) {
  const titles = Object.fromEntries((chapters || []).map((c) => [String(c.number), c.title]));
  // מספר פרק לכל פריט – לפי השדה chapter אם קיים, אחרת לפי הבומים
  let ch = 1;
  const withCh = items.map((it, i) => {
    const c = it.chapter ?? ch;
    if (qtype(it) === 'boom' && i < items.length - 1) ch += 1;
    return { it, c };
  });
  let k = 0;
  return (
    <div className={`flow-strip ${compact ? 'compact' : ''}`} aria-label="רצף המשחק">
      {withCh.map(({ it, c }, i) => {
        const t = qtype(it);
        const m = QTYPES[t];
        const newChapter = i === 0 || withCh[i - 1].c !== c;
        if (newChapter) k = 0;
        if (t !== 'boom') k += 1;
        const chTitle = titles[String(c)];
        return (
          <Fragment key={it.key ?? `${it.position}-${i}`}>
            {newChapter && (
              <span className="flow-chapter" title={chTitle || `פרק ${c}`}>
                {compact ? `פ${c}` : (chTitle || `פרק ${c}`)}
              </span>
            )}
            <button
              type="button"
              className={`flow-dot type-${t} ${it.played ? 'played' : ''} ${i === current ? 'current' : ''}`}
              title={`${i + 1}. ${m.label}${it.question?.text ? ' – ' + it.question.text : ''}`}
              onClick={onPick ? () => onPick(i, it) : undefined}
              tabIndex={onPick ? 0 : -1}
            >
              {t === 'boom' ? m.icon : <span className="flow-n">{k}</span>}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}
