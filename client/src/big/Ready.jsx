import { Link } from 'react-router';

// מה עוד חסר במשחק מורחב. must – בלי זה המשחק לא יתחיל; השאר – מומלץ. כל פריט מוביל למקום שבו מתקנים
function missing(g) {
  const free = g.players.filter((p) => !p.group_id).length;
  const empty = g.groups.filter((x) => !x.count).length;
  return [
    !g.questions && { tab: 'questions', must: true, text: 'עוד אין שאלות' },
    g.unfinished > 0 && { tab: 'questions', must: true, text: g.unfinished === 1 ? 'שאלה אחת בלי תשובה' : `${g.unfinished} שאלות בלי תשובה` },
    !g.players.length && { tab: 'players', text: 'עוד לא נרשמו שחקנים' },
    free > 0 && { tab: 'players', text: free === 1 ? 'שחקן אחד בלי קבוצה' : `${free} שחקנים בלי קבוצה` },
    g.players.length > 0 && empty > 0 && { tab: 'groups', text: empty === 1 ? 'קבוצה אחת ריקה' : `${empty} קבוצות ריקות` },
  ].filter(Boolean);
}

export default function Ready({ game }) {
  const list = missing(game);
  const must = list.some((x) => x.must);
  return (
    <div className={`big-ready ${must ? 'is-must' : list.length ? 'is-soft' : 'is-ok'}`}>
      <b>{must ? 'לפני שמתחילים חסר:' : list.length ? 'אפשר להתחיל. כדאי להשלים:' : 'המשחק מוכן'}</b>
      {list.map((x) => <Link key={x.text} className={x.must ? 'is-must' : ''} to={`/big/${game.id}?tab=${x.tab}`}>{x.text}</Link>)}
    </div>
  );
}
