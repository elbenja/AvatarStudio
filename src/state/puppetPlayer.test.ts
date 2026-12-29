import { expect, it } from 'vitest';
import { createProject, loadProject, saveProject } from './puppetProject';
import { clipFor, playerData, scrollPose } from './puppetPlayer';
import { joints, type Pose } from '../avatar/puppet/model';
import { transitionPose, type Board, type Frame } from './storyboard';

function frame(x: number): Frame {
  const pose: Pose = {
    position: [x, 0, 0], eye: [0, 1, 10], target: [0, 1, 0], scale: 1,
    rotations: Object.fromEntries(joints.map(k => [k, [0, 0, 0, 1]])) as Pose['rotations'], pins: {}, stretch: false,
    lengths: [1, 1, 1, 1], emotion: 'Neutral',
    props: [{ id: 'work', kind: 'Image', image: 'data:image/png;base64,YWJj',
      position: [0, 1, 0], rotation: [0, 0, 0, 1], scale: 1 }],
  };
  return { image: 'data:image/webp;base64,dGh1bWI=', note: 'private note', pose, ease: 'Linear', seconds: 1,
    hold: 0.5, reference: { image: 'data:image/png;base64,c2tldGNo', opacity: 60 } };
}
const frames = [frame(0), frame(2)];
const board: Board = { frames, draft: frame(99).pose, index: 0 };

it('embeds only playback data and shares prop images', () => {
  const data = playerData(clipFor(board, 1.5));
  expect(data.match(/YWJj/g)).toHaveLength(1);
  for (const hidden of ['c2tldGNo', 'dGh1bWI=', 'private note', 'draft', '[99,']) expect(data).not.toContain(hidden);
});

it('persists sequence playback settings and rejects invalid modes', () => {
  const project = createProject({ ...board, player: { mode: 'tap', idle: true, anchor: 'prop:work' } });
  const raw = saveProject(project);
  expect(loadProject(raw)).toEqual(project);
  expect(() => loadProject(raw.replace('"tap"', '"unknown"'))).toThrow();
});

it('scrubs in either direction, snaps with reduced motion and handles zero-time sequences', () => {
  expect(scrollPose(frames, 1, false)).toBe(frames[1].pose);
  expect(scrollPose(frames, 0.5, false).position[0]).toBeCloseTo(1);
  expect(scrollPose(frames, 0.1, false)).toBe(frames[0].pose);
  expect(scrollPose(frames, 0.6, true)).toBe(frames[1].pose);
  const cuts = frames.map(f => ({ ...f, seconds: 0, hold: 0 }));
  expect(scrollPose(cuts, 0, false)).toBe(cuts[0].pose);
  expect(scrollPose(cuts, 1, false)).toBe(cuts[1].pose);
});

it('uses outgoing easing for taps, cuts and the return to the first capture', () => {
  expect(transitionPose(frames[1], frames[0], 0.25).position[0]).toBeCloseTo(1.5);
  expect(transitionPose({ ...frames[0], ease: 'Cut' }, frames[1], 0)).toBe(frames[1].pose);
  expect(transitionPose({ ...frames[0], ease: 'Smooth' }, frames[1], 0.25).position[0]).toBeCloseTo(0.3125);
});
