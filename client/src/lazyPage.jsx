import { Component, lazy } from 'react';

// דפים שנטענים בנפרד. אחרי העלאת גרסה, דף שנשאר פתוח מחפש קבצים שכבר הוחלפו והטעינה נכשלת.
// אז מרעננים פעם אחת לבד: הכתובת כבר התחלפה, ולכן נפתח ישר הדף שביקשו, בגרסה החדשה
const KEY = 'reloaded-at';
const AGAIN_MS = 15000;   // נכשל שוב מיד אחרי ריענון – לא גרסה ישנה אלא תקלה, ואין טעם בלולאה

function reloadOnce() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) || 0) < AGAIN_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch { return false; }   // בלי אחסון אי אפשר לזכור שכבר ריעננו
  window.location.reload();
  return true;
}

export const lazyPage = (load) => lazy(() => load().catch((err) => {
  if (navigator.onLine !== false && reloadOnce()) return new Promise(() => {});   // ממתינים לריענון
  throw Object.assign(err, { pageLoad: true });
}));

// הטעינה נכשלה גם אחרי הריענון (למשל אין אינטרנט): הודעה וכפתור, במקום מסך ריק. שגיאות אחרות ממשיכות כרגיל
export class LoadGuard extends Component {
  state = { err: null };

  static getDerivedStateFromError(err) { return { err }; }

  render() {
    if (!this.state.err) return this.props.children;
    if (!this.state.err.pageLoad) throw this.state.err;
    return (
      <main className="container" style={{ textAlign: 'center', paddingBlock: '18vh' }}>
        <h1>הדף לא נטען</h1>
        <p>כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.</p>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>לנסות שוב</button>
      </main>
    );
  }
}
