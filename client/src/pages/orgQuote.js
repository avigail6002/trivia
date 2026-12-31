// הנוסח המוכן של פנייה בנושא "מוסדות וקבוצות", לשני הטפסים (PublicContact, Contact). נערך בניהול ← דפי האתר ← צור קשר:
// השורה הראשונה – כותרת הפנייה, והשאר – ההודעה להשלמה
export function orgQuote(c) {
  const [subject, ...body] = c.t('contact.quote').split('\n');
  return { subject: subject.trim(), body: body.join('\n'), hint: c.t('contact.quote', 'hint') };
}

// שם המוסד מההודעה נוסף לכותרת שלא שונתה, כדי שרואים ברשימת הפניות מי פנה
export function withOrgName(subject, body) {
  const name = /^שם המוסד:[ \t]*(\S.*)$/m.exec(body)?.[1].trim();
  return name ? `${subject} – ${name}`.slice(0, 150) : subject;
}
