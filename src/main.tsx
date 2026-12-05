import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './app/styles.css';
import './components/cards/cards.css';
import { Root } from './app/Root';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);

// Gift alerts need a service worker (it shows notifications; it caches nothing).
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { /* alerts just stay unavailable */ });
