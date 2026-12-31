import { expect, it } from 'vitest';
import { projectReducer } from './usePuppetProject';
import { duration, insertPreview, onionPoses, sample, type Frame } from './storyboard';
import { createProject, loadProject, saveProject, switchCharacter, updateBoard } from './puppetProject';
import type { SceneProp } from './props';
import { joints, type Pose } from '../avatar/puppet/model';

function frame(x: number): Frame {
  const pose: Pose = {
    position: [x, 0, 0], eye: [0, 0, x ? -10 : 10], target: [0, 0, 0],
    rotations: Object.fromEntries(joints.map(k => [k, [0, 0, 0, 1]])) as Pose['rotations'],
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

it('preserves Bolt’s hover through project saves and fades the jets during takeoff and landing', () => {
  const frames = [0, 1, 2].map(x => ({ ...frame(x), image: 'data:image/webp;base64,ZA==' }));
  frames[1].pose.lift = 0.56;
  const project = createProject({ draft: frames[1].pose, index: 1, frames }, 'bolt');
  const [sequence] = loadProject(saveProject(project)).sequences;
  expect(sequence.character).toBe('bolt');
  expect(sequence.draft.lift).toBe(0.56);
  expect(sample(sequence.frames, 2).lift).toBeCloseTo(0.28);
  expect(sample(sequence.frames, 5).lift).toBeCloseTo(0.28);
  expect(sample(sequence.frames, 6).lift).toBeUndefined();
});

it('cuts immediately after the hold', () => {
  const frames = [frame(0), frame(2)];
  frames[0].ease = 'Cut';
  expect(duration(frames)).toBe(2);
  expect(sample(frames, 1).position[0]).toBe(2);
});

it('round-trips an editable project with a single embedded copy of the sketch', () => {
  const reference = { image: 'data:image/png;base64,c2tldGNo', opacity: 45 };
  const frames = [0, 1].map(x => ({ ...frame(x), image: 'data:image/webp;base64,ZA==', reference }));
  const board = { draft: frames[0].pose, index: 0, reference, frames };
  const project = createProject(board);
  const text = saveProject(project);
  expect(text.match(/c2tldGNo/g)).toHaveLength(1);
  expect(loadProject(text)).toEqual(project);
  expect(() => loadProject(text.replace('astronaut', 'other'))).toThrow();
  expect(() => loadProject(text.replace('data:image/png;base64,', 'https://'))).toThrow();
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

it('animates props by ID, preserving independent transforms and the scrubbed composition', () => {
  const frames = [frame(0), frame(1)];
  const screen: SceneProp = { id: 's', kind: 'Screen', text: 'Work', color: '#3355aa', position: [0, 1, 0],
    rotation: [0, 0, 0, 1], scale: 1 };
  frames[0].pose.props = [structuredClone(screen)];
  frames[1].pose.props = [{ ...screen, id: 't', kind: 'Text' },
    { ...screen, position: [2, 1, -2], rotation: [0, 1, 0, 0], scale: 2 }];
  expect(sample(frames, 1.25).props?.map(p => p.id)).toEqual(['s']);
  const middle = sample(frames, 2);
  expect(middle.props?.map(p => p.id)).toEqual(['t', 's']);
  const prop = middle.props!.find(p => p.id === 's')!;
  expect(prop.position).toEqual([1, 1, -1]);
  expect(prop.scale).toBe(1.5);
  expect(prop.rotation[1]).toBeCloseTo(Math.SQRT1_2);
  expect(insertPreview(frames, 2, middle, 'thumb').frames[1].pose.props).toEqual(middle.props);
  expect(frames[0].pose.props).toEqual([screen]);
});

it('shares image assets across props and references and validates composition data', () => {
  const f = frame(0);
  f.image = 'data:image/png;base64,YQ==';
  const image = 'data:image/webp;base64,YmM=';
  f.pose.props = [{ id: 'a', kind: 'Image', image, position: [1, 2, 3], rotation: [0, 0, 0, 1], scale: 1 }];
  const board = { draft: f.pose, frames: [f], index: 0, reference: { image, opacity: 50 },
    canvas: { width: 1200, height: 800, color: '#ddeeff' } };
  const project = createProject(board);
  const text = saveProject(project);
  expect(text.match(/YmM=/g)).toHaveLength(1);
  expect(loadProject(text)).toEqual(project);
  for (const invalid of [text.replace('1200', '0'), text.replace('Image', 'Other'), text.replace('"asset":0', '"asset":99')]) {
    expect(() => loadProject(invalid)).toThrow();
  }
});

it('opens v1 as one sequence and keeps independent named drafts and notes with shared assets', () => {
  const f = { ...frame(0), image: 'data:image/webp;base64,ZA==' };
  const raw = JSON.stringify({ version: 1, character: 'astronaut', assets: [], draft: f.pose, frames: [f], index: 0 });
  const original = loadProject(raw);
  expect(original.sequences[0].frames).toEqual([f]);
  const first = { ...original.sequences[0], name: 'Intro', reference: { image: 'data:image/png;base64,REF', opacity: 50 } };
  const project = { name: 'My portfolio', active: 1, sequences: [first, { ...first, name: 'Work' }] };
  const next = updateBoard(project, { ...first, draft: frame(3).pose, frames: [{ ...f, note: 'Point to the screen' }] });
  expect(next.sequences[0]).toBe(first);
  expect(next.sequences[1].name).toBe('Work');
  expect(first.frames[0].note).toBeUndefined();
  const text = saveProject(next);
  expect(text.match(/REF/g)).toHaveLength(1);
  expect(loadProject(text)).toEqual(next);
  for (const invalid of [text.replace('"active":1', '"active":2'), text.replace('"Point to the screen"', 'false'),
    text.replace('"name":"Intro"', '"name":null')]) expect(() => loadProject(invalid)).toThrow();
});

it('keeps a directing note on the source capture when inserting at the playhead', () => {
  const frames = [{ ...frame(0), note: 'Raise the hand' }, frame(1)];
  const result = insertPreview(frames, 2, sample(frames, 2), 'image');
  expect(result.frames[0].note).toBe('Raise the hand');
  expect(result.frames[1].note).toBeUndefined();
});

it('opens v2 Astro sequences and keeps captured rigs separate across character switches', () => {
  const f = { ...frame(0), image: 'data:image/webp;base64,ZA==' };
  const sequence = { name: 'Intro', draft: f.pose, frames: [f], index: 0 };
  const old = loadProject(JSON.stringify({ version: 2, character: 'astronaut', name: 'Portfolio',
    assets: [], active: 0, sequences: [sequence] }));
  expect(old.sequences[0].character).toBe('astronaut');
  const next = switchCharacter(old, 'dog', frame(2).pose);
  expect(next.active).toBe(1);
  expect(next.sequences[0]).toBe(old.sequences[0]);
  expect(next.sequences[1]).toMatchObject({ frames: [], character: 'dog', draft: { position: [2, 0, 0] } });
  const changed = switchCharacter(next, 'cat', frame(3).pose);
  expect(changed.sequences).toHaveLength(2);
  expect(changed.sequences[1].character).toBe('cat');
  const text = saveProject(changed);
  expect(loadProject(text)).toEqual(changed);
  expect(() => loadProject(text.replace('"cat"', '"unknown"'))).toThrow();
});

it('preserves captures across rig mounts, undo and redo, then discards redo on a new edit', () => {
  const f = frame(1);
  const project = createProject({ draft: f.pose, frames: [f], index: 0 });
  const original = { project, past: [], future: [] };
  const mount = { type: 'mount', character: 'dog', home: frame(2).pose } as const;
  const dog = projectReducer(original, mount);
  expect(dog.project?.sequences).toHaveLength(2);
  expect(projectReducer(dog, mount)).toBe(dog);
  const back = projectReducer(dog, { type: 'undo' });
  expect(back.project).toBe(project);
  expect(projectReducer(back, { type: 'redo' })).toEqual(dog);
  const edited = projectReducer(back, { type: 'pose', draft: frame(3).pose });
  expect(edited.future).toEqual([]);
  expect(edited.project?.sequences[0].frames[0]).toBe(f);
});

it('records image-only edits once and keeps undo history bounded', () => {
  const draft = frame(0).pose;
  const photo: SceneProp = { id: 'a', kind: 'Image', image: 'data:image/png;base64,YQ==',
    position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: 1 };
  draft.props = [photo];
  const project = createProject({ draft, frames: [], index: -1 });
  const state = { project, past: [], future: [] };
  expect(projectReducer(state, { type: 'pose', draft: structuredClone(draft) })).toBe(state);
  const changed = { ...draft, props: [{ ...photo, image: 'data:image/png;base64,Yg==' }] };
  let history = projectReducer(state, { type: 'pose', draft: changed });
  expect(history.past).toEqual([project]);
  for (let i = 1; i <= 100; i++) history = projectReducer(history, { type: 'pose', draft: frame(i).pose });
  expect(history.past).toHaveLength(80);
  expect(history.past[0].sequences[0].draft.position[0]).toBe(20);
});
