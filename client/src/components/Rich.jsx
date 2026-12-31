import { Fragment } from 'react';
import { Link } from 'react-router';
import { inline } from '../../../shared/blogMarkup.mjs';

// טקסט עם **הדגשה** ו-[קישור](/כתובת) – במאמרים ובתשובות של השאלות הנפוצות
export default function Rich({ text }) {
  return inline(text).map((p, i) => {
    if (p.t === 'b') return <strong key={i}>{p.v}</strong>;
    if (p.t === 'a') return p.internal ? <Link key={i} to={p.href}>{p.v}</Link> : <a key={i} href={p.href} rel="noopener">{p.v}</a>;
    return <Fragment key={i}>{p.v}</Fragment>;
  });
}
