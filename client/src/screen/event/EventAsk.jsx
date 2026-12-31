import { useEffect, useRef } from 'react';
import { TIMED, isLatinWord, wordLetters } from '../heat.js';
import { CountUp, usePhase } from '../hooks.js';
import { QuestionText, TimedMedia, TimerRing } from '../parts.jsx';
import { confetti } from '../confetti.js';
import { sound } from '../sound.js';
import { fmtPts, squadName } from '../squads.js';
import { colsOf } from './Columns.jsx';
import { answering, floating } from './Beads.jsx';
import { Points, Race, Say, Status, useTop } from './Race.jsx';

// ===== שאלה במשחק מוסד =====
// השאלה והאפשרויות מוצגות קודם בגדול, כמו בכל משחק. כשנפתח המענה הן מתכווצות ללוח שלמעלה, ומתחתיו יוצא המרוץ: איזו קבוצה עונה מהר
const MEDIA = { audio: 'קטע קול', video: 'סרטון' };
const textOf = (o) => o.text || MEDIA[o.media?.kind] || '';

// האפשרויות בשורה אחת; ארוכות – בשתי שורות
function Options({ options, className = '', cls, extra, pct = false }) {
  const longest = Math.max(...options.map((o) => [...textOf(o)].length));
  const pics = options.some((o) => o.media?.kind === 'image');
  const n = options.length;
  const fits = (k) => longest * 1.65 + (pics ? 10 : 5.6) <= 98 / k;
  const inRow = pct && options.reduce((a, o) => a + [...textOf(o)].length, 0) * 1.4 + n * 12 <= 84;   // עם אחוזים, ליד התוצאה הגדולה: נשארים באותה שורה, קצת קטן יותר
  const cols = inRow || fits(n) || pics ? n : fits(Math.ceil(n / 2)) ? Math.ceil(n / 2) : 2;
  return (
    <div className={`ev-opts ${cols === 2 && n > 2 && !fits(2) ? 'is-long' : ''} ${pct ? 'is-pct' : ''} ${className}`} style={{ '--k': cols }}>
      {options.map((o, i) => (
        <span key={i} className={cls?.(o, i) || ''}>
          <i>{i + 1}</i>
          {o.media?.kind === 'image' && <img src={o.media.url} alt="" />}
          <b>{textOf(o)}</b>{extra?.(o, i)}
        </span>
      ))}
    </div>
  );
}

// לוח האותיות: תמיד בצורת המקשים של הטלפון, גם כשהשאלה מתכווצת
export function Letters({ tiles, used = null }) {
  const on = new Set(used || []);
  return (
    <div className={`ev-letters ${used ? 'is-done' : ''}`} dir="ltr">
      {tiles.map((t, i) => <span key={i} className={on.has(i) ? 'is-used' : ''}><small>{i + 1}</small><b>{t}</b></span>)}
    </div>
  );
}
function Slots({ n, word, latin }) {
  const ls = word ? wordLetters(word) : null;
  return (
    <div className="ev-slots" dir={latin ? 'ltr' : 'rtl'}>
      {Array.from({ length: ls?.length || n || 0 }, (_, i) => <span key={`${i}${ls ? 1 : 0}`} className={ls ? 'is-on' : ''} style={{ '--i': i }}>{ls?.[i] || ''}</span>)}
    </div>
  );
}

