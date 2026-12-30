import SearchField from '../components/SearchField.jsx';
import JoinCode from '../components/JoinCode.jsx';
import { optLabel } from './optLabel.js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Avatar from '../components/Avatar.jsx';
import { fmtDateTime } from '../components/format.js';
import { useAuth } from '../auth.jsx';
import { TypeBadge } from '../components/HeatChip.jsx';
import MultiSelect, { ALL, multiMatch } from '../components/MultiSelect.jsx';
import {
  MODES, STATUS, TEAM, TEAM_KEYS, bandOfAcc, baseType, fmt, fmtNum, isOpenKind, isTeamKind, kindOf, modeOf, pct, pointsFor, speedOf, typeOf,
} from './heat.js';

// שאלת מספר / מילה: האופן שלה במשחק (בום / ניחוש אישי / ניחוש קבוצתי), ו"הסוג בפועל" לפיו – docs/SPEC-modes.md §3
const itMode = (it) => modeOf(it?.question?.type, it?.mode ?? it?.question?.mode);
const itKind = (it) => kindOf(it?.question?.type, it?.mode ?? it?.question?.mode);
// שאלת מילה (בכל אופן): הניחוש נשמר כספרות; השרת שולח גם text – המילה שהוקשה
const isWordQ = (q) => baseType(q?.type) === 'word' || q?.base === 'word';
const wordText = (a) => (a.text ? String(a.text) : `מקשים ${a.value}`);

// יומן ותוצאות של משחק: כל ההקשות של כל השחקנים, הסבר מלא לניקוד, היסטוריה וניקוי יומנים.
// קריאה בלבד – הניקוד מוצג בדיוק כפי שנשמר בזמן המשחק.
// ריצות קודמות (?run=…): איפוס / התחלה מחדש שומרים את הדוח של הריצה (services/gameRuns.js), וכאן רואים אותו כמו שהיה.

const KIND_LABEL = {
  answer: 'תשובה', estimate: 'הערכה', vote: 'הצבעה', gallery: 'מהיציע', guess: 'ניחוש בבום', bonus: 'בונוס בום', pick: 'הקשה בשדה',
  tguess: 'ניחוש בסבב', team: 'ניצחון קבוצתי', thit: 'בונוס פגיעה',   // שאלות קבוצתיות (אש נגד קרח)
};
// answers.value של שורת 'team': 1 – אש, 2 – קרח
const TEAM_OF_VALUE = { 1: 'fire', 2: 'ice' };
const REASON = { score: 'ניקוד נמוך', timeout: 'לא הקיש בזמן (בום / שדה מוקשים)', boom: 'הפסיד בבום / עלה על מוקש' };
const STAGE_NAME = { active: 'במשחק', eliminated: 'הודח', gallery: 'ביציע', spectator: 'צופה (הצטרף באמצע)' };
const sec = (ms) => `${(Number(ms || 0) / 1000).toFixed(1)} שנ׳`;
const RUN_HOW = { reset: 'איפוס', restart: 'התחלה מחדש' };
const runLabel = (r) => `ריצה ${r.run_no} · ${fmtDateTime(r.started_at || r.saved_at)} · ${r.players} שחקנים`;

// מה השחקן הקיש – בניסוח קריא
function pressedText(a, q) {
  // שדה מוקשים: digit = המקש בלוח, value = התשובה במאגר. בלי מקש – לא הקיש בזמן
  if (a.kind === 'pick') {
    if (a.digit == null) return '⏱ לא הקיש בזמן';
    const c = q?.options?.[a.value];
    return `מקש ${a.digit}${c ? ` · ${c.text} ${c.ok ? '🔥' : '❄'}` : ''}`;
  }
  if (a.kind === 'bonus' && typeOf(q?.type) === 'mines') return `שרד/ה · מצא/ה ${fmtNum(a.value)} נכונות`;
  // שאלה קבוצתית: ניחוש מספר, או המילה שהוקשה (במילה)
  if (a.kind === 'team') { const t = TEAM[TEAM_OF_VALUE[a.value]]; return t ? `${t.icon} ${t.name} ניצחה` : 'הקבוצה ניצחה'; }
  if (a.kind === 'tguess' || a.kind === 'thit') {
    const v = isWordQ(q) ? wordText(a) : `${fmtNum(a.value)}${q?.unit ? ` ${q.unit}` : ''}`;
    return a.kind === 'thit' ? `🎯 ${v}` : v;
  }
  // שאלת מילה (ניחוש אישי / בום): המילה שהוקשה, או הספרות אם אין טקסט
  if (isWordQ(q) && a.digit == null && a.value != null && a.kind !== 'bonus') return wordText(a);
  if (!q) return a.digit != null ? `הקיש ${a.digit}` : fmtNum(a.value);
  if (a.digit != null) {
    const o = q.options?.[a.digit - 1];
    return `${a.digit}${o ? ` · ${o.text}` : ''}${o && a.kind !== 'vote' ? ` (${o.percent ?? 0}%)` : ''}`;
  }
  if (a.kind === 'estimate' || (a.kind === 'gallery' && typeOf(q.type) === 'poll')) return `${fmtNum(a.value)}%`;
  return `${fmtNum(a.value)}${q.unit ? ` ${q.unit}` : ''}`;
}

