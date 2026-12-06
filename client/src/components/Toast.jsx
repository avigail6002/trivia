import { createContext, useCallback, useContext, useRef, useState } from 'react';

const ToastContext = createContext(() => {});

// הודעה קצרה בתחתית המסך: toast('נשמר') או toast('שגיאה', 'error')
export function ToastProvider({ children }) {
  const [state, setState] = useState({ message: '', type: 'ok', show: false });
  const timer = useRef();

  const toast = useCallback((message, type = 'ok') => {
    setState({ message, type, show: true });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState((s) => ({ ...s, show: false })), 3200);
  }, []);

  const className = [state.show && 'show', state.type === 'error' && 'error'].filter(Boolean).join(' ');
  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div id="toast" className={className} role="status">{state.message}</div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
