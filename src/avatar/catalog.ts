interface CharacterDefinition {
  id: string;
  name: string;
  slug: string;
  /** Accessible name for the picker and the stage. */
  title: string;
  color: `#${string}`;
  moveLabel: string;
  /** Standalone page under html/. */
  source: `${string}.html`;
}

/** Shared by the studio and Vite. Order sets the picker and the welcome carousel. */
export const CATALOG = [
  {
    id: 'bear', name: 'Glace', slug: 'glace', title: 'Glace, the Montréal hockey bear',
    color: '#ef3b3b', moveLabel: 'Skate', source: 'hockey-bear-plush-avatar.html',
  },
  {
    id: 'robot', name: 'Nova', slug: 'nova', title: 'Nova, the Toronto baseball robot',
    color: '#4f86f0', moveLabel: 'Walk', source: 'baseball-robot-avatar.html',
  },
  {
    id: 'cat', name: 'Liberty', slug: 'liberty', title: 'Liberty the cat',
    color: '#d8c2ad', moveLabel: 'Walk', source: 'liberty-cat-avatar.html',
  },
  {
    id: 'pig', name: 'Chanchito', slug: 'chanchito', title: 'Chanchito',
    color: '#f6c445', moveLabel: 'Walk', source: 'chanchito-avatar-white.html',
  },
  {
    id: 'astronaut', name: 'Astro', slug: 'astro', title: 'Astro, the baby astronaut',
    color: '#f08a3c', moveLabel: 'Float', source: 'baby-astronaut-avatar.html',
  },
  {
    id: 'dog', name: 'Pipo', slug: 'pipo', title: 'Pipo the goldendoodle',
    color: '#e78b3e', moveLabel: 'Trot', source: 'pipo-dog-avatar.html',
  },
  {
    id: 'bolt', name: 'Bolt', slug: 'bolt', title: 'Bolt, the floating robot',
    color: '#097e89', moveLabel: 'Float', source: 'bolt-avatar.html',
  },
] as const satisfies readonly CharacterDefinition[];

export type CharacterId = (typeof CATALOG)[number]['id'];

/** Same order as the buttons in every character page. */
export const EMOTIONS = ['Happy', 'Euphoric', 'Surprised', 'Curious', 'Sleepy', 'Sad', 'Embarrassed', 'Angry'] as const;
