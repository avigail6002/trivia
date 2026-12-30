import { useEffect, useRef } from 'react';

// גרירה והגדלה של תמונה בתוך מסגרת (הלוגו של משחק, התמונה בפרסומת): עכבר, אצבע, צביטה, גלגלת ומקלדת.
// pan(dx, dy) – הזזה בפיקסלים של המסך, zoom(f) – כפל בגודל. מחזיר את המאזינים לאלמנט שב-ref
export default function usePanZoom(box, { on, pan, zoom }) {
  const pointers = useRef(new Map());
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  // גלגלת – מאזין ישיר, כדי שהדף לא ייגלל בזמן ההגדלה
  useEffect(() => {
    const el = box.current;
    if (!el || !on) return undefined;
    const onWheel = (e) => { e.preventDefault(); zoomRef.current(Math.exp(-e.deltaY * 0.0015)); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [box, on]);

  const gap = () => { const [a, b] = [...pointers.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const up = (e) => pointers.current.delete(e.pointerId);
  return {
    onPointerDown: (e) => {
      if (!on) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    },
    onPointerMove: (e) => {
      const last = pointers.current.get(e.pointerId);
      if (!last) return;
      const two = pointers.current.size === 2;
      const before = two ? gap() : 0;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (two) { if (before) zoom(gap() / before); } else pan(e.clientX - last.x, e.clientY - last.y);
    },
    onPointerUp: up,
    onPointerCancel: up,
    onKeyDown: (e) => {
      const step = e.shiftKey ? 12 : 3;
      const act = { ArrowLeft: () => pan(-step, 0), ArrowRight: () => pan(step, 0), ArrowUp: () => pan(0, -step), ArrowDown: () => pan(0, step),
        '+': () => zoom(1.06), '=': () => zoom(1.06), '-': () => zoom(1 / 1.06) }[e.key];
      if (act && on) { e.preventDefault(); act(); }
    },
  };
}
