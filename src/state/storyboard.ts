import { MathUtils, Quaternion, Spherical, Vector3 } from 'three';
import type { Joint, Pose, XYZ } from '../avatar/puppet/model';

export interface Reference { image: string; opacity: number }
export interface PlaybackFrame {
  pose: Pose;
  hold: number;
  seconds: number;
  ease: 'Linear' | 'Smooth' | 'Cut';
}
export interface Frame extends PlaybackFrame {
  note?: string;
  reference?: Reference;
  image: string;
}
export interface PlayerSettings {
  mode: 'scroll' | 'tap' | 'auto';
  idle: boolean;
  anchor: string;
}
export interface CanvasSettings { width?: number; height?: number; color: string }
export interface Board {
  player?: PlayerSettings;
  canvas?: CanvasSettings;
  reference?: Reference;
  draft: Pose;
  frames: Frame[];
  index: number;
}

// Editing aids only. Neither the opacity settings nor the overlays belong in a project.
export interface OnionSettings { enabled: boolean; previous: number; next: number }

export function onionPoses({ frames, index }: Board, settings: OnionSettings) {
  return {
    previous: settings.enabled && settings.previous > 0 ? frames[index - 1]?.pose : undefined,
    next: settings.enabled && settings.next > 0 ? frames[index + 1]?.pose : undefined,
  };
}

const gap = (f: PlaybackFrame) => f.ease === 'Cut' ? 0 : f.seconds;
export function duration(frames: PlaybackFrame[]) {
  return frames.reduce((time, f, i) => time + f.hold + (i + 1 < frames.length ? gap(f) : 0), 0);
}

function between(a: Pose, b: Pose, t: number): Pose {
  const mix = (x: number, y: number) => MathUtils.lerp(x, y, t);
  const vector = (x: XYZ, y: XYZ) => new Vector3(...x).lerp(new Vector3(...y), t);
  const rotations = {} as Pose['rotations'];
  for (const k of Object.keys(a.rotations) as Joint[]) {
    rotations[k] = new Quaternion(...a.rotations[k]).slerp(new Quaternion(...b.rotations[k]), t).toArray();
  }
  const orbit = (p: Pose) => new Spherical().setFromVector3(new Vector3(...p.eye).sub(new Vector3(...p.target)));
  const start = orbit(a), end = orbit(b);
  const turn = MathUtils.euclideanModulo(end.theta - start.theta + Math.PI, 2 * Math.PI) - Math.PI;
  const target = vector(a.target, b.target);
  const eye = new Vector3().setFromSphericalCoords(mix(start.radius, end.radius), mix(start.phi, end.phi),
    start.theta + turn * t).add(target);
  // Only enforce a pin through the move when both endpoints define it.
  const pins: Pose['pins'] = {};
  for (const key of Object.keys(a.pins) as Joint[]) {
    const from = a.pins[key], to = b.pins[key];
    if (from && to) pins[key] = vector(from, to).toArray();
  }
  // Match by identity. New, removed or replaced content switches like expressions.
  const closest = t < 0.5 ? a : b;
  const other = new Map((closest === a ? b : a).props?.map(p => [p.id, p]));
  const props = closest.props?.map(prop => {
    const match = other.get(prop.id);
    if (!match) return prop;
    const from = closest === a ? prop : match;
    const to = closest === a ? match : prop;
    return {
      ...prop, position: vector(from.position, to.position).toArray(), scale: mix(from.scale, to.scale),
      rotation: new Quaternion(...from.rotation).slerp(new Quaternion(...to.rotation), t).toArray(),
    };
  });
  return {
    ...closest, props, pins, rotations, eye: eye.toArray(), target: target.toArray(),
    ...(a.lift || b.lift ? { lift: mix(a.lift ?? 0, b.lift ?? 0) } : {}),
    position: vector(a.position, b.position).toArray(), scale: mix(a.scale, b.scale),
    lengths: a.lengths.map((length, i) => mix(length, b.lengths[i])),
  };
}

// Playback and insertion must agree about which side of a cut owns the playhead.
export function locate<T extends PlaybackFrame>(frames: T[], time: number) {
  for (const [index, frame] of frames.entries()) {
    const span = frame.hold + gap(frame);
    if (time < span || index === frames.length - 1) {
      return { index, frame, elapsed: Math.max(0, time) };
    }
    time -= span;
  }
  throw new Error('A storyboard needs a capture');
}

export function sample(frames: PlaybackFrame[], time: number): Pose {
  const { frame, index, elapsed } = locate(frames, time);
  if (elapsed < frame.hold || index === frames.length - 1) return frame.pose;
  return transitionPose(frame, frames[index + 1], elapsed - frame.hold);
}

export function transitionPose(from: PlaybackFrame, to: PlaybackFrame, elapsed: number) {
  if (elapsed >= gap(from)) return to.pose;
  const t = elapsed / from.seconds;
  return between(from.pose, to.pose, from.ease === 'Smooth' ? t * t * (3 - 2 * t) : t);
}

export function insertPreview(frames: Frame[], time: number, pose: Pose, image: string): Board {
  const { index, frame, elapsed } = locate(frames, time);
  const next = frames.slice();
  const captured = { ...frame, note: undefined, pose, image };
  if (elapsed < frame.hold || index === frames.length - 1) {
    const hold = Math.min(elapsed, frame.hold);
    next[index] = { ...frame, hold, seconds: 0, ease: 'Cut' };
    captured.hold = frame.hold - hold;
  } else {
    const seconds = elapsed - frame.hold;
    next[index] = { ...frame, seconds };
    captured.hold = 0;
    captured.seconds -= seconds;
  }
  next.splice(index + 1, 0, captured);
  return { frames: next, index: index + 1, draft: pose, reference: frame.reference };
}
