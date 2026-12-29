// בדיקת תשובות עם קובץ (תמונה / אודיו / וידאו) בשאלה אמריקאית: שמירה, בלי טקסט, קבצים לא תקינים,
// הסבב של הצגת התשובות (כל קטע עד סופו), "הצגת התשובות שוב" באמצע הסבב ובזמן המענה, ומה המסך מקבל בכל שלב
// מסד זמני ופורט 3987. הפעלה: node tests/option-media.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3987;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-optmedia-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', SESSION_SECRET: 's',
  YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', YEMOT_QUIET: '1', QUESTION_FLOW: 'off', ANSWER_LEAD_MS: '1000',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; let total = 0;
const check = (name, c, d) => { total++; if (!c) failed++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d ?? null).slice(0, 700)}`); };

let cookie = '';
async function api(method, url, body) {
  const opts = { method, headers: { cookie } };
  if (body instanceof FormData) opts.body = body;
  else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
  const res = await fetch(BASE + url, opts);
  const set = res.headers.getSetCookie();
  if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
  const text = await res.text();
  try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
}
const ctl = async (gid, a) => { const r = await api('POST', `/api/games/${gid}/${a}`); if (r.status !== 200) throw new Error(`${a}: ${JSON.stringify(r.data)}`); return r.data; };
const host = async (gid) => (await api('GET', `/api/games/${gid}/host`)).data;
const screen = async (G) => (await api('GET', `/api/screen/${G.id}?k=${G.screen_key}`)).data;
async function until(gid, stage, ms = 12000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const h = await host(gid); if (h.stage === stage) return h; await sleep(60); }
  throw new Error(`stage ${stage} not reached`);
}
class Phone {
  constructor(phone) { this.base = [['ApiCallId', 'c' + phone], ['ApiPhone', phone], ['token', 'tok']]; this.pairs = []; }
  async send() {
    this.last = await (await fetch(`${BASE}/yemot?${new URLSearchParams([...this.base, ...this.pairs])}`)).text();
    this.lastVar = (this.last.match(/read=[^=]*=([^,]+),/) || [])[1] || null;
    return this.last;
  }
  press(v) { if (this.lastVar) this.pairs.push([this.lastVar, String(v)]); return this.send(); }
}
const upload = async (bytes, type, name) => {
  const fd = new FormData();
  fd.append('file', new Blob([bytes], { type }), name);
  return (await api('POST', '/api/questions/media', fd)).data;
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.from([36, 0, 0, 0]), Buffer.from('WAVEfmt '), Buffer.alloc(28)]);

async function run() {
  await api('POST', '/api/login', { password: 'pw' });
  const img = await upload(PNG, 'image/png', 'a.png');
  const snd = await upload(WAV, 'audio/wav', 'a.wav');
  check('upload: image and audio', img.kind === 'image' && snd.kind === 'audio', [img, snd]);
  const pic = { file: img.file, kind: 'image' };
  const aud = (dur) => ({ file: snd.file, kind: 'audio', dur });

  // ---------- שמירה ----------
  const base = { type: 'choice', time_limit_sec: 5 };
  const qi = (await api('POST', '/api/questions', { ...base, text: 'מי בתמונה?', options: [{ text: '', percent: 100, media: pic }, { text: 'עם טקסט', percent: 0, media: pic }, { text: 'בלי תמונה', percent: 0 }, { text: '', percent: 0 }] })).data;
  check('image options: kept without text, empty option dropped', qi.options?.length === 3 && qi.options[0].text === '' && qi.options[0].media.url === '/media/' + img.file && !('dur' in qi.options[0].media) && !('media' in qi.options[2]), qi);
  const qa = (await api('POST', '/api/questions', { ...base, text: 'איזה קטע?', options: [{ text: '', percent: 100, media: aud(1) }, { text: 'ב', percent: 0, media: aud(1.5) }] })).data;
  check('audio options: length saved', qa.options?.[0].media.dur === 1 && qa.options[1].media.dur === 1.5, qa);
  const far = (await api('POST', '/api/questions', { ...base, text: 'ארוך', options: [{ text: 'א', percent: 100, media: aud(9999) }, { text: 'ב', percent: 0, media: aud('x') }] })).data;
  check('audio options: length is bounded, unknown gets a default', far.options[0].media.dur === 180 && far.options[1].media.dur === 10, far.options);
  for (const file of ['../../x.png', 'http://evil/x.png', '<b>.png']) {
    const r = await api('POST', '/api/questions', { ...base, text: 'רע', options: [{ text: 'א', percent: 100, media: { file, kind: 'image' } }, { text: 'ב', percent: 0 }] });
    check(`bad file rejected: ${file}`, r.status === 400, r);
  }
  const po = (await api('POST', '/api/questions', { type: 'poll', text: 'סקר', options: [{ text: 'א', media: pic }, { text: 'ב' }] })).data;
  check('poll: options stay text only', po.options?.length === 2 && !po.options[0].media, po);
  const edit = (await api('PUT', `/api/questions/${qa.id}`, { ...qa, text: 'איזה קטע זה?' })).data;
  check('edit keeps the files', edit.options[1].media.file === snd.file && edit.options[1].media.dur === 1.5, edit);
  check('list keeps the files', (await api('GET', '/api/questions?q=' + encodeURIComponent('איזה קטע'))).data.items[0].options[0].media.kind === 'audio');

  // ---------- הסבב ----------
  const G = (await api('POST', '/api/games', { name: 'm', items: [{ question_id: qa.id }, { question_id: qi.id }] })).data;
  await ctl(G.id, 'start');
  const P = [new Phone('0543100001'), new Phone('0543100002')];
  for (const p of P) { await p.send(); await p.press(G.join_code); }
  await ctl(G.id, 'chapter');
  for (const p of P) await p.press('None');
  await ctl(G.id, 'next');
  let h = await until(G.id, 'options');
  check('tour: runs even when the options stage is off', Array.isArray(h.pre.tour) && h.pre.tour.length === 2, h.pre);
  const [a, b] = h.pre.tour;
  check('tour: every clip gets its full length, then the next', a.ms === 1000 && b.ms === 1500 && b.at >= a.at + a.ms && h.pre.sec * 1000 >= b.at + b.ms, h.pre);
  let s = await screen(G);
  check('tour: the screen gets files but no percents', s.question.options[0].media.url && s.question.options.every((o) => o.percent === null) && s.question.preload.length === 2 && s.question.can_replay === true, s.question);
  await P[0].press('1');
  check('tour: press is not accepted yet', (await host(G.id)).responses.length === 0, P[0].last);
  await sleep(1500);
  h = await ctl(G.id, 'replay_options');
  check('replay in the middle of the tour starts it over', h.stage === 'options' && h.pre.ends_at - h.server_now > h.pre.sec * 1000 - 400, h.pre);
  h = await until(G.id, 'open');
  await P[0].press('None');
  await P[0].press('1');
  h = await host(G.id);
  check('open: answer accepted', h.stage === 'open' && h.responses.length === 1, [h.stage, h.responses, P[0].last]);
  h = await ctl(G.id, 'replay_options');
  check('replay while open: back to the tour, the answer stays', h.stage === 'options' && h.responses.length === 1, [h.stage, h.responses]);
  h = await until(G.id, 'open');
  check('after the replay: full answering time again', h.opened_at + h.time_limit_sec * 1000 - h.server_now > 3500, h);
  await P[1].press('None');
  await P[1].press('2');
  h = await until(G.id, 'closed');
  check('both answers counted', h.responses.length === 2, h.responses);
  check('replay after closing is refused', (await api('POST', `/api/games/${G.id}/replay_options`)).status === 400);
  await ctl(G.id, 'reveal');
  s = await screen(G);
  check('reveal: percents with the files', s.question.options[0].percent === 100 && s.question.options[0].media, s.question);
  check('reveal: scores by the first answer', s.responses.find((r) => r.digit === 1)?.accuracy === 1, s.responses);

  // ---------- תמונות: בלי סבב ----------
  await ctl(G.id, 'next');
  h = await until(G.id, 'open');
  check('images only: no tour, no replay', !h.question.can_replay && h.question.options[0].media.kind === 'image', h.question);
  check('images only: replay refused', (await api('POST', `/api/games/${G.id}/replay_options`)).status === 400);
  const other = cookie; cookie = '';
  check('replay needs a login', [401, 403].includes((await api('POST', `/api/games/${G.id}/replay_options`)).status));
  cookie = other;
  const x = await fetch(`${BASE}/api/questions/export.xlsx`, { headers: { cookie } });
  check('export works', x.status === 200);

  // ---------- שאלות מוכנות בתמונות (services/pictureSeed.js) ----------
  const L = (await api('GET', '/api/admin/ideas')).data;
  const pack = (L.packs || L).find((p) => p.title === 'שאלות בתמונות');
  check('picture questions: seeded as a ready game, not published', pack && !pack.active && pack.kind === 'game', pack);
  const full = (await api('GET', `/api/admin/ideas/${pack.id}`)).data;
  const list = full.ideas || full.questions || full.items || [];
  check('picture questions: four pictures each, one right answer', list.length === 13
    && list.every((q) => q.options.length === 4 && q.options.every((o) => o.media?.kind === 'image' && !o.text) && q.options.filter((o) => o.percent === 100).length === 1 && q.options.filter((o) => o.percent === 0).length === 3), list[0] || full);
  const files = [...new Set(list.flatMap((q) => q.options.map((o) => o.media.url)))];
  const got = await Promise.all(files.map(async (u) => { const r = await fetch(BASE + u, { headers: { cookie } }); await r.arrayBuffer(); return r.status === 200 && /image/.test(r.headers.get('content-type')); }));
  check('picture questions: every file is served', files.length > 30 && got.every(Boolean), [files.length, got]);
}

const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: ENV, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
child.stdout.on('data', (d) => { log += d; });
child.stderr.on('data', (d) => { log += d; });
(async () => {
  try {
    for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch { /* עוד לא עלה */ } await sleep(200); }
    await run();
    check('no server errors', !/Error|error:/.test(log), log.slice(-600));
  } catch (e) { failed++; console.error('FAIL', e); console.log(log.slice(-800)); } finally {
    child.kill();
    await sleep(300);
    fs.rmSync(TMP, { recursive: true, force: true });
    console.log(failed ? `${failed} FAILED of ${total}` : `ALL ${total} PASSED`);
    process.exit(failed ? 1 : 0);
  }
})();
