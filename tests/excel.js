// אקסל: ייבוא שאלות (כותרות בשורה 1), קובץ שחקנים (תבנית, קריאה, הוספה עם אייקון וצבע), ובחירת אייקון על ידי המנחה.
// מסד זמני ופורט 3979 – לא נוגע במסד האמיתי. הפעלה: node tests/excel.js
const FIRE_COLOR = require('../shared/icons.json')[0].c;   // הצבע של אייקון 1 (🔥)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { readRows, writeXlsx, zip } = require('../services/sheet');

const ROOT = path.join(__dirname, '..');
const PORT = 3979;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-excel-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', YEMOT_QUIET: '1', PUBLIC_URL: 'http://app.test',
  BREVO_API_KEY: '', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push(Boolean(c)); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d)?.slice(0, 900)}`); };

class Client {
  constructor() { this.cookie = ''; }
  async api(method, url, body) {
    const opts = { method, headers: { cookie: this.cookie } };
    if (body instanceof FormData) opts.body = body;
    else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
    const res = await fetch(BASE + url, opts);
    const set = res.headers.getSetCookie();
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const buffer = Buffer.from(await res.arrayBuffer());
    const out = { status: res.status, headers: res.headers, buffer };
    try { out.data = JSON.parse(buffer.toString('utf8')); } catch { out.data = null; }
    return out;
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
  put(u, b = {}) { return this.api('PUT', u, b); }
  upload(u, content, name = 'file.xlsx', type = '') {
    const fd = new FormData();
    fd.append('file', new Blob([content], { type }), name);
    return this.api('POST', u, fd);
  }
}

// שיחה מימות: מחייג, מקיש את הקוד, ואפשר להמשיך ללחוץ
class Phone {
  constructor(phone, callId) { this.base = [['ApiCallId', callId], ['ApiPhone', phone], ['token', 'tok']]; this.pairs = []; }
  async send() {
    this.last = await (await fetch(`${BASE}/yemot?${new URLSearchParams([...this.base, ...this.pairs])}`)).text();
    this.lastVar = (this.last.match(/read=[^=]*=([^,]+),/) || [])[1];
    return this.last;
  }
  press(v) { if (this.lastVar) this.pairs.push([this.lastVar, String(v)]); return this.send(); }
  async join(code) { await this.send(); return this.press(code); }
  // ממשיך (בלי להקיש) עד שהשיחה מגיעה לבחירת האייקון
  async untilIcon() {
    for (let i = 0; i < 6 && !/^icon_/.test(this.lastVar || ''); i++) await this.press('None');
    return this.lastVar;
  }
}

// עברית בקידוד הישן של אקסל (windows-1255)
const win1255 = (s) => Buffer.from([...s].map((ch) => {
  const c = ch.codePointAt(0);
  return c >= 0x5d0 && c <= 0x5ea ? c - 0x5d0 + 0xe0 : c;
}));
const xlsx = (rows, extra = {}) => writeXlsx({ sheets: [{ name: 'גיליון', rows, ...extra }] });
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a2dd1f0b0000000049454e44ae426082', 'hex');

// קובץ כמו של אקסל אמיתי (ותוכנות אחרות): מחרוזות משותפות עם עיצוב חלקי, קידומות, תאים חסרים, אחוזים,
// גיליון מוסתר ראשון, ושם קובץ שאינו sheet1
function trickyXlsx() {
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';
  return zip([
    ['_rels/.rels', `<?xml version="1.0"?><Relationships xmlns="${pkg}"><Relationship Id="a" Type="${rel}/officeDocument" Target="/xl/book.xml"/></Relationships>`],
    ['xl/book.xml', `<x:workbook xmlns:x="${main}" xmlns:q="${rel}"><x:sheets><x:sheet name="מוסתר" sheetId="1" state="hidden" q:id="r1"/><x:sheet name="ראשון" sheetId="9" q:id="r2"/></x:sheets></x:workbook>`],
    ['xl/_rels/book.xml.rels', `<Relationships xmlns="${pkg}"><Relationship Id="r1" Type="${rel}/worksheet" Target="worksheets/hidden.xml"/><Relationship Id="r2" Type="${rel}/worksheet" Target="/xl/worksheets/data7.xml"/>`
      + `<Relationship Id="r3" Type="${rel}/sharedStrings" Target="strings.xml"/><Relationship Id="r4" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<x:styleSheet xmlns:x="${main}"><x:numFmts count="2"><x:numFmt numFmtId="170" formatCode="0.0%"/><x:numFmt numFmtId="171" formatCode="0&quot;%&quot;"/></x:numFmts>`
      + '<x:cellStyleXfs><x:xf numFmtId="9"/></x:cellStyleXfs><x:cellXfs><x:xf numFmtId="0"/><x:xf numFmtId="9"/><x:xf numFmtId="170"/><x:xf numFmtId="171"/></x:cellXfs></x:styleSheet>'],
    ['xl/strings.xml', `<x:sst xmlns:x="${main}"><x:si><x:t>שאלה</x:t></x:si><x:si><x:r><x:rPr><x:b/></x:rPr><x:t xml:space="preserve">כמה </x:t></x:r><x:r><x:t>נרות &amp; &#1511;&#x5E0;&#x5D9;&#x5DD;?</x:t></x:r><x:rPh sb="0" eb="1"><x:t>הגייה</x:t></x:rPh></x:si></x:sst>`],
    ['xl/worksheets/hidden.xml', `<x:worksheet xmlns:x="${main}"><x:sheetData><x:row r="1"><x:c r="A1"><x:v>999</x:v></x:c></x:row></x:sheetData></x:worksheet>`],
    ['xl/worksheets/data7.xml', `<?xml version="1.0"?><!-- הערה --><x:worksheet xmlns:x="${main}"><x:sheetData>`
      + '<x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="F1" t="inlineStr"><x:is><x:t>יחידה</x:t></x:is></x:c></x:row>'
      + '<x:row r="3"/>'
      + '<x:row r="5"><x:c r="A5" t="s"><x:v>1</x:v></x:c><x:c r="D5"><x:v>15</x:v></x:c><x:c r="J5" t="b"><x:v>1</x:v></x:c><x:c r="K5" t="str"><x:f>"8"&amp;""</x:f><x:v>8</x:v></x:c><x:c r="L5" s="1"><x:v>1</x:v></x:c><x:c r="M5"><x:v>7</x:v></x:c><x:c r="N5" s="2"><x:v>0.56999999999999995</x:v></x:c><x:c r="O5"><x:v>6</x:v></x:c><x:c r="P5" s="3"><x:v>20</x:v></x:c></x:row>'
      + '<x:row r="8"><x:c r="A8" t="inlineStr"><x:is><x:t>שאלה שבורה</x:t></x:is></x:c></x:row></x:sheetData></x:worksheet>'],
  ]);
}

