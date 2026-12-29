/// <reference lib="dom" />
import { afterEach, expect, it, vi } from 'vitest';
import { CATALOG } from './avatar/catalog';
import { config } from '../vercel';

afterEach(() => vi.unstubAllGlobals());

it('opens every character URL in the studio and gives it a direct route on Vercel', async () => {
  vi.stubGlobal('location', new URL('https://avatarstudio.silverdesk.com/'));
  const { characterFromPath, characterUrl } = await import('./router');

  expect(characterFromPath('/pipo')?.id).toBe('dog');
  for (const { id, slug } of CATALOG) {
    const url = characterUrl(slug);
    expect(url).toBe(`/${slug}`);
    for (const path of [url, `${url}/`]) {
      expect(characterFromPath(path)?.id).toBe(id);
      expect(config.rewrites).toContainEqual({ source: path, destination: '/index.html' });
    }
  }
  expect(characterFromPath('/')).toBeUndefined();
  expect(characterFromPath('/get-yours.html')).toBeUndefined();
  expect(characterFromPath('/characters/source/dog.html')).toBeUndefined();
});

it('serves the puppet workspace without shadowing a character', async () => {
  vi.stubGlobal('location', new URL('https://avatarstudio.silverdesk.com/'));
  const { PUPPET_URL, STUDIO_URL } = await import('./router');
  expect(STUDIO_URL).toBe('/');
  expect(PUPPET_URL).toBe('/puppet');
  expect(CATALOG.map(c => c.slug)).not.toContain('puppet');
  for (const source of [PUPPET_URL, PUPPET_URL + '/']) {
    expect(config.rewrites).toContainEqual({ source, destination: '/index.html' });
  }
});
