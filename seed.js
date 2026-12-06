// נתוני דוגמה: מכניס שאלות מכל ארבעת הסוגים רק אם מאגר השאלות ריק. הפעלה: npm run seed
const { db } = require('./db');
const Q = require('./services/questions');

// אמריקאית מדורגת: [שאלה, קטגוריה, [[תשובה, אחוז], ...]]
const choice = [
  ['כמה שנים הלכו בני ישראל במדבר?', 'תנ"ך', [['40', 100], ['39', 80], ['50', 40], ['20', 10]]],
  ['כמה ספרים יש בתנ"ך?', 'תנ"ך', [['24', 100], ['22', 60], ['30', 30], ['12', 5]]],
  ['כמה שבטים היו בעם ישראל?', 'תנ"ך', [['12', 100], ['13', 80], ['10', 40], ['7', 5]]],
  ['כמה פרשיות יש בתורה?', 'תנ"ך', [['54', 100], ['53', 85], ['50', 60], ['30', 15]]],
  ['מי היה המלך הראשון של ישראל?', 'תנ"ך', [['שאול', 100], ['דוד', 50], ['שלמה', 20], ['רחבעם', 0]]],
  ['כמה רגליים יש לעכביש?', 'טבע', [['8', 100], ['10', 50], ['6', 60], ['4', 10]]],
  ['איזה כוכב לכת הוא הגדול במערכת השמש?', 'טבע', [['צדק', 100], ['שבתאי', 70], ['נפטון', 30], ['מאדים', 0]]],
  ['כמה מסכתות יש בששה סדרי משנה?', 'משנה', [['63', 100], ['60', 75], ['70', 50], ['40', 15]]],
];

// מספרית: [שאלה, קטגוריה, ערך אמת, יחידה, סולם, גבול טעות]
const number = [
  ['כמה פסוקים יש בתורה?', 'תנ"ך', 5845, 'פסוקים', 'percent', 100],
  ['כמה שנים חי מתושלח?', 'תנ"ך', 969, 'שנים', 'percent', 100],
  ['כמה מצוות יש בתורה?', 'תנ"ך', 613, 'מצוות', 'percent', 100],
  ['בן כמה היה אברהם אבינו כשנפטר?', 'תנ"ך', 175, 'שנים', 'linear', 100],
  ['כמה אמה היה אורך התיבה של נח?', 'תנ"ך', 300, 'אמות', 'percent', 100],
  ['באיזו טמפרטורה רותחים מים בסולם פרנהייט?', 'טבע', 212, 'מעלות פרנהייט', 'linear', 150],
  ['מה המרחק הממוצע מכדור הארץ לשמש?', 'טבע', 150, 'מיליוני קילומטרים', 'log', 10],
  ['מה גובה הר החרמון?', 'גאוגרפיה', 2814, 'מטרים', 'percent', 100],
];

// סקר: [שאלה, קטגוריה, תשובות, על איזו תשובה שואלים "כמה אחוז בחרו"]
const polls = [
  ['איזה מאכל שבת הכי טעים?', 'סקרים', ['חמין', 'קוגל', 'דגים', 'סלטים'], 1],
  ['איזו עונה בשנה הכי נעימה?', 'סקרים', ['קיץ', 'סתיו', 'חורף', 'אביב'], 4],
  ['מה אתם מעדיפים לשתות בבוקר?', 'סקרים', ['קפה', 'תה', 'מים', 'מיץ'], 1],
];

// בום: [שאלה, יעד (null = הגרלה), ראשוני]
const booms = [
  ['המערכת בחרה מספר ראשוני בן ארבע ספרות – מצאו אותו', null, 1],
  ['המערכת בחרה מספר סודי בן ארבע ספרות – מצאו אותו', null, 0],
];

function seed() {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM questions').get();
  if (n > 0) {
    console.log(`במאגר כבר יש ${n} שאלות. לא הוכנסו נתוני דוגמה.`);
    return 0;
  }
  const inputs = [
    ...choice.map(([text, category, opts]) => ({
      text, category, type: 'choice', options: opts.map(([t, percent]) => ({ text: t, percent })),
    })),
    ...number.map(([text, category, answer_value, unit, scale, tolerance]) => ({
      text, category, type: 'number', answer_value, unit, scale, tolerance,
    })),
    ...polls.map(([text, category, opts, ask_option]) => ({
      text, category, type: 'poll', options: opts.map((t) => ({ text: t })), ask_option,
    })),
    ...booms.map(([text, target, target_prime]) => ({ text, category: 'בום', type: 'boom', target, target_prime })),
  ];
  db.exec('BEGIN');
  try {
    for (const input of inputs) {
      const { q, errors } = Q.validate(input);
      if (errors.length) throw new Error(`${input.text}: ${errors.join(' · ')}`);
      Q.insertQuestion(q);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  console.log(`הוכנסו ${inputs.length} שאלות דוגמה (${choice.length} אמריקאיות, ${number.length} מספריות, `
    + `${polls.length} סקר, ${booms.length} בום).`);
  return inputs.length;
}

if (require.main === module) seed();

module.exports = { seed };
