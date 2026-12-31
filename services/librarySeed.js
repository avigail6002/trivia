// מאגר המשחקים והשאלות המוכנים (shared/ready-library.json, ready-library-2.json עד ready-library-4.json) – לניהול בלבד, נפרד מהמאגר האישי של המנהלת.
// נכנס פעם אחת ולא מפורסם: כל משחק ורשימה מחכים לאישור. מה שנמחק או נערך לא חוזר
const settings = require('./settings');
const ideas = require('./ideas');
const landing = require('./landing');
const Q = require('./questions');

// שאלה קצרה מהקובץ → שאלה רגילה. a: התשובה הראשונה נכונה, והמקום שלה מתחלף לפי המספר הסידורי
function expand(s, n) {
  const base = { text: s.q, category: s.category, difficulty: s.difficulty || 2 };
  // שאלה אישית: בלי תשובה, הזוג או הלקוח משלימים אותה לפני המשחק
  if (s.fill && s.opts) return { ...base, type: 'choice', needs_edit: 1, time_limit_sec: 20, options: s.opts.map((text) => ({ text, percent: 0 })) };
  if (s.fill) return { ...base, type: 'number', needs_edit: 1, answer_value: null, unit: s.u || '', time_limit_sec: 30, mode: 'individual' };
  if (s.a) {
    const at = (n * 7 + s.q.length) % s.a.length;
    const wrong = s.a.slice(1);
    const list = [...wrong.slice(0, at), s.a[0], ...wrong.slice(at)];
    // clip: שאלת האזנה שמחכה לקטע מהמנהלת
    return { ...base, type: 'choice', ...(s.clip ? { needs_edit: 1 } : {}), time_limit_sec: s.clip ? 20 : 15, options: list.map((text) => ({ text, percent: text === s.a[0] ? 100 : 0 })) };
  }
  if (s.n != null) return { ...base, type: 'number', answer_value: s.n, unit: s.u || '', scale: s.scale, tolerance: s.tol, time_limit_sec: 20, mode: s.mode || 'individual' };
  if (s.word) return { ...base, type: 'word', word: s.word, decoys: s.decoys, time_limit_sec: 40, mode: 'individual' };
  if (s.poll) return { ...base, type: 'poll', options: s.poll, ask_option: 1, time_limit_sec: 15 };
  if (s.ok) {
    const list = s.ok.map((text) => ({ text, ok: 1 }));
    s.no.forEach(([text, why], i) => list.splice(i * 3 + ((n + i) % 3), 0, { text, ok: 0, why }));
    return { ...base, type: 'mines', options: list };
  }
  return { ...base, type: 'boom', target: null };
}

// פעם אחת לכל קובץ (key ב-app_settings)
function seedOnce(key, seed, after) {
  if (settings.getJson(key, null)) return;
  const add = (packId, s, n, sort, chapter) => {
    const item = expand(s, n);
    const { q, errors } = Q.validate(item);
    if (errors.length) throw new Error(`${key}: ${s.q} – ${errors.join(', ')}`);
    ideas.insertIdea(packId, q, sort, chapter, item.mode || null);
  };
  require('./game').tx(() => {
    const ids = {};
    for (const g of seed.games) {
      const chapter_titles = Object.fromEntries(g.chapters.map((c, i) => [i + 1, c.title]));
      const pack = ideas.createPack({ title: g.title, description: g.description, category: g.category, active: 0, sort: null, kind: 'game', chapter_titles });
      if (g.key) ids[g.key] = pack.id;
      const more = { category: g.question_category || g.category, difficulty: g.difficulty };
      let n = 0;
      g.chapters.forEach((c, i) => c.questions.forEach((s) => { n += 1; add(pack.id, { ...s, ...more }, n, n, i + 1); }));
      // במשחק של שאלות אישיות אין שאלת טעימה (tease_id 0): אין לה תשובה עד שמשלימים
      const personal = g.chapters.some((c) => c.questions.some((s) => s.fill));
      ideas.setBoost(pack.id, {
        on: false, home: false, label: g.label || '', free_players: g.free_players || 0,
        promo: { title: g.title, text: g.promo_text || g.description, ...(personal ? { tease_id: 0 } : {}) },
      });
    }
    for (const l of seed.lists) {
      const pack = ideas.createPack({ title: l.title, description: l.description, category: l.category, active: 0, sort: null, kind: 'list' });
      l.questions.forEach((s, i) => add(pack.id, { ...s, category: l.category }, i + 1, i + 1, null));
    }
    after?.(ids);
    settings.setJson(key, { done: true });
  });
}

// ניסיון חינם לשניים שעוד לא קיבל נוסח משלו – "משחק לשניים חינם" (נערך ב"מחירים וחבילות")
function trialText() {
  const l = landing.get();
  if (settings.get('trial_players') === 2 && !l.text['pricing.trial.title'] && !l.text['pricing.trial.meta']) {
    landing.save({ ...l, text: { ...l.text, 'pricing.trial.title': 'משחק לשניים חינם', 'pricing.trial.meta': 'לשני משתתפים' } });
  }
}

// כותרת משותפת למשחקי העונה, יחד עם המשחק שכבר קיים. המשחק הקיים נשאר מובלט בדיוק איפה שהוא מובלט עכשיו,
// והחדשים מצטרפים אליו כשהמנהלת מאשרת אותם. כבר יש כותרת כזו, או שהתאריך עבר – לא נוגעים
function seasonGroup(g, ids) {
  const groups = require('./packGroups');
  const today = require('../tz').localDate();
  if (g.until < today || groups.list().some((x) => x.title === g.title)) return;
  const old = ideas.listPacks({ activeOnly: false, kind: 'game' }).find((p) => p.title === g.with);
  if (old?.promo.group) return;
  const ended = Boolean(old?.boost_until && old.boost_until < today);   // ההבלטה של הקיים נגמרה – לא מחדשים אותה
  groups.save(null, {
    title: g.title, text: g.text, label: old?.boost_label || g.label, until: old && !ended ? old.boost_until || '' : g.until,
    on: old ? old.boosted : true, home: old ? old.home && !ended : true, ids: [...(old ? [old.id] : []), ...g.keys.map((k) => ids[k])],
  });
}

function run() {
  seedOnce('library_seed_1', require('../shared/ready-library.json'), trialText);
  const more = require('../shared/ready-library-2.json');
  seedOnce('library_seed_2', more, (ids) => seasonGroup(more.group, ids));
  seedOnce('library_seed_3', require('../shared/ready-library-3.json'));
  seedOnce('library_seed_4', require('../shared/ready-library-4.json'));   // מוזיקה חסידית
}

module.exports = { run };
