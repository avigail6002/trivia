import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App.jsx';
import { ToastProvider } from './components/Toast.jsx';
import { ConfirmProvider } from './components/ConfirmDialog.jsx';
import { installOverflowTip } from './components/overflowTip.js';
import { installFieldErrors } from './components/fieldErrors.js';
import { installTabMotion } from './components/motion.jsx';
import './styles/icons.css';
import './styles/classic.css';

installOverflowTip();
installFieldErrors();
installTabMotion();

// אישור שהאתר נפתח אצל אדם ולא נקרא על ידי בוט (services/visits.js)
const visit = document.querySelector('meta[name="visit"]')?.content;
if (visit) {
  fetch('/api/public/visit', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ t: visit, auto: navigator.webdriver === true }) }).catch(() => {});
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <ConfirmProvider>
          <App />
        </ConfirmProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
