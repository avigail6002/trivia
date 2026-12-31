// בדיקת עומס: כמה משפחות משחקות בו-זמנית, עם עשרות / מאות מתקשרים בכל משחק.
// מדמה את ימות המשיח כמו במציאות: כל שיחה שולחת בכל בקשה את כל הערכים שנאספו, המתנה חוזרת כל YEMOT_WAIT_SEC,
// תשובות בזמנים אקראיים. לכל משפחה גם לוח מנחה ומסך הקרנה שמתעדכנים ב-socket.io (כמו בדפדפן).
// בסוף: זמני תגובה, שגיאות, מעבד וזיכרון של השרת, ובדיקה במסד שכל תשובה נקלטה ושאף אחד לא נכנס למשחק של משפחה אחרת.
//
// לא חלק מ-npm test (לוקח כמה דקות). הפעלה:
//   node tests/load.js [משפחות] [משתתפים למשפחה] [שאלות] [teams]       למשל: node tests/load.js 10 30 5
//   teams – משחק בקבוצות (אש וקרח): אירוע גדול אחד, למשל: node tests/load.js 1 300 6 teams
//   big [קבוצות] – משחק מורחב, עם בום בסוף: node tests/load.js 1 300 6 big 6
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync, execFile } = require('node:child_process');
const { io } = require('socket.io-client');

