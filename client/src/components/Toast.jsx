import { createContext, useCallback, useContext, useRef, useState } from 'react';

const ToastContext = createContext(() => {});

// הודעה קצרה בתחתית המסך: toast('נשמר') או toast('שגיאה', 'error').
// action: { label, onClick } – כפתור בתוך ההודעה (למשל ביטול), והיא נשארת קצת יותר
export function ToastProvider({ children }) {
  const [state, setState] = useState({ message: '', type: 'ok', show: false });
  const timer = useRef();

  const toast = useCallback((message, type = 'ok', action = null) => {
    setState({ message, type, action, show: true });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState((s) => ({ ...s, show: false })), action ? 6000 : 3200);
  }, []);

  const className = [state.show && 'show', state.type === 'error' && 'error'].filter(Boolean).join(' ');
  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div id="toast" className={className} role="status">
        {state.message}
        {state.action && state.show && <button type="button" onClick={() => { setState((s) => ({ ...s, show: false })); state.action.onClick(); }}>{state.action.label}</button>}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