let child = null;
async function startServer() {
  child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: ENV, stdio: ['ignore', 'pipe', 'pipe'] });
  child.log = '';
  child.stdout.on('data', (d) => { child.log += d; });
  child.stderr.on('data', (d) => { child.log += d; });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) return; } catch { /* עוד לא עלה */ }
    await sleep(200);
  }
  throw new Error('server did not start');
}

const HEADER = 'שאלה,סוג (אמריקאית/מספרית/סקר/בום),קטגוריה,זמן מענה,ערך אמת / מספר בום,יחידה,סולם (percent/log/linear),גבול טעות,שואלים על תשובה (סקר),ראשוני (בום),תשובה 1,אחוז 1,תשובה 2,אחוז 2';
const q = (text, right = 100) => `${text},אמריקאית,כללי,15,,,,,,,כן,${right},לא,0`;
const XLS = Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(600)]);

async function questions(admin, anon) {
  const imp = async (content, name = 'q.csv') => (await admin.upload('/api/questions/import', content, name));
  let r = await imp(`﻿${HEADER}\r\n${q('ייבוא א')}\r\n\r\n${q('ייבוא שבור', 'x')}\r\n${q('ייבוא ב')}\r\n`);
  check('csv: header row is skipped, real line numbers (blank line counted)', r.data.inserted === 2 && r.data.errors.length === 1 && r.data.errors[0].line === 4, r.data);
  r = await imp(`"????","??? (????????/??????/???/???)","???????","??? ????","??? ??? / ???? ???","?????","???? (percent/log/linear)","???? ????","?????? ?? ????? (???)","?????? (???)","????? 1","???? 1","????? 2","???? 2"\r\n${q('ייבוא הרוס')}\r\n`);
  check('csv: destroyed header ("????") is not an error, rows use the new layout', r.data.inserted === 1 && r.data.errors.length === 0, r.data);
  r = await imp(`${q('ייבוא בלי כותרת')}\r\n${q('ייבוא בלי כותרת 2')}\r\n`);
  check('csv: no header – a valid first question is imported', r.data.inserted === 2 && r.data.errors.length === 0, r.data);
  r = await imp(`כמה אחוז מהשנה עברו?,אמריקאית,כללי,15,,,,,,,זמן,100,מקום,0\r\n`);
  check('csv: no header – a question that mentions "אחוז" / "זמן" is still a question', r.data.inserted === 1, r.data);
  r = await imp(`מאגר השאלות של הכיתה\r\n${q('ייבוא אחרי שורת שם')}\r\n`);
  check('csv: any other first row is skipped silently', r.data.inserted === 1 && r.data.errors.length === 0, r.data);
  r = await imp(Buffer.from('﻿' + `${HEADER}\r\n${q('ייבוא יוניקוד')}`.replace(/,/g, '\t'), 'utf16le'), 'q.txt');
  check('"Unicode Text" of Excel (UTF-16, tabs)', r.data.inserted === 1 && r.data.errors.length === 0, r.data);
  r = await imp(HEADER + '\r\n');
  check('only a header → nothing, no errors', r.status === 200 && r.data.inserted === 0 && r.data.errors.length === 0, r.data);

  r = await admin.get('/api/questions/template.xlsx');
  const rows = r.status === 200 ? readRows(r.buffer) : [];
  check('questions template.xlsx: 31 columns, an example of each of the 6 types', /spreadsheetml/.test(r.headers.get('content-type')) && /\.xlsx"/.test(r.headers.get('content-disposition')) && rows[0]?.cells.length === 31 && rows.length === 9, rows[0]);
  r = await imp(r.buffer, 'template.xlsx');
  check('questions template.xlsx is imported back without errors', r.data.inserted === 8 && r.data.errors.length === 0, r.data);
  r = await imp(trickyXlsx(), 'tricky.xlsx');
  check('xlsx: header skipped, real line number of a bad row', r.data.inserted === 1 && r.data.errors.length === 1 && r.data.errors[0].line === 8, r.data);
  const item = (await admin.get('/api/questions?q=' + encodeURIComponent('נרות'))).data.items[0];
  check('xlsx: rich text, entities, formula text, percent cells', item?.text === 'כמה נרות & קנים?'
    && JSON.stringify(item.options) === '[{"text":"8","percent":100},{"text":"7","percent":57},{"text":"6","percent":20}]', item);

  // ---------- קבצים לא תקינים ----------
  r = await imp(XLS, 'old.xls');
  check('old xls → friendly error', r.status === 400 && r.data.error === 'זהו קובץ אקסל ישן (xls). שמרו אותו כ-xlsx ונסו שוב', r.data);
  r = await imp(Buffer.concat([XLS, Buffer.from('EncryptedPackage', 'utf16le')]));
  check('password-protected file → friendly error', r.status === 400 && /סיסמה/.test(r.data.error), r.data);
  const good = xlsx([['שאלה'], ['א']]);
  for (const [name, bad] of [['cut in the middle', good.subarray(0, good.length - 300)], ['only a signature', Buffer.from('PK\x03\x04')], ['zip that is not Excel', zip([['a.txt', 'hello']])],
    ['broken content', Buffer.concat([good.subarray(0, 300), Buffer.alloc(good.length - 900, 7), good.subarray(good.length - 600)])], ['DTD', zip([['xl/workbook.xml', '<!DOCTYPE x [<!ENTITY a "b">]><workbook>&a;</workbook>']])],
    ['unclosed XML', zip([['xl/workbook.xml', '<workbook><sheet name="']])], ['binary file', PNG], ['web page saved as xls', '<html><table><tr><td>x</td></tr></table></html>']]) {
    r = await imp(bad, 'bad.xlsx');
    check(`bad file (${name}) → 400 in Hebrew`, r.status === 400 && /[א-ת]/.test(r.data.error), r);
  }
  const book = '<workbook xmlns:r="r"><sheets><sheet name="a" r:id="r1"/></sheets></workbook>';
  const bookRels = '<Relationships><Relationship Id="r1" Type="x/worksheet" Target="s.xml"/></Relationships>';
  const bomb = zip([['xl/workbook.xml', book], ['xl/_rels/workbook.xml.rels', bookRels], ['xl/s.xml', '<worksheet><sheetData>' + ' '.repeat(60e6) + '</sheetData></worksheet>']]);
  const started = Date.now();
  r = await imp(bomb, 'bomb.xlsx');
  check(`zip bomb (${Math.round(bomb.length / 1024)}KB → 60MB) → 400, quickly`, r.status === 400 && /גדול/.test(r.data.error) && Date.now() - started < 4000, r.data);
  r = await imp(zip([['xl/workbook.xml', book], ['xl/_rels/workbook.xml.rels', bookRels], ['xl/s.xml', `<worksheet><sheetData>${'<row><c><v>1</v></c></row>'.repeat(6000)}</sheetData></worksheet>`]]), 'rows.xlsx');
  check('too many rows → 400', r.status === 400 && /גדול/.test(r.data.error), r.data);
  r = await imp(Buffer.alloc(6 * 1024 * 1024, 65), 'big.csv');
  check('file over 5MB → 400', r.status === 400 && /5MB/.test(r.data.error), r);
  check('no file → 400', (await admin.post('/api/questions/import')).status === 400);
  check('anonymous → 401', (await anon.upload('/api/questions/import', good)).status === 401 && (await anon.get('/api/questions/template.xlsx')).status === 401);
}

// ייצוא המאגר לאקסל וייבוא שלו למאגר אחר: כל סוג, כל שדה – בדיוק אותה שאלה
async function exportImport(A, B, anon) {
  const mines = (safe, bad) => [...safe.map((text) => ({ text, ok: 1 })), ...bad.map(([text, why]) => ({ text, ok: 0, why }))];
  const QS = [
    { text: 'אמריקאית מלאה', type: 'choice', category: 'כללי', difficulty: 3, time_limit_sec: 20, show_sec: 4, options_sec: 6,
      options: [{ text: '8', percent: 100 }, { text: 'שמונה, בערך', percent: 57 }, { text: '=1+1', percent: 0 }] },
    { text: 'סקר', type: 'poll', category: 'סקרים', time_limit_sec: 15, ask_option: 2, options: [{ text: 'חמין' }, { text: 'קוגל' }, { text: 'דגים' }] },
    { text: 'מספר באחוזים', type: 'number', category: 'תנ"ך', time_limit_sec: 15, answer_value: 5845, unit: 'פסוקים', scale: 'percent', tolerance: 25 },
    { text: 'מספר ליניארי עם טווח', type: 'number', category: 'תנ"ך', time_limit_sec: 240, answer_value: 969, unit: 'שנים', scale: 'linear', tolerance: 50, range_min: 900, range_max: 1000 },
    { text: 'מספר יחסי', type: 'number', answer_value: 7900000000, unit: '', scale: 'log', tolerance: 2.5, difficulty: 1 },
    { text: 'מספר אפס', type: 'number', answer_value: 0, scale: 'linear', tolerance: 3 },
    { text: 'מספר שבר', type: 'number', answer_value: 9.8, scale: 'percent', tolerance: 0.5 },
    { text: 'בום עם מספר', type: 'boom', target: 1234, target_prime: 0 },
    { text: 'בום ראשוני בלי מספר – אבל לא ראשוני', type: 'boom', target: null, target_prime: 0 },
    { text: 'בום ראשוני', type: 'boom', target: null, target_prime: 1 },
    { text: 'מוקשים עם פסיקים וסוגריים', type: 'mines', time_limit_sec: 12, players: 6, turn_mode: 'random', pool: 300,
      options: mines(['ראובן', 'שמעון, השני', 'לוי (הכהן)', 'יהודה', 'יששכר', 'זבולון', 'דן'], [['אפרים', 'בנו של יוסף'], ['מנשה (הבכור)', ''], ['עשו', '']]) },
    { text: 'מוקשים פשוטים', type: 'mines', options: mines(['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח'], [['ט', 'אות']]) },
    { text: 'נשארת לוחשת אחרי שהאש כבתה', type: 'word', category: 'כללי', time_limit_sec: 30, word: 'גחלת', code: '3175', decoys: 'שרמ' },
    { text: 'English word', type: 'word', word: 'fire', decoys: '' },
  ];
  for (const q of QS) {
    const r = await A.post('/api/questions', q);
    if (r.status !== 201) check(`create «${q.text}»`, false, r.data);
  }
  const strip = ({ id, created_at, same_text, twins, twin_of, ...q }) => q;
  const before = (await A.get('/api/questions')).data.items.map(strip);

  let r = await A.get('/api/questions/export.xlsx');
  check('export.xlsx: an xlsx download named by date', r.status === 200 && /spreadsheetml/.test(r.headers.get('content-type')) && /trivia-questions-\d{4}-\d\d-\d\d\.xlsx/.test(r.headers.get('content-disposition')), r.status);
  const rows = readRows(r.buffer);
  const tpl = readRows((await A.get('/api/questions/template.xlsx')).buffer);
  check('export: the template header, one row per question', JSON.stringify(rows[0].cells) === JSON.stringify(tpl[0].cells) && rows.length === QS.length + 1, rows.length);
  check('export: only the account\'s own questions', !rows.some((x) => /ייבוא/.test(x.cells[0])), rows.map((x) => x.cells[0]));
  check('anonymous → 401', (await anon.get('/api/questions/export.xlsx')).status === 401);

  r = await B.upload('/api/questions/import', r.buffer, 'export.xlsx');
  check('the export is imported into another bank without errors', r.data.inserted === QS.length && r.data.errors.length === 0, r.data);
  const after = (await B.get('/api/questions')).data.items.map(strip);
  const diff = before.map((q, i) => [q, after[i]]).filter(([a, b]) => JSON.stringify(a) !== JSON.stringify(b));
  check('every field of every question survives export → import', after.length === before.length && diff.length === 0, diff);
  r = await B.upload('/api/questions/import', (await A.get('/api/questions/export.xlsx')).buffer, 'export.xlsx');
  check('importing the same export again → all skipped as identical', r.data.inserted === 0 && r.data.duplicates === QS.length && r.data.skipped.every((x) => /זהה לגמרי/.test(x.reason)), r.data);

  // תבנית השאלות הקבוצתיות הישנה (31 עמודות): במקום רמת הקושי וזמני ההצגה היו העלמת אות / נקודות לקבוצה / בונוס – מתעלמים
  const oldHead = [...tpl[0].cells.slice(0, 28), 'העלמת אות כל (מילה קבוצתית)', 'נקודות לקבוצה (קבוצתית)', 'בונוס פגיעה (קבוצתית)'];
  const oldRow = (cells, extra) => { const row = Array(31).fill(''); cells.forEach((v, i) => { row[i] = v; }); Object.entries(extra).forEach(([i, v]) => { row[i] = v; }); return row; };
  r = await B.upload('/api/questions/import', xlsx([oldHead,
    oldRow(['מספר קבוצתי ישן', 'מספר קבוצתי', 'ישן', 90, 969, 'שנים'], { 23: 900, 24: 1000, 29: 100, 30: 50 }),
    oldRow(['מילה קבוצתית ישנה', 'מילה קבוצתית', 'ישן', 90], { 25: 'גחלת', 26: '3175', 27: 'שרמ', 28: 13, 29: 100, 30: 50 }),
  ]), 'old-team.xlsx');
  check('old team template: imported, its old last columns are ignored', r.data.inserted === 2 && r.data.errors.length === 0, r.data);
  const old = (await B.get('/api/questions?category=' + encodeURIComponent('ישן'))).data.items;
  check('old team template: number + word with default difficulty', old.length === 2 && old.every((q) => q.difficulty === 2 && q.show_sec === null)
    && old[0].type === 'number' && old[0].range_max === 1000 && old[0].time_limit_sec === 90 && old[1].type === 'word' && old[1].code === '3175', old);

  // סולם בשמות שבטופס
  r = await B.upload('/api/questions/import', xlsx([tpl[0].cells, ['סולם בעברית', 'שאלת מספר', 'עברית', 15, 100, '', 'יחסי', 4], ['סולם ליניארי בעברית', 'שאלת מספר', 'עברית', 15, 100, '', 'ליניארי', 10]]), 'he.xlsx');
  const he = (await B.get('/api/questions?category=' + encodeURIComponent('עברית'))).data.items;
  check('scale by its Hebrew name (יחסי / ליניארי)', r.data.inserted === 2 && he.map((q) => q.scale).join() === 'log,linear', r.data);
}

async function parseFile(A, anon) {
  const parse = async (content, name = 'p.xlsx') => (await A.upload('/api/players/parse-file', content, name));
  let r = await A.get('/api/players/template.xlsx');
  const head = ['שם', 'טלפון', 'מספר אייקון', 'מילה לאייקון', 'צבע רקע'];
  check('players template.xlsx for any account', r.status === 200 && /players-template\.xlsx/.test(r.headers.get('content-disposition'))
    && JSON.stringify(readRows(r.buffer)) === JSON.stringify([{ line: 1, cells: head }]), r.status);
  r = await parse(r.buffer);
  check('the empty template has no players in it', r.status === 200 && r.data.rows.length === 0, r.data);

  r = await parse(xlsx([head,
    ['ישראל  ישראלי', '052-1111111', 1, '', ''],
    ['משה כהן', 522222222, '❄', 'מלך', 'אדום'],
    ['', '', 7, '', ''],
    ['לוי יצחק', '+972-52-333-3333', 1, 'לוי', ''],
    ['דוד', '0524444444', 250, 'אריה', 'צבע של ים'],
    ['', '0525555555', '', '', ''],
    ['בלי טלפון', '', 9, '', ''],
    ['שגוי', '12', '', '', ''],
    ['כפול', '0521111111', 9, '', ''],
    ['יעקב', '0526666666', '9', 'מילה ארוכה מאוד מאוד', '#abCDef'],
    ['שמעון', '0527777777', '', '🦁', 'כחול כהה'],
  ], { textCols: [1] }));
  const row = (line) => r.data.rows.find((x) => x.line === line) || {};
  const is = (line, want) => Object.entries(want).every(([k, v]) => JSON.stringify(row(line)[k]) === JSON.stringify(v));
  check('parse xlsx: rows from line 2, empty row skipped', r.status === 200 && r.data.rows.map((x) => x.line).join() === '2,3,5,6,7,8,9,10,11,12', r.data);
  check('icon number → emoji and its colour', is(2, { name: 'ישראל ישראלי', phone: '0521111111', avatar_text: '🔥', avatar_color: FIRE_COLOR, error: '', notes: [] }), row(2));
  check('emoji of the list; icon before word; colour by name; phone stored as a number', is(3, { phone: '0522222222', avatar_text: '❄️', avatar_color: '#C0392B', error: '', notes: [] }), row(3));
  check('icon already chosen in the file → note, the word is used', is(5, { phone: '0523333333', avatar_text: 'לוי', avatar_color: '', error: '', notes: ['האייקון 🔥 כבר נבחר בשורה 2'] }), row(5));
  check('unknown icon and colour → notes', is(6, { avatar_text: 'אריה', error: '' }) && row(6).notes.some((n) => /250/.test(n)) && row(6).notes.some((n) => /צבע לא מוכר/.test(n)), row(6));
  check('missing name / phone, bad phone, duplicate phone → errors', /חסר שם/.test(row(7).error) && /חסר טלפון/.test(row(8).error) && /לא תקין/.test(row(9).error) && /בשורה 2/.test(row(10).error), r.data.rows);
  check('icon of a rejected row stays free; hex colour; long word → note', is(11, { avatar_text: '🌨️', avatar_color: '#ABCDEF', error: '' }), row(11));
  check('an icon emoji in the word column is an icon', is(12, { avatar_text: '🦁', avatar_color: '#1B2A41' }), row(12));
  check('parse-file saves nothing', (await A.get('/api/players')).data.length === 0);

  r = await parse(xlsx([['מס', 'צבע', 'נייד', 'שם משפחה', 'שם פרטי'], [1, 'ירוק', '0521111111', 'כהן', 'דוד']]));
  check('columns by header: first + last name, any order', r.data.rows.length === 1 && r.data.rows[0].name === 'דוד כהן' && r.data.rows[0].phone === '0521111111' && r.data.rows[0].avatar_color === '#27AE60', r.data);
  r = await parse(win1255('שם;טלפון;מספר אייקון;מילה לאייקון;צבע רקע\r\nאברהם;0521111111;2;;\r\nשרה לוי;052-222 2222;;שרי;ורוד\r\n'), 'p.csv');
  check('csv in windows-1255', r.data.rows.length === 2 && r.data.rows[0].avatar_text === '❄️' && r.data.rows[1].name === 'שרה לוי' && r.data.rows[1].avatar_text === 'שרי' && r.data.rows[1].line === 3, r.data);
  r = await parse('????,?????\r\nדוד,0521111111\r\n', 'p.csv');
  check('destroyed headers → by column order', r.data.rows.length === 1 && r.data.rows[0].name === 'דוד' && r.data.rows[0].line === 2, r.data);
  r = await parse('דוד,0521111111\r\nמשה,0522222222\r\n', 'p.csv');
  check('no headers: the player of line 1 is reported, not lost silently', r.data.rows.length === 2 && r.data.rows[0].line === 1 && /כותרות/.test(r.data.rows[0].error) && r.data.rows[1].error === '', r.data);
  r = await parse(xlsx([head, ...Array.from({ length: 501 }, (_, i) => [`שחקן ${i}`, `05${String(i).padStart(8, '0')}`])]));
  check('more than 500 players → 400', r.status === 400 && /500/.test(r.data.error), r.data);
  r = await parse(XLS);
  check('old xls → friendly error', r.status === 400 && /xlsx/.test(r.data.error), r.data);
  check('anonymous → 401', (await anon.upload('/api/players/parse-file', 'x')).status === 401 && (await anon.get('/api/players/template.xlsx')).status === 401);
}

const mk = async (c, name) => {
  const question = (await c.post('/api/questions', { text: 'שאלה', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] })).data;
  return (await c.post('/api/games', { name, question_ids: [question.id] })).data;
};
const list = async (c, g) => (await c.get(`/api/players?game=${g.id}`)).data;
const byName = async (c, g, name) => (await list(c, g)).find((p) => p.name === name);

