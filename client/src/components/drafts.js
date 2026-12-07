import { useEffect, useState } from 'react';

// טיוטות של שאלות – נשמרות בדפדפן בלבד (לא במאגר ולא במשחקים), כך שאין שום השפעה על המשחק.
// טיוטה: { did, qid (שאלה קיימת שבעריכה, או null), form, savedAt }
const KEY = 'trivia.questionDrafts';
const EVT = 'trivia-qdrafts';

export function listDrafts() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function write(all) {
  localStorage.setItem(KEY, JSON.stringify(all));
  window.dispatchEvent(new Event(EVT));
}

export function saveDraft(d) {
  write([d, ...listDrafts().filter((x) => x.did !== d.did)]);
}

export function removeDraft(did) {
  if (!did) return;
  write(listDrafts().filter((x) => x.did !== did));
}

export function useDrafts() {
  const [drafts, setDrafts] = useState(listDrafts);
  useEffect(() => {
    const on = () => setDrafts(listDrafts());
    window.addEventListener(EVT, on);
    window.addEventListener('storage', on);
    return () => { window.removeEventListener(EVT, on); window.removeEventListener('storage', on); };
  }, []);
  return drafts;
}
