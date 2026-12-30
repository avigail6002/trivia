import { useEffect, useLayoutEffect } from 'react';

// רשימה שנפתחת מתחת לכפתור (MultiSelect, TagPicker): נסגרת בלחיצה בחוץ וב-Esc, ותמיד גלויה כולה.
// box – העוטף של הכפתור, pop – הרשימה (עם popover="manual")
export default function useFloatingList(open, setOpen, box, pop) {
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc, true); };
  }, [open, setOpen, box]);

  // הרשימה צפה מעל הכול, גם מעל חלון קופץ ומחוץ לגבולותיו (popover), ולכן לא נחתכת כשהחלון מתכווץ. נפתחת לצד הפנוי במסך.
  // בדפדפן ישן בלי popover – נשארת בגבולות החלון.
  // left/top נמדדים ומתוקנים אחרי הציור – בחלון עם אנימציה נקודת האפס היא של החלון ולא של המסך
  useLayoutEffect(() => {
    if (!open) return undefined;
    const free = Boolean(pop.current?.showPopover);
    if (free) pop.current.showPopover();
    const dialog = box.current?.closest('dialog');
    const place = (e) => {
      if (e?.target instanceof Node && pop.current?.contains(e.target)) return;   // גלילה בתוך הרשימה עצמה
      const el = pop.current;
      const b = box.current?.getBoundingClientRect();
      if (!el || !b) return;
      const dlg = free ? null : dialog?.getBoundingClientRect();
      const min = Math.max(0, dlg?.left ?? 0) + 8;
      const max = Math.min(window.innerWidth, dlg?.right ?? Infinity) - 8;
      const floor = Math.min(window.innerHeight, dlg?.bottom ?? Infinity) - 8;
      const roof = Math.max(0, dlg?.top ?? 0) + 8;
      const below = floor - b.bottom - 8;
      const above = b.top - roof - 8;
      const up = below < Math.min(el.scrollHeight + 2, 470) && above > below;
      el.style.maxHeight = `${Math.min(470, up ? above : below)}px`;
      el.style.maxWidth = `${max - min}px`;
      el.style.minWidth = `${Math.min(b.width, max - min)}px`;
      const w = el.offsetWidth;
      const left = Math.min(Math.max(b.right - w, min), max - w);
      const top = up ? b.top - 8 - el.offsetHeight : b.bottom + 8;
      el.style.left = '0px'; el.style.top = '0px';
      const zero = el.getBoundingClientRect();
      el.style.left = `${left - zero.left}px`; el.style.top = `${top - zero.top}px`;
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    // הסינון משנה את גובה החלון, והכפתור זז איתו
    const watch = new ResizeObserver(() => place());
    if (dialog) watch.observe(dialog);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); watch.disconnect(); };
  }, [open, box, pop]);
}
