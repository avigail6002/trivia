export const MEDIA_MAX_BYTES = 500 * 1024 * 1024; // כמו בשרת (routes/questions.js)
const STALL_MS = 45 * 1000;                // בלי שום התקדמות זמן כזה – ההעלאה נחשבת תקועה

// העלאת קובץ מדיה עם דיווח התקדמות (fetch לא מדווח על התקדמות העלאה).
// onProgress(0–100). נכשל אם אין התקדמות STALL_MS, כדי שהכפתור לא יישאר על "מעלה…" בלי סוף.
// מחזיר { promise, abort }
export function uploadMedia(file, onProgress) {
  const xhr = new XMLHttpRequest();
  let stall = null;
  let aborted = false;
  const promise = new Promise((resolve, reject) => {
    const fail = (msg) => { clearTimeout(stall); reject(new Error(msg)); };
    const arm = () => {
      clearTimeout(stall);
      stall = setTimeout(() => { xhr.abort(); fail('ההעלאה נתקעה – אין חיבור יציב לשרת. נסי שוב, או מרשת אחרת'); }, STALL_MS);
    };
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); arm(); };
    xhr.upload.onload = () => { onProgress(100); arm(); }; // הקובץ נשלח – מחכים לתשובת השרת
    xhr.onload = () => {
      clearTimeout(stall);
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* תשובה שאינה JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else if (xhr.status === 401) reject(new Error('פג תוקף הכניסה. יש להתחבר מחדש'));
      else if (xhr.status === 413) reject(new Error('הקובץ גדול מדי'));
      else reject(new Error(data.error || 'העלאת הקובץ נכשלה'));
    };
    xhr.onerror = () => fail('ההעלאה נכשלה – בעיית חיבור לשרת. נסי שוב, או מרשת אחרת');
    xhr.onabort = () => { if (aborted) fail('ההעלאה בוטלה'); };
    xhr.open('POST', '/api/questions/media');
    const fd = new FormData();
    fd.append('file', file);
    xhr.send(fd);
    arm();
  });
  return { promise, abort: () => { aborted = true; xhr.abort(); } };
}
