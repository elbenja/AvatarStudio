import { expect, it } from 'vitest';
import { duration, insertPreview, onionPoses, sample, type Frame } from './storyboard';
import type { Pose } from '../avatar/puppet/model';

function frame(x: number): Frame {
  const pose: Pose = {
    position: [x, 0, 0], eye: [0, 0, x ? -10 : 10], target: [0, 0, 0],
    rotations: { body: [0, 0, 0, 1] } as Pose['rotations'],
    lengths: [1, 1, 1, 1], scale: 1, pins: {}, stretch: false, emotion: 'Neutral',
  };
  return { pose, image: '', hold: 1, seconds: 2, ease: 'Smooth' };
}

it('holds, moves the character and orbits without passing through it', () => {
  const frames = [frame(0), frame(2)];
  expect(duration(frames)).toBe(4);
  expect(sample(frames, 0.95).position[0]).toBe(0);
  const middle = sample(frames, 2);
  expect(middle.position[0]).toBeCloseTo(1);
  expect(Math.hypot(...middle.eye)).toBeCloseTo(10);
  expect(sample(frames, 4).position[0]).toBe(2);
  expect(frames[0].pose.position[0]).toBe(0);
});

it('cuts immediately after the hold', () => {
  const frames = [frame(0), frame(2)];
  frames[0].ease = 'Cut';
  expect(duration(frames)).toBe(2);
  expect(sample(frames, 1).position[0]).toBe(2);
});

it('round-trips an editable project with a single embedded copy of the sketch', async () => {
  const { saveProject, loadProject } = await import('./puppetProject');
  const reference = { image: 'data:image/png;base64,c2tldGNo', opacity: 45 };
  const frames = [0, 1].map(x => ({ ...frame(x), image: 'data:image/webp;base64,ZA==', reference }));
  const board = { draft: frames[0].pose, index: 0, reference, frames };
  const text = saveProject(board);
  expect(text.match(/c2tldGNo/g)).toHaveLength(1);
  expect(loadProject(text, board.draft)).toEqual(board);
  expect(() => loadProject(text.replace('astronaut', 'other'), board.draft)).toThrow();
  expect(() => loadProject(text.replace('data:image/png;base64,', 'https://'), board.draft)).toThrow();
});

it('keeps common pins during the move without carrying released pins to the next pose', () => {
  const frames = [frame(0), frame(2)];
  frames[0].pose.pins = { leftFoot: [1, 0, 1], rightFoot: [0, 0, 0] };
  frames[1].pose.pins = { leftFoot: [2, 0, 1] };
  expect(sample(frames, 2).pins).toEqual({ leftFoot: [1.5, 0, 1] });
});

it('inserts the scrubbed shot between 06 and 07 independently of the selected frame', () => {
  const frames = Array.from({ length: 7 }, (_, i) => frame(i));
  frames[5].reference = { image: 'sketch', opacity: 40 };
  const original = structuredClone(frames);
  const time = 16.5;
  const pose = sample(frames, time);
  const next = insertPreview(frames, time, pose, 'thumb');
  expect(next.index).toBe(6);
  expect(next.frames[5].seconds).toBe(0.5);
  expect(next.frames[6]).toMatchObject({ pose, image: 'thumb', hold: 0, seconds: 1.5, reference: frames[5].reference });
  expect(next.frames[7]).toEqual(original[6]);
  expect(next.draft).toEqual(pose);
  expect(duration(next.frames)).toBe(duration(frames));
  expect(frames).toEqual(original);
});

it('splits holds, keeping cuts and the final shot duration intact', () => {
  const frames = [frame(1), frame(2)];
  frames[0].ease = 'Cut';
  for (const time of [0, 0.3, 1, 1.5, 2]) {
    const next = insertPreview(frames, time, sample(frames, time), 'thumb');
    expect(next.index).toBe(time < 1 ? 1 : 2);
    expect(duration(next.frames)).toBeCloseTo(2);
    expect(sample(next.frames, 0.99).position[0]).toBe(1);
    expect(sample(next.frames, 1).position[0]).toBe(2);
  }
});

it('uses both immediate neighbours for onion skinning and never wraps at either end', () => {
  const frames = [frame(1), frame(2), frame(3)];
  const board = { frames, index: 1, draft: frames[1].pose };
  const on = { enabled: true, previous: 30, next: 20 };
  expect(onionPoses(board, on)).toEqual({ previous: frames[0].pose, next: frames[2].pose });
  expect(onionPoses({ ...board, index: 0 }, on)).toEqual({ next: frames[1].pose });
  expect(onionPoses({ ...board, index: 2 }, on)).toEqual({ previous: frames[1].pose });
  expect(onionPoses(board, { ...on, previous: 0 })).toEqual({ next: frames[2].pose });
  expect(onionPoses(board, { ...on, next: 0 })).toEqual({ previous: frames[0].pose });
  expect(onionPoses(board, { ...on, enabled: false })).toEqual({});
  expect(onionPoses({ ...board, frames: [frame(0)], index: 0 }, on)).toEqual({});
});
