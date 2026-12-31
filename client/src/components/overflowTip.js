// בועה כללית לטקסט שנחתך: כשעומדים עם העכבר (או נוגעים) על טקסט שמסתיים ב"…"
// או שנחתך בשורות – מופיעה מעליו בועה עם הטקסט המלא. מותקן פעם אחת לכל האתר.

let tip = null;
let current = null;

function isClipped(el) {
  const cs = getComputedStyle(el);
  const clips = cs.textOverflow === 'ellipsis' || (cs.webkitLineClamp && cs.webkitLineClamp !== 'none');
  if (!clips) return false;
  return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
}

function findClipped(start) {
  if (start?.closest?.('.ev-root')) return null;   // מסך ההקרנה של משחק מוסד: סמן עכבר שנשאר על המסך לא יקפיץ בועות
  let el = start;
  for (let i = 0; el && el !== document.body && i < 5; i += 1, el = el.parentElement) {
    if (el.nodeType === 1 && isClipped(el)) return el;
  }
  return null;
}

function show(el) {
  const text = (el.innerText || el.textContent || '').trim();
  if (!text) return;
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'overflow-tip';
    tip.setAttribute('role', 'tooltip');
    document.body.appendChild(tip);
  }
  tip.textContent = text;
  tip.style.visibility = 'hidden';
  tip.classList.add('is-on');
  const r = el.getBoundingClientRect();
  const t = tip.getBoundingClientRect();
  const pad = 8;
  let left = r.left + r.width / 2 - t.width / 2;
  left = Math.max(pad, Math.min(window.innerWidth - t.width - pad, left));
  let top = r.top - t.height - 8;
  if (top < pad) top = r.bottom + 8;
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
  tip.style.visibility = '';
  current = el;
}

function hide() {
  current = null;
  tip?.classList.remove('is-on');
}

export function installOverflowTip() {
  if (typeof window === 'undefined' || window.__overflowTip) return;
  window.__overflowTip = true;
  document.addEventListener('pointerover', (e) => {
    const el = findClipped(e.target);
    if (el === current) return;
    if (el) show(el); else hide();
  }, true);
  document.addEventListener('pointerout', (e) => {
    if (current && !current.contains(e.relatedTarget)) hide();
  }, true);
  window.addEventListener('scroll', hide, true);
  window.addEventListener('blur', hide);
}