export function EventAsk({ state, left, serverNow, vp }) {
  const { question: q, stage } = state;
  const list = state.squads.list;
  const [ref, top] = useTop(vp);
  const est = stage === 'est_open' || stage === 'est_closed';
  const word = q.type === 'word';
  const share = (s) => (s.present ? Math.min(1, s.answered / s.present) : 0);
  const ask = q.options?.[(q.ask_option || 1) - 1];
  const media = q.media && !word ? q.media : null;
  const c = state.counts || {};
  return (
    <div className="ev-stage ev-v-ask">
      <Status state={state} no={state.chapter?.item_no} of={state.chapter?.items || state.total} side={<>ענו <b>{c.answered ?? 0}</b> מתוך {c.active ?? c.players ?? 0}</>} />
      <div key={`${q.id}:${est}`} className={`ev-panel is-in ${word ? 'is-word' : ''}`} ref={ref}>
        {media && <div className="ev-media"><TimedMedia media={media} openedAt={state.opened_at} serverNow={serverNow} /></div>}
        <div className="ev-panel-t">
          <div className="ev-ask"><QuestionText q={q} text={est && ask ? `כמה אחוזים בחרו ב״${ask.text}״?` : undefined} small />{word && <Slots n={q.board?.length} latin={isLatinWord(q.board?.tiles || [])} />}</div>
          {!word && q.options?.length > 0 && !est && <Options options={q.options} />}
        </div>
        {word && <Letters tiles={q.board?.tiles || []} />}
        <div className={`ev-time ${TIMED.includes(stage) ? '' : 'is-over'}`}><TimerRing state={state} left={left} serverNow={serverNow} /></div>
      </div>
      <Race key={est ? 'e' : 'v'} list={list} vp={vp} g={colsOf(list.length, vp)} top={top} className="is-answer" level={share} num={(s) => s.answered} beads={(s, m) => answering(s.present || 0, s.answered, m.w * 0.86, m.h * 0.985)}
        note={(s) => (share(s) >= 1 ? 'כולם ענו!' : 'ענו')} cls={(s) => (share(s) >= 1 ? 'is-full' : '')} />
    </div>
  );
}

// ---------- חשיפה ----------
// בכל רגע דבר אחד. אמריקאית: כמה בחרו בכל תשובה, השגויות נופלות אחת אחת, הנכונה נדלקת.
// ואז ישר התוצאות: כל אחד מרחף לגובה הדיוק שלו והטור מתמלא עד הממוצע. בסוף הנקודות, ומשפט אחד גדול.
const TIMES = { choice: [400, 1900, 4700, 6500, 7000, 10200, 12000], other: [300, 900, 1500, 2700, 3200, 6400, 8200] };
const UP = 4, NEAR = 5, PAID = 6;   // הטורים עולים · התוצאות · הנקודות
export function EventReveal({ state, sq, list, g, vp, phases }) {
  const { q, kind } = sq;
  const choice = kind === 'choice';
  const ph = usePhase(`rev:${sq.no}`, phases || (choice ? TIMES.choice : TIMES.other));
  const [ref, nowTop] = useTop(vp);
  const keep = useRef(nowTop);   // הטורים לא זזים ולא משנים גודל כשהמשפט הגדול מחליף את השאלה
  const teams = new Map(sq.teams.map((t) => [t.key, t]));
  const best = Math.max(0, ...sq.teams.map((t) => t.points));
  useEffect(() => {
    const s = [null, 'swoosh', null, 'reveal', 'whoosh', 'swoosh', 'points', 'crown'][ph];
    if (s) sound.play(s);
    if (ph === PAID + 1 && best > 0) confetti.burst?.(vp.w / 2, vp.h * 0.3, 90);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ph]);
  const up = ph >= UP;
  const near = ph >= NEAR;
  const paid = ph >= PAID;
  const ask = (q.ask || 1) - 1;
  const wins = best > 0 ? list.filter((s) => teams.get(s.key)?.points === best) : [];
  const answer = choice ? q.options.filter((o) => o.percent === 100).map(textOf).join(' או ') : kind === 'poll' ? `${q.percents?.[ask] ?? 0}%` : kind === 'word' ? q.word : `${fmtPts(q.answer)} ${q.unit || ''}`.trim();
  const said = ph > PAID && wins.length > 0;
  if (!said) keep.current = nowTop;
  const top = keep.current;
  const fillOf = (s) => (near ? teams.get(s.key)?.avg || 0 : 0);
  return (
    <>
      <Status state={state} no={sq.no} of={sq.of} />
      <div className={`ev-panel is-${kind} ${said ? 'is-said' : ''}`} ref={ref}>
        {said ? (
          <Say id="say" sub={answer && <>התשובה: <b>{answer}</b></>}>
            {wins.length === 1 ? `${squadName(wins[0])} לוקחת את השאלה!` : wins.length < 4 ? `תיקו! ${wins.map((s) => s.name).join(' ו')}` : 'תיקו בצמרת!'}
          </Say>
        ) : (
          <>
            <div className="ev-panel-t">
              <QuestionText q={{ id: `rq${sq.no}`, text: kind === 'poll' ? `כמה אחוזים בחרו ב״${q.options?.[ask]?.text}״?` : q.text }} small />
              {choice && up && <Options options={q.options} cls={(o) => (o.percent > 0 ? 'is-ok' : 'is-no')} extra={(o) => (o.percent > 0 && o.percent < 100 ? <em>{o.percent}%</em> : null)} />}
              {kind === 'poll' && ph >= 3 && <Options pct options={q.options} cls={(o, i) => (i === ask ? 'is-ok' : '')} extra={(o, i) => <em>{q.percents?.[i] ?? 0}%</em>} />}
            </div>
            {(kind === 'number' || kind === 'poll') && <div className={`ev-truth ${ph >= 3 ? 'is-on' : ''}`} key={ph >= 3 ? 1 : 0}><b dir="ltr">{ph >= 3 ? (kind === 'poll' ? `${q.percents?.[ask] ?? 0}%` : fmtPts(q.answer)) : '?'}</b>{q.unit && ph >= 3 && <small>{q.unit}</small>}</div>}
            {kind === 'word' && <Slots word={ph >= 3 ? q.word : null} n={wordLetters(q.word).length} latin={isLatinWord(wordLetters(q.word))} />}
          </>
        )}
      </div>
      {choice && <Rows sq={sq} ph={ph} />}
      <Race
        list={list} g={g} vp={vp} top={top} className={`is-reveal ${up ? '' : 'is-hidden'} ${said ? 'is-ranked' : ''}`}
        level={fillOf}
        beads={(s, m) => floating(teams.get(s.key)?.members || [], { up: near, fill: fillOf(s) }, m.w, m.h)}
        num={(s) => (paid ? <Points key="p" to={teams.get(s.key)?.points || 0} /> : near ? <><CountUp key="a" to={Math.round((teams.get(s.key)?.avg || 0) * 100)} dur={1100} />%</> : null)}
        note={() => (paid ? 'כולל בונוס' : near ? 'דיוק' : null)}
        cls={(s) => (said && wins.includes(s) ? 'is-best' : '')}
      />
    </>
  );
}

