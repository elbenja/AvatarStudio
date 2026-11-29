import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GetYours } from '../components/templates/GetYours/GetYours';
import { sendBrief, type Brief } from '../brief';
import { startAnalytics, track } from '../analytics';
import '../styles/global.css';

startAnalytics();

/** Counts whether each brief got through. A bot caught by the form's trap never reaches here. */
const send = (brief: Brief) => sendBrief(brief).then(
  () => track('brief-sent'),
  (err) => { track('brief-failed'); throw err; },
);

// The commission page (/get-yours.html), where the studio's "Get yours" buttons lead.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GetYours onSend={send} studioHref={import.meta.env.BASE_URL} />
  </StrictMode>,
);
