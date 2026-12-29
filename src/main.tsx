import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadAvatar } from './avatar/mount';
import { CHARACTERS } from './avatar/characters';
import { startAnalytics } from './analytics';
import { characterFromPath, GET_YOURS_PATH, startRouter } from './router';
import './styles/global.css';

const root = createRoot(document.getElementById('root')!);
if (location.pathname.replace(/\/$/, '') === import.meta.env.BASE_URL + 'puppet') {
  document.title = 'Puppet Studio · Silverdesk Lab';
  import('./components/pages/PuppetStudio/PuppetStudio').then(({ PuppetStudio }) => {
    root.render(<StrictMode><PuppetStudio /></StrictMode>);
  });
} else {
  // Fetch the first character while React mounts.
  if (location.pathname !== GET_YOURS_PATH) loadAvatar((characterFromPath(location.pathname) ?? CHARACTERS[0]).id);
  startAnalytics();
  startRouter();
  root.render(<StrictMode><App /></StrictMode>);
}