async function addPlayers(admin, A, B) {
  const g = await mk(A, 'של א');
  const add = async (...players) => (await A.post(`/api/games/${g.id}/players`, { players })).data;
  let r = await add({ name: 'ראובן', phone: '0531111111', avatar_text: '🔥', avatar_color: FIRE_COLOR }, { name: 'שמעון', phone: '0532222222', avatar_text: 'שימי', avatar_color: '#123456' },
    { name: 'לוי', phone: '0533333333', avatar_text: '🔥', avatar_color: FIRE_COLOR }, { name: 'יהודה', phone: '0534444444', avatar_text: 'מילה ארוכה מדי לאייקון' }, { name: 'דן', phone: '0535555555', avatar_color: 'red' },
    { name: 'גד', phone: '0536666666' });
  check('add with icons: duplicate in the list → added with a note', r.added === 4 && r.errors.length === 2 && r.notes.length === 1 && r.notes[0].name === 'לוי' && /🔥/.test(r.notes[0].note), r);
  let p = await byName(A, g, 'ראובן');
  check('icon and colour are saved', p.avatar_text === '🔥' && p.avatar_color === FIRE_COLOR && p.waiting, p);
  p = await byName(A, g, 'לוי');
  check('the refused icon (and its colour) is not saved', p.avatar_text === '' && p.avatar_color === '', p);
  r = await add({ name: 'ראובן', phone: '0531111111' }, { name: 'שמעון', phone: '0532222222', avatar_color: '#654321' });
  p = await byName(A, g, 'שמעון');
  check('an empty cell does not erase; notes is always an array', r.already === 2 && Array.isArray(r.notes) && !r.notes.length && (await byName(A, g, 'ראובן')).avatar_text === '🔥' && p.avatar_text === 'שימי' && p.avatar_color === '#654321', p);
  r = await add({ name: 'שמעון', phone: '0532222222', avatar_text: '🔥' });
  p = await byName(A, g, 'שמעון');
  check('icon of another player in the game → note, icon unchanged', r.already === 1 && r.notes.length === 1 && /ראובן/.test(r.notes[0].note) && p.avatar_text === 'שימי', [r, p]);
  await add({ name: 'שמעון', phone: '0532222222', avatar_text: '🦁', avatar_color: '#B7791F' });
  r = await add({ name: 'שמעון', phone: '0532222222', avatar_text: '🔥' }, { name: 'ראובן', phone: '0531111111', avatar_text: '🦁' });
  check('two players can swap icons in one file', !r.notes.length && (await byName(A, g, 'שמעון')).avatar_text === '🔥' && (await byName(A, g, 'ראובן')).avatar_text === '🦁', r);
  r = await add({ name: 'גד', phone: '0536666666', avatar_text: '🦁' }, { name: 'ראובן', phone: '0531111111', avatar_text: '🔥' });
  check('a refused chain keeps everyone as they were', r.notes.length === 2 && (await byName(A, g, 'ראובן')).avatar_text === '🦁' && (await byName(A, g, 'גד')).avatar_text === '', r);

  // ---------- תמונה ----------
  p = await byName(A, g, 'גד');
  r = await A.upload(`/api/players/${p.id}/avatar`, PNG, 'a.png', 'image/png');
  const image = r.data.avatar.url;
  await add({ name: 'גד', phone: '0536666666', avatar_text: 'גדי' });
  check('a word does not replace the image', (await byName(A, g, 'גד')).avatar.url === image, image);
  await add({ name: 'גד', phone: '0536666666', avatar_text: '🐻' });
  p = await byName(A, g, 'גד');
  await sleep(150);
  check('an icon replaces the image, and the file is deleted', p.avatar.url === null && p.avatar_text === '🐻' && (await A.get(image)).status === 404, p);

  // ---------- פרטיות ----------
  const gB = await mk(B, 'של ב');
  r = await B.post(`/api/games/${gB.id}/players`, { players: [{ name: 'ניחוש', phone: '0531111111', avatar_text: '🐼', avatar_color: '#000000' }] });
  check('B adds the same number: the player of A is not touched', r.data.added === 1 && !r.data.errors.length && !r.data.notes.length && (await byName(A, g, 'ראובן')).avatar_text === '🦁', r.data);
  check('B sees only what B typed', (await byName(B, gB, 'ניחוש'))?.avatar_text === '🐼');
  // השחקן של א מתקשר גם למשחק של המנהלת – מעכשיו הוא משותף
  const gM = await mk(admin, 'של המנהלת');
  await admin.post(`/api/games/${gM.id}/start`);
  await new Phone('0531111111', 'x1').join((await admin.get(`/api/games/${gM.id}`)).data.join_code);
  r = await add({ name: 'ראובן', phone: '0531111111', avatar_text: '🐼', avatar_color: '#000000' });
  check('a shared player: A sets an icon for A only', r.already === 1 && !r.notes.length && (await byName(A, g, 'ראובן')).avatar_text === '🐼'
    && (await admin.get(`/api/games/${gM.id}/host`)).data.players[0].avatar_text === '', r);
  await admin.post(`/api/games/${gM.id}/end`);
  return g;
}

