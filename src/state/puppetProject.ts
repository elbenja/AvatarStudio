import type { Pose } from '../avatar/puppet/model';
import { EMOTIONS } from '../avatar/characters';
import { kinds } from './props';
import type { Board, Reference } from './storyboard';

export interface Sequence extends Board { name: string }
export interface Project {
  name: string;
  sequences: Sequence[];
  active: number;
}

export function createProject(board: Board): Project {
  return { name: 'Untitled project', sequences: [{ ...board, name: 'Sequence 1' }], active: 0 };
}

export function updateBoard(project: Project, board: Board): Project {
  const sequences = project.sequences.slice();
  sequences[project.active] = { ...board, name: sequences[project.active].name };
  return { ...project, sequences };
}

// Sketches and prop images share a single asset table across all captures.
export function saveProject(project: Project) {
  const assets: string[] = [];
  function asset(url: string) {
    if (!assets.includes(url)) assets.push(url);
    return assets.indexOf(url);
  }
  const encode = (ref?: Reference) => ref && { asset: asset(ref.image), opacity: ref.opacity };
  const pose = (p: Pose) => ({ ...p, props: p.props?.map(prop => 'image' in prop && prop.image
    ? { ...prop, image: undefined, asset: asset(prop.image) } : prop) });
  const sequences = project.sequences.map(s => ({
    ...s, draft: pose(s.draft), reference: encode(s.reference),
    frames: s.frames.map(f => ({ ...f, pose: pose(f.pose), reference: encode(f.reference) })),
  }));
  return JSON.stringify({ version: 2, character: 'astronaut', assets, ...project, sequences });
}

function check(valid: boolean) {
  if (!valid) throw new Error('Invalid Astro project');
}
function tuple(values: number[], length: number) {
  return Array.isArray(values) && values.length === length && values.every(Number.isFinite);
}
const color = (value: string) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

function decodePose(pose: Pose, home: Pose, assets: string[]) {
  if (pose.props !== undefined) {
    check(Array.isArray(pose.props));
    const ids = new Set<string>();
    for (const p of pose.props) {
      check(typeof p.id === 'string' && !!p.id && !ids.has(p.id) && kinds.includes(p.kind));
      ids.add(p.id);
      check(tuple(p.position, 3) && tuple(p.rotation, 4) && Math.abs(Math.hypot(...p.rotation) - 1) < 0.001);
      check(Number.isFinite(p.scale) && p.scale >= 0.01 && p.scale <= 20);
      if (p.kind !== 'Image') check(color(p.color));
      if (p.kind === 'Screen' || p.kind === 'Modal' || p.kind === 'Text') check(typeof p.text === 'string');
      else check(!('text' in p));
      check(!('image' in p));
      if (p.kind === 'Image' || 'asset' in p) {
        check(p.kind === 'Image' || p.kind === 'Screen' || p.kind === 'Modal');
        const stored = p as { asset?: number; image?: string };
        const index = stored.asset!;
        check(Number.isInteger(index) && image(assets[index]));
        stored.image = assets[index];
        delete stored.asset;
      }
    }
  }
  check(tuple(pose.position, 3) && tuple(pose.eye, 3) && tuple(pose.target, 3));
  check(Number.isFinite(pose.scale) && pose.scale >= 0.1 && pose.scale <= 5);
  check(tuple(pose.lengths, 4) && pose.lengths.every(n => n >= 0.99999 && n <= 3.00001));
  check(typeof pose.stretch === 'boolean' && ['Neutral', ...EMOTIONS].includes(pose.emotion));
  check(Object.values(pose.pins).every(v => tuple(v, 3)));
  check(Object.keys(pose.rotations).length === Object.keys(home.rotations).length);
  for (const key of Object.keys(home.rotations) as (keyof Pose['rotations'])[]) {
    const q = pose.rotations[key];
    check(tuple(q, 4) && Math.abs(Math.hypot(...q) - 1) < 0.001);
  }
}
const image = (url: string) => typeof url === 'string' && /^data:image\/(png|webp|jpeg);base64,/.test(url);

function decodeBoard(data: Board, home: Pose, assets: string[]): Board {
  const decode = (ref?: Reference) => {
    if (!ref) return;
    const asset = 'asset' in ref ? ref.asset : null;
    if (typeof asset !== 'number' || !Number.isInteger(asset)) throw new Error('Invalid sketch');
    const url = assets[asset];
    check(image(url) && Number.isFinite(ref.opacity) && ref.opacity >= 0 && ref.opacity <= 100);
    return { image: url, opacity: ref.opacity };
  };
  if (data.player !== undefined) {
    const { mode, idle, anchor } = data.player;
    check(['scroll', 'tap', 'auto'].includes(mode) && typeof idle === 'boolean' && typeof anchor === 'string');
    check(['', 'leftHand', 'rightHand'].includes(anchor) || anchor.startsWith('prop:'));
  }
  if (data.canvas !== undefined) {
    const { width, height, color: bg } = data.canvas;
    check(color(bg));
    if (width !== undefined || height !== undefined) {
      check([width, height].every(n => n !== undefined && Number.isInteger(n) && n >= 1 && n <= 8192));
      check(width! / height! >= 0.1 && width! / height! <= 10);
    }
  }
  decodePose(data.draft, home, assets);
  check(Array.isArray(data.frames) && Number.isInteger(data.index));
  check(data.frames.length ? data.index >= 0 && data.index < data.frames.length : data.index === -1);
  for (const f of data.frames) {
    decodePose(f.pose, home, assets);
    check(f.note === undefined || (typeof f.note === 'string' && f.note.length <= 240));
    check(image(f.image) && ['Linear', 'Smooth', 'Cut'].includes(f.ease));
    check([f.hold, f.seconds].every(n => Number.isFinite(n) && n >= 0 && n <= 120));
    f.reference = decode(f.reference);
  }
  return { player: data.player, canvas: data.canvas, draft: data.draft, frames: data.frames, index: data.index, reference: decode(data.reference) };
}

export function loadProject(text: string, home: Pose): Project {
  const data = JSON.parse(text);
  check(data.character === 'astronaut' && Array.isArray(data.assets));
  if (data.version === 1) return createProject(decodeBoard(data, home, data.assets));
  const named = (name: string) => typeof name === 'string' && !!name.trim() && name.length <= 64;
  check(data.version === 2 && named(data.name) && Array.isArray(data.sequences));
  check(Number.isInteger(data.active) && data.active >= 0 && data.active < data.sequences.length);
  const sequences = data.sequences.map((s: Sequence) => {
    check(named(s.name));
    return { ...decodeBoard(s, home, data.assets), name: s.name };
  });
  return { name: data.name, active: data.active, sequences };
}
