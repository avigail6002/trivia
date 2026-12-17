import { useCallback, useEffect, useRef, useState } from 'react';

// הדיבור עם ההדמיה שבתוך ה-iframe (‎/screen/reel – Reel.jsx), בדף הבית ובדף "השאלות המיוחדות".
// postMessage רק מאותו אתר: ההדמיה מדווחת { type: 'reel-state', ready, paused, i, id, beat, n, sound },
// והדף שולח { type: 'reel', toggle / go / goId / hidden / sound }.
// מחוץ לתצוגה – ההדמיה נעצרת (חוסך מעבד וסוללה), וחוזרת כשגוללים אליה.
// צלילים: הדפדפן מפעיל שמע רק בתוך לחיצה – לכן toggleSound קורא ישירות להדמיה (אותו אתר), ו-postMessage רק כגיבוי.
export function useReelFrame() {
  const frame = useRef(null);
  const [st, setSt] = useState({ ready: false, paused: false, i: 0, id: null, beat: 0, n: 0, sound: false });
  const send = useCallback((msg) => {
    frame.current?.contentWindow?.postMessage({ type: 'reel', ...msg }, window.location.origin);
  }, []);

  useEffect(() => {
    const on = (e) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const d = e.data;
      if (d?.type !== 'reel-state') return;
      setSt({
        ready: true, paused: !!d.paused, i: Number(d.i) || 0, id: typeof d.id === 'string' ? d.id : null,
        beat: Number(d.beat) || 0, n: Number(d.n) || 0, sound: !!d.sound,
      });
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);

  useEffect(() => {
    const el = frame.current;
    if (!st.ready || !el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([en]) => send({ hidden: !en.isIntersecting }), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [st.ready, send]);

  const toggleSound = useCallback(() => {
    const on = !st.sound;
    try {
      const direct = frame.current?.contentWindow?.reelSound;
      if (typeof direct === 'function') { direct(on); return; }
    } catch { /* ignore */ }
    send({ sound: on });
  }, [st.sound, send]);

  return { frame, st, send, toggleSound };
}
