// ברירות מחדל בטוחות ל-snapshot (SPEC-v3 §14.4), כדי ששדה חסר לא יפיל את המסך.
const arr = (x) => (Array.isArray(x) ? x : []);
const num = (x, d = 0) => (x == null || Number.isNaN(Number(x)) ? d : Number(x));

const TYPE_ALIAS = { scored: 'choice', knockout: 'choice' };
const STATUS_ALIAS = { frozen: 'eliminated' };

export function normalizeSnapshot(s) {
  if (!s) return s;
  const game = { status: 'draft', name: '', join_code: '', ...(s.game || {}) };
  game.settings = {
    eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, finalists: 2,
    ...(game.settings && typeof game.settings === 'object' ? game.settings : {}),
  };

  const players = arr(s.players).map((p, i) => ({
    chapter_score: 0, evening_score: 0, chapter_wins: 0, eliminated_at: null, chapter_rank: null,
    ...p,
    id: p.id,
    name: p.name ?? '',
    avatar: p.avatar || {},
    status: STATUS_ALIAS[p.status] || p.status || 'active',
    rank: p.rank ?? i + 1,
  }));

  let question = null;
  if (s.question) {
    const q = s.question;
    question = {
      ...q,
      type: TYPE_ALIAS[q.type] || q.type || 'choice',
      text: q.text ?? '',
      options: arr(q.options).map((o, i) => (typeof o === 'string'
        ? { n: i + 1, text: o, percent: null }
        : { ...o, n: o.n ?? i + 1, text: o.text ?? '', percent: o.percent ?? null })),
      answer_value: q.answer_value ?? null,
      ask_option: q.ask_option ?? s.poll?.ask_option ?? 1,
      target: q.target ?? null,
    };
  }

  const responses = arr(s.responses).filter((r) => r && r.player_id != null).map((r) => ({
    digit: null, value: null, accuracy: null, points: null, correct: null, ms: 0, ...r, kind: r.kind || 'answer',
  }));

  const ch = s.chapter;
  const chapter = ch ? { number: 1, title: '', first: null, item_no: null, items: null, elim_left: null, winner_id: null, ...ch } : null;

  let boom = null;
  if (s.boom) {
    boom = {
      guesses: arr(s.boom.guesses).filter((g) => g && g.player_id != null),
      deadlines: s.boom.deadlines && typeof s.boom.deadlines === 'object' ? s.boom.deadlines : {},
      out: arr(s.boom.out),
      finalists: arr(s.boom.finalists),
      winner_id: s.boom.winner_id ?? null,
      target: s.boom.target ?? null,
      bonus: s.boom.bonus ?? game.settings.boom_bonus,
      final: s.boom.final ?? true,          // false = דו־קרב בונוס באמצע פרק
      drawn: Boolean(s.boom.drawn),
      pool: s.boom.pool ? arr(s.boom.pool) : null,     // המועמדים בהגרלה (רק בתחילת הבום)
    };
  }

  // שדה מוקשים (סוג של שאלת בום): הלוח והתורות – ראו MinesView.jsx
  let mines = null;
  if (s.mines) {
    const m = s.mines;
    mines = {
      ...m,
      players: arr(m.players), alive: arr(m.alive), board: arr(m.board), log: arr(m.log),
      turns: m.turns && typeof m.turns === 'object' ? m.turns : {},
      totals: { safe: 0, mines: 0, safe_found: 0, mines_found: 0, ...(m.totals || {}) },
      timing: m.timing && typeof m.timing === 'object' ? m.timing : {},
      result: m.result ? { survivors: arr(m.result.survivors), share: num(m.result.share, 0) } : null,
    };
  }

  let elimination = null;
  if (s.elimination) {
    elimination = {
      quota: num(s.elimination.quota, 0),
      eliminated: arr(s.elimination.eliminated),
      ranking: arr(s.elimination.ranking),
    };
  }

  const active = players.filter((p) => p.status === 'active').length;
  return {
    ...s,
    game,
    server_now: s.server_now ?? Date.now(),
    stage: s.stage ?? 'idle',
    index: s.index ?? -1,
    total: s.total ?? 0,
    opened_at: s.opened_at ?? null,
    time_limit_sec: s.time_limit_sec ?? 20,
    chapter,
    question,
    players,
    responses,
    counts: { players: players.length, active, answered: 0, ...(s.counts || {}) },
    poll: s.poll ? { votes: arr(s.poll.votes), percents: arr(s.poll.percents), total: s.poll.total ?? null, ask_option: s.poll.ask_option ?? question?.ask_option ?? 1 } : null,
    elimination,
    boom,
    mines,
    showLeaderboard: !!s.showLeaderboard,
  };
}
