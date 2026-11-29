import { useSyncExternalStore } from 'react';
import { GET_YOURS_URL } from './config';

/**
 * The studio and the Get yours page are one app in one document: moving between them swaps the page in place, so
 * the characters already sculpted (avatar/pool.ts) are still there on the other side. Each page keeps its own
 * address and HTML file, and opens directly.
 */
export const STUDIO_URL: string = import.meta.env.BASE_URL;

const pathOf = (href: string) => {
  const url = new URL(href, location.href);
  return url.origin === location.origin ? url.pathname : null;
};
/** null when "Get yours" is set to lead somewhere outside the app. */
export const GET_YOURS_PATH = pathOf(GET_YOURS_URL);
const PATHS = [pathOf(STUDIO_URL), GET_YOURS_PATH];

const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  window.addEventListener('popstate', notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener('popstate', notify);
  };
};

/** The current path; re-renders when a link or the back button changes the page. */
export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname);

/** From here on, plain clicks on links between the app's pages change the page without loading a new document. */
export function startRouter() {
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || link.target || link.origin !== location.origin || !PATHS.includes(link.pathname)) return;
    e.preventDefault();
    if (link.pathname === location.pathname) return;
    history.pushState(null, '', link.href);
    listeners.forEach((notify) => notify());
  });
}
