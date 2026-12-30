import { createContext, useContext } from 'react';

// איך הגיעו לדף: 'POP' – חזרה אחורה או טעינה, 'PUSH' / 'REPLACE' – קישור.
// במקום useNavigationType של הנתב: בתוך Routes עם location משלו (pageMotion.jsx) הוא מחזיר תמיד 'POP'
export const NavTypeContext = createContext('POP');
export const useNavType = () => useContext(NavTypeContext);
