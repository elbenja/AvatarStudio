import { CHARACTERS } from './characters';
import { loadAvatar, mountAvatar, whenQuiet } from './mount';
import type { AvatarHandle, AvatarView, CharacterId } from './types';

/**
 * One sculpted copy of each character for the whole app. Sculpting is the slow part, and a WebGL canvas cannot be
 * shown in two places, so stages do not sculpt their own: they lease the character, and its canvas is moved into
 * the stage that asked last. When that stage lets go, the character goes back to the one before it, or waits,
 * paused, for the next. Nothing here is ever sculpted twice or thrown away.
 */

/** A stage's claim on a character. */
export interface AvatarLease {
  /** Where the character is shown while this lease holds it. */
  box: HTMLElement;
  /** How this stage shows it. Read each time the lease takes hold. */
  view: AvatarView;
  /** The character is here and has drawn: it is this stage's to drive until `onLost` or the release. */
  onHold(handle: AvatarHandle): void;
  /** Another stage took the character. `still` is its last frame here, to keep in its place until it is back. */
  onLost(still: HTMLCanvasElement): void;
  /** No WebGL, or the sculpt failed: this character will never arrive. */
  onFail(): void;
}

interface Entry {
  /** The character's own box, holding its canvas. It is what moves from stage to stage. */
  home: HTMLDivElement;
  /** Set once the first frames are drawn. */
  handle?: AvatarHandle;
  failed?: boolean;
  /** Oldest first: the last one holds the character. */
  leases: AvatarLease[];
  holder?: AvatarLease;
}

/** Sculpting blocks the main thread for a moment: give the loader a frame to paint first. */
const BOOT_DELAY_MS = 120;

const entries: Partial<Record<CharacterId, Entry>> = {};
/** Every sculpt started so far; each settles once its character has drawn, or failed. */
const sculpts: Promise<void>[] = [];

/** Gives the character to the newest lease, if it is not there already. */
function settle(entry: Entry) {
  const next = entry.leases.at(-1);
  if (next === entry.holder) return;
  const last = entry.holder;
  entry.holder = next;
  const { handle } = entry;
  // Outbid rather than released: the stage that had it keeps a still.
  if (handle && last && entry.leases.includes(last)) last.onLost(handle.snapshot());
  if (next) next.box.append(entry.home); else entry.home.remove();
  if (!handle) return;
  if (next) { handle.setView(next.view); next.onHold(handle); } else handle.pause();
}

async function sculpt(id: CharacterId, entry: Entry) {
  try {
    const [mod] = await Promise.all([loadAvatar(id), new Promise((done) => setTimeout(done, BOOT_DELAY_MS))]);
    await new Promise<void>((drawn) => {
      const handle = mountAvatar(entry.home, id, mod, {
        ...entry.holder?.view,
        onReady: () => {
          entry.handle = handle;
          const { holder } = entry;
          if (holder) { handle.setView(holder.view); holder.onHold(handle); } else handle.pause();
          drawn();
        },
      });
    });
  } catch (err) {
    console.warn(`[avatar] ${id} could not start`, err);
    entry.failed = true;
    entry.leases.forEach((lease) => lease.onFail());
  }
}

/** The character's entry; the first call starts its one and only sculpt. */
function entryOf(id: CharacterId): Entry {
  let entry = entries[id];
  if (!entry) {
    const home = document.createElement('div');
    home.style.cssText = 'position:absolute;inset:0';
    entry = entries[id] = { home, leases: [] };
    sculpts.push(sculpt(id, entry));
  }
  return entry;
}

/** Asks for a character, sculpting it if nobody has yet. Returns the release. */
export function leaseAvatar(id: CharacterId, lease: AvatarLease): () => void {
  const entry = entryOf(id);
  if (entry.failed) { lease.onFail(); return () => {}; }
  entry.leases.push(lease);
  settle(entry);
  return () => {
    entry.leases = entry.leases.filter((l) => l !== lease);
    settle(entry);
  };
}

/**
 * Sculpts the characters nobody has asked for yet, one at a time while the page is quiet, starting after `after`,
 * so a later pick is instant. Each draws its first frames unseen (which compiles its shaders) and pauses.
 * Returns a cancel function.
 */
export function warmAvatars(after: CharacterId): () => void {
  const start = CHARACTERS.findIndex((c) => c.id === after);
  const order = [...CHARACTERS.slice(start + 1), ...CHARACTERS.slice(0, start)].map((c) => c.id);
  let cancelled = false;
  let stop = () => {};
  const step = async () => {
    // One sculpt at a time: wait out any in progress.
    await Promise.all(sculpts);
    const next = order.find((id) => !entries[id]);
    if (cancelled || !next) return;
    stop = whenQuiet(() => { entryOf(next); void step(); });
  };
  void step();
  return () => { cancelled = true; stop(); };
}
