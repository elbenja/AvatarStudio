import { CATALOG } from './src/avatar/catalog';

export const config = {
  rewrites: CATALOG.flatMap(({ slug }) => [
    { source: `/${slug}`, destination: '/index.html' },
    { source: `/${slug}/`, destination: '/index.html' },
  ]),
};
