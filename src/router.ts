import { useSyncExternalStore } from 'react';
import { CHARACTERS, type Character } from './avatar/characters';
import { GET_YOURS_URL } from './config';

/**
 * The studio and the Get yours page are one app in one document: moving between them swaps the page in place, so
 * the characters already sculpted (avatar/pool.ts) are still there on the other side. Each page keeps its own
 * address and HTML file, and opens directly.
 */
export const STUDIO_URL: string = import.meta.env.BASE_URL;
// Puppet Studio boots its own document, so leave its links to the browser.
export const PUPPET_URL = STUDIO_URL + 'puppet';

const pathOf = (href: string) => {
  const url = new URL(href, location.href);
  return url.origin === location.origin ? url.pathname : null;
};
/** null when "Get yours" is set to lead somewhere outside the app. */
export const GET_YOURS_PATH = pathOf(GET_YOURS_URL);
const PATHS = [pathOf(STUDIO_URL), GET_YOURS_PATH];

export const characterUrl = (slug: Character['slug']) => `${STUDIO_URL}${slug}`;
export function characterFromPath(path: string) {
  const pathname = path.replace(/\/$/, '');
  return CHARACTERS.find(({ slug }) => characterUrl(slug) === pathname);
}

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

export function navigate(href: string) {
  if (pathOf(href) === location.pathname) return;
  history.pushState(null, '', href);
  listeners.forEach((notify) => notify());
}

/** From here on, plain clicks on links between the app's pages change the page without loading a new document. */
export function startRouter() {
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || link.target || link.origin !== location.origin) return;
    if (!PATHS.includes(link.pathname) && !characterFromPath(link.pathname)) return;
    e.preventDefault();
    navigate(link.href);
  });
}
