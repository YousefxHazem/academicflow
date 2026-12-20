import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import '@fontsource/readex-pro/400.css';
import '@fontsource/readex-pro/500.css';
import '@fontsource/readex-pro/600.css';
import '@fontsource/readex-pro/700.css';
import { AuthProvider } from './auth';
import { PrefsProvider } from './prefs/prefs';
import { ToastProvider } from './components/Toast';
import App from './App';
import './styles.css';

const STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === 'true';

async function boot() {
  // Single-file clickable demo: replace the backend with an in-browser mock.
  if (STATIC_DEMO) (await import('./demo/mockServer')).installMockApi();
  const Router = STATIC_DEMO ? HashRouter : BrowserRouter;
  createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <Router><PrefsProvider><ToastProvider><AuthProvider><App /></AuthProvider></ToastProvider></PrefsProvider></Router>
    </React.StrictMode>
  );
}
boot();
