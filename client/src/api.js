// פנייה לשרת. מחזירה JSON, ובמקרה של שגיאה זורקת הודעה בעברית
export class ApiError extends Error {
  constructor(message, status, data = {}) {
    super(message);
    this.status = status;
    this.data = data;   // גוף התשובה המלא (למשל need_purchase)
  }
}

// נקרא כשהשרת מחזיר 401, כדי להחזיר את המשתמשת למסך הכניסה
let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

export async function api(url, { body, method = 'GET' } = {}) {
  const opts = { method, headers: {} };
  if (body instanceof FormData) {
    opts.body = body;
  } else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.startsWith('/api/login')) onUnauthorized();
  if (!res.ok) throw new ApiError(data.error || 'אירעה שגיאה', res.status, data);
  return data;
}
