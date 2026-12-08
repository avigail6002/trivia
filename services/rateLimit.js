// הגבלת ניסיונות בזיכרון (לפי IP / מייל / חשבון). מתאפס באתחול השרת – מספיק נגד ניחוש אוטומטי
const buckets = new Map(); // `${bucket}|${key}` -> [זמנים]

function recent(id, windowMs) {
  const now = Date.now();
  const list = (buckets.get(id) || []).filter((t) => now - t < windowMs);
  if (list.length) buckets.set(id, list);
  else buckets.delete(id);
  return list;
}

// האם עבר את המגבלה (בלי לרשום ניסיון)
function blocked(bucket, key, limit, windowMs) {
  return recent(`${bucket}|${key}`, windowMs).length >= limit;
}

// רושם ניסיון. מחזיר true אם עדיין בתוך המגבלה
function hit(bucket, key, limit, windowMs) {
  const id = `${bucket}|${key}`;
  const list = recent(id, windowMs);
  list.push(Date.now());
  buckets.set(id, list);
  return list.length <= limit;
}

function reset(bucket, key) {
  buckets.delete(`${bucket}|${key}`);
}

// ניקוי רשומות ישנות (שעתיים) פעם בעשר דקות
setInterval(() => {
  const now = Date.now();
  for (const [id, list] of buckets) if (!list.length || now - list[list.length - 1] > 2 * 3600 * 1000) buckets.delete(id);
}, 10 * 60 * 1000).unref();

module.exports = { blocked, hit, reset };
