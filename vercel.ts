import { CATALOG } from './src/avatar/catalog';

export const config = {
  rewrites: [...CATALOG.map(c => c.slug), 'puppet'].flatMap(slug => [
    { source: `/${slug}`, destination: '/index.html' },
    { source: `/${slug}/`, destination: '/index.html' },
  ]),
};