// הסבר החישוב של הנקודות – מפורק מתוך הערכים השמורים (דיוק, זמן, נקודות)
function explain(a, q, settings, pollActual) {
  if (a.kind === 'vote') return 'הצבעה בלבד – בלי ניקוד (קובעת את האחוזים לשלב ההערכה)';
  if (a.kind === 'pick') {
    if (a.digit == null) return 'לא הקיש בזמן – קפא ויצא מהשדה';
    const c = q?.options?.[a.value];
    return a.correct ? 'תשובה נכונה – בוער 🔥, ממשיך בשדה' : `מוקש – קפא ויצא מהשדה ❄${c?.why ? ` (${c.why})` : ''}`;
  }
  if (a.kind === 'bonus' && typeOf(q?.type) === 'mines') return 'שרד/ה בשדה המוקשים – חלק שווה מהנקודות (נספר בניקוד הפרק ובטבלת הערב)';
  if (a.kind === 'tguess') return `חום ${pct(a.accuracy)}${a.correct ? ' · פגיעה! 🎯' : ''} · ניחוש בסבב – בלי נקודות (הנקודות לקבוצה המנצחת)`;
  if (a.kind === 'team') return `הקבוצה לקחה את הסבב – ${fmt(a.points)} נק׳ לכל מי שניחש בה (לטבלת הערב בלבד, לא לניקוד הפרק)`;
  if (a.kind === 'thit') return `פגיעה מדויקת – בונוס ${fmt(a.points)} (לטבלת הערב בלבד)`;
  if (a.kind === 'bonus') return 'ניצחון בדו־קרב בום – בונוס הבום (נספר בניקוד הפרק ובטבלת הערב)';
  if (a.kind === 'guess') {
    const base = `חום ${pct(a.accuracy)}${a.correct ? ' · פגיעה בול! 🎯' : ''}`;
    return a.points ? `${base} · ${fmt(a.points)} נק׳ ערב (כל ניחוש של שחקן גמר שלא ניצח)` : base;
  }
  const acc = Number(a.accuracy) || 0;
  const t = baseType(q?.type);
  const why = t === 'choice' ? 'אחוז החום של התשובה שנבחרה'
    : t === 'number' ? `קרבה לערך האמת ${fmtNum(q?.answer_value)}${q?.unit ? ` ${q.unit}` : ''}`
    : t === 'word' ? `דמיון למילה ${q?.word || ''}`.trim()
    : t === 'poll' ? `קרבה לאחוז המצביעים בפועל${pollActual != null ? ` (${Math.round(pollActual)}%)` : ''}`
    : '';
  const pre = a.kind === 'gallery' ? 'מהיציע – נקודות ערב בלבד, לא נספר בפרק. ' : '';
  if (acc <= 0) return `${pre}דיוק 0% (${why}) → 0 נקודות`;
  const bonus = acc === 1 ? Number(settings?.exact_bonus) || 0 : 0;
  const bonusText = bonus ? ` · בונוס פגיעה מדויקת ${fmt(bonus)}` : '';
  const bonusCalc = bonus ? ` + ${fmt(bonus)}` : '';
  const points = Number(a.points) || 0;
  const speed = speedOf(a.ms, q?.time_limit_sec);
  // משחקים מלפני שינוי הניקוד נשמרו לפי הנוסחה הישנה: 1000 × דיוק² × מכפיל מהירות (1 עד 1.5)
  const mult = a.ms <= 2000 ? 1.5 : 1 + 0.3 * speed;
  if (Math.abs(1000 * acc * acc * mult + bonus - points) < 1) {
    return (
      <>
        {pre}דיוק {pct(acc)} ({why}) · מהירות ×{mult.toFixed(2)} (ענה אחרי {sec(a.ms)}){bonusText}
        <span className="rt-calc" dir="ltr">1000 × {acc.toFixed(2)}² × {mult.toFixed(2)}{bonusCalc} = {fmt(points)}</span>
      </>
    );
  }
  // השלמה בחשיפה: מי שדייק יותר לא מקבל פחות ממי שדייק פחות וענה מהר יותר
  const lift = points - pointsFor(acc, speed, bonus);
  const lifted = lift > 0.4;
  const speedPts = points - bonus - 850 * acc - (lifted ? lift : 0);
  const liftPts = lift < 10 ? lift.toFixed(1) : fmt(lift);
  return (
    <>
      {pre}דיוק {pct(acc)} ({why}) – {fmt(850 * acc)} מתוך 850 · מהירות – {fmt(speedPts)} מתוך 150 (ענה אחרי {sec(a.ms)}){bonusText}
      {lifted && ` · השלמה ${liftPts} – כי דייק יותר ממי שענה מהר ממנו`}
      <span className="rt-calc" dir="ltr">850 × {acc.toFixed(2)} + {fmt(speedPts)}{bonusCalc}{lifted ? ` + ${liftPts}` : ''} = {fmt(points)}</span>
    </>
  );
}

