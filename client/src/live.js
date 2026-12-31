import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from './api.js';

let socket = null;
function getSocket() {
  if (!socket) socket = io();
  return socket;
}

// טוען את מצב המשחק מהשרת ומרענן אותו בכל פעם שהשרת מודיע על שינוי.
// screenKey: מפתח מסך ההקרנה (?k=) – בלעדיו רק בעל המשחק המחובר מקבל עדכונים
export function useGameState(url, gameId, screenKey = '') {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const offset = useRef(0); // הפרש בין שעון השרת לשעון המחשב

  // בקשה אחת בכל רגע: שינוי שהגיע בזמן טעינה מבקש טעינה אחת נוספת אחריה, ולא תור של בקשות
  const busy = useRef(null);
  const reload = useCallback(async () => {
    if (busy.current?.url === url) { busy.current.again = true; return; }
    const me = { url, again: false };
    busy.current = me;
    do {
      me.again = false;
      try {
        const s = await api(url);
        if (busy.current !== me) return;
        offset.current = s.server_now - Date.now();
        setState(s);
        setError('');
      } catch (err) {
        if (busy.current !== me) return;
        setError(err.message);
      }
    } while (me.again);
    busy.current = null;
  }, [url]);

  useEffect(() => {
    const s = getSocket();
    const watch = () => s.emit('watch', screenKey ? { id: gameId, k: screenKey } : gameId);
    reload();
    watch();
    s.on('connect', watch);
    s.on('connect', reload);
    s.on('changed', reload);
    return () => {
      s.off('connect', watch);
      s.off('connect', reload);
      s.off('changed', reload);
    };
  }, [gameId, screenKey, reload]);

  return { state, setState, error, reload, serverNow: () => Date.now() + offset.current };
}

// שלבים שבהם השעון רץ: מענה על שאלה/סקר, והימור על תוצאות הסקר
export const TIMED_STAGES = ['open', 'bet_open'];

// שניות שנותרו לשלב הפתוח, מתעדכן כמה פעמים בשנייה
export function useCountdown(state, serverNow) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!state || !TIMED_STAGES.includes(state.stage) || !state.opened_at || !state.time_limit_sec) {
      setLeft(0);
      return undefined;
    }
    const end = state.opened_at + state.time_limit_sec * 1000;
    const tick = () => setLeft(Math.max(0, Math.ceil((end - serverNow()) / 1000)));
    tick();
    const t = setInterval(tick, 200);
    return () => clearInterval(t);
  }, [state, serverNow]);
  return left;
}
