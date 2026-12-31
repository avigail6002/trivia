// בדיקת עומס: משחק מוסד שלם עם מאות שיחות מדומות, על המחשב שבו האתר רץ (services/loadTest.js מפעיל, מאזור הניהול).
// הכול בנפרד מהאתר: שרת שני בפורט פנימי, מסד זמני שנמחק בסוף, ובלי אף סוד של האתר (מיילים, תשלומים, ימות).
// השיחות מדומות מהבקשות שימות שולחת – זה לא בודק את הקו עצמו.
// הפעלה ידנית: node scripts/load-test.js 400
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const CALLS = Number(process.argv[2]) || 400;
const DIR = process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), 'load-test-'));
const PUBLIC_URL = process.argv[4] || '';
const GROUPS = 6;
const WAIT_SEC = 4;           // כמו ברירת המחדל באתר: כל כמה זמן שיחה ממתינה פונה לשרת
const TOKEN = 'load';
const PASSWORD = crypto.randomBytes(12).toString('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const since = (t0) => Math.round(performance.now() - t0);
const pct = (list, p) => { const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0; };
const times = (list) => ({ mid: pct(list, 0.5), p95: pct(list, 0.95), max: pct(list, 1) });
const report = (msg) => { if (process.send) process.send(msg); else console.log(JSON.stringify(msg)); };

// together: כולם מקישים באותו רגע. אחרת – כל אחד בזמן שלו, כמו במשחק אמיתי
const QUESTIONS = [
  { label: 'אמריקאית', together: true, text: 'א', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 40 }] },
  { label: 'מספר', together: true, text: 'מ', type: 'number', answer_value: 100 },
  { label: 'סקר', together: true, text: 'ס', type: 'poll', ask_option: 1, options: [{ text: 'א' }, { text: 'ב' }] },
  { label: 'אמריקאית', text: 'ב', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 40 }] },
  { label: 'מספר', text: 'ג', type: 'number', answer_value: 50 },
  { label: 'בום', text: 'בום', type: 'boom', target: 500 },
];

let base = '';
let server = null;
let cookie = '';
let over = false;
let question = null;          // השאלה שעל המסך עכשיו
let gate = null;              // הקשה משותפת: נפתחת כשכל השיחות הגיעו לשאלה
const errors = { network: 0, reply: 0 };
const calm = [];              // זמני תגובה בקצב רגיל
const rounds = [];            // סבבים שבהם כולם הקישו יחד
const pressed = [];           // מה כל שחקן הקיש, להשוואה מול המסד

