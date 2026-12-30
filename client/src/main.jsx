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