async function hostPick(admin, A, B) {
  const g = await mk(admin, 'ערב');
  const g2 = await mk(admin, 'ערב אחר');
  const names = ['אשר', 'נפתלי', 'יוסף', 'בנימין'];
  await admin.post(`/api/games/${g.id}/players`, { players: names.map((name, i) => ({ name, phone: `054111111${i}` })) });
  await admin.post(`/api/games/${g2.id}/players`, { players: [{ name: 'זבולון', phone: '0542222222', avatar_text: '🐸' }] });
  const [p1, p2, p3, p4] = await Promise.all(names.map((n) => byName(admin, g, n)));
  const body = (p, more) => ({ name: p.name, phone: p.phone, avatar_text: p.avatar_text, avatar_color: p.avatar_color, ...more });
  const taken = async (c, p, game) => { const r = await c.get(`/api/players/${p.id}/icons${game ? `?game=${game.id}` : ''}`); return r.status === 200 ? r.data.taken.join() : r.status; };

  let r = await admin.put(`/api/players/${p1.id}`, body(p1, { avatar_text: '🔥', avatar_color: FIRE_COLOR }));
  check('the host picks an icon for a player', r.status === 200 && r.data.avatar_text === '🔥', r.data);
  check('icons: taken by others, not by the player himself', await taken(admin, p2) === '🔥' && await taken(admin, p1) === '', [await taken(admin, p2), await taken(admin, p1)]);
  check('icons ?game= adds that game', await taken(admin, p1, g2) === '🐸');
  r = await admin.put(`/api/players/${p2.id}`, body(p2, { avatar_text: '🔥' }));
  check('a taken icon → 409 with the name', r.status === 409 && r.data.error === 'האייקון כבר נבחר על ידי אשר. בחרו אייקון אחר', r.data);
  r = await admin.put(`/api/players/${p2.id}`, body(p2, { avatar_text: '🐸', game_id: g2.id }));
  check('game_id: also checked in that game → 409', r.status === 409 && /זבולון/.test(r.data.error), r.data);
  check('the same icon in an unrelated game is fine', (await admin.put(`/api/players/${p2.id}`, body(p2, { avatar_text: '🐸' }))).status === 200);
  check('saving without changing the icon is never blocked', (await admin.put(`/api/players/${p1.id}`, body(p1, { avatar_text: '🔥', name: 'אשר לוי' }))).status === 200);
  check('a plain word may repeat', (await admin.put(`/api/players/${p3.id}`, body(p3, { avatar_text: 'מלך' }))).status === 200 && (await admin.put(`/api/players/${p4.id}`, body(p4, { avatar_text: 'מלך' }))).status === 200);
  check('icons of a player you cannot see → 404', await taken(A, p1) === 404 && (await A.get('/api/players/999999/icons')).status === 404);
  const gA = await mk(A, 'עוד של א');
  await A.post(`/api/games/${gA.id}/players`, { players: [{ name: 'אורח', phone: '0549999999' }] });
  const pa = await byName(A, gA, 'אורח');
  check('icons of your player; a game of someone else → 404', await taken(A, pa) === '' && await taken(A, pa, g) === 404 && await taken(B, pa) === 404);

  // ---------- הסרת תמונה ----------
  r = await admin.upload(`/api/players/${p3.id}/avatar`, PNG, 'a.png', 'image/png');
  const image = r.data.avatar.url;
  r = await admin.put(`/api/players/${p3.id}`, body(p3, { avatar_text: '🦊' }));
  check('PUT without remove_image keeps the image, and the icon stays free', r.data.avatar.url === image && !(await taken(admin, p4)).includes('🦊'), r.data);
  await admin.put(`/api/players/${p4.id}`, body(p4, { avatar_text: '🦊' }));
  r = await admin.put(`/api/players/${p3.id}`, body(p3, { avatar_text: '🦊', remove_image: true }));
  check('removing the image over a taken icon → 409, the image stays', r.status === 409 && (await byName(admin, g, 'יוסף')).avatar.url === image, r.data);
  r = await admin.put(`/api/players/${p3.id}`, body(p3, { avatar_text: '🐵', remove_image: true }));
  await sleep(150);
  check('remove_image: image gone with the save', r.status === 200 && r.data.avatar.url === null && r.data.avatar_text === '🐵' && (await admin.get(image)).status === 404, r.data);

  // ---------- באמצע הבחירה בטלפון ----------
  await admin.post(`/api/games/${g.id}/start`);
  const code = (await admin.get(`/api/games/${g.id}`)).data.join_code;
  const [a, b] = [new Phone('0541111110', 'h1'), new Phone('0541111111', 'h2')];
  await a.join(code);
  await b.join(code);
  await admin.post(`/api/games/${g.id}/avatars`, { show: true });
  check('both phones are at the icon stage', /^icon_/.test(await a.untilIcon()) && /^icon_/.test(await b.untilIcon()), [a.last, b.last]);
  r = await admin.put(`/api/players/${p1.id}`, body(p1, { avatar_text: '⚡', avatar_color: '#F3A712' }));
  const host = (await admin.get(`/api/games/${g.id}/host`)).data;
  check('picked by the host while the phone waits: shown at once', r.status === 200 && host.avatarPick && host.players.find((x) => x.id === p1.id).avatar.text === '⚡', host.players);
  let heard = await b.press('10');
  check('that icon cannot be picked on another phone', heard.includes('כבר נבחר') && (await byName(admin, g, 'נפתלי')).avatar_text === '🐸', heard);
  heard = await b.press('1');
  check('the icon the player left is free again', heard.includes('נבחר בהצלחה') && (await byName(admin, g, 'נפתלי')).avatar_text === '🔥', heard);
  r = await admin.put(`/api/players/${p1.id}`, body(p1, { avatar_text: '🔥' }));
  check('an icon picked on a phone is taken for the host', r.status === 409 && /נפתלי/.test(r.data.error), r.data);
}

(async () => {
  try {
    await startServer();
    const admin = new Client(); const A = new Client(); const B = new Client(); const anon = new Client();
    await admin.post('/api/login', { password: 'pw' });
    await A.post('/api/signup', { name: 'א', email: 'a@test.local', password: 'password1', accept: true });
    await B.post('/api/signup', { name: 'ב', email: 'b@test.local', password: 'password2', accept: true });
    await questions(admin, anon);
    await exportImport(A, B, anon);
    await parseFile(A, anon);
    await addPlayers(admin, A, B);
    await hostPick(admin, A, B);
    check('no server errors in the log', !/Error|at .*\.js:\d+/.test(child.log), child.log.slice(-1500));
  } catch (err) {
    check('no exception', false, err.stack);
  } finally {
    if (child) child.kill();
    const failed = results.filter((ok) => !ok).length;
    if (failed && child) console.log('---- server log ----\n' + child.log.slice(-3000));
    console.log(`\n${results.length - failed}/${results.length} excel checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed ? 1 : 0);
  }
})();
