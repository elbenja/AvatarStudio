import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../../src/avatar/characters';
import { CHARACTER_SOURCES, readFraming, transformAvatarSource, transformPuppetSource } from '../avatar-source';

const HTML_DIR = path.resolve(__dirname, '../../html');

it('gives each character a unique id, download slug and standalone page', () => {
  expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(CHARACTERS.length);
  expect(new Set(CHARACTERS.map((c) => c.slug)).size).toBe(CHARACTERS.length);
  expect(new Set(Object.values(CHARACTER_SOURCES)).size).toBe(CHARACTERS.length);
});

it.each(CHARACTERS)('resolves the picker, poster and downloads for $name', (character) => {
  for (const url of [character.tile, character.poster, character.png]) {
    const file = path.join(__dirname, '../../public', url.slice(import.meta.env.BASE_URL.length));
    expect(fs.existsSync(file), file).toBe(true);
  }
  expect(character.html).toBe(`${import.meta.env.BASE_URL}characters/source/${character.id}.html`);
});

// Guards the wiring: if a character page changes shape, this names the file and the anchor that broke.
describe.each(Object.entries(CHARACTER_SOURCES))('%s (%s)', (_id, file) => {
  const html = fs.readFileSync(path.join(HTML_DIR, file), 'utf8');
  const out = transformAvatarSource(html, file);

  it('exports boot(host), meta and the detached controls', () => {
    expect(out).toMatch(/^export function boot\(host\) \{$/m);
    expect(out).toMatch(/^export const meta = \{"tall":[\d.]+,"wide":[\d.]+,"mode":"(skate|walk|float)"\};$/m);
    expect(out).toMatch(/^export const ui = "<div id=\\"(ui|spots)\\"/m);
  });

  it('hands the studio its move and its dance', () => {
    expect(out).toMatch(/^host\.api = \{ setEmotion, setMode: set(Skating|Walking|Floating), setDancing, /m);
  });

  it('routes size, time, loop and listeners through the host', () => {
    expect(out).not.toMatch(/\binner(Width|Height)\b|clock\.elapsedTime|setAnimationLoop/);
    expect(out).toContain('* host.speed');
    expect(out).toContain('* host.bounce');
    expect(out).toContain('host.loop(renderer, ');
    expect(out).toContain('bg: host.bg');
  });

  it('keeps all eight emotions, in the studio order', () => {
    expect(html.match(/data-emo="[a-z]+"/g)).toHaveLength(8);
  });

  it('reads the framing the poster and camera share', () => {
    const { tall, wide } = readFraming(html, file);
    expect(tall).toBeGreaterThan(3);
    expect(wide).toBeGreaterThan(2);
  });

  it('parses as JavaScript', () => {
    const noImports = out.replace(/^import .*$/gm, '').replace(/^export /gm, '');
    expect(() => new Function(noImports)).not.toThrow();
  });
});

it('exposes the editable joints only in the manually rendered Astro module', () => {
  const file = CHARACTER_SOURCES.astronaut;
  const html = fs.readFileSync(path.join(HTML_DIR, file), 'utf8');
  const editor = transformPuppetSource(html, file);
  expect(editor).toContain('rig, hips, chest, head, arms, legs, fit');
  expect(editor).not.toContain('host.loop(');
  expect(transformAvatarSource(html, file)).not.toContain('host.model');
  expect(() => new Function(editor.replace(/^import .*$/gm, '').replace(/^export /gm, ''))).not.toThrow();
});
