import { expect, it } from 'vitest';
import { duration, sample, type Frame } from './storyboard';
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
