import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { gameMinutes, minutesText } from '../admin/duration.js';
import { fmtNum, kindOf } from '../admin/heat.js';
import { optLabel } from '../admin/optLabel.js';
import { TypeBadge } from '../components/HeatChip.jsx';
import Loading from '../components/Loading.jsx';
import { EditMark } from '../components/QuestionList.jsx';

const count = (n) => (n === 1 ? 'שאלה אחת' : `${n} שאלות`);

// התשובה הנכונה בשורה אחת. בסקר, בשדה מוקשים ובבום בהגרלה אין תשובה אחת להציג
function answerOf({ type, question: q }) {
  if (type === 'choice') return (q.options || []).map((o, i) => (o.percent >= 100 ? optLabel(o, i) : null)).filter(Boolean).join(' / ');
  if (type === 'number') { const v = q.answer_value ?? q.target; return v == null ? '' : `${fmtNum(v)}${q.unit ? ` ${q.unit}` : ''}`; }
  if (type === 'word') return q.word || '';
  if (type === 'boom') return q.target == null ? '' : String(q.target);
  return '';
}

function Row({ it, no, to }) {
  const answer = it.question.needs_edit ? '' : answerOf(it);
  const body = (
    <>
      <i>{no}</i>
      <span className="bq-text"><b>{it.question.text}</b><EditMark q={it.question} short />{answer && <small>תשובה: <bdi>{answer}</bdi></small>}</span>
      <TypeBadge type={kindOf(it.type, it.mode)} />
    </>
  );
  return <li>{to ? <Link to={to} title="לעריכת השאלה">{body}</Link> : <div>{body}</div>}</li>;
}

// טאב השאלות: המשחק כמו שיישאל, פרק אחרי פרק. לוחצים על שאלה – והעורך נפתח עליה
export default function Questions({ game, locked }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/api/games/${game.id}`).then(setD).catch((e) => setError(e.message)); }, [game.id]);
  if (error) return <div className="alert alert-error">{error}</div>;
  if (!d) return <Loading />;
  const edit = `/games/${game.id}/edit`;

  if (!d.items.length) {
    if (locked) return <section className="card big-q"><h2>אין שאלות במשחק</h2></section>;
    return (
      <section className="big-q">
        <h2>איך מתחילים?</h2>
        <div className="bq-start">
          <Link to={`${edit}?start=ready`}><b>בחירה משאלות מוכנות</b><span>מסננים לפי נושא ומוסיפים בלחיצה</span></Link>
          <Link to={`${edit}?start=new`}><b>כתיבת שאלה משלכם</b><span>על המוסד, על הצוות או על החומר שנלמד</span></Link>
        </div>
        <p>אפשר לשלב בין השתיים, ולשנות הכול עד תחילת המשחק.</p>
      </section>
    );
  }

  const minutes = gameMinutes(d.items, { chapters: d.chapters.length, autoplay: d.settings.autoplay });
  const open = d.items.filter((it) => it.question.needs_edit).length;
  let no = 0;
  return (
    <section>
      <header className="games-head">
        <div>
          <h2>השאלות במשחק</h2>
          <p className="bq-sum">{d.chapters.length > 1 && `${d.chapters.length} פרקים · `}{count(d.items.length)} · {minutesText(minutes)}</p>
        </div>
        {!locked && <Link className="btn btn-primary" to={edit}>הוספה ועריכה</Link>}
      </header>
      {!locked && open > 0 && <div className="alert alert-warn">{open === 1 ? 'שאלה אחת מחכה' : `${open} שאלות מחכות`} לתשובה שלכם. לוחצים על השאלה המסומנת ומשלימים.</div>}
      {d.chapters.map((c, i) => {
        const items = d.items.filter((it) => it.chapter === c.number);
        return (
          <div className="card bq-chapter" key={c.number}>
            {(d.chapters.length > 1 || c.title) && <h3><span>פרק {i + 1}</span>{c.title && <b>{c.title}</b>}<small>{items.length ? count(items.length) : 'עוד אין שאלות'}</small></h3>}
            <ol>{items.map((it) => <Row key={it.question_id} it={it} no={no += 1} to={locked ? null : `${edit}?q=${it.question_id}`} />)}</ol>
          </div>
        );
      })}
    </section>
  );
}