export default function GameReport() {
  const { id } = useParams();
  const toast = useToast();
  const confirm = useConfirm();
  const { isAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const runId = params.get('run') || '';
  const [data, setData] = useState(null);
  const [runs, setRuns] = useState([]);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('players');
  const [pid, setPid] = useState(null);
  const [qid, setQid] = useState(null);

  const load = useCallback(() => {
    api(`/api/games/${id}/runs`).then(setRuns).catch(() => setRuns([]));
    return api(runId ? `/api/games/${id}/runs/${runId}` : `/api/games/${id}/report`)
      .then((d) => { setError(''); setData(d); })
      .catch((e) => setError(e.message));
  }, [id, runId]);
  useEffect(() => { load(); }, [load]);
  // מעבר בין ריצות: הבחירה של שחקן / שאלה מתאפסת, ובריצה שמורה אין לשונית ניקוי
  const pickRun = (v) => {
    setPid(null); setQid(null); setData(null);
    if (v && tab === 'clean') setTab('players');
    setParams(v ? { run: v } : {}, { replace: true });
  };
  const deleteRun = async () => {
    const r = data?.run;
    if (!r || !(await confirm({
      title: `למחוק את ריצה ${r.run_no}?`,
      text: isAdmin ? 'התוצאות של הריצה הזו יוסרו מהמשחק ויעברו לארכיון – משם אפשר להחזיר אותן.' : 'התוצאות של הריצה הזו יימחקו מהמשחק.',
      ok: 'מחיקה', tone: 'danger',
    }))) return;
    try {
      await api(`/api/games/${id}/runs/${r.id}`, { method: 'DELETE' });
      toast(isAdmin ? `ריצה ${r.run_no} הועברה לארכיון` : `ריצה ${r.run_no} נמחקה`);
      pickRun('');
    } catch (e) { toast(e.message, 'error'); }
  };

  const view = useMemo(() => {
    if (!data) return null;
    const qById = new Map(data.items.map((i) => [i.question_id, i]));
    // מספר הפריט בפרק (1..) – כך נשמרת שעת ההדחה
    const noInChapter = new Map();
    const counter = {};
    for (const it of data.items) { counter[it.chapter] = (counter[it.chapter] || 0) + 1; noInChapter.set(it.question_id, counter[it.chapter]); }
    // אחוז המצביעים בפועל בכל שאלת סקר
    const pollActual = new Map();
    for (const it of data.items) {
      if (typeOf(it.question.type) !== 'poll') continue;
      const votes = data.answers.filter((a) => a.question_id === it.question_id && a.kind === 'vote');
      if (votes.length) pollActual.set(it.question_id, (100 * votes.filter((v) => v.digit === (it.question.ask_option || 1)).length) / votes.length);
    }
    const byPlayer = new Map(data.players.map((p) => [p.id, p]));
    return { qById, noInChapter, pollActual, byPlayer };
  }, [data]);

  if (error) {
    return (
      <div className="report">
        <div className="alert alert-error">{error}</div>
        {runId && <button type="button" className="btn btn-outline" onClick={() => pickRun('')}>לריצה הנוכחית</button>}
      </div>
    );
  }
  if (!data || !view) return <p className="subtitle">טוען…</p>;

  const { game, players, chapters, items, answers, settings, standings } = data;
  const curPid = pid ?? players[0]?.id ?? null;
  const curQid = qid ?? items[0]?.question_id ?? null;
  const teamRounds = Array.isArray(data.team_rounds) ? data.team_rounds : [];
  const hasTeams = teamRounds.length > 0 || items.some((i) => isTeamKind(itKind(i)));
  const run = data.run || null;   // ריצה שמורה (לא הריצה הנוכחית)

  return (
    <div className="report">
      <div className="page-head">
        <div>
          <p className="crumbs"><Link to="/games">משחקים</Link> ‹</p>
          <h1>📋 יומן ותוצאות · {game.name}</h1>
          <p className="subtitle">
            קוד <JoinCode code={game.join_code} /> · {run ? <span className="badge">ריצה שמורה</span> : <span className={`badge status-${game.status}`}>{STATUS[game.status]}</span>}
            {' '}· {players.length} שחקנים · {answers.length} תגובות שמורות · {chapters.length} פרקים
          </p>
        </div>
        <div className="actions">
          <button className="btn btn-outline" onClick={() => { load(); toast('עודכן'); }}>⟳ רענון</button>
          <Link className="btn btn-gold" to={`/host/${game.id}`}>▶ לוח המנחה</Link>
        </div>
      </div>

      {runs.length > 0 && (
        <div className="report-runs">
          <label htmlFor="rep_run">ריצות קודמות</label>
          <select id="rep_run" value={runId} onChange={(e) => pickRun(e.target.value)}>
            <option value="">הריצה הנוכחית</option>
            {runs.map((r) => <option key={r.id} value={String(r.id)}>{runLabel(r)}</option>)}
          </select>
          <span className="hint">כל איפוס או התחלה מחדש שומרים כאן את התוצאות של הריצה – הן לא נמחקות.</span>
        </div>
      )}
      {run && (
        <div className="alert alert-info report-run-note">
          <span>
            <b>ריצה {run.run_no}</b> · נשמרה ב{RUN_HOW[run.how] || 'איפוס'} ב-{fmtDateTime(run.saved_at)}
            {run.started_at && <> · שוחקה {fmtDateTime(run.started_at)}{run.ended_at ? ` – ${fmtDateTime(run.ended_at)}` : ''}</>}.
            {' '}התוצאות מוצגות בדיוק כמו שהיו ברגע השמירה.
          </span>
          <span className="actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => pickRun('')}>לריצה הנוכחית</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={deleteRun}>🗑 מחיקת הריצה</button>
          </span>
        </div>
      )}

      <div className="seg report-tabs" role="tablist">
        {[['players', '👤 לפי שחקן'], ['questions', '❓ לפי שאלה'], ...(hasTeams ? [['teams', '🔥❄ קבוצות']] : []), ['presses', '📞 כל ההקשות'], ...(run ? [] : [['clean', '🧹 ניקוי']])].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === 'players' && (
        <PlayersTab {...{ players, chapters, items, answers, settings, standings, view, curPid, setPid }} />
      )}
      {tab === 'questions' && (
        <QuestionsTab {...{ players, items, answers, settings, view, curQid, setQid, rounds: teamRounds }} />
      )}
      {tab === 'teams' && hasTeams && <TeamsTab {...{ players, items, rounds: teamRounds, score: data.team_score, totals: data.team_totals, view, setQid, setTab }} />}
      {tab === 'presses' && <PressesTab key={runId} gameId={game.id} runId={runId} view={view} players={players} />}
      {tab === 'clean' && !run && <CleanTab game={game} reload={load} toast={toast} confirm={confirm} isAdmin={isAdmin} keepDays={data.press_log_days || 90} />}
    </div>
  );
}

// ---------- לפי שחקן ----------
function PlayersTab({ players, chapters, items, answers, settings, standings, view, curPid, setPid }) {
  if (!players.length) return <div className="card"><p className="hint">עוד אין שחקנים במשחק הזה.</p></div>;
  const p = view.byPlayer.get(curPid);
  const mine = answers.filter((a) => a.player_id === curPid);
  const chNums = [...new Set(items.map((i) => i.chapter))];
  const sum = (list) => list.reduce((s, a) => s + (Number(a.points) || 0), 0);
  const bonusTotal = chapters.filter((c) => c.winner_id === curPid).reduce((s, c) => s + (Number(c.winner_bonus) || 0), 0);
  return (
    <div className="report-grid">
      <aside className="card report-side">
        <h2>טבלת הערב</h2>
        <ol className="report-players">
          {players.map((pl) => (
            <li key={pl.id}>
              <button type="button" className={pl.id === curPid ? 'on' : ''} onClick={() => setPid(pl.id)}>
                <span className="rp-rank">{pl.rank}</span>
                <Avatar avatar={pl.avatar} name={pl.name} size={30} />
                <span className="rp-name">{TEAM[pl.team] && <span className={`team-mark is-${pl.team}`} title={TEAM[pl.team].name}>{TEAM[pl.team].icon}</span>}{pl.name}</span>
                <span className="rp-score">{pl.chapter_wins ? `🏆${pl.chapter_wins} · ` : ''}{fmt(pl.evening_score)}</span>
              </button>
            </li>
          ))}
        </ol>
      </aside>
      <section className="report-main">
        <div className="card report-player-head">
          <Avatar avatar={p.avatar} name={p.name} size={56} />
          <div>
            <h2>{p.name}</h2>
            <p className="hint" dir="auto">
              {p.phone || ''} · מקום {p.rank} בערב
              {TEAM[p.team] && <> · <span className={`team-mark is-${p.team}`}>{TEAM[p.team].icon}</span> {TEAM[p.team].name}</>}
            </p>
          </div>
          <div className="report-total">
            <b>{fmt(p.evening_score)}</b>
            <small>
              נקודות ערב = {fmt(sum(mine))} מהשאלות{bonusTotal ? ` + ${fmt(bonusTotal)} בונוס בום` : ''}
              {p.chapter_wins ? ` · ניצח ב-${p.chapter_wins} פרקים` : ''}
              {p.team_points ? ` · מתוכן ${fmt(p.team_points)} משאלות קבוצתיות` : ''}
            </small>
          </div>
        </div>
        {chNums.map((n) => {
          const ch = chapters.find((c) => c.number === n);
          const st = standings.find((s) => s.chapter === n && s.player_id === curPid);
          const chItems = items.filter((i) => i.chapter === n);
          const chAns = mine.filter((a) => chItems.some((i) => i.question_id === a.question_id));
          const chScore = sum(chAns.filter((a) => a.kind === 'answer' || a.kind === 'estimate' || a.kind === 'bonus'));
          const won = ch && (ch.winner_id === curPid || st?.final_rank === 1);   // בשדה מוקשים – כל השורדים
          return (
            <div key={n} className="card report-chapter">
              <div className="rc-head">
                <b>פרק {n}{ch?.title ? ` · ${ch.title}` : ''}</b>
                {!ch && <span className="badge">עוד לא נפתח</span>}
                {st && <span className={`badge rc-st-${st.status}`}>{won ? 'ניצח בפרק 🏆' : STAGE_NAME[st.status] || st.status}</span>}
                {st?.eliminated_at && <span className="hint">הודח בשאלה {st.eliminated_at}{st.eliminated_reason ? ` – ${REASON[st.eliminated_reason] || st.eliminated_reason}` : ''}</span>}
                <span className="rc-score">ניקוד בפרק: <b>{fmt(chScore)}</b>{won && ch.winner_bonus ? ` · בונוס בום +${fmt(ch.winner_bonus)}` : ''}</span>
              </div>
              <table className="table report-table">
                <thead><tr><th>#</th><th>שאלה</th><th>מה הקיש</th><th>זמן</th><th>חום</th><th>נקודות</th><th>הסבר</th></tr></thead>
                <tbody>
                  {chItems.map((it) => {
                    const rows = chAns.filter((a) => a.question_id === it.question_id).sort((a, b) => a.seq - b.seq || a.id - b.id);
                    const no = view.noInChapter.get(it.question_id);
                    if (!rows.length) {
                      return (
                        <tr key={it.question_id} className="rt-none">
                          <td className="num">{no}</td>
                          <td><QText it={it} /></td>
                          <td colSpan={5} className="hint">{ch ? 'אין תגובה שמורה (לא הקיש / לא השתתף / השאלה עוד לא נשאלה)' : '—'}</td>
                        </tr>
                      );
                    }
                    if (isTeamKind(itKind(it))) return <TeamRows key={it.question_id} rows={rows} it={it} no={no} settings={settings} />;
                    return rows.map((a, k) => (
                      <AnswerRow key={a.id} a={a} q={it.question} first={k === 0} span={rows.length} no={no} it={it}
                        settings={settings} pollActual={view.pollActual.get(it.question_id)} />
                    ));
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </section>
    </div>
  );
}

// שאלה קבוצתית אצל שחקן: שורת סיכום לכל הניחושים (כמה, הכי קרוב), ואחריה הנקודות – אם הקבוצה ניצחה / פגע
function TeamRows({ rows, it, no, settings }) {
  const guesses = rows.filter((a) => a.kind === 'tguess');
  const rest = rows.filter((a) => a.kind !== 'tguess');
  const best = guesses.reduce((b, a) => (!b || (Number(a.accuracy) || 0) > (Number(b.accuracy) || 0) ? a : b), null);
  const span = rest.length + (guesses.length ? 1 : 0);
  const q = it.question;
  const b = best?.accuracy != null ? bandOfAcc(best.accuracy) : null;
  // ניחוש קבוצתי (ניחוש אחד לשחקן): לניחוש יש נקודות – הן נכנסות לממוצע של הקבוצה
  const scored = guesses.some((a) => Number(a.points) > 0);
  return (
    <>
      {guesses.length > 0 && (
        <tr className="rt-tguess">
          <td className="num" rowSpan={span}>{no}</td>
          <td rowSpan={span}><QText it={it} /></td>
          <td>
            <small className="rt-kind">{guesses.length === 1 ? 'ניחוש אחד' : `${guesses.length} ניחושים`}</small>{' '}
            <b dir="auto">{guesses.length === 1 ? pressedText(best, q) : `הכי קרוב: ${pressedText(best, q)}`}</b>
          </td>
          <td className="num">{sec(best.ms)}</td>
          <td>{b ? <span className="heat-chip" style={{ background: b.color, color: b.ink }}>{pct(best.accuracy)}</span> : '—'}</td>
          <td className="num"><b>{scored ? fmt(best.points) : '—'}</b></td>
          <td className="rt-explain">{scored
            ? 'ניחוש קבוצתי – הנקודות נכנסות לממוצע של הקבוצה, וכל מי שניחש בקבוצה מקבל את ציון הקבוצה לטבלת הערב (לא לניקוד הפרק).'
            : 'ניחושים בסבב – בלי נקודות. הנקודות הולכות לכל מי שניחש בקבוצה המנצחת. כל הניחושים – בלשונית "לפי שאלה".'}</td>
        </tr>
      )}
      {rest.map((a, k) => (
        <AnswerRow key={a.id} a={a} q={q} first={!guesses.length && k === 0} span={span} no={no} it={it} settings={settings} />
      ))}
    </>
  );
}

function QText({ it }) {
  const m = isOpenKind(it.question?.type) ? MODES[itMode(it)] : null;
  return (
    <div className="rt-q">
      <TypeBadge type={baseType(it.question.type)} />
      {m && <span className="badge" title={m.desc}>{m.icon} {m.label}</span>}
      <span>{it.question.text}</span>
    </div>
  );
}

function AnswerRow({ a, q, first, span, no, it, settings, pollActual, who }) {
  const b = a.accuracy != null ? bandOfAcc(a.accuracy) : null;
  return (
    <tr className={`rt-${a.kind}`}>
      {first && <td className="num" rowSpan={span}>{no}</td>}
      {first && !who && <td rowSpan={span}><QText it={it} /></td>}
      {who && <td>{who}</td>}
      <td><small className="rt-kind">{KIND_LABEL[a.kind] || a.kind}{a.seq ? ` ${a.seq}` : ''}</small> <b dir="auto">{pressedText(a, q)}</b></td>
      <td className="num">{sec(a.ms)}</td>
      <td>{b ? <span className="heat-chip" style={{ background: b.color, color: b.ink }}>{pct(a.accuracy)}</span> : '—'}</td>
      <td className="num"><b>{a.kind === 'vote' ? '—' : fmt(a.points)}</b></td>
      <td className="rt-explain">{explain(a, q, settings, pollActual)}</td>
    </tr>
  );
}

// ---------- לפי שאלה ----------
function QuestionsTab({ players, items, answers, settings, view, curQid, setQid, rounds = [] }) {
  const it = view.qById.get(curQid);
  if (!it) return <div className="card"><p className="hint">אין שאלות במשחק.</p></div>;
  const q = it.question;
  const rows = answers.filter((a) => a.question_id === curQid)
    .sort((a, b) => (b.points - a.points) || a.player_id - b.player_id || a.seq - b.seq);
  const answered = new Set(rows.map((a) => a.player_id));
  const silent = players.filter((p) => !answered.has(p.id));
  const t = baseType(q.type);
  const isT = isTeamKind(itKind(it));   // ניחוש קבוצתי (אש נגד קרח)
  return (
    <div className="report-grid">
      <aside className="card report-side">
        <h2>שאלות המשחק</h2>
        <ol className="report-qlist">
          {items.map((i) => (
            <li key={i.question_id}>
              <button type="button" className={i.question_id === curQid ? 'on' : ''} onClick={() => setQid(i.question_id)}>
                <small>פרק {i.chapter} · {view.noInChapter.get(i.question_id)}</small>
                <span>{i.question.text}</span>
                <small>{answers.filter((a) => a.question_id === i.question_id && a.kind !== 'vote').length} תגובות</small>
              </button>
            </li>
          ))}
        </ol>
      </aside>
      <section className="report-main">
        <div className="card">
          <QText it={it} />
          <p className="hint report-key">
            {t === 'choice' && <>תשובות: {q.options.map((o, i) => `${i + 1}. ${optLabel(o, i)} (${o.percent ?? 0}%)`).join(' · ')}</>}
            {t === 'number' && <>ערך האמת: <b>{fmtNum(q.answer_value)}{q.unit ? ` ${q.unit}` : ''}</b>{q.range_min != null && q.range_max != null ? ` · רמז: בין ${fmtNum(q.range_min)} ל-${fmtNum(q.range_max)}` : ''}</>}
            {t === 'word' && <>המילה: <b dir="auto">{q.word}</b>{q.code ? ` · מקישים ${q.code}` : ''}{q.decoys ? ` · אותיות מסיחות: ${[...q.decoys].join(' ')}` : ''}</>}
            {t === 'poll' && <>שואלים על תשובה {q.ask_option || 1}: {q.options[(q.ask_option || 1) - 1]?.text}{view.pollActual.has(curQid) ? ` · הצביעו בפועל ${Math.round(view.pollActual.get(curQid))}%` : ''}</>}
            {t === 'boom' && <>המספר הסודי בפרק: <b>{q.target ?? 'הוגרל בפתיחת הבום'}</b></>}
            {t === 'mines' && <>במאגר: 🔥 {q.options.filter((c) => c.ok).length} נכונות · ❄ {q.options.filter((c) => !c.ok).length} מוקשים · {fmt(q.pool)} נק׳ לשורדים</>}
            {isT ? <>{' '}· ניחוש קבוצתי – ניחוש אחד לכל שחקן, {q.time_limit_sec} שנ׳</>
              : itMode(it) === 'boom' ? <>{' '}· באופן בום – שחקני הגמר מנחשים בתורות</>
              : t === 'mines' ? <>{' '}· {q.time_limit_sec} שנ׳ לכל תור</> : <>{' '}· זמן מענה {q.time_limit_sec} שנ׳ · בונוס פגיעה {fmt(settings.exact_bonus)}</>}
          </p>
          {isT && <TeamRoundLine round={(rounds || []).find((r) => r.question_id === curQid)} q={q} />}
        </div>
        <div className="card">
          <table className="table report-table">
            <thead><tr><th>#</th><th>שחקן</th><th>מה הקיש</th><th>זמן</th><th>חום</th><th>נקודות</th><th>הסבר</th></tr></thead>
            <tbody>
              {rows.map((a, k) => {
                const p = view.byPlayer.get(a.player_id);
                return (
                  <AnswerRow key={a.id} a={a} q={q} first no={k + 1} span={1} it={it} settings={settings}
                    pollActual={view.pollActual.get(curQid)}
                    who={<span className="rt-who"><Avatar avatar={p?.avatar} name={p?.name} size={24} /> {p?.name || `#${a.player_id}`}</span>} />
                );
              })}
              {!rows.length && <tr><td colSpan={7} className="hint">אין תגובות שמורות לשאלה הזו</td></tr>}
            </tbody>
          </table>
          {silent.length > 0 && rows.length > 0 && <p className="hint">בלי תגובה שמורה: {silent.map((p) => p.name).join(', ')}</p>}
        </div>
      </section>
    </div>
  );
}

// ---------- שאלות קבוצתיות (אש נגד קרח) ----------
// מספר או מילה לתצוגה (value בסבב: המספר, או המילה שהוקשה)
const roundValue = (r, q) => (r.value === '' || r.value == null ? '—'
  : isWordQ(q) || typeOf(r.type) === 'team_word' ? String(r.text || r.value) : `${fmtNum(r.value)}${q?.unit ? ` ${q.unit}` : ''}`);
const pair = (o) => `🔥 ${o?.fire ?? 0} · ❄ ${o?.ice ?? 0}`;

// תוצאת הסבב בשורה אחת (לשונית "לפי שאלה")
function TeamRoundLine({ round: r, q }) {
  if (!r) return <p className="hint team-round-line">הסבב עוד לא הוכרע.</p>;
  const t = TEAM[r.team];
  // פרק קבוצתי (docs/SPEC-modes.md §9): שאלה רגילה – לפי הממוצעים; בום / שדה מוקשים – לקבוצה של המנצח
  if (r.kind === 'question' || r.kind === 'boom' || r.kind === 'mines') {
    return (
      <p className={`team-round-line is-${r.team || 'none'}`}>
        {t ? <b>{t.icon} {t.name} לקחה את הסבב</b> : <b>תיקו – אין מנצחת</b>}
        {r.kind === 'question'
          ? <> · ממוצע: {pair(r.avg)} · ענו: {pair(r.guesses)} · בקבוצה: {pair(r.players)}</>
          : <> · {r.kind === 'mines' ? `שורדים בשדה המוקשים: ${r.winners ?? 0}` : r.name ? `💥 ${r.name} ניצח/ה בבום` : 'אף אחד לא ניצח בבום'}</>}
      </p>
    );
  }
  return (
    <p className={`team-round-line is-${r.team || 'none'}`}>
      {t ? <b>{t.icon} {t.name} לקחה את הסבב</b> : <b>אף אחד לא ניחש – אין מנצחת</b>}
      {t && (r.timeout
        ? <> · נגמר הזמן, הכי קרוב: <b>{roundValue(r, q)}</b> ({pct(r.heat)}){r.name ? ` – ${r.name}` : ''}</>
        : <> · 🎯 {r.name || 'שחקן'} פגע/ה: <b>{roundValue(r, q)}</b></>)}
      {' '}· ניחושים: {pair(r.guesses)} · משתתפים: {pair(r.players)}{r.winners ? ` · ${r.winners} קיבלו נקודות` : ''}
    </p>
  );
}

// לשונית הקבוצות: התוצאה, כל הסבבים, וחברי כל קבוצה עם הנקודות הקבוצתיות
function TeamsTab({ players, items, rounds, score, totals = null, view, setQid, setTab }) {
  const f = score?.fire ?? rounds.filter((r) => r.team === 'fire').length;
  const i = score?.ice ?? rounds.filter((r) => r.team === 'ice').length;
  // גם כל פריט בפרק קבוצתי הוא סבב (docs/SPEC-modes.md §9)
  const total = Math.max(items.filter((it) => isTeamKind(itKind(it))).length, rounds.length);
  const open = (qid) => { setQid(qid); setTab('questions'); };
  return (
    <div className="report-teams">
      <div className="card team-report-head">
        <span className="is-fire">🔥 {TEAM.fire.name} <b>{f}</b></span>
        <span className="trh-colon">:</span>
        <span className="is-ice"><b>{i}</b> {TEAM.ice.name} ❄</span>
        {totals?.points && (totals.points.fire || totals.points.ice) ? (
          <small>
            נקודות: 🔥 <b>{fmt(totals.points.fire)}</b> : <b>{fmt(totals.points.ice)}</b> ❄
            {totals.winner ? ` · המנצחת (לפי הנקודות): ${TEAM[totals.winner].name}` : ' · שוויון'}
            {totals.rounds_lead && totals.winner && totals.rounds_lead !== totals.winner ? ` · ${TEAM[totals.rounds_lead].name} לקחה יותר סבבים` : ''}
          </small>
        ) : null}
        <small>{rounds.length} מתוך {total} סבבים הוכרעו · הנקודות הקבוצתיות נכנסות לטבלת הערב לכל מי שענה</small>
      </div>
      <div className="card">
        <h2>הסבבים</h2>
        <table className="table report-table">
          <thead><tr><th>#</th><th>שאלה</th><th>מנצחת</th><th>פגיעה / הכי קרוב</th><th>ניחושים</th><th>משתתפים</th><th>קיבלו נקודות</th></tr></thead>
          <tbody>
            {rounds.map((r, k) => {
              const it = view.qById.get(r.question_id);
              const t = TEAM[r.team];
              return (
                <tr key={`${r.index}-${k}`}>
                  <td className="num">{k + 1}</td>
                  <td>
                    <button type="button" className="link-btn" onClick={() => open(r.question_id)} title="כל הניחושים בשאלה הזו">
                      {it ? <QText it={it} /> : r.text || `שאלה ${r.question_id}`}
                    </button>
                    {r.chapter != null && <small className="hint"> · פרק {r.chapter}</small>}
                  </td>
                  <td>{t ? <span className={`team-pill is-${r.team}`}>{t.icon} {t.short}</span> : <span className="hint">אין</span>}</td>
                  <td>{r.pid != null ? <>{r.timeout ? '' : '🎯 '}{r.name || '—'} · <b dir="auto">{roundValue(r, it?.question)}</b>{r.timeout ? ` (${pct(r.heat)})` : ''}</> : '—'}</td>
                  <td className="num">{pair(r.guesses)}</td>
                  <td className="num">{pair(r.players)}</td>
                  <td className="num">{r.winners ?? '—'}</td>
                </tr>
              );
            })}
            {!rounds.length && <tr><td colSpan={7} className="hint">עוד לא הוכרעה אף שאלה קבוצתית.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="team-report-cols">
        {TEAM_KEYS.map((k) => {
          const list = players.filter((p) => p.team === k).sort((a, b) => (b.team_points || 0) - (a.team_points || 0));
          return (
            <div key={k} className={`card team-report-col is-${k}`}>
              <h2>{TEAM[k].icon} {TEAM[k].name} <small>({list.length})</small></h2>
              <ol className="report-players">
                {list.map((p) => (
                  <li key={p.id} className="trc-row">
                    <Avatar avatar={p.avatar} name={p.name} size={26} />
                    <span className="rp-name">{p.name}</span>
                    <span className="rp-score" title="נקודות משאלות קבוצתיות">{fmt(p.team_points || 0)}</span>
                  </li>
                ))}
                {!list.length && <li className="hint">אין שחקנים בקבוצה</li>}
              </ol>
            </div>
          );
        })}
      </div>
      {players.some((p) => !TEAM[p.team]) && (
        <p className="hint">בלי קבוצה: {players.filter((p) => !TEAM[p.team]).map((p) => p.name).join(', ')}</p>
      )}
    </div>
  );
}

// ---------- כל ההקשות מימות ----------
const pressed = (r) => r.value != null && r.value !== 'None' && r.value !== '';
const isBad = (r) => (pressed(r) && !/: ok$|: win$|icon .*: ok/.test(r.note || '')) || r.ms > 1500 || r.recovered || /error/.test(r.note || '');

function PressesTab({ gameId, runId, view, players }) {
  const [rows, setRows] = useState(null);
  const [who, setWho] = useState(ALL);
  const [onlyPress, setOnlyPress] = useState(true);
  const [onlyBad, setOnlyBad] = useState(false);
  const [live, setLive] = useState(false);
  const [q, setQ] = useState('');
  const load = useCallback(() => api(`/api/games/${gameId}/presses${runId ? `?run=${runId}` : ''}`).then(setRows).catch(() => setRows([])), [gameId, runId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!live) return undefined;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [live, load]);
  if (!rows) return <p className="subtitle">טוען…</p>;
  const s = q.trim();
  const list = rows.filter((r) => multiMatch(who, String(r.player))
    && (!onlyPress || pressed(r) || r.ev)
    && (!onlyBad || isBad(r))
    && (!s || JSON.stringify(r).includes(s)));
  return (
    <div className="card">
      <div className="toolbar report-presses-bar">
        <MultiSelect options={players.map((p) => ({ value: String(p.id), label: p.name }))} value={who} onChange={setWho} all="כל השחקנים" many="שחקנים" />
        <SearchField placeholder="חיפוש (מספר, טלפון, הערה…)" value={q} onChange={setQ} found={list.length} />
        <label className="check-line"><input type="checkbox" checked={onlyPress} onChange={(e) => setOnlyPress(e.target.checked)} /> רק הקשות ואירועים</label>
        <label className="check-line"><input type="checkbox" checked={onlyBad} onChange={(e) => setOnlyBad(e.target.checked)} /> רק חריגות</label>
        {!runId && <label className="check-line"><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> עדכון חי</label>}
        <span className="hint">{list.length} מתוך {rows.length}</span>
      </div>
      <div className="table-wrap">
        <table className="table report-table presses-table">
          <thead><tr><th>זמן</th><th>שחקן</th><th>משתנה</th><th>הקשה</th><th>מה קרה</th><th>שיחה</th></tr></thead>
          <tbody>
            {list.slice(0, 2000).map((r, i) => (
              <tr key={`${r.t}:${r.call}:${i}`} className={[isBad(r) ? 'is-bad' : '', r.hidden ? 'is-hidden' : ''].join(' ').trim()}>
                <td dir="ltr" className="num">{new Date(r.t).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td>
                <td>{view.byPlayer.get(r.player)?.name || <span dir="ltr">{r.phone || '—'}</span>}</td>
                <td dir="ltr">{r.var || r.ev || ''}</td>
                <td dir="ltr"><b>{pressed(r) ? r.value : ''}</b></td>
                <td>{r.note || (pressed(r) ? 'ההקשה לא טופלה' : r.ev === 'hangup' ? 'ניתוק' : '')}{r.recovered ? ' · שוחזר אחרי אתחול' : ''}{r.dup ? ' · כפולה' : ''}{r.ms > 1500 ? ` · איטי ${r.ms}ms` : ''}{r.hidden ? ' · נוקה – הלקוח לא רואה' : ''}</td>
                <td dir="ltr"><small>{String(r.call || '').slice(-6)}</small></td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={6} className="hint">אין רשומות{rows.length ? ' שמתאימות לסינון' : runId ? ' ביומן מהזמן של הריצה הזו' : ' ביומן של המשחק הזה'}</td></tr>}
          </tbody>
        </table>
      </div>
      {list.length > 2000 && <p className="hint">מוצגות 2000 הרשומות האחרונות. אפשר לצמצם בסינון.</p>}
    </div>
  );
}

// ---------- ניקוי ----------
// ניקוי: יומן ההקשות של המשחק רק מוסתר (הקבצים נמחקים אוטומטית אחרי keepDays ימים); קבצי היומן – למנהלת בלבד
function CleanTab({ game, reload, toast, confirm, isAdmin, keepDays }) {
  const [files, setFiles] = useState(null);
  const loadFiles = useCallback(() => (isAdmin ? api('/api/games/logs/files').then(setFiles).catch(() => setFiles([])) : undefined), [isAdmin]);
  useEffect(() => { loadFiles(); }, [loadFiles]);
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const [before, setBefore] = useState(monthAgo);
  const kb = (n) => `${Math.max(1, Math.round(n / 1024))}KB`;

  const clearPresses = async () => {
    if (!(await confirm({
      title: 'לנקות את יומן ההקשות?',
      text: isAdmin
        ? `ההקשות שנרשמו עד עכשיו למשחק "${game.name}" יוסתרו מהלקוח. אצלך הן נשארות (מסומנות) עד המחיקה האוטומטית אחרי ${keepDays} יום. הניקוד והתוצאות לא משתנים.`
        : `ההקשות שנרשמו עד עכשיו למשחק "${game.name}" ינוקו מהיומן. הניקוד והתוצאות לא משתנים.`,
      ok: 'ניקוי היומן',
    }))) return;
    try {
      const r = await api(`/api/games/${game.id}/presses`, { method: 'DELETE' });
      toast(isAdmin ? `${r.hidden} רשומות הוסתרו מהלקוח` : `היומן נוקה (${r.hidden} רשומות)`);
    } catch (e) { toast(e.message, 'error'); }
  };
  const deleteOld = async () => {
    if (!(await confirm({ title: 'למחוק יומנים ישנים?', text: `קבצי יומן ההקשות (של כל המשחקים) מלפני ${before.split('-').reverse().join('/')} יימחקו. היום עצמו נשמר תמיד.`, ok: 'מחיקה', tone: 'danger' }))) return;
    try {
      const r = await api(`/api/games/logs/files?before=${before}`, { method: 'DELETE' });
      toast(`נמחקו ${r.removed} קבצים`);
      loadFiles();
    } catch (e) { toast(e.message, 'error'); }
  };
  const resetResults = async () => {
    if (!(await confirm({
      title: 'לאפס את המשחק לריצה חדשה?',
      text: 'המשחק יחזור לטיוטה ויתחיל מאפס. התוצאות של הריצה הזו לא נמחקות – הן נשמרות ב"ריצות קודמות" בראש הדף. השחקנים יוסרו מהמשחק (הם נשארים ברשימת השחקנים הכללית).',
      ok: 'איפוס המשחק',
    }))) return;
    try {
      await api(`/api/games/${game.id}/reset`, { method: 'POST' });
      toast('התוצאות נשמרו ב"ריצות קודמות" והמשחק חזר לטיוטה');
      reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <div className="report-clean">
      <div className="card">
        <h2>📞 יומן ההקשות של המשחק הזה</h2>
        <p className="hint">
          {isAdmin
            ? <>מסתיר מהלקוח את רישום ההקשות (לאבחון) שנרשם עד עכשיו. אצלך הוא נשאר, מסומן. </>
            : <>מנקה את רישום ההקשות (לאבחון) שנרשם עד עכשיו. </>}
          התשובות, הניקוד וטבלת הערב נשארים כמו שהם. יומן ההקשות נשמר {keepDays} יום ונמחק אוטומטית.
        </p>
        <button className="btn btn-outline" onClick={clearPresses}>ניקוי יומן ההקשות של "{game.name}"</button>
      </div>
      {isAdmin && (
        <div className="card">
          <h2>🗂 קבצי היומן במחשב (כל המשחקים)</h2>
          <p className="hint">קובץ אחד לכל יום. קבצים בני יותר מ-{keepDays} יום נמחקים אוטומטית (בהפעלת השרת ופעם ביום). אפשר גם למחוק ימים ישנים לפני כן.</p>
          {files && (
            <p className="hint">
              {files.length ? <>{files.length} ימים · סה״כ {kb(files.reduce((s, f) => s + f.size, 0))} · {files.map((f) => `${f.day.split('-').reverse().join('/')} (${kb(f.size)})`).join(' · ')}</> : 'אין קבצי יומן'}
            </p>
          )}
          <div className="report-clean-row">
            <label htmlFor="rep_before">מחיקת כל הימים שלפני</label>
            <input type="date" id="rep_before" value={before} onChange={(e) => setBefore(e.target.value)} />
            <button className="btn btn-outline" disabled={!before} onClick={deleteOld}>מחיקה</button>
          </div>
        </div>
      )}
      <div className="card">
        <h2>⟲ איפוס המשחק לריצה חדשה</h2>
        <p className="hint">
          להתחלה נקייה של אותו משחק (למשל אחרי משחק ניסיון). השאלות וההגדרות נשמרות,
          והתוצאות של הריצה הזו <b>לא נמחקות</b> – הן עוברות ל"ריצות קודמות" בראש הדף.
          אם רוצים להתחיל מחדש <b>ולהשאיר את השחקנים</b> – משתמשים ב"התחלה מחדש" בלוח המנחה.
        </p>
        <button className="btn btn-outline" disabled={game.status === 'draft'} onClick={resetResults}>איפוס המשחק</button>
        {game.status === 'draft' && <p className="hint">המשחק בטיוטה – אין מה לאפס.</p>}
      </div>
    </div>
  );
}
