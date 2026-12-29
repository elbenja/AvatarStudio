import { MathUtils, Quaternion, Spherical, Vector3 } from 'three';
import type { Joint, Pose, XYZ } from '../avatar/puppet/model';

export interface Reference { image: string; opacity: number }
export interface Frame {
  reference?: Reference;
  pose: Pose;
  image: string;
  hold: number;
  seconds: number;
  ease: 'Linear' | 'Smooth' | 'Cut';
}
export interface Board {
  reference?: Reference;
  draft: Pose;
  frames: Frame[];
  index: number;
}

const gap = (f: Frame) => f.ease === 'Cut' ? 0 : f.seconds;
export function duration(frames: Frame[]) {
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
  return {
    ...(t < 0.5 ? a : b), pins, rotations, eye: eye.toArray(), target: target.toArray(),
    position: vector(a.position, b.position).toArray(), scale: mix(a.scale, b.scale),
    lengths: a.lengths.map((length, i) => mix(length, b.lengths[i])),
  };
}

export function sample(frames: Frame[], time: number): Pose {
  for (const [i, frame] of frames.entries()) {
    time -= frame.hold;
    if (time < 0 || i === frames.length - 1) return frame.pose;
    const seconds = gap(frame);
    if (time < seconds) {
      const t = time / seconds;
      return between(frame.pose, frames[i + 1].pose, frame.ease === 'Smooth' ? t * t * (3 - 2 * t) : t);
    }
    time -= seconds;
  }
  throw new Error('A storyboard needs a capture');
}
