import { Color, Spherical, Vector3 } from 'three';
import type { AvatarHandle, AvatarHost, AvatarModule, AvatarView, CharacterId, Mood, MountOptions } from './types';

/**
 * Each character is its own chunk: the studio only downloads and sculpts the one on stage.
 * The modules are generated from /html by vite/avatar-source.ts.
 */
const loaders: Record<CharacterId, () => Promise<AvatarModule>> = {
  bear: () => import('virtual:avatar/bear'),
  robot: () => import('virtual:avatar/robot'),
  cat: () => import('virtual:avatar/cat'),
  pig: () => import('virtual:avatar/pig'),
  astronaut: () => import('virtual:avatar/astronaut'),
  dog: () => import('virtual:avatar/dog'),
  bolt: () => import('virtual:avatar/bolt'),
};

/** The pages' own body turn toward the pointer at either edge, in radians. */
const LEAN = 0.28;
/** How long a tap keeps the character smiling and waving. */
const CHEER_MS = 2000;

/** Downloads a character's module, without sculpting it. */
export function loadAvatar(id: CharacterId): Promise<AvatarModule> {
  return loaders[id]();
}

/** Downloads every character's module, without sculpting any. Call once the page has settled. */
export function preloadAvatars(): Promise<unknown> {
  return Promise.allSettled(Object.values(loaders).map((load) => load()));
}

/** How long the page must go without pointer, key or scroll input before background work starts. */
const QUIET_MS = 1200;
let lastInput = 0;
let watching = false;
const touch = () => { lastInput = performance.now(); };

/**
 * Runs `fn` once the person has left the page alone for a moment and the browser is idle, so a long task
 * (sculpting) does not land in the middle of a drag or a click. Returns a cancel function.
 */
export function whenQuiet(fn: () => void): () => void {
  if (!watching) {
    watching = true;
    for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel']) window.addEventListener(type, touch, { passive: true, capture: true });
  }
  let timer = 0;
  let idle = 0;
  const check = () => {
    const wait = lastInput + QUIET_MS - performance.now();
    if (wait > 0) { timer = window.setTimeout(check, wait); return; }
    // Safari has no idle callbacks: there, quiet input alone has to do.
    idle = typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 1000 }) : setTimeout(fn, 0);
  };
  timer = window.setTimeout(check, 0);
  return () => {
    clearTimeout(timer);
    if (typeof cancelIdleCallback === 'function') cancelIdleCallback(idle); else clearTimeout(idle);
  };
}

