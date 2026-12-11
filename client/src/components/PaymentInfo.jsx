import { Link } from 'react-router';
import { PAY_LABEL, PAY_METHOD } from './format.js';

// איך שולמה רכישה (או משחק): התווית, ולמנהלת גם הפרטים – קישור לקופון, אסמכתא ומספר אישור.
// pay – לרשימת המשחקים (trial / admin / none גם בלי רכישה); בלי pay – לפי purchase.method
export default function PaymentInfo({ purchase, pay, admin = false }) {
  const kind = pay || purchase?.method;
  if (!kind) return '—';
  const p = purchase;
  return (
    <span className={`pay-info pay-${kind}`}>
      <span className="pay-label">{PAY_LABEL[kind] || kind}</span>
      {p && p.coupon_code && (
        admin
          ? <Link className="code-chip small" to={p.coupon_id ? `/admin/manage/coupons?id=${p.coupon_id}` : `/admin/manage/coupons?q=${encodeURIComponent(p.coupon_code)}`} title="לקופון">{p.coupon_code}</Link>
          : <span className="code-chip small">{p.coupon_code}</span>
      )}
      {p && kind === 'manual' && (
        <span className="sub-note">
          {PAY_METHOD[p.pay_method] || p.pay_method}
          {p.provider_ref && <> · אסמכתא <b dir="ltr">{p.provider_ref}</b></>}
          {admin && p.has_receipt && <> · <a href={`/api/admin/purchases/${p.id}/receipt`} target="_blank" rel="noreferrer">צילום האישור ↗</a></>}
          {admin && p.ticket_id && <> · <Link to={`/admin/manage/tickets/${p.ticket_id}`} title="הפנייה שבה אושר התשלום">פנייה #{p.ticket_id}</Link></>}
        </span>
      )}
      {p && kind === 'card' && admin && p.provider_ref && <span className="sub-note" dir="ltr">{p.provider_ref}</span>}
    </span>
  );
}
