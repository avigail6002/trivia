import { useEffect, useState } from 'react';
import { api } from '../api.js';
import TagPicker from './TagPicker.jsx';

const LABEL = { topic: 'נושא', who: 'למי מתאים' };

// התגיות של משחק מוכן: שני שדות, בעריכת המשחק וב"פרטים ותגיות". האפשרויות – הקבועות, ומה שכבר משמש במשחקים
export default function TagFields({ value, onChange }) {
  const [options, setOptions] = useState({ topic: [], who: [] });
  useEffect(() => { api('/api/admin/ideas/tags').then(setOptions).catch(() => {}); }, []);
  return (
    <div className="row tag-fields">
      {['topic', 'who'].map((k) => (
        <div key={k} className="field">
          <label htmlFor={`pk-${k}`}>{LABEL[k]}</label>
          <TagPicker id={`pk-${k}`} label={LABEL[k]} options={options[k]} value={value[k]} onChange={(list) => onChange({ ...value, [k]: list })} />
        </div>
      ))}
    </div>
  );
}
