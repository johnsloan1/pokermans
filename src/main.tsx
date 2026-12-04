import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './app/styles.css';
import './components/cards/cards.css';
import { AppProvider } from './app/store';
import { App } from './app/App';
import { ArtPreviewProvider } from './components/art';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <ArtPreviewProvider>
        <App />
      </ArtPreviewProvider>
    </AppProvider>
  </StrictMode>,
);
