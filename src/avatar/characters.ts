import { CATALOG, type CharacterId } from './catalog';

const asset = (file: string) => `${import.meta.env.BASE_URL}characters/${file}`;

export type Character = Omit<(typeof CATALOG)[number], 'source'> & {
  tile: string;
  poster: string;
  png: string;
  html: string;
};

/** The picker and standalone HTML use the stable id. Download names use the public slug. */
export const CHARACTERS: readonly Character[] = CATALOG.map(({ source, ...character }) => ({
  ...character,
  tile: asset(`${character.id}-tile.webp`),
  poster: asset(`${character.slug}-poster.webp`),
  png: asset(`${character.slug}.png`),
  html: asset(`source/${character.id}.html`),
}));

export const characterById = (id: CharacterId): Character => CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];

/** Same order as the buttons in every character page. */
export const EMOTIONS = ['Happy', 'Euphoric', 'Surprised', 'Curious', 'Sleepy', 'Sad', 'Embarrassed', 'Angry'] as const;
