import { GOATCOUNTER_URL } from './config';

declare global {
  interface Window {
    goatcounter?: { count?: (vars: { path: string; title?: string; event?: boolean }) => void };
  }
}

/** Loads GoatCounter, which counts the page view itself. Does nothing until VITE_GOATCOUNTER_URL is set. */
export function startAnalytics() {
  if (!GOATCOUNTER_URL) return;
  const script = Object.assign(document.createElement('script'), { async: true, src: 'https://gc.zgo.at/count.js' });
  script.dataset.goatcounter = GOATCOUNTER_URL;
  document.head.append(script);
}

/** Counts an event, e.g. track('download-png', 'bear'). Silently skipped before the script loads or when it is blocked. */
export function track(event: string, detail?: string) {
  const path = detail ? `${event}-${detail}` : event;
  window.goatcounter?.count?.({ path, title: path, event: true });
}

/** Counts a view of the current page, for pages reached without loading a new document. */
export function trackPage() {
  window.goatcounter?.count?.({ path: location.pathname });
}
