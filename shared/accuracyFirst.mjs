// הנכונות קודמת למהירות – משותף לשרת (services/scoring.js) ולהדגמה (client/src/screen/demo.js).
//
// בניקוד (85% דיוק + 15% מהירות) מי שענה מהר היה יכול לעקוף בנקודות את מי שדייק ממנו וענה לאט.
// כאן משלימים נקודות למי שדייק יותר, עד מעט מעל כל מי שדייק פחות ממנו. אף אחד לא מאבד נקודות.
// בין מי שדייקו בדיוק אותו דבר – המהיר נשאר ראשון.
//
// rows: [{ accuracy (0..1), points }] – התשובות לשאלה אחת. points מתעדכן במקום; מוחזרות השורות שהשתנו.
const EPS = 1e-9;
const MAX_POINTS = 1000;

export function accuracyFirst(rows) {
  const groups = []; // מהפחות מדויק למדויק ביותר
  for (const r of [...rows].sort((a, b) => a.accuracy - b.accuracy)) {
    const g = groups[groups.length - 1];
    if (g && r.accuracy - g.accuracy <= EPS) g.rows.push(r);
    else groups.push({ accuracy: r.accuracy, rows: [r] });
  }
  const changed = [];
  let top = -Infinity; // הניקוד הגבוה ביותר של מי שדייק פחות
  groups.forEach((g, i) => {
    if (i > 0) {
      // עד נקודה אחת לכל דרגת דיוק, ובלי לעבור את 1000 גם כשיש הרבה דרגות
      const step = Math.min(1, (MAX_POINTS - top) / (groups.length - i + 1));
      for (const r of g.rows) {
        if (r.points > top + step) continue;
        r.points = Math.max(r.points, top + (step / 2) * (1 + r.points / MAX_POINTS));
        changed.push(r);
      }
    }
    top = Math.max(top, ...g.rows.map((r) => r.points));
  });
  return changed;
}
