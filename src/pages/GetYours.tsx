import { GetYours } from '../components/templates/GetYours/GetYours';
import { sendBrief, type Brief } from '../brief';
import { track } from '../analytics';
import { STUDIO_URL } from '../router';

/** Counts whether each brief got through. A bot caught by the form's trap never reaches here. */
const send = (brief: Brief) => sendBrief(brief).then(
  () => track('brief-sent'),
  (err) => { track('brief-failed'); throw err; },
);

/** The commission page (/get-yours.html), where the studio's "Get yours" buttons lead. */
export function GetYoursPage() {
  return <GetYours onSend={send} studioHref={STUDIO_URL} />;
}
