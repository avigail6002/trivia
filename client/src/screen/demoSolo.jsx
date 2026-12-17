import { useCallback, useMemo, useState } from 'react';
import { BOOM_NAME, Sel, makeBoom, makePlayers, urlParam, useTimeline, writeParams } from './demoSquads.jsx';
import { mulberry32 } from './demoBooms.js';

// ===== הדמיה: משחק יחידים – שאלת סיום הפרק לבחירה (בום מספר / בום מילה / שדה מוקשים) =====
// /screen/demo-solo?boom=number|word|mines&fin=2..8 – הגמר של הפרק, ההכרעה, מנצח/ת הפרק וטבלת הערב.
// (הערב המלא עם השאלות – /screen/demo)

const N = 12;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const S = (id, label, dur, extra = {}) => ({ id, label, dur, ...extra });

function readCfg() {
  const boom = ['number', 'word', 'mines'].includes(urlParam('boom')) ? urlParam('boom') : 'word';
  const fin = clamp(Math.round(Number(urlParam('fin')) || 4), 2, 8);
  return { boom, fin };
}

function buildWorld(cfg) {
  const R = mulberry32(cfg.fin * 131 + 17);
  const base = makePlayers(N);
  // ניקוד הפרק: מדורג; שחקני הגמר – המובילים, השאר הודחו בשאלות
  const scores = base.map((_, i) => Math.round(5200 - i * 330 - R() * 200));
  const players = base.map((p, i) => ({ ...p, chapter_score: scores[i] }));
  const finalists = players.slice(0, cfg.fin).map((p) => p.id);
  const bm = makeBoom(cfg.boom, finalists, finalists[1], cfg.fin * 71 + 3);
  const steps = [
    S('boom', `הגמר – ${BOOM_NAME[cfg.boom]} (${cfg.fin} שחקנים)`, bm.liveDur, { boom: 'live', scene: 'boom' }),
    S('boom-hit', cfg.boom === 'mines' ? 'סוף השדה – השורדים' : 'הפגיעה!', bm.hitDur, { boom: 'hit', scene: 'boom' }),
    S('chapter-end', 'סוף הפרק – מנצח/ת', 8, { end: true }),
    S('board', 'טבלת הערב', 7, { end: true, lb: true }),
  ];
  return { cfg, players, finalists, bm, steps };
}

function buildSnapshot(world, stepIdx, stepAt, now, { lb, pausedAt }) {
  const step = world.steps[stepIdx];
  const { bm, cfg } = world;
  const fin = new Set(world.finalists);
  const piece = step.end ? bm.at(true, stepAt - 600000, now) : bm.at(step.boom === 'hit', stepAt, now);
  const decided = step.end || (piece.boom ? piece.boom.winner_id != null : piece.mines?.result != null);
  const winners = decided ? bm.winners : [];
  const players = world.players.map((p, i) => {
    const gain = decided ? bm.gains.get(p.id) || 0 : 0;
    return {
      ...p, online: true, status: fin.has(p.id) ? 'active' : 'eliminated', eliminated_at: fin.has(p.id) ? null : 1 + (i % 6),
      chapter_score: p.chapter_score + gain, evening_score: p.chapter_score + gain, chapter_wins: winners.includes(p.id) ? 1 : 0,
    };
  });
  [...players].sort((a, b) => b.evening_score - a.evening_score || a.id - b.id).forEach((p, i) => { p.rank = i + 1; });
  const chapter = {
    number: 1, title: 'פרק ראשון', first: true, first_index: 0, status: step.end ? 'ended' : 'live',
    item_no: 7, items: 7, elim: true, elim_left: 0, boom_nos: [7], mines_nos: cfg.boom === 'mines' ? [7] : [], team_nos: [],
    boom_final: true, winner_id: winners[0] ?? null, winners,
  };
  return {
    game: {
      id: 'demo-solo', name: 'ערב יחידים – הדמיה', join_code: '4518', status: 'live',
      settings: { eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, finalists: cfg.fin },
    },
    server_now: now, yemotPhone: '077-2223344', total: 7, time_limit_sec: 20, responses: [], poll: null, elimination: null,
    boom: null, mines: null, teams: null, team: null, showLeaderboard: !!(lb || step.lb), paused: pausedAt ? { at: pausedAt } : null,
    chapter, players, counts: { players: N, active: fin.size, answered: 0 }, pre: null, intro: null, index: 6,
    ...piece,
    stage: step.end ? 'chapter_end' : piece.stage,
  };
}

export function useSoloDemo() {
  const [cfg, setCfgState] = useState(readCfg);
  const world = useMemo(() => buildWorld(cfg), [cfg]);
  const demo = useTimeline(world, buildSnapshot);
  const setCfg = useCallback((patch) => {
    setCfgState((c) => { const n = { ...c, ...patch }; writeParams(n); return n; });
    demo.go(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { ...demo, cfg, setCfg };
}

function SoloControls({ demo }) {
  const { cfg, setCfg } = demo;
  return (
    <div className="sq-ctl">
      <a href="/screen/demos">⌂ כל ההדמיות</a>
      <span className="is-sep" />
      <Sel label="סיום הפרק" value={cfg.boom} options={Object.entries(BOOM_NAME)} onChange={(v) => setCfg({ boom: v })} />
      <Sel label="שחקני גמר" value={cfg.fin} options={[2, 3, 4, 5, 6, 8].map((n) => [n, n])} onChange={(v) => setCfg({ fin: Number(v) })} />
    </div>
  );
}

export const SOLO_SCENARIOS = {
  'demo-solo': { useDemo: useSoloDemo, Overlay: SoloControls },
};