/** Boots a character into `el`, sized to it. Sculpting blocks the main thread for a moment. */
export function mountAvatar(el: HTMLElement, id: CharacterId, mod: AvatarModule, opts: MountOptions = {}): AvatarHandle {
  // The page's own controls, kept detached: the module wires its listeners to them, and their
  // aria-pressed tells us when the character changes emotion by itself.
  const ui = document.createElement('div');
  ui.innerHTML = mod.ui;

  const listeners: Array<[EventTarget, string, EventListener, AddEventListenerOptions | undefined]> = [];
  const resizers: Array<() => void> = [];
  let renderer: Parameters<AvatarHost['loop']>[0] | null = null;
  let frame: XRFrameRequestCallback | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let paused = false;
  let ready = false;
  let destroyed = false;
  let view: AvatarView = opts;
  /** The page's own pointer listener, kept to recentre the character for a stage that ignores the pointer. */
  let point: EventListener | null = null;

  const host: AvatarHost = {
    get w() { return Math.max(2, el.clientWidth); },
    get h() { return Math.max(2, el.clientHeight); },
    bg: opts.background ?? '#f6f6f6',
    t: 0,
    speed: 1,
    bounce: 1,
    api: null,
    on(type, fn, o) {
      if (type === 'resize') { resizers.push(fn as () => void); return; }
      // The pages read the pointer as clientX / width, written for a full-window canvas. Here the canvas is one
      // box on the page, so hand them coordinates inside that box, clamped to its edges: the character turns
      // toward the pointer wherever it is, and never past its full turn.
      if (type === 'pointermove') {
        const inner = point = fn;
        fn = ((e: PointerEvent) => {
          // Never told where the pointer is, the character keeps looking straight ahead.
          if (view.pointer === 'ignore') return;
          const r = el.getBoundingClientRect();
          const clientX = Math.min(Math.max(e.clientX - r.left, 0), r.width);
          const clientY = Math.min(Math.max(e.clientY - r.top, 0), r.height);
          inner({ pointerType: e.pointerType, clientX, clientY } as unknown as Event);
        }) as EventListener;
      }
      window.addEventListener(type, fn, o);
      listeners.push([window, type, fn, o]);
    },
    onDoc(type, fn, o) {
      document.addEventListener(type, fn, o);
      listeners.push([document, type, fn, o]);
    },
    attach(c) {
      canvas = c;
      c.style.display = 'block';
      c.style.outline = 'none';
      el.appendChild(c);
    },
    byId(elementId) {
      // The page fades its poster out after three frames: that is our "ready".
      if (elementId === 'poster') {
        if (!ready) { ready = true; opts.onReady?.(); }
        return null;
      }
      return ui.querySelector<HTMLElement>('#' + elementId);
    },
    framing() {
      const pad = view.pad ?? 1.06;
      return { V: Math.max(mod.meta.tall * pad, (mod.meta.wide * host.h) / host.w), panel: 0 };
    },
    lean(x) {
      if (view.pointer !== 'face' || !host.api) return x * LEAN;
      // With the camera off to one side, the pages' small turn only reaches one side of the screen.
      // Reach past the camera's angle on the far side, so left and right mirror each other on screen.
      const az = Math.min(Math.max(host.api.controls.getAzimuthalAngle(), -Math.PI / 2), Math.PI / 2);
      return x * (LEAN + Math.max(0, x < 0 ? -2 * az : 2 * az));
    },
    loop(r, fn) {
      renderer = r;
      frame = fn;
      if (!paused) r.setAnimationLoop(fn);
    },
  };

  mod.boot(host);
  const api = host.api;
  if (!api) throw new Error(`[avatar] ${id} booted without handing back its api`);

  const emotionKeys = api.buttons.map((b) => b.dataset.emo ?? '');
  let mood: Mood = -1;
  const moodObserver = new MutationObserver(() => {
    const now = api.buttons.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    if (now !== mood) { mood = now; view.onEmotion?.(now); }
  });
  moodObserver.observe(ui, { subtree: true, attributeFilter: ['aria-pressed'] });

  // A tap on the character: the page hops it and clears its emotion. Right after, it smiles and waves
  // (the first emotion, Happy) for a moment, then goes back to neutral.
  let cheerTimer = 0;
  let tapFrom: { x: number; y: number } | null = null;
  const stage = api.renderer.domElement;
  stage.addEventListener('pointerdown', (e) => { tapFrom = { x: e.clientX, y: e.clientY }; });
  stage.addEventListener('pointerup', (e) => {
    if (tapFrom && Math.hypot(e.clientX - tapFrom.x, e.clientY - tapFrom.y) < 6) {
      api.setEmotion(emotionKeys[0] ?? null);
      clearTimeout(cheerTimer);
      cheerTimer = window.setTimeout(() => api.setEmotion(null), CHEER_MS);
    }
    tapFrom = null;
  });

  // Resizing a WebGL canvas clears it: draw again at once, so the cleared frame is never the one painted.
  const refit = () => {
    resizers.forEach((fn) => fn());
    (frame as ((time: number) => void) | null)?.(performance.now());
  };
  const resize = new ResizeObserver(() => { if (!destroyed) refit(); });
  resize.observe(el);

  const getTurn = () => Math.round((api.controls.getAzimuthalAngle() * 180) / Math.PI);
  let lastTurn: number | null = null;
  api.controls.addEventListener('change', () => {
    const deg = getTurn();
    if (deg !== lastTurn) { lastTurn = deg; view.onTurn?.(deg); }
  });

  const sph = new Spherical();
  const offset = new Vector3();
  const cameraHome = api.camera.position.clone();
  const turnHome = getTurn();

  return {
    id,
    setEmotion(next) {
      clearTimeout(cheerTimer);
      mood = next;
      api.setEmotion(next < 0 ? null : emotionKeys[next] ?? null);
    },
    setMotion(motion) {
      if (motion === 'dance') api.setDancing(true);
      else api.setMode(motion === 'move');
    },
    setSpeed(speed) { host.speed = speed; },
    setBounce(bounce) { host.bounce = bounce; },
    getTurn,
    setTurn(deg) {
      if (deg === getTurn()) return;
      offset.copy(api.camera.position).sub(api.controls.target);
      sph.setFromVector3(offset);
      sph.theta = (deg * Math.PI) / 180;
      api.camera.position.copy(api.controls.target).add(offset.setFromSpherical(sph));
      lastTurn = deg;
      api.controls.update();
    },
    setView(next) {
      view = next;
      clearTimeout(cheerTimer);
      if (next.background) api.scene.background = new Color(next.background);
      if (next.pointer === 'ignore') point?.({ pointerType: 'mouse', clientX: host.w / 2, clientY: host.h / 2 } as unknown as Event);
      // The last stage's zoom and tilt do not follow the character to the next one.
      lastTurn = turnHome;
      api.camera.position.copy(cameraHome);
      api.controls.update();
      refit();
    },
    snapshot() {
      const still = document.createElement('canvas');
      still.width = stage.width;
      still.height = stage.height;
      // A WebGL frame only lasts until the browser has painted it: draw one now, and copy it in the same breath.
      refit();
      still.getContext('2d')?.drawImage(stage, 0, 0);
      return still;
    },
    pause() {
      paused = true;
      renderer?.setAnimationLoop(null);
    },
    resume() {
      paused = false;
      if (renderer && frame) renderer.setAnimationLoop(frame);
    },
    destroy() {
      destroyed = true;
      clearTimeout(cheerTimer);
      moodObserver.disconnect();
      resize.disconnect();
      api.controls.dispose();
      if (renderer) {
        renderer.setAnimationLoop(null);
        renderer.dispose();
        renderer.forceContextLoss();
      }
      listeners.forEach(([target, type, fn, o]) => target.removeEventListener(type, fn, o));
      canvas?.remove();
    },
  };
}
