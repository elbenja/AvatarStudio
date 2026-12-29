// Modules generated from /html by vite/avatar-source.ts. Ambient, so the types are spelled out here;
// AvatarModule in ./types.ts is the shape the studio relies on.
declare module 'virtual:avatar/framing' {
  /** Each character's framing, read from its page at build time. Tiny, so it ships with the app. */
  const framing: Record<import('./types').CharacterId, { tall: number; wide: number }>;
  export default framing;
}

declare module 'virtual:avatar/*' {
  export const meta: { tall: number; wide: number; mode: 'skate' | 'walk' | 'float' };
  export const ui: string;
  export function boot(host: unknown): void;
}

declare module 'virtual:puppet-library' {
  export const puppets: Record<import('./catalog').CharacterId, {
    model(): Promise<import('./puppet/model').PuppetSource>;
    player(): Promise<{ default: string }>;
  }>;
}
