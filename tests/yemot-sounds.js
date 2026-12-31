// צלילים בטלפון: "אתם מחוברים" בזמן ההמתנה (YEMOT_WAIT_SOUND), ו"נקלט" אחרי תשובה.
// הצליל נשמע רק בהמתנה – לא כשהשאלה פתוחה, ולא ברגעים שלפני הפתיחה. בלי ההגדרה – שקט, כמו קודם.
// שני שרתים (עם הצליל ובלעדיו), מסדים זמניים, פורטים 3943–3944. הפעלה: node tests/yemot-sounds.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const results = [];
const check = (name, c, d) => { results.push(Boolean(c)); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + String(JSON.stringify(d)).slice(0, 500)}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NACK = 'm-1006.m-1006';

async function run(port, sound) {
  const tag = sound ? 'with sound' : 'without';
  const wait = sound || 'm-1292';
  const BASE = `http://127.0.0.1:${port}`;
  const env = { ...process.env, PORT: String(port), PASSWORD_POLICY: 'test', DB_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-sounds-')), 't.db'), ADMIN_PASSWORD: 'pw', SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', YEMOT_WAIT_SEC: '', YEMOT_SILENCE: '', YEMOT_ACK_SOUND: '', YEMOT_NACK_SOUND: '', YEMOT_WAIT_SOUND: sound, BREVO_API_KEY: '' };
  const srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env, stdio: 'ignore' });
  process.on('exit', () => srv.kill());
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch { /* עוד לא */ } await sleep(100); }
    let cookie = '';
    const api = async (method, url, body) => {
      const res = await fetch(BASE + url, { method, headers: { cookie, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
      const set = res.headers.getSetCookie();
      if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
      const data = await res.json();
      if (!res.ok) throw new Error(`${url}: ${JSON.stringify(data)}`);
      return data;
    };
    await api('POST', '/api/login', { password: 'pw' });
    const opts = [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }];
    const ids = [];
    for (const q of [{ text: 'אחת', type: 'choice', time_limit_sec: 60, show_sec: 30, options_sec: 1, options: opts }, { text: 'מספר', type: 'number', time_limit_sec: 60, answer_value: 12, show_sec: 1 }, { text: 'בום', type: 'boom', target: 4821 }]) ids.push((await api('POST', '/api/questions', q)).id);
    const g = await api('POST', '/api/games', { name: 'צלילים', items: ids.map((question_id) => ({ question_id, chapter: 1 })) });
    const act = (a, b) => api('POST', `/api/games/${g.id}/${a}`, b || {});
    const phone = (n) => {
      const vars = [];
      const p = { last: '', name: '' };
      p.send = async (val) => {
        if (val !== undefined) vars.push([p.name, String(val)]);
        p.last = await (await fetch(`${BASE}/yemot?${new URLSearchParams([['ApiCallId', `c${n}`], ['ApiPhone', `050123450${n}`], ['token', 'tok'], ...vars])}`)).text();
        [, p.prompt, p.name] = p.last.match(/read=([^=]*)=([^,]+),/) || [];
        p.said = (p.last.match(/id_list_message=([^&]*)/) || [])[1] || '';
        return p;
      };
      return p;
    };
    const [A, B, C] = [phone(1), phone(2), phone(3)];
    for (const p of [A, B, C]) { await p.send(); await p.send(g.join_code); }
    check(`${tag}: lobby wait`, A.prompt === wait && A.name.startsWith('wait_') && /הצטרפתם/.test(A.said), A.last);

    await act('start');
    await act('chapter');
    let h = await act('next');
    for (let i = 0; i < 3 && h.stage !== 'show'; i++) h = await act('next');   // מסך ההסבר של סוג השאלה
    await A.send();
    check(`${tag}: question on screen, long before it opens`, h.stage === 'show' && A.prompt === wait, [h.stage, A.last]);
    for (let i = 0; i < 3 && h.stage !== 'options' && h.stage !== 'open'; i++) h = await act('next');
    if (h.stage === 'options') { await A.send(); check(`${tag}: just before it opens – silent`, A.prompt === 'm-1292', A.last); }
    for (let i = 0; i < 40 && (await api('GET', `/api/games/${g.id}/host`)).stage !== 'open'; i++) await sleep(100);
    for (const p of [A, B, C]) await p.send();
    check(`${tag}: open question – silent prompt`, [A, B, C].every((p) => p.prompt === 'm-1292' && p.name.startsWith('ans_')), [A.last, B.last]);
    await A.send(1);
    check(`${tag}: answer → beep and "נקלט", then the waiting sound`, A.said === 'm-1006.t-נקלט' && A.prompt === wait && A.name.startsWith('wait_'), A.last);
    await B.send(7);
    check(`${tag}: invalid digit → double beep, asked again in silence`, B.said === NACK && B.prompt === 'm-1292' && B.name.startsWith('ans_'), B.last);
    await A.send(2);
    check(`${tag}: second answer → "כבר ענית", never "נקלט"`, /כבר ענית/.test(A.said) && !/נקלט/.test(A.said), A.last);
    await act('pause');
    await C.send();
    check(`${tag}: paused`, /מוקפא/.test(C.said) && C.prompt === wait, C.last);
    await act('resume');
  } finally { srv.kill(); }
}

(async () => {
  for (const r of await Promise.allSettled([run(3943, 'f-wait'), run(3944, '')])) if (r.reason) check(r.reason.stack, false);
  console.log(`\n${results.filter(Boolean).length}/${results.length}`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
