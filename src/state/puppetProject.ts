import type { Pose } from '../avatar/puppet/model';
import { EMOTIONS } from '../avatar/characters';
import type { Board, Reference } from './storyboard';

// Shared sketches are stored once, even if every capture uses the same one.
export function saveProject(board: Board) {
  const assets: string[] = [];
  const encode = (ref?: Reference) => {
    if (!ref) return;
    if (!assets.includes(ref.image)) assets.push(ref.image);
    return { asset: assets.indexOf(ref.image), opacity: ref.opacity };
  };
  const reference = encode(board.reference);
  const frames = board.frames.map(f => ({ ...f, reference: encode(f.reference) }));
  return JSON.stringify({ version: 1, character: 'astronaut', assets, ...board, frames, reference });
}

function check(valid: boolean) {
  if (!valid) throw new Error('Invalid Astro project');
}
function tuple(values: number[], length: number) {
  return Array.isArray(values) && values.length === length && values.every(Number.isFinite);
}
function checkPose(pose: Pose, home: Pose) {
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

export function loadProject(text: string, home: Pose): Board {
  const data = JSON.parse(text);
  check(data.version === 1 && data.character === 'astronaut' && Array.isArray(data.assets));
  const decode = (ref?: { asset: number; opacity: number }) => {
    if (!ref) return;
    const url = data.assets[ref.asset];
    check(image(url) && Number.isFinite(ref.opacity) && ref.opacity >= 0 && ref.opacity <= 100);
    return { image: url, opacity: ref.opacity };
  };
  checkPose(data.draft, home);
  check(Array.isArray(data.frames) && Number.isInteger(data.index));
  check(data.frames.length ? data.index >= 0 && data.index < data.frames.length : data.index === -1);
  for (const f of data.frames) {
    checkPose(f.pose, home);
    check(image(f.image) && ['Linear', 'Smooth', 'Cut'].includes(f.ease));
    check([f.hold, f.seconds].every(n => Number.isFinite(n) && n >= 0 && n <= 120));
    f.reference = decode(f.reference);
  }
  return { draft: data.draft, frames: data.frames, index: data.index, reference: decode(data.reference) };
}