const FAMILIES = Number(process.argv[2]) || 10;
const PLAYERS = Number(process.argv[3]) || 30;
const QUESTIONS = Number(process.argv[4]) || 5;
const TEAM_GAME = process.argv[5] === 'teams';
const BIG = process.argv[5] === 'big' ? Number(process.argv[6]) || 6 : 0;   // כמה קבוצות
const phoneOf = (i, p) => `05${String(i).padStart(3, '0')}${String(p).padStart(5, '0')}`;
const OPEN_SEC = 20;          // כמה זמן השאלה פתוחה לפני החשיפה
const WAIT_SEC = 4;           // כמו ברירת המחדל בייצור (YEMOT_WAIT_SEC)

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.LOAD_PORT) || 3997;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-load-'));
const DB_FILE = path.join(TMP, 't.db');
const ENV = {
  ...process.env, PORT: String(PORT), DB_FILE, PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local', SESSION_SECRET: 's',
  YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: String(WAIT_SEC), YEMOT_QUIET: '1', BREVO_API_KEY: '', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- מדידות ----------
const yemotMs = [];
const snapMs = [];
const healthMs = [];
const problems = { http: 0, netErr: 0, errorReply: 0, full: 0, codeAgain: 0, hangup: 0, snapErr: 0 };
const samples = [];
const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const stat = (arr) => `p50 ${pct(arr, 50)}ms · p95 ${pct(arr, 95)}ms · p99 ${pct(arr, 99)}ms · max ${arr.reduce((m, x) => (x > m ? x : m), 0)}ms (${arr.length} בקשות)`;

// ---------- לקוח HTTP עם עוגייה ----------
class Client {
  constructor() { this.cookie = ''; }
  async api(method, url, body) {
    const opts = { method, headers: { cookie: this.cookie } };
    if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
    const res = await fetch(BASE + url, opts);
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    if (res.status >= 400) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(data).slice(0, 200)}`);
    return data;
  }
}

// ---------- טלפון בימות ----------
class Phone {
  constructor(phone, callId, code) {
    this.base = [['ApiCallId', callId], ['ApiPhone', phone], ['token', 'tok']];
    this.pairs = [];
    this.code = code;
    this.lastVar = null;
    this.last = '';
    this.answered = 0;
  }
  async send() {
    const qs = new URLSearchParams([...this.base, ...this.pairs]).toString();
    const t0 = Date.now();
    try {
      // ימות שולחת GET כשהבקשה קצרה; כשהשיחה מתארכת – POST (כמו בשטח)
      const res = qs.length < 6000
        ? await fetch(`${BASE}/yemot?${qs}`)
        : await fetch(`${BASE}/yemot`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: qs });
      this.last = await res.text();
      yemotMs.push(Date.now() - t0);
      if (res.status !== 200) problems.http++;
    } catch {
      problems.netErr++;
      this.last = '';
    }
    if (/אירעה תקלה|רגע אחד/.test(this.last)) problems.errorReply++;
    if (/המשחק מלא/.test(this.last)) problems.full++;
    const m = this.last.match(/read=[^=]*=([^,]+),/);
    this.lastVar = m ? m[1] : null;
  }
  press(v) { if (this.lastVar) this.pairs.push([this.lastVar, String(v)]); return this.send(); }

  async run(stop) {
    await sleep(rnd(0, 15000));          // המתקשרים מתקשרים לאורך רבע דקה
    await this.send();
    let codeTries = 0;
    while (!stop.done) {
      const v = this.lastVar || '';
      if (!v) {
        if (/hangup/.test(this.last)) { problems.hangup++; return; }
        await sleep(2000);
        await this.send();
      } else if (v.startsWith('code_')) {
        if (++codeTries > 1) problems.codeAgain++;
        await sleep(rnd(1500, 4000));
        await this.press(this.code);
      } else if (v.startsWith('group_')) {
        await sleep(rnd(1500, 5000));
        await this.press(String(1 + Math.floor(Math.random() * BIG)));
      } else if (v.startsWith('icon_')) {
        await sleep(rnd(1000, 3000));
        await this.press('1');
      } else if (v.startsWith('ans_') || v.startsWith('vote_')) {
        await sleep(rnd(1000, 9000));
        await this.press(String(1 + Math.floor(Math.random() * 2)));
        this.answered++;
      } else if (v.startsWith('num_') || v.startsWith('est_')) {
        await sleep(rnd(2000, 9000));
        await this.press(String(Math.floor(rnd(1, 200))));
        this.answered++;
      } else if (v.startsWith('team_')) {
        await sleep(rnd(1000, 7000));
        const max = Number((this.last.match(/read=[^=]*=[^,]+,([^,]*,[^,]*)/) || [])[1]?.split(',')[1]) || 3;
        await this.press(Array.from({ length: max }, () => Math.floor(rnd(1, 10))).join(''));
        this.answered++;
      } else if (v.startsWith('boom_')) {
        await sleep(rnd(1000, 4000));
        await this.press(String(Math.floor(rnd(1000, 9999))));
      } else {
        // המתנה: ימות מחכה WAIT_SEC להקשה, ואז שולחת "אין הקשה"
        await sleep(WAIT_SEC * 1000 + rnd(0, 800));
        await this.press('None');
      }
    }
    await fetch(`${BASE}/yemot?${new URLSearchParams([...this.base, ['hangup', 'yes']])}`).catch(() => {});
  }
}

// ---------- מסך (מנחה / הקרנה): טוען מחדש בכל "changed" ----------
function watcher(client, gid, url, watchArg) {
  const s = io(BASE, { extraHeaders: { cookie: client.cookie }, transports: ['websocket'] });
  let busy = false; let again = false;
  const reload = async () => {
    if (busy) { again = true; return; }
    busy = true;
    const t0 = Date.now();
    try { await client.api('GET', url); snapMs.push(Date.now() - t0); } catch { problems.snapErr++; }
    busy = false;
    if (again) { again = false; reload(); }
  };
  s.on('connect', () => { s.emit('watch', watchArg); reload(); });
  s.on('changed', reload);
  return s;
}

// ---------- השרת ----------
let child = null;
async function startServer() {
  child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: ENV, stdio: ['ignore', 'pipe', 'pipe'] });
  child.log = '';
  child.stdout.on('data', (d) => { child.log += d; });
  child.stderr.on('data', (d) => { child.log += d; });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) return; } catch { /* עוד לא עלה */ }
    await sleep(200);
  }
  throw new Error('server did not start');
}

// מעבד וזיכרון של תהליך השרת (Windows: PowerShell, אחר: ps)
function sampleProc() {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      execFile('powershell', ['-NoProfile', '-Command', `$p=Get-Process -Id ${child.pid}; "$($p.CPU) $($p.WorkingSet64)"`], (err, out) => {
        if (err) return resolve(null);
        const [cpu, ws] = String(out).trim().split(/\s+/).map(Number);
        resolve({ cpuSec: cpu, rssMb: Math.round(ws / 1048576) });
      });
    } else {
      execFile('ps', ['-o', 'times=,rss=', '-p', String(child.pid)], (err, out) => {
        if (err) return resolve(null);
        const [cpu, rss] = String(out).trim().split(/\s+/).map(Number);
        resolve({ cpuSec: cpu, rssMb: Math.round(rss / 1024) });
      });
    }
  });
}

// ---------- הכנה: משפחות עם חשבון, חבילה, שאלות ומשחק ----------
function seedAccounts() {
  // ישירות במסד (ההרשמה דרך האתר מוגבלת ל-20 בשעה מאותה כתובת)
  const script = `
    const accounts = require(${JSON.stringify(path.join(ROOT, 'services', 'accounts.js'))});
    for (let i = 0; i < ${FAMILIES}; i++) accounts.create({ email: 'fam' + i + '@load.test', name: 'משפחה ' + i, password: 'password' + i });`;
  execFileSync(process.execPath, ['-e', script], { cwd: ROOT, env: ENV });
}

// משחק מורחב: תשעה מכל עשרה רשומים מראש עם קבוצה, והשאר מקישים אותה בטלפון. שאלה אחרונה – בום
async function setupBig(i, admin) {
  const area = await admin.api('POST', '/api/institutions', { name: `מוסד ${i}` });
  const { id: gid } = await admin.api('POST', '/api/big', { institution_id: area.id, name: `אירוע ${i}`, capacity: Math.max(101, PLAYERS), groups: BIG });
  const v = await admin.api('GET', `/api/big/${gid}`);
  const rows = Array.from({ length: PLAYERS }, (_, p) => ({ name: `שחקן ${p}`, phone: phoneOf(i, p), group_id: v.groups[p % BIG].id })).filter((_, p) => p % 10);
  await admin.api('POST', `/api/big/${gid}/players`, { players: rows });
  const items = [];
  for (let q = 0; q <= QUESTIONS; q++) {
    const body = q === QUESTIONS ? { text: 'בום', type: 'boom', target: 500 }
      : q % 3 === 1 ? { text: `סקר ${q}`, type: 'poll', ask_option: 1, time_limit_sec: OPEN_SEC + 10, options: [{ text: 'א' }, { text: 'ב' }] }
        : q % 3 === 2 ? { text: `מספר ${q}`, type: 'number', answer_value: 100, time_limit_sec: OPEN_SEC + 10 }
          : { text: `שאלה ${q}`, type: 'choice', time_limit_sec: OPEN_SEC + 10, options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 40 }, { text: 'ג', percent: 0 }] };
    const r = await admin.api('POST', '/api/questions', body);
    items.push({ question_id: (r.question || r).id, chapter: 1 });
  }
  await admin.api('PUT', `/api/games/${gid}`, { name: `אירוע ${i}`, settings: { boom_guess_sec: 5 }, items });
  await admin.api('POST', `/api/games/${gid}/start`);
  const host = await admin.api('GET', `/api/games/${gid}/host`);
  return { i, c: admin, gid, code: host.game.join_code, key: host.screen_key, stages: [] };
}

async function setupFamily(i, admin, productId) {
  if (BIG) return setupBig(i, admin);
  const c = new Client();
  await c.api('POST', '/api/login', { email: `fam${i}@load.test`, password: `password${i}` });
  const me = await c.api('GET', '/api/me').catch(() => null);
  const accountId = me && (me.account ? me.account.id : me.id);
  await admin.api('POST', `/api/admin/accounts/${accountId}/grant`, { product_id: productId, note: 'load' });
  const items = [];
  for (let q = 0; q < QUESTIONS; q++) {
    const body = TEAM_GAME && q % 3 === 1
      ? { text: `משפחה ${i} מילה ${q + 1}`, type: 'word', word: 'גחלת', decoys: 'שרמ', time_limit_sec: OPEN_SEC + 10 }
      : q % 3 === 2
      ? { text: `משפחה ${i} שאלה מספרית ${q + 1}`, type: 'number', answer_value: 100, time_limit_sec: OPEN_SEC + 10 }
      : { text: `משפחה ${i} שאלה ${q + 1}`, type: 'choice', time_limit_sec: OPEN_SEC + 10,
        options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 40 }, { text: 'ג', percent: 0 }] };
    const r = await c.api('POST', '/api/questions', body);
    items.push({ question_id: (r.question || r).id, ...(TEAM_GAME ? { chapter: 1, ...(q % 3 ? { mode: 'team' } : {}) } : {}) });
  }
  const g = await c.api('POST', '/api/games', { name: `ערב משפחה ${i}`, settings: { eliminated_mode: 'gallery', ...(TEAM_GAME ? { teams: true } : {}) }, items });
  const gid = (g.game || g).id;
  await c.api('POST', `/api/games/${gid}/start`);
  const host = await c.api('GET', `/api/games/${gid}/host`);
  return { i, c, gid, code: host.game.join_code, key: host.screen_key, stages: [] };
}

async function bigEvening(f, ctl) {
  let poll = false;
  const now = async () => { const x = await f.c.api('GET', `/api/games/${f.gid}/host`); poll = x.question?.type === 'poll'; return x.stage; };
  for (let k = 0; k < 200; k++) {
    const stage = await now();
    if (f.stages.at(-1) !== stage) f.stages.push(stage);
    if (stage === 'chapter_end') { f.final = await ctl('end'); return; }
    if (stage === 'open' || stage === 'est_open') { await sleep(OPEN_SEC * 1000); if ((await now()) === stage) await ctl('close'); }
    else if (stage === 'closed') await ctl(poll ? 'open_estimate' : 'reveal');
    else if (stage === 'est_closed' || stage === 'poll_result') await ctl('reveal');
    else if (stage === 'revealed') { await sleep(4000); await ctl('leaderboard', { show: true }); await sleep(2000); await ctl('next'); }
    else if (stage === 'boom') { if ((f.boomTicks = (f.boomTicks || 0) + 1) > 30) await ctl('reveal'); await sleep(1500); }
    else await ctl('next');
  }
}

async function hostEvening(f, stop) {
  const ctl = (a) => f.c.api('POST', `/api/games/${f.gid}/${a}`);
  // מחכים שכולם יצטרפו (עד דקה וחצי)
  for (let t = 0; t < 90; t++) {
    const s = await f.c.api('GET', `/api/games/${f.gid}/host`);
    if ((s.players || []).length >= PLAYERS) break;
    await sleep(1000);
  }
  await ctl('chapter');
  if (BIG) { await bigEvening(f, ctl); f.done = true; if (stop.families.every((x) => x.done)) stop.done = true; return; }
  for (let q = 0; q < QUESTIONS; q++) {
    // במשחק בקבוצות יש מסכי ביניים (חלוקה לקבוצות, סוף סבב): ממשיכים עד שהשאלה הבאה פתוחה
    let s = await ctl('next');
    for (let k = 0; TEAM_GAME && k < 6 && !['open', 'question', 'team'].includes(s.stage); k++) { f.stages.push(s.stage); await sleep(3000); s = await ctl('next'); }
    f.stages.push(s.stage);
    await sleep(OPEN_SEC * 1000);
    try { await ctl('reveal'); } catch (e) { if (!TEAM_GAME || !/אין שאלה לחשיפה/.test(e.message)) f.err = e.message; }   // סבב קבוצתי נגמר לבד כשכולם ניחשו
    await sleep(6000);
  }
  f.done = true;
  if (stop.families.every((x) => x.done)) stop.done = true;
}

async function run() {
  seedAccounts();
  await startServer();
  const admin = new Client();
  await admin.api('POST', '/api/login', { password: 'pw' });
  const product = await admin.api('POST', '/api/admin/products', {
    kind: 'event', name: 'עומס', max_players: 1000, price_agorot: 100, valid_hours: 48, period_days: 30, active: true,
  });

  console.log(`הכנה: ${FAMILIES} משפחות × ${PLAYERS} משתתפים, ${QUESTIONS} שאלות…`);
  const families = [];
  for (let i = 0; i < FAMILIES; i++) families.push(await setupFamily(i, admin, product.id));
  const codes = families.map((f) => f.code);
  console.log(`קודי משחק: ${codes.join(', ')}  (ייחודיים: ${new Set(codes).size === codes.length ? 'כן' : 'לא!'})`);

  // מסכים: מנחה + הקרנה לכל משפחה
  const sockets = [];
  for (const f of families) {
    sockets.push(watcher(f.c, f.gid, `/api/games/${f.gid}/host`, f.gid));
    sockets.push(watcher(new Client(), f.gid, `/api/screen/${f.gid}?k=${f.key}`, { id: f.gid, k: f.key }));
  }

  const stop = { done: false, families };
  const phones = [];
  for (const f of families) {
    for (let p = 0; p < PLAYERS; p++) {
      const phone = phoneOf(f.i, p);
      phones.push({ f, ph: new Phone(phone, `call-${f.i}-${p}`, f.code), phone });
    }
  }

  // מדידות רציפות: השהיית השרת (בדיקת תקינות כל חצי שנייה) ומעבד/זיכרון כל 3 שניות
  const t0 = Date.now();
  const cpu0 = await sampleProc();
  const healthLoop = (async () => {
    while (!stop.done) {
      const s = Date.now();
      try { await fetch(BASE + '/api/health'); healthMs.push(Date.now() - s); } catch { /* נספר בשגיאות הטלפונים */ }
      await sleep(500);
    }
  })();
  const procLoop = (async () => {
    let prev = cpu0; let prevT = Date.now();
    while (!stop.done) {
      await sleep(3000);
      const s = await sampleProc();
      if (s && prev) {
        const now = Date.now();
        samples.push({ cpuPct: Math.round(((s.cpuSec - prev.cpuSec) / ((now - prevT) / 1000)) * 100), rssMb: s.rssMb });
        prev = s; prevT = now;
      }
      const live = yemotMs.length;
      process.stdout.write(`\r  ${Math.round((Date.now() - t0) / 1000)}s · ${live} בקשות ימות · מעבד ${samples.at(-1)?.cpuPct ?? '-'}% · זיכרון ${samples.at(-1)?.rssMb ?? '-'}MB   `);
    }
  })();

  await Promise.all([
    ...phones.map(({ ph }) => ph.run(stop)),
    ...families.map((f) => hostEvening(f, stop)),
  ]);
  await Promise.all([healthLoop, procLoop]);
  const secs = (Date.now() - t0) / 1000;
  for (const s of sockets) s.close();
  console.log('\n');

  // ---------- בדיקה במסד ----------
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(DB_FILE, { readOnly: true });
  let wrongGame = 0; let missingJoin = 0; let missingAnswers = 0; let expected = 0;
  for (const { f, phone } of phones) {
    const pl = db.prepare('SELECT id FROM players WHERE phone = ?').get(phone);
    if (!pl) { missingJoin++; continue; }
    const games = db.prepare('SELECT game_id FROM game_players WHERE player_id = ?').all(pl.id).map((r) => r.game_id);
    if (!games.includes(f.gid)) missingJoin++;
    if (games.some((g) => g !== f.gid)) wrongGame++;
    const n = db.prepare(`SELECT COUNT(DISTINCT question_id) AS n FROM answers WHERE game_id = ? AND player_id = ? AND kind IN ('answer','gallery','tguess','estimate')`).get(f.gid, pl.id).n;
    expected += QUESTIONS;
    missingAnswers += Math.max(0, QUESTIONS - n);
  }
  if (BIG) {
    const f = families[0];
    console.log('שלבים:', f.stages.join(' ← '));
    console.log('קבוצות:', f.final.squads.list.map((x) => `${x.name}: ${x.members} שחקנים, ${x.total} נק׳`).join(' · '));
    console.log('בלי קבוצה:', f.final.players.filter((p) => !p.squad).length, '· גודל התמונה של המסך:', Math.round(JSON.stringify(f.final).length / 1024), 'KB');
  }
  if (TEAM_GAME) {
    console.log('שלבים:', families[0].stages.join(' ← '));
    console.log('קבוצות:', JSON.stringify(db.prepare('SELECT team, COUNT(*) AS n FROM game_teams GROUP BY team').all()));
    console.log('תשובות לפי שאלה:', JSON.stringify(db.prepare('SELECT q.type, a.kind, COUNT(DISTINCT a.player_id) AS players FROM answers a JOIN questions q ON q.id = a.question_id GROUP BY a.question_id, a.kind').all()));
  }
  const errLines = (child.log.match(/yemot error|Error:/g) || []).length;

  const total = FAMILIES * PLAYERS;
  const reqRate = Math.round(yemotMs.length / secs);
  const maxCpu = Math.max(0, ...samples.map((s) => s.cpuPct));
  const avgCpu = samples.length ? Math.round(samples.reduce((a, s) => a + s.cpuPct, 0) / samples.length) : 0;
  const maxRss = Math.max(0, ...samples.map((s) => s.rssMb));
  console.log(`===== ${FAMILIES} משפחות × ${PLAYERS} = ${total} שיחות בו-זמנית, ${QUESTIONS} שאלות, ${Math.round(secs)} שניות =====`);
  console.log(`ימות – זמן תגובה:   ${stat(yemotMs)} · ${reqRate} בקשות בשנייה`);
  console.log(`מסכים – טעינת מצב:  ${stat(snapMs)}`);
  console.log(`השהיית השרת:        ${stat(healthMs)}`);
  console.log(`מעבד: ממוצע ${avgCpu}% · שיא ${maxCpu}% (100% = ליבה אחת מלאה) · זיכרון שיא ${maxRss}MB`);
  console.log(`הצטרפות: ${total - missingJoin}/${total} · במשחק של משפחה אחרת: ${wrongGame} · קוד התבקש שוב: ${problems.codeAgain} · "המשחק מלא": ${problems.full}`);
  console.log(`תשובות שנקלטו: ${expected - missingAnswers}/${expected} (${((1 - missingAnswers / Math.max(1, expected)) * 100).toFixed(2)}%)`);
  console.log(`שגיאות: HTTP ${problems.http} · רשת ${problems.netErr} · תשובת תקלה לטלפון ${problems.errorReply} · ניתוקים ${problems.hangup} · מסכים ${problems.snapErr} · שגיאות ביומן השרת ${errLines}`);
  const hostErr = families.filter((f) => f.err).map((f) => `${f.i}: ${f.err}`);
  if (hostErr.length) console.log('תקלות מנחה:', hostErr.slice(0, 5));
  const ok = !wrongGame && !missingJoin && !problems.http && !problems.netErr && !problems.errorReply && missingAnswers === 0;
  console.log(ok ? '✅ עבר' : '❌ יש בעיות – ראו למעלה');
  fs.writeFileSync(path.join(os.tmpdir(), `trivia-load-${FAMILIES}x${PLAYERS}.json`), JSON.stringify({
    FAMILIES, PLAYERS, QUESTIONS, secs, reqRate, yemot: [50, 95, 99].map((p) => pct(yemotMs, p)), snap: [50, 95, 99].map((p) => pct(snapMs, p)),
    health: [50, 95, 99].map((p) => pct(healthMs, p)), avgCpu, maxCpu, maxRss, wrongGame, missingJoin, missingAnswers, expected, problems, errLines,
  }));
  if (errLines) console.log(child.log.split('\n').filter((l) => /error/i.test(l)).slice(0, 8).join('\n'));
  return ok;
}

(async () => {
  let ok = false;
  try { ok = await run(); } catch (err) { console.error(err); if (child) console.log(child.log.slice(-600)); }
  if (child) child.kill();
  await sleep(500);
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* נעול */ }
  process.exit(ok ? 0 : 1);
})();