// התשובות על כל המסך: הפס מתחת לתשובה הוא כמה מהאולם בחרו בה
function Rows({ sq, ph }) {
  const { options } = sq.q;
  const n = options.map((_, i) => sq.teams.reduce((a, t) => a + (t.split?.[i] || 0), 0));
  const all = Math.max(1, n.reduce((a, b) => a + b, 0));
  // השגויות נופלות אחת אחת, מזו שבחרו בה הכי מעט – ככה המתח נשמר עד הסוף
  const falls = options.map((_, i) => i).filter((i) => !(options[i].percent > 0)).sort((a, b) => n[a] - n[b]);
  const gap = Math.min(650, 1300 / Math.max(1, falls.length - 1));
  const fall = (i) => { const k = falls.indexOf(i); return k < 0 ? 0 : k === falls.length - 1 && k > 0 ? 2500 : k * gap; };   // רגע לפני הסוף נשארות שתיים
  return (
    <div className={`ev-rows ${ph >= 2 ? 'is-told' : ''} ${ph >= 3 ? 'is-lit' : ''} ${ph >= 4 ? 'is-away' : ''} ${options.length > 5 ? 'is-many' : ''}`}>
      {options.map((o, i) => (
        <div key={i} className={o.percent > 0 ? 'is-ok' : 'is-no'} style={{ '--i': i, '--v': ph >= 1 ? n[i] / all : 0, '--fall': `${fall(i)}ms` }}>
          <i>{o.percent > 0 && ph >= 3 ? '✓' : i + 1}</i>
          {o.media?.kind === 'image' && <img src={o.media.url} alt="" />}
          <b className="ev-row-t" style={{ '--len': [...textOf(o)].length }}>{textOf(o)}</b>
          {ph >= 3 && o.percent > 0 && o.percent < 100 && <em>שווה {o.percent}%</em>}
          <span>{ph >= 1 ? <><b><CountUp to={n[i]} dur={1100} /></b> בחרו</> : ' '}</span>
          <u />
        </div>
      ))}
    </div>
  );
}