async function api(method, url, body) {
  const res = await fetch(base + url, { method, headers: { cookie, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const set = res.headers.getSetCookie();
  if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${url}: ${data.error || res.status}`);
  return data;
}

// פותח את ההקשה המשותפת כשכולם מוכנים, או אחרי 12 שניות
function openGate(label) {
  const g = { waiting: 0, ms: [], label };
  g.wait = new Promise((resolve) => { g.go = resolve; });
  const timer = setTimeout(g.go, 12000);
  g.arrive = () => { if (++g.waiting >= CALLS) { clearTimeout(timer); g.go(); } return g.wait; };
  rounds.push(g);
  return g;
}

// ---------- שיחה אחת: שולחת בכל בקשה את כל מה שהוקש בה, כמו ימות ----------
class Call {
  constructor(i) {
    this.i = i;
    this.phone = `05${20000000 + i}`;
    this.id = [['ApiCallId', `load-${i}`], ['ApiPhone', this.phone], ['token', TOKEN]];
    this.keys = [];
    this.ask = '';
  }

  async send(key, ms = calm) {
    if (key !== undefined) this.keys.push([this.ask, String(key)]);
    const t0 = performance.now();
    let text = '';
    try {
      const res = await fetch(`${base}/yemot?${new URLSearchParams([...this.id, ...this.keys])}`);
      text = await res.text();
      if (!res.ok) errors.network++;
      else if (/אירעה תקלה|רגע אחד/.test(text)) errors.reply++;
    } catch { errors.network++; }
    ms.push(since(t0));
    this.ask = (text.match(/read=[^=]*=([^,]+),/) || [])[1] || '';
  }

  async answer(kind, key) {
    const q = question;
    const g = gate;
    // כבר הקיש ונשאל שוב: המערכת מחכה רגע לעוד ספרות (מספר שנראה חתוך). אדם אמיתי לא מקיש שוב
    if (this.done === `${q.id}/${kind}`) { await sleep(WAIT_SEC * 1000); await this.send('None'); return; }
    this.done = `${q.id}/${kind}`;
    if (g) await g.arrive(); else await sleep(rnd(1000, 7000));
    pressed.push({ phone: this.phone, question: q.id, kind, key });
    await this.send(key, g ? g.ms : calm);
  }

  async run(code, dial, enter) {
    await dial.arrive();
    await this.send(undefined, dial.ms);
    await enter.arrive();
    await this.send(code, enter.ms);
    while (!over) {
      const kind = this.ask.split('_')[0];
      if (kind === 'ans' || kind === 'vote') await this.answer(kind === 'ans' ? 'answer' : 'vote', 1 + (this.i % 2));
      else if (kind === 'num') await this.answer('answer', 1 + this.i);
      else if (kind === 'est') await this.answer('estimate', this.i % 101);
      else if (kind === 'boom') { await sleep(rnd(500, 2500)); await this.send(400 + Math.floor(rnd(0, 200))); }
      else if (this.ask) { await sleep(WAIT_SEC * 1000 + rnd(0, 800)); if (!over) await this.send('None'); }
      else { await sleep(2000); if (!over) await this.send(); }
    }
  }
}

// ---------- השרת הנפרד ----------
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer().once('error', reject).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

async function startServer() {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  // רק מה שכתוב כאן: משתני הסביבה של האתר לא עוברים. ערך ריק מונע טעינה מקובץ .env
  const env = {
    PATH: process.env.PATH, PORT: String(port), LISTEN_ONLY: '127.0.0.1', DB_FILE: path.join(DIR, 't.db'), NODE_ENV: 'test',
    ADMIN_PASSWORD: PASSWORD, ADMIN_EMAIL: 'load@test.local', SESSION_SECRET: PASSWORD, YEMOT_TOKEN: TOKEN, YEMOT_WAIT_SEC: String(WAIT_SEC), YEMOT_QUIET: '1',
    PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', PAYMENT_PROVIDER: 'mock', BREVO_API_KEY: '', CONTACT_EMAIL: '', PUBLIC_URL: base,
    GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', SITE_MODE: '',
  };
  server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env, stdio: ['ignore', 'ignore', 'pipe'] });
  server.log = '';
  server.stderr.on('data', (d) => { server.log = (server.log + d).slice(-4000); });
  server.on('exit', () => { server.gone = true; });
  for (let i = 0; i < 150 && !server.gone; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* עוד לא עלה */ }
    await sleep(200);
  }
  throw new Error('השרת של הבדיקה לא עלה');
}

// מעבד (שניות) וזיכרון (MB) של השרת הנפרד. רק בלינוקס, כמו בשרת האתר
function usage() {
  try {
    const f = fs.readFileSync(`/proc/${server.pid}/stat`, 'utf8').split(') ')[1].split(' ');
    const mb = Number(fs.readFileSync(`/proc/${server.pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/)[1]) / 1024;
    return { cpu: (Number(f[11]) + Number(f[12])) / 100, mb: Math.round(mb), at: performance.now() };
  } catch { return null; }
}

function monitor() {
  const m = { cpu: 0, mb: 0 };
  let prev = usage();
  const load = setInterval(() => {
    const u = usage();
    if (u && prev) { m.cpu = Math.max(m.cpu, Math.round(((u.cpu - prev.cpu) / ((u.at - prev.at) / 1000)) * 100)); m.mb = Math.max(m.mb, u.mb); }
    prev = u;
  }, 2000);
  m.stop = () => clearInterval(load);
  return m;
}

// ---------- המשחק ----------
async function setup(calls) {
  await api('POST', '/api/login', { password: PASSWORD });
  const area = await api('POST', '/api/institutions', { name: 'בדיקת עומס' });
  const { id } = await api('POST', '/api/big', { institution_id: area.id, name: 'בדיקת עומס', capacity: Math.max(101, CALLS), groups: GROUPS });
  const { groups } = await api('GET', `/api/big/${id}`);
  await api('POST', `/api/big/${id}/players`, { players: calls.map((c) => ({ name: `שחקן ${c.i}`, phone: c.phone, group_id: groups[c.i % GROUPS].id })) });
  const list = [];
  for (const { label, together, ...body } of QUESTIONS) {
    const r = await api('POST', '/api/questions', { time_limit_sec: 40, ...body });
    list.push({ id: (r.question || r).id, label, together, type: body.type });
  }
  await api('PUT', `/api/games/${id}`, { name: 'בדיקת עומס', settings: { boom_guess_sec: 5 }, items: list.map((q) => ({ question_id: q.id, chapter: 1 })) });
  await api('POST', `/api/games/${id}/start`);
  return { id, list };
}

async function play({ id, list }) {
  const act = (a) => api('POST', `/api/games/${id}/${a}`);
  let stage = '';
  let at = 0;
  let boom = false;
  for (const end = Date.now() + 200000; Date.now() < end;) {
    const h = await api('GET', `/api/games/${id}/host`);
    const q = list.find((x) => x.id === h.question?.id);
    if (h.stage !== stage) { stage = h.stage; at = Date.now(); }
    const waited = Date.now() - at;
    if (stage === 'chapter_end') return boom;
    if (stage === 'open' || stage === 'est_open') {
      if (h.counts.answered >= CALLS || waited > 25000) await act('close').catch(() => {});   // אולי נסגר לבד ברגע זה
    } else if (stage === 'closed' && q.type === 'poll') { gate = openGate('הערכה'); await act('open_estimate'); }
    else if (stage === 'closed' || stage === 'est_closed' || stage === 'poll_result') await act('reveal');
    else if (stage === 'boom') { if (waited > 25000) await act('reveal'); }
    else {
      // שאלה הבאה: ההקשה המשותפת מוכנה לפני שהשאלה נפתחת
      const next = list[question ? list.indexOf(question) + 1 : 0];
      if (stage === 'boom_end') boom = true;
      else if (next) {
        if (h.stage === 'revealed' || !question) { question = next; gate = next.together ? openGate(next.label) : null; }
        report({ step: `שאלה ${list.indexOf(question) + 1} מתוך ${list.length}: ${question.label}`, pct: 25 + Math.round((list.indexOf(question) / list.length) * 65) });
      }
      await act('next');
    }
    await sleep(400);
  }
  throw new Error('המשחק לא הגיע לסוף בזמן');
}

// ---------- השוואה מול המסד: כל הקשה נרשמה, פעם אחת ונכון, והניקוד של הקבוצות מדויק ----------
function verify({ id, list }) {
  const db = new DatabaseSync(path.join(DIR, 't.db'), { readOnly: true });
  const saved = new Map(db.prepare('SELECT p.phone, a.question_id q, a.kind, a.digit, a.value FROM answers a JOIN players p ON p.id = a.player_id WHERE a.game_id = ?').all(id)
    .map((a) => [`${a.phone}/${a.q}/${a.kind}`, a.digit ?? a.value]));
  const joined = db.prepare('SELECT COUNT(*) n FROM game_players WHERE game_id = ?').get(id).n;
  const scored = list.filter((q) => q.type === 'choice' || q.type === 'number').flatMap((q) => db.prepare(`
    SELECT s.points, (SELECT ROUND(SUM(a.points) * 1.0 / s.members) FROM answers a JOIN big_players b ON b.player_id = a.player_id AND b.game_id = a.game_id
      WHERE a.game_id = s.game_id AND a.question_id = s.question_id AND b.group_id = s.group_id) calc
    FROM group_scores s WHERE s.game_id = ? AND s.question_id = ?`).all(id, q.id));
  db.close();
  let answers = 0; let wrong = 0;
  for (const p of pressed) {
    const v = saved.get(`${p.phone}/${p.question}/${p.kind}`);
    if (v === undefined) continue;
    answers++;
    if (Number(v) !== Number(p.key)) wrong++;
  }
  return { joined, answers, wrong, expected: CALLS * QUESTIONS.reduce((n, q) => n + (q.type === 'boom' ? 0 : q.type === 'poll' ? 2 : 1), 0), scores_ok: scored.length > 0 && scored.every((s) => s.points === s.calc) };
}

// הדרך מהאינטרנט אל האתר החי: אותה כמות פניות יחד לבדיקת התקינות (לא נוגע בנתונים)
async function publicBurst() {
  if (!PUBLIC_URL) return null;
  const ms = [];
  let failed = 0;
  await Promise.all(Array.from({ length: CALLS }, async () => {
    const t0 = performance.now();
    try { const r = await fetch(`${PUBLIC_URL}/api/health`, { signal: AbortSignal.timeout(20000) }); await r.text(); if (!r.ok) failed++; } catch { failed++; }
    ms.push(since(t0));
  }));
  return { failed, ...times(ms) };
}

function cleanup() {
  if (server && !server.gone) server.kill('SIGKILL');
  try { fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* יימחק בבדיקה הבאה */ }
}

async function main() {
  const t0 = Date.now();
  report({ step: 'מעלים שרת נפרד לבדיקה', pct: 3 });
  await startServer();
  const calls = Array.from({ length: CALLS }, (_, i) => new Call(i));
  const game = await setup(calls);
  const { game: { join_code: code } } = await api('GET', `/api/games/${game.id}/host`);
  report({ step: `${CALLS} שיחות מתקשרות יחד`, pct: 15 });
  const load = monitor();
  const dial = openGate('חיוג'); const enter = openGate('הקשת קוד המשחק');
  const running = Promise.all(calls.map((c) => c.run(code, dial, enter)));
  await enter.wait;
  await sleep(3000);
  await api('POST', `/api/games/${game.id}/chapter`);
  const boom = await play(game);
  over = true;
  load.stop();
  const result = { calls: CALLS, ...verify(game), boom, errors: errors.network, faults: errors.reply, calm: times(calm), rounds: rounds.map((r) => ({ label: r.label, n: r.ms.length, ...times(r.ms) })), cpu: load.cpu, mb: load.mb };
  await running;
  report({ step: 'בודקים את הדרך מהאינטרנט לאתר', pct: 95 });
  result.web = await publicBurst();
  result.secs = Math.round((Date.now() - t0) / 1000);
  result.ok = result.joined === CALLS && result.answers === result.expected && !result.wrong && result.scores_ok && boom && !result.errors && !result.faults;
  return result;
}

for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { cleanup(); process.exit(1); });
if (process.send) process.on('disconnect', () => { cleanup(); process.exit(1); });   // האתר עצמו נעצר

main().then((result) => ({ result }), (err) => { console.error(err, server?.log || ''); return { error: err.message }; })
  .then((msg) => { over = true; cleanup(); if (!process.send) { report(msg); process.exit(msg.result?.ok ? 0 : 1); } process.send(msg, () => process.exit(0)); });
