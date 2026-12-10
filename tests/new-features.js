// בדיקת התוספות: עריכה מרוכזת של שאלות, מדיה לפני+עם+אחרי באותה שאלה, הגרלת שחקני גמר לבום,
// איפוס אייקונים ומחיקת כל השחקנים. מסד זמני ופורט 3994 – לא נוגע במסד האמיתי.
// הפעלה: node tests/new-features.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3994;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-new-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', SESSION_SECRET: 's',
  YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', YEMOT_QUIET: '1',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 800)}`); };

let cookie = '';
async function api(method, url, body) {
  const opts = { method, headers: { cookie } };
  if (body instanceof FormData) opts.body = body;
  else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
  const res = await fetch(BASE + url, opts);
  const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
  const text = await res.text();
  try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
}
const ctl = async (gid, a, b) => { const r = await api('POST', `/api/games/${gid}/${a}`, b); if (r.status !== 200) throw new Error(`${a}: ${JSON.stringify(r.data)}`); return r.data; };
const host = async (gid) => (await api('GET', `/api/games/${gid}/host`)).data;

class Phone {
  constructor(phone, callId) {
    this.phone = phone;
    this.base = [['ApiCallId', callId], ['ApiPhone', phone], ['token', 'tok']];
    this.pairs = [];
    this.lastVar = null;
  }
  async send() {
    const qs = new URLSearchParams([...this.base, ...this.pairs]).toString();
    const res = await fetch(`${BASE}/yemot?${qs}`);
    const text = await res.text();
    const m = text.match(/read=[^=]*=([^,]+),/);
    this.lastVar = m ? m[1] : null;
    return text;
  }
  press(v) { if (this.lastVar) this.pairs.push([this.lastVar, String(v)]); return this.send(); }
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

// תמונת PNG זעירה (1×1)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
async function uploadImage(name) {
  const fd = new FormData();
  fd.append('file', new Blob([PNG], { type: 'image/png' }), name);
  const r = await api('POST', '/api/questions/media', fd);
  if (r.status !== 200) throw new Error('upload: ' + JSON.stringify(r.data));
  return r.data;
}

let phoneSeq = 0;
async function joinPhones(code, n) {
  const P = [];
  for (let i = 0; i < n; i++) {
    phoneSeq += 1;
    const ph = new Phone('05430' + String(phoneSeq).padStart(5, '0'), 'nf-' + phoneSeq);
    await ph.send();
    await ph.press(code);
    P.push(ph);
  }
  return P;
}

async function run() {
  await api('POST', '/api/login', { password: 'pw' });

  // ---------- 1. עריכה מרוכזת ----------
  const n1 = (await api('POST', '/api/questions', { text: 'מספרית א', type: 'number', answer_value: 80, scale: 'linear', tolerance: 10, time_limit_sec: 10 })).data;
  const n2 = (await api('POST', '/api/questions', { text: 'מספרית ב', type: 'number', answer_value: 50, time_limit_sec: 15, category: 'ישן' })).data;
  const b1 = (await api('POST', '/api/questions', { text: 'בום מרוכז', type: 'boom', target: 1111 })).data;
  let r = await api('POST', '/api/questions/bulk', { ids: [n1.id, n2.id, b1.id], set: { time_limit_sec: 30, difficulty: 3, category: 'חדש' } });
  check('bulk: 3 questions updated, boom time skipped', r.status === 200 && r.data.changed === 3 && r.data.skipped_boom === 1, r);
  const after = (await api('GET', '/api/questions')).data.items;
  const byId = (id) => after.find((q) => q.id === id);
  check('bulk: time / difficulty / category applied', byId(n1.id).time_limit_sec === 30 && byId(n2.id).time_limit_sec === 30
    && [n1, n2, b1].every((q) => byId(q.id).difficulty === 3 && byId(q.id).category === 'חדש')
    && byId(n2.id).answer_value === 50 && byId(n1.id).scale === 'linear', [byId(n1.id), byId(n2.id), byId(b1.id)]);
  check('bulk: boom keeps its own time', byId(b1.id).time_limit_sec === b1.time_limit_sec, [byId(b1.id), b1]);
  r = await api('POST', '/api/questions/bulk', { ids: [n1.id], set: { time_limit_sec: 500 } });
  check('bulk: invalid time rejected', r.status === 400, r);
  r = await api('POST', '/api/questions/bulk', { ids: [], set: { time_limit_sec: 20 } });
  check('bulk: empty selection rejected', r.status === 400, r);

  // ---------- 2. מדיה לפני + עם + אחרי ----------
  const [mBefore, mWith, mAfter] = [await uploadImage('a.png'), await uploadImage('b.png'), await uploadImage('c.png')];
  const mq = (await api('POST', '/api/questions', {
    text: 'שאלה עם שלוש מדיות', type: 'number', answer_value: 10, time_limit_sec: 60,
    media: [
      { file: mAfter.file, kind: 'image', mode: 'after' },
      { file: mBefore.file, kind: 'image', mode: 'before', sec: 0, caption: 'לפני' },
      { file: mWith.file, kind: 'image', mode: 'with' },
    ],
  })).data;
  check('media: three slots saved, ordered before/with/after', Array.isArray(mq.media) && mq.media.map((m) => m.mode).join() === 'before,with,after'
    && mq.media[0].caption === 'לפני', mq);
  const legacy = (await api('POST', '/api/questions', { text: 'מדיה במבנה הישן', type: 'number', answer_value: 1, media: { file: mWith.file, kind: 'image', mode: 'after' } })).data;
  check('media: legacy single object still accepted', Array.isArray(legacy.media) && legacy.media.length === 1 && legacy.media[0].mode === 'after', legacy);
  r = await api('POST', '/api/questions', { text: 'שתי מדיות לאותו מועד', type: 'number', answer_value: 1,
    media: [{ file: mWith.file, kind: 'image', mode: 'with' }, { file: mAfter.file, kind: 'image', mode: 'with' }] });
  check('media: two files for the same slot rejected', r.status === 400, r);
  r = await api('POST', '/api/questions/bulk', { ids: [mq.id], set: { media_sec: 7 } });
  const mq2 = (await api('GET', '/api/questions')).data.items.find((q) => q.id === mq.id);
  check('bulk: image display time applied to all images of the question', r.status === 200 && mq2.media.every((m) => m.sec === 7), mq2);
  await api('POST', '/api/questions/bulk', { ids: [mq.id], set: { media_sec: 0 } });

  const boomM = (await api('POST', '/api/questions', { text: 'בום מדיה', type: 'boom', target: 2222 })).data;
  let G = (await api('POST', '/api/games', { name: 'media', items: [{ question_id: mq.id }, { question_id: boomM.id }] })).data;
  let gid = G.id;
  await ctl(gid, 'start');
  await ctl(gid, 'chapter');
  let s = await host(gid);
  check('media flow: host knows a before-media is waiting', s.stage === 'idle' && s.question.media_before === true && s.question.media_list.length === 3, s.question);
  await ctl(gid, 'next');
  s = await host(gid);
  check('media flow: stage media shows the "before" file', s.stage === 'media' && s.question.media && s.question.media.mode === 'before' && s.question.media.url.endsWith(mBefore.file), [s.stage, s.question.media]);
  await ctl(gid, 'next');
  s = await host(gid);
  check('media flow: open question shows the "with" file', s.stage === 'open' && s.question.media && s.question.media.mode === 'with' && s.question.media.url.endsWith(mWith.file), [s.stage, s.question.media]);
  await ctl(gid, 'close');
  await ctl(gid, 'reveal');
  s = await host(gid);
  check('media flow: after reveal an "after" file is announced', s.stage === 'revealed' && s.media_after === true, [s.stage, s.media_after]);
  await ctl(gid, 'next');
  s = await host(gid);
  check('media flow: stage media_after shows the "after" file', s.stage === 'media_after' && s.question.media && s.question.media.mode === 'after' && s.question.media.url.endsWith(mAfter.file), [s.stage, s.question.media]);
  await ctl(gid, 'end');

  // ---------- 3. הגרלת שחקני גמר לבום ----------
  const qs = [];
  for (let i = 0; i < 2; i++) {
    qs.push((await api('POST', '/api/questions', { text: `הגרלה ${i}`, type: 'number', answer_value: 80, scale: 'linear', tolerance: 10, time_limit_sec: 60 })).data);
  }
  const boomD = (await api('POST', '/api/questions', { text: 'בום הגרלה', type: 'boom', target: 3333 })).data;
  const items = [...qs.map((q) => ({ question_id: q.id })), { question_id: boomD.id }];

  // 3א. מבין 2 המובילים בערב → בדיוק שני המובילים
  G = (await api('POST', '/api/games', { name: 'draw top', items, settings: { boom_draw: { [boomD.id]: { from: 'top', top: 2 } } } })).data;
  gid = G.id;
  await ctl(gid, 'start');
  let P = await joinPhones(G.join_code, 5);
  await ctl(gid, 'chapter');
  for (const ph of P) await ph.press('None');
  await ctl(gid, 'next');
  for (const ph of P) await ph.press('None');
  const vals = [80, 79, 0, 0, 0];
  for (let i = 0; i < P.length; i++) await P[i].press(vals[i]);
  await ctl(gid, 'reveal');
  s = await host(gid);
  check('draw chapter: nobody eliminated by score', s.chapter.draw === 'top' && s.elimination && s.elimination.quota === 0 && s.elimination.eliminated.length === 0
    && s.players.filter((p) => p.status === 'active').length === 5, [s.chapter, s.elimination]);
  const idOf = (i) => s.players.find((p) => String(p.phone || '').endsWith(P[i].phone.slice(-5)))?.id;
  const top2 = [idOf(0), idOf(1)].sort().join();
  await ctl(gid, 'next');                 // שאלה 2
  await ctl(gid, 'close');
  await ctl(gid, 'reveal');
  await ctl(gid, 'next');                 // בום → הגרלה
  s = await host(gid);
  check('draw top 2: the two leaders are the finalists', s.stage === 'boom' && s.boom && s.boom.drawn === true
    && s.boom.finalists.slice().sort().join() === top2 && s.boom.out.length === 0, [s.stage, s.boom, top2]);
  check('draw top 2: screen gets the pool (the 2 leaders) for the draw scene', Array.isArray(s.boom.pool)
    && s.boom.pool.slice().sort().join() === top2, s.boom.pool);
  check('draw: the rest are out of the boom', s.players.filter((p) => p.status === 'active').length === 2
    && s.players.filter((p) => p.status === 'eliminated').length === 3, s.players.map((p) => p.status));
  // חזרה אחורה מהבום מחזירה את כולם
  await ctl(gid, 'back');
  s = await host(gid);
  check('draw: back from the boom restores everyone', s.players.filter((p) => p.status === 'active').length === 5, s.players.map((p) => p.status));
  await ctl(gid, 'end');

  // 3ב. מרשימת שמות: 2 מתוך 3 שסומנו
  G = (await api('POST', '/api/games', { name: 'draw list', items })).data;
  gid = G.id;
  await ctl(gid, 'start');
  P = await joinPhones(G.join_code, 5);
  s = await host(gid);
  const idOf2 = (i) => s.players.find((p) => String(p.phone || '').endsWith(P[i].phone.slice(-5)))?.id;
  const listIds = [idOf2(1), idOf2(3), idOf2(4)];
  r = await api('PUT', `/api/games/${gid}`, { name: 'draw list', settings: { boom_draw: { [boomD.id]: { from: 'list', ids: [] } } } });
  check('draw list: empty list rejected', r.status === 400, r);
  r = await api('PUT', `/api/games/${gid}`, { name: 'draw list', settings: { boom_draw: { [boomD.id]: { from: 'list', ids: listIds } } } });
  check('draw list: settings saved', r.status === 200, r);
  await ctl(gid, 'chapter');
  for (const qi of [0, 1]) { await ctl(gid, 'next'); await ctl(gid, 'close'); await ctl(gid, 'reveal'); void qi; }
  await ctl(gid, 'next');
  s = await host(gid);
  check('draw list: 2 finalists, both from the list', s.stage === 'boom' && s.boom.finalists.length === 2
    && s.boom.finalists.every((id) => listIds.includes(id)), [s.boom && s.boom.finalists, listIds]);
  // הנבחר מנחש נכון → מנצח; מי שלא הוגרל לא נחשב בתוצאות הבום
  await ctl(gid, 'reveal');               // סגירת הבום והכרעה
  s = await host(gid);
  // בפרק בלי הדחות הבום הוא דו־קרב בונוס: קודם boom_end עם מנצח מבין המוגרלים, ואז סוף הפרק לפי הניקוד בפרק
  check('draw list: boom ends as a bonus duel with a drawn winner', s.stage === 'boom_end' && s.boom.winner_id != null
    && s.boom.finalists.includes(s.boom.winner_id) && s.boom.final === false, [s.stage, s.chapter, s.boom]);
  const duelWinner = s.boom.winner_id;
  await ctl(gid, 'next');
  s = await host(gid);
  const top = [...s.players].sort((a, b) => b.chapter_score - a.chapter_score)[0];
  check('draw list: chapter ends by chapter score (boom bonus counted)', s.stage === 'chapter_end'
    && s.chapter.winner_id === top.id && s.players.find((p) => p.id === duelWinner).chapter_score >= 500, [s.stage, s.chapter.winner_id, s.players.map((p) => [p.id, p.chapter_score])]);
  await ctl(gid, 'end');

  // ---------- 3ב2. פרקים מפורשים: כמה בומים בפרק, פרק בלי בום, פרק בלי הדחות ----------
  const eq = [];
  for (let i = 0; i < 4; i++) {
    eq.push((await api('POST', '/api/questions', { text: `פרקים ${i}`, type: 'number', answer_value: 80, scale: 'linear', tolerance: 100, time_limit_sec: 60 })).data);
  }
  const bMid = (await api('POST', '/api/questions', { text: 'בום אמצע', type: 'boom', target: 4444 })).data;
  const bEnd = (await api('POST', '/api/questions', { text: 'בום סוף', type: 'boom', target: 5555 })).data;
  const bNo = (await api('POST', '/api/questions', { text: 'בום בלי הדחות', type: 'boom', target: 6666 })).data;
  // פרק 1 (עם הדחות): ש0, ש1, בום אמצע, ש2, בום סוף · פרק 2 (בלי הדחות): בום, ש3 – בלי בום בסוף
  const chItems = [
    { question_id: eq[0].id, chapter: 1 }, { question_id: eq[1].id, chapter: 1 }, { question_id: bMid.id, chapter: 1 },
    { question_id: eq[2].id, chapter: 1 }, { question_id: bEnd.id, chapter: 1 },
    { question_id: bNo.id, chapter: 2 }, { question_id: eq[3].id, chapter: 2 },
  ];
  G = (await api('POST', '/api/games', { name: 'chapters', items: chItems, settings: { no_elim: [2] } })).data;
  gid = G.id;
  let d = (await api('GET', `/api/games/${gid}`)).data;
  check('explicit chapters: 2 chapters, 2 booms in chapter 1, chapter 2 without eliminations', d.chapters.length === 2
    && d.chapters[0].booms === 2 && d.chapters[0].with_elim === true && d.chapters[0].elim === 3
    && d.chapters[1].with_elim === false && d.chapters[1].ends_with_boom === false
    && d.items.map((i) => i.chapter).join() === '1,1,1,1,1,2,2', d.chapters);
  await ctl(gid, 'start');
  P = await joinPhones(G.join_code, 5);
  await ctl(gid, 'chapter');
  const answerAll = async (vals) => {
    for (const ph of P) await ph.press('None');
    for (let i = 0; i < P.length; i++) if (vals[i] != null) await P[i].press(vals[i]);
  };
  const activeN = (st) => st.players.filter((p) => p.status === 'active').length;
  await ctl(gid, 'next'); await answerAll([80, 70, 60, 50, 0]); await ctl(gid, 'reveal');
  s = await host(gid);
  check('chapter 1: eliminations aim at the last boom (3 questions left → 1 out)', s.elimination.quota === 1 && activeN(s) === 4
    && s.chapter.elim === true && s.chapter.boom_nos.join() === '3,5', [s.elimination, s.chapter]);
  await ctl(gid, 'next'); await answerAll([80, 70, 60, 50, null]); await ctl(gid, 'reveal');
  s = await host(gid);
  check('chapter 1: second question → 3 left', activeN(s) === 3, s.players.map((p) => p.status));
  await ctl(gid, 'next');   // בום באמצע הפרק: 2 המובילים בפרק מבין הפעילים
  s = await host(gid);
  const lead = [...s.players].filter((p) => p.status === 'active').map((p) => p.id);
  check('mid boom: duel between the 2 leaders, not final', s.stage === 'boom' && s.boom.finalists.length === 2 && s.boom.final === false
    && s.chapter.boom_pick === 'top', [s.boom, s.chapter]);
  await ctl(gid, 'reveal');   // הכרעה ידנית
  s = await host(gid);
  const midWinner = s.boom.winner_id;
  check('mid boom: ends with boom_end and a winner', s.stage === 'boom_end' && midWinner != null && s.chapter.status === 'live', [s.stage, s.boom]);
  await ctl(gid, 'next');
  s = await host(gid);
  check('after mid boom: the 3 who were active play on', s.stage === 'open' && activeN(s) === 3 && lead.length === 2, s.players.map((p) => [p.id, p.status]));
  await answerAll([80, 70, 60, 50, null]); await ctl(gid, 'reveal');
  s = await host(gid);
  check('last question before the final boom → 2 left', activeN(s) === 2, s.players.map((p) => p.status));
  await ctl(gid, 'next');
  s = await host(gid);
  check('final boom: the 2 survivors, decides the chapter', s.stage === 'boom' && s.boom.finalists.length === 2 && s.boom.final === true, s.boom);
  await ctl(gid, 'reveal');
  s = await host(gid);
  check('final boom → chapter end with winner', s.stage === 'chapter_end' && s.chapter.winner_id != null, [s.stage, s.chapter]);
  await ctl(gid, 'chapter');   // פרק 2 – בלי הדחות, מתחיל בבום
  await ctl(gid, 'next');
  s = await host(gid);
  check('chapter 2 (no eliminations): boom draws 2 of all 5', s.stage === 'boom' && s.boom.drawn && s.boom.finalists.length === 2
    && s.chapter.elim === false && s.chapter.draw === 'all', [s.boom, s.chapter]);
  check('chapter 2: draw pool = all 5 players, finalists among them', s.boom.pool?.length === 5
    && s.boom.finalists.every((id) => s.boom.pool.includes(id)), s.boom.pool);
  await ctl(gid, 'reveal');
  s = await host(gid);
  const w2 = s.boom.winner_id;
  check('chapter 2: boom is a bonus duel', s.stage === 'boom_end' && w2 != null, s.stage);
  await ctl(gid, 'next');
  s = await host(gid);
  check('chapter 2: everyone back for the next question, no eliminations', s.stage === 'open' && activeN(s) === 5, s.players.map((p) => p.status));
  await answerAll([0, 0, 0, 0, 0]); await ctl(gid, 'reveal');
  s = await host(gid);
  check('chapter 2: nobody eliminated', s.elimination.quota === 0 && activeN(s) === 5, s.elimination);
  await ctl(gid, 'next');   // אין עוד פריטים – הפרק מסתיים לפי הניקוד (בונוס הבום נספר)
  s = await host(gid);
  check('chapter 2 without a final boom: winner = top chapter score = boom duel winner', s.stage === 'chapter_end' && s.chapter.winner_id === w2, [s.chapter, w2]);
  await ctl(gid, 'end');
  void midWinner;

  // ---------- 3ג. הדחה: הודעה בטלפון (גם במצב שקט) לפי שיטת המשחק, והמתנה על ההדחה בריצה אוטומטית ----------
  for (const mode of ['out', 'gallery']) {
    G = (await api('POST', '/api/games', { name: `elim ${mode}`, items, settings: { eliminated_mode: mode, autoplay: true } })).data;
    gid = G.id;
    await ctl(gid, 'start');
    P = await joinPhones(G.join_code, 4);
    await ctl(gid, 'auto', { on: false }).catch(() => {});
    await ctl(gid, 'chapter');
    for (const ph of P) await ph.press('None');
    await ctl(gid, 'next');
    for (const ph of P) await ph.press('None');
    for (const [i, v] of [80, 80, 80, 0].entries()) await P[i].press(v);   // 4 שחקנים, 2 שאלות, 2 לבום → מכסה 1
    await ctl(gid, 'reveal');
    s = await host(gid);
    const outId = s.elimination && s.elimination.eliminated[0];
    const loser = P.find((ph) => s.players.find((p) => p.id === outId && String(p.phone).endsWith(ph.phone.slice(-5))));
    const heard = loser ? await loser.press('None') : '';
    const winnerHeard = await P[0].press('None');
    check(`phone (${mode}): the eliminated player hears the matching instruction`, s.elimination.eliminated.length === 1 && loser
      && (mode === 'out' ? heard.includes('נתראה בפרק הבא') : heard.includes('ליציע') && heard.includes('להמשיך לענות')), [mode, heard]);
    check(`phone (${mode}): a survivor hears no elimination notice`, !winnerHeard.includes('הודחת'), winnerHeard);
    if (mode === 'out') {
      await ctl(gid, 'auto', { on: true });
      await sleep(300);
      s = await host(gid);
      const wait = s.auto && s.auto.next_at ? s.auto.next_at - s.server_now : null;
      // אנימציית החשיפה (8.1 שנ׳) + מודח אחד → המינימום, 5 שניות
      check('autoplay: hold on elimination = reveal animation + 5s minimum', wait != null && wait > 12500 && wait <= 13100, [wait, s.auto]);
      await ctl(gid, 'auto', { on: false });
    }
    await ctl(gid, 'end');
  }

  // ---------- 4. איפוס אייקונים ומחיקת כל השחקנים ----------
  const pl = (await api('GET', '/api/players')).data;
  await api('PUT', `/api/players/${pl[0].id}`, { name: 'יוסי כהן', phone: pl[0].phone, avatar_text: '🦁', avatar_color: '#112233' });
  let one = (await api('GET', '/api/players')).data.find((p) => p.id === pl[0].id);
  check('icon text: emoji set', one.avatar.text === '🦁', one);
  r = await api('POST', '/api/players/reset-icons');
  one = (await api('GET', '/api/players')).data.find((p) => p.id === pl[0].id);
  check('reset icons: back to the first name', r.status === 200 && one.avatar_text === '' && one.avatar_color === '' && one.avatar.text === 'יוסי', one);
  r = await api('POST', '/api/players/delete-all', {});
  check('delete all: refused without explicit confirm', r.status === 400, r);
  r = await api('POST', '/api/players/delete-all', { confirm: 'DELETE_ALL' });
  const left = (await api('GET', '/api/players?owner=all')).data;
  check('delete all: no players left', r.status === 200 && r.data.deleted === pl.length && left.length === 0, [r, left.length]);
  const qsLeft = (await api('GET', '/api/questions')).data.total;
  check('delete all: questions untouched', qsLeft > 0, qsLeft);
}

(async () => {
  try {
    await startServer();
    await run();
  } catch (err) {
    console.error(err);
    results.push({ name: 'crash', ok: false });
  } finally {
    if (child) child.kill();
  }
  const failed = results.filter((r) => !r.ok).length;
  if (failed && child) console.log(child.log.slice(-3000));
  console.log(`\n${results.length - failed}/${results.length} new-feature checks passed`);
  process.exit(failed ? 1 : 0);
})();
