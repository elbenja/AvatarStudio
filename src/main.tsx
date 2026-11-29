import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadAvatar } from './avatar/mount';
import { initialStudio } from './state/studio';
import { startAnalytics } from './analytics';
import { GET_YOURS_PATH, startRouter } from './router';
import './styles/global.css';

// Fetch the first character while React mounts, instead of after: the stage would otherwise ask for it last.
if (location.pathname !== GET_YOURS_PATH) loadAvatar(initialStudio(false).who);
startAnalytics();
startRouter();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
