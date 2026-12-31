// הפעלה של משחק מורחב מתחילתו ועד סופו, דרך הטלפון: הצטרפות לקבוצות, ניקוד בממוצע, נציגים לבום, שדה מוקשים, חזרה, קפיצה, איפוס והעברה באמצע.
// מסד זמני ופורט 3942. הפעלה: node tests/big-play.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-bigplay-'));
Object.assign(process.env, { PORT: '3942', PASSWORD_POLICY: 'test', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local', SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', BREVO_API_KEY: '', NODE_ENV: 'test', QUESTION_FLOW: 'off', SQUAD_PICK_MS: '1200', ANSWER_LEAD_MS: '0' });
require('../server.js');
const { db } = require('../db');
const BASE = 'http://127.0.0.1:3942';
const results = [];
const check = (name, c, d) => { results.push(Boolean(c)); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + (JSON.stringify(d) || '').slice(0, 600)}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let cookie = '';
async function api(method, url, body) {
  const res = await fetch(BASE + url, { method, headers: { cookie, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const set = res.headers.getSetCookie();
  if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
  const data = await res.json().catch(() => null);
  return Object.assign(data || {}, { http: res.status });
}
const ph = (i) => `05${30000000 + i * 91}`;
let calls = 0;
class Phone {
  constructor(phone) { this.phone = phone; this.id = `c${calls += 1}`; this.vars = []; this.said = []; this.wait = null; }
  async send(val) {
    if (val !== undefined && this.wait) this.vars.push([this.wait, String(val)]);
    const t = await (await fetch(`${BASE}/yemot?${new URLSearchParams([['ApiCallId', this.id], ['ApiPhone', this.phone], ['token', 'tok'], ...this.vars])}`)).text();
    this.last = t;
    this.said.push(...[...t.matchAll(/t-([^.&=]+)/g)].map((m) => m[1]));
    this.wait = (t.match(/read=[^=]*=([^,]+),/) || [])[1] || null;
    return this;
  }
  is(p) { return Boolean(this.wait?.startsWith(p)); }
  heard(re) { return this.said.some((x) => re.test(x)); }
}

(async () => {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch { /* עוד לא */ } await sleep(100); }
  await api('POST', '/api/login', { password: 'pw' });
  const area = await api('POST', '/api/institutions', { name: 'מוסד' });
  const { id: G } = await api('POST', '/api/big', { institution_id: area.id, name: 'ערב', capacity: 101, groups: 3 });
  const big = () => api('GET', `/api/big/${G}`);
  const host = () => api('GET', `/api/games/${G}/host`);
  const act = (a, b) => api('POST', `/api/games/${G}/${a}`, b || {});
  const groups = (await big()).groups;
  // קבוצה 1: שניים · קבוצה 2: שלושה · קבוצה 3: אחד. אחד רשום בלי קבוצה
  const plan = [0, 0, 1, 1, 1, 2, null];
  await api('POST', `/api/big/${G}/players`, { players: plan.map((g, i) => ({ name: `שחקן ${i}`, phone: ph(i), group_id: g === null ? null : groups[g].id })) });
  const Q = [
    { text: 'א', type: 'choice', time_limit_sec: 30, options: [{ text: 'כן', percent: 100 }, { text: 'חצי', percent: 50 }, { text: 'לא', percent: 0 }] },
    { text: 'ב', type: 'number', time_limit_sec: 30, answer_value: 100 },
    { text: 'ג', type: 'poll', time_limit_sec: 30, ask_option: 1, options: [{ text: 'א' }, { text: 'ב' }] },
    { text: 'בום', type: 'boom', target: 500 },
  ];
  const ids = [];
  for (const q of Q) { const r = await api('POST', '/api/questions', q); ids.push((r.question || r).id); }
  const again2 = await api('POST', '/api/questions', { ...Q[0], text: 'שוב' });
  const mines = await api('POST', '/api/questions', { text: 'מוקשים', type: 'mines', time_limit_sec: 30, options: [...Array(5)].map((_, i) => ({ text: `טוב ${i}`, ok: true })).concat([...Array(5)].map((_, i) => ({ text: `מוקש ${i}`, ok: false }))) });
  const saved = await api('PUT', `/api/games/${G}`, { name: 'ערב', items: [...ids.map((id) => ({ question_id: id, chapter: 1 })), { question_id: (again2.question || again2).id, chapter: 2 }, { question_id: (mines.question || mines).id, chapter: 2 }] });
  check('questions saved', saved.http === 200, saved);
  const rep = (settings) => api('PUT', `/api/games/${G}`, { name: 'ערב', settings });
  check('how representatives are chosen: saved, and a wrong value refused', (await rep({ rep_pick: 'best', rep_once: true })).settings?.rep_once === true && (await rep({ rep_pick: 'x' })).http === 400);

  // ---------- הצטרפות ----------
  let h = await host();
  check('everybody is waiting to call', h.waiting.length === 7 && h.waiting.filter((p) => p.squad).length === 6 && h.squads.list.length === 3, h.waiting);
  const lobbyScr = await (await fetch(`${BASE}/api/screen/${G}?k=${encodeURIComponent(h.screen_key)}`)).json();
  check('the projector lists the registered names that are not connected yet, without phones', lobbyScr.squad?.waiting?.length === 6
    && lobbyScr.squad.waiting.every((p) => p.name && p.squad && Object.keys(p).sort().join() === 'id,name,squad') && !JSON.stringify(lobbyScr).includes(ph(0)), lobbyScr.squad);
  const code = h.game.join_code;
  const P = [];
  for (let i = 0; i < 6; i++) { const p = new Phone(ph(i)); await p.send(); if (p.is('code')) await p.send(code); P.push(p); }
  check('registered players go straight to their group', P.every((p) => p.heard(/אתם בקבוצ/) && !p.heard(/הקישו את מספר הקבוצה/)), P[0].said);
  const free = new Phone(ph(6));
  await free.send(); if (free.is('code')) await free.send(code);
  check('a player without a group is asked for its number', free.is('group'), free.last);
  await free.send(9);
  check('a wrong number is asked again', free.is('group') && free.heard(/אין קבוצה כזו/), free.last);
  await free.send(3);
  P.push(free);
  const guest = new Phone(ph(50));
  await guest.send(); if (guest.is('code')) await guest.send(code);
  for (let k = 0; k < 3; k++) if (guest.is('group')) await guest.send(8);
  P.push(guest);
  h = await host();
  const sizes = () => h.squads.list.map((x) => x.members);
  check('chosen group kept, and after 3 mistakes the smallest group', sizes().join() === '3,3,2' || sizes().join() === '2,3,3', sizes());
  check('nobody without a group, nobody waiting', h.players.length === 8 && h.players.every((p) => p.squad) && h.waiting.length === 0, h.players);
  check('whoever joined left the waiting list', h.squad?.waiting?.length === 0, h.squad);
  const gOf = (i) => h.players.find((p) => String(p.phone).startsWith(ph(i)))?.squad;
  const again = new Phone(ph(6));
  await again.send(); if (again.is('code')) await again.send(code);
  check('calling again returns to the same group, no second question', !again.is('group') && again.heard(/אתם בקבוצ/), again.said);
  P[6] = again;
  const scr = await (await fetch(`${BASE}/api/screen/${G}?k=${encodeURIComponent(h.screen_key)}`)).text();
  check('no phone numbers on the projector', !scr.includes(ph(0)) && scr.includes('squads'), scr.slice(0, 200));

  // ---------- שאלה: ממוצע הקבוצה ----------
  h = await act('start');
  check('started', h.game.status === 'live', h);
  await act('chapter');
  const toOpen = async () => { let s = await act('next'); for (let k = 0; k < 4 && !['open', 'boom'].includes(s.stage); k++) s = await act('next'); return s; };
  const hear = async () => { for (const p of P) { do await p.send(p.wait ? 'None' : undefined); while (!/^(ans|num|vote|est)/.test(p.wait || '') && (p.tries = (p.tries || 0) + 1) % 4); } };
  h = await toOpen();
  await hear();
  check('every phone is asked to answer', P.every((p) => p.is('ans')), P.map((p) => p.wait));
  // כולם צודקים חוץ משחקן 1 (קבוצה 1) ושחקן 5 שלא עונה (קבוצה 3)
  for (let i = 0; i < 8; i++) if (i !== 5) await P[i].send(i === 1 ? 3 : 1);
  h = await host();
  check('answered counts by group', h.squads.list.reduce((a, x) => a + x.answered, 0) === 7 && h.counts.answered === 7, h.squads.list);
  if (h.stage === 'open') await act('close');
  h = await act('reveal');
  const expected = () => {
    const item = db.prepare('SELECT question_id q FROM group_scores WHERE game_id = ? ORDER BY rowid DESC').get(G).q;
    return h.squads.list.map((x) => {
      const ms = h.players.filter((p) => p.squad === x.key);
      const sum = ms.reduce((a, p) => a + (db.prepare("SELECT points FROM answers WHERE game_id = ? AND question_id = ? AND player_id = ? AND kind IN ('answer','estimate')").get(G, item, p.id)?.points || 0), 0);
      return Math.round(sum / ms.length);
    });
  };
  check('a group gets the average of its members, a silent member counts as 0', JSON.stringify(h.squads.list.map((x) => x.total)) === JSON.stringify(expected()), [h.squads.list.map((x) => x.total), expected()]);
  check('the screen shows the reveal by groups', h.squad?.view === 'reveal' && h.squad.teams.length === 3, h.squad);
  check('nobody is eliminated', h.players.every((p) => p.status === 'active'));
  h = await act('leaderboard', { show: true });
  check('the table of groups', h.squad?.view === 'table' && h.squad.rows.every((r) => r.before === 0), h.squad);
  await act('leaderboard', { show: false });

  // ---------- חזרה: הנקודות נמחקות ----------
  const first = h.squads.list.map((x) => x.total);
  h = await act('back');
  check('restarting the question takes its points back', h.squads.list.every((x) => x.total === 0), h.squads.list);
  h = await toOpen(); await hear();
  for (const p of P) await p.send(1);
  h = await host(); if (h.stage === 'open') await act('close');
  h = await act('reveal');
  check('played again', h.squads.list.every((x) => x.total > 0) && first.length === 3, h.squads.list);

  // ---------- העברה באמצע המשחק ----------
  const p0 = h.players.find((p) => p.phone === ph(0));
  const to = h.squads.list.find((x) => x.key !== p0.squad);
  const total = h.squads.list.map((x) => x.total).join();
  let r = await api('POST', `/api/big/${G}/players/move`, { player_ids: [p0.id], group_id: to.id });
  h = await host();
  check('moved during the game, earlier points stay', r.http === 200 && h.players.find((p) => p.id === p0.id).squad === to.key && h.squads.list.map((x) => x.total).join() === total, r);
  await api('POST', `/api/big/${G}/players/move`, { player_ids: [p0.id], group_id: Number(p0.squad.slice(1)) });

  // ---------- מספר, סקר ----------
  h = await toOpen(); await hear();
  for (let i = 0; i < 8; i++) await P[i].send(90 + i);
  h = await host(); if (h.stage === 'open') await act('close');
  h = await act('reveal');
  check('number question scored', h.squads.list.map((x) => x.total).join() !== total && h.squad.kind === 'number', h.squad);
  h = await toOpen(); await hear();
  for (let i = 0; i < 8; i++) await P[i].send(i % 2 ? 1 : 2);
  h = await host(); if (h.stage === 'open') h = await act('close');
  if (h.stage === 'closed') h = await act('open_estimate');
  for (let k = 0; k < 3 && h.stage !== 'est_open'; k++) h = await act('next');
  for (const p of P) for (let k = 0; k < 3 && !p.is('est'); k++) await p.send('None');
  check('everybody estimates', P.every((p) => p.is('est')), P.map((p) => p.wait));
  for (let i = 0; i < 8; i++) await P[i].send(40 + i);
  h = await host(); if (h.stage === 'est_open') h = await act('close');
  h = await act('reveal'); if (h.stage === 'poll_result') h = await act('reveal');
  check('poll scored', h.squad?.kind === 'poll' && h.squad.teams.every((t) => t.points > 0), h.squad);

  // ---------- בום: נציג אחד מכל קבוצה ----------
  const before = h.squads.list.map((x) => x.total);
  h = await toOpen();
  check('one representative of each group', h.squad?.view === 'pick' && h.squad.finalists.length === 3 && new Set(h.squad.teams.map((t) => t.key)).size === 3, h.squad);
  const best = h.squads.list.every((x) => { const t = h.squad.teams.find((y) => y.key === x.key); const ms = h.players.filter((p) => p.squad === x.key); return t.scores[0] === Math.max(...ms.map((p) => p.chapter_score)); });
  check('the best of the chapter in each group', best, h.squad.teams);
  for (const p of P) await p.send('None');   // בזמן שהמסך מציג את הנציגים
  check('no guessing while the screen shows them', !P.some((p) => p.is('boom')), P.map((p) => p.wait));
  check('the question is not shown with the representatives', !['show', 'options'].includes(h.stage), h.stage);
  await sleep(Math.max(0, h.squad.until + 150 - Date.now()));
  h = await host();
  check('then the question, a second before guessing', !(h.squad?.until > h.server_now) && h.stage === 'boom' && Boolean(h.question.text) && !P.some((p) => p.is('boom')), [h.stage, h.squad?.until, h.server_now]);
  await sleep(1600);
  for (const p of P) await p.send('None');
  const up = P.filter((p) => p.is('boom'));
  check('only the representatives guess', up.length === 3 && up.every((p) => p.heard(/נבחרתם לייצג את הקבוצה/)) && P.some((p) => p.heard(/נציג אחד מכל קבוצה/)), P.map((p) => [p.wait, p.said.slice(-3)]));
  const boomReps = h.squad.finalists;
  await up[0].send(300); await up[1].send(500);
  await sleep(300);
  h = await host();
  const winKey = h.players.find((p) => p.phone === up[1].phone).squad;
  check('the bonus goes to the group of the winner', h.squads.list.every((x, i) => x.total - before[i] === (x.key === winKey ? 500 : 0)), [before, h.squads.list.map((x) => x.total)]);
  for (let k = 0; k < 6 && h.stage !== 'chapter_end'; k++) { await sleep(300); h = await act('next'); }
  check('end of the chapter', h.stage === 'chapter_end' && h.squad?.view === 'end' && h.squad.hero?.bonus === 500, [h.stage, h.squad]);

  // ---------- פרק שני: מוקשים. קפיצה מוחקת את מה שאחריה ----------
  h = await act('chapter');
  h = await toOpen(); await hear();
  check('everybody is back in the game', h.players.every((p) => p.status === 'active') && P.every((p) => p.is('ans')), P.map((p) => p.wait));
  for (const p of P) await p.send(1);
  h = await host(); if (h.stage === 'open') await act('close');
  h = await act('reveal');
  const beforeMines = h.squads.list.map((x) => x.total);
  h = await toOpen();
  check('mines: one of each group in the field', h.squad?.finalists?.length === 3 || h.mines, h.stage);
  const mineReps = db.prepare('SELECT player_id p FROM boom_reps WHERE game_id = ? AND question_id = ?').all(G, (mines.question || mines).id).map((r) => r.p);
  check('whoever was in the boom is not chosen again', mineReps.length === 3 && !mineReps.some((p) => boomReps.includes(p)), [boomReps, mineReps]);
  {
    const squads = require('../services/squads');
    const rows = h.players.map((p) => ({ id: p.id, chapter_score: p.chapter_score, evening_score: p.evening_score }));
    const on = new Set(rows.map((r) => r.id));
    const bid = (again2.question || again2).id;
    const seen = new Set();
    let fair = true;
    db.exec('SAVEPOINT reps');
    for (let k = 0; k < 60; k++) { const r = squads.representatives(G, bid, { rep_pick: 'draw' }, rows, on); r.forEach((p) => seen.add(p)); if (new Set(r.map((p) => h.players.find((x) => x.id === p).squad)).size !== 3) fair = false; }
    check('draw: anyone can come up, always one of each group', fair && seen.size === rows.length, [...seen]);
    const only = new Set(boomReps.concat(mineReps));
    const r = squads.representatives(G, (mines.question || mines).id, { rep_pick: 'best', rep_once: true }, rows, new Set(boomReps));
    check('a group where everybody connected already played still sends one', r.length === 3 && r.every((p) => only.has(p)), r);
    db.exec('ROLLBACK TO reps; RELEASE reps');
  }
  await sleep(1300);
  h = await act('reveal');
  await sleep(200); h = await host();
  const gain = h.squads.list.map((x, i) => x.total - beforeMines[i]);
  check('survivors share the points between their groups', gain.filter((x) => x > 0).length === 3 && new Set(gain).size === 1, [gain, h.stage]);
  h = await act('jump', { index: 1 });
  check('jump back wipes everything after', h.index === 1 && db.prepare('SELECT COUNT(DISTINCT question_id) n FROM group_scores WHERE game_id = ?').get(G).n === 1, h.squads.list);
  h = await act('end');
  check('the end: groups on the podium', h.game.status === 'ended' && h.squad?.view === 'podium', h.squad);
  const runs = await api('GET', `/api/games/${G}/runs`);
  h = await act('reset');
  check('reset: no points, the registered groups stay', h.game.status === 'draft' && h.squads.list.every((x) => x.total === 0) && (await big()).players.length >= 7 && db.prepare('SELECT (SELECT COUNT(*) FROM group_scores WHERE game_id = $g) + (SELECT COUNT(*) FROM boom_reps WHERE game_id = $g) n').get({ g: G }).n === 0, [h.game?.status, runs.http]);

  // ריצה אוטומטית: הטבלה כל 3 שאלות ולפני בום, ולא בסוף פרק (שם היא מוצגת ממילא)
  const plan2 = 'c c c c c b c c b|c c|c c c c b'.split('|').flatMap((ch, k) => ch.split(' ').map((t) => ({ chapter: k + 1, question: { type: t === 'b' ? 'boom' : 'choice' } }))).map((it, index) => ({ ...it, index }));
  const due = plan2.filter((it) => it.question.type !== 'boom' && require('../services/game').tableDue(plan2, it)).map((it) => it.index);
  check('autoplay: when the table of groups comes up', JSON.stringify(due) === JSON.stringify([2, 4, 7, 13, 14]), due);

  // ---------- תקרת השחקנים ----------
  const full = await api('POST', `/api/big/${G}/players`, { players: Array.from({ length: 93 }, (_, i) => ({ name: `נוסף ${i}`, phone: ph(200 + i), group_id: groups[i % 3].id })) });
  const used = (await big()).players.length;
  const late = new Phone(ph(900)); await late.send(); if (late.is('code')) await late.send((await host()).game.join_code);
  const reg = new Phone(ph(210)); await reg.send(); if (reg.is('code')) await reg.send((await host()).game.join_code);
  check(`full (${used}): a stranger is refused, a registered player always gets in`, used >= 100 && late.heard(/מלא/) === (used >= 101) && reg.heard(/אתם בקבוצ/), [used, full.http, late.said, reg.said]);
  db.prepare('SELECT 1').get();

  const bad = results.filter((x) => !x).length;
  console.log(`\n${results.length - bad}/${results.length}`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
