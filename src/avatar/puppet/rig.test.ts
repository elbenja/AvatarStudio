import { expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, Vector3 } from 'three';
import { chains, joints, selectableJoints } from './model';
import { dogRig, pigRig } from './softRig';
import { solve, stretchLimb } from './rig';

it('keeps the full skeleton but hides elbow and knee controls for Chanchito and Pipo', () => {
  for (const [, middle, end] of chains) {
    expect(joints).toContain(middle);
    for (const id of ['astronaut', 'bolt'] as const) {
      expect(selectableJoints(id)).toContain(middle);
      expect(selectableJoints(id)).toContain(end);
    }
    for (const id of ['pig', 'dog'] as const) {
      expect(selectableJoints(id)).not.toContain(middle);
      expect(selectableJoints(id)).toContain(end);
    }
  }
});

function limb() {
  const root = new Group(), upper = new Group(), lower = new Group(), end = new Group();
  root.add(upper);
  upper.add(lower);
  lower.add(end);
  lower.position.y = end.position.y = -1;
  return { root, upper, lower, end, a: 1, b: 1, arm: true };
}

it('bends toward the pole and puts the hand on the target', () => {
  const chain = limb();
  const target = new Vector3(1, -1, 0);
  solve(chain, target, new Vector3(0, 0, -1), false);
  expect(chain.end.getWorldPosition(new Vector3()).distanceTo(target)).toBeLessThan(1e-6);
  expect(chain.lower.getWorldPosition(new Vector3()).z).toBeLessThan(0);
});

it('clamps beyond reach, permits stretch and removes it without scaling the end', () => {
  const chain = limb();
  const target = new Vector3(0, -3, 0), pole = new Vector3(0, 0, 1);
  for (const stretch of [false, true]) {
    solve(chain, target, pole, stretch);
    expect(chain.end.getWorldPosition(new Vector3()).y).toBeCloseTo(stretch ? -3 : -2);
    expect(chain.end.getWorldScale(new Vector3()).y).toBeCloseTo(1);
  }
  stretchLimb(chain, 1);
  expect(chain.end.getWorldPosition(new Vector3()).y).toBeCloseTo(-2);
});

it('solves in the rotated and scaled parent space including singular targets', () => {
  const chain = limb();
  chain.root.rotation.set(0.4, 0.8, 0);
  chain.root.position.set(2, 1, 3);
  chain.root.scale.setScalar(1.7);
  for (const point of [new Vector3(1, 0, 0), new Vector3()]) {
    const target = chain.root.localToWorld(point);
    solve(chain, target, target, false);
    expect(chain.end.getWorldPosition(new Vector3()).distanceTo(target)).toBeLessThan(1e-5);
  }
});

it('keeps the Pipo paw skin on the correct joint through a trot and stretch', () => {
  const rig = new Group(), body = new Group();
  new Group().add(rig);
  rig.add(body);
  body.position.set(0, 25, -6);
  const paws = [-1, 1].flatMap(side => [true, false].map(front => ({
    x: side * (front ? 16 : 19), z: front ? 13 : -24, front, side, contact: new Mesh(),
  })));
  const dog = dogRig(rig, body, new Group(), new Group(), paws);
  const front = dog.arms[0], paw = paws[2];
  dog.step(paw, 7, 3);
  for (const ratio of [1, 1.8, 1]) {
    stretchLimb(front, ratio);
    dog.update(false);
    const point = new Vector3(paw.x, 5, paw.z);
    dog.deform(point, 2);
    expect(rig.localToWorld(point).distanceTo(front.end.getWorldPosition(new Vector3()))).toBeLessThan(1e-6);
  }
  expect(dog.legs[0].end.getWorldPosition(new Vector3()).y).toBeCloseTo(5 * rig.scale.y);
});

it('restores Chanchito’s continuous sleeve after bending an elbow and stretching', () => {
  const rig = new Group(), hips = new Group(), torso = new Group();
  rig.add(hips);
  torso.position.y = -0.25;
  hips.add(torso);
  const fur = () => new Group().add(new Mesh(new BoxGeometry(0.1, 0.5, 0.1).translate(0, -0.25, 0)));
  const sleeve = fur();
  const pivot = new Group().add(sleeve);
  torso.add(fur(), pivot);
  const position = (sleeve.children[0] as Mesh).geometry.getAttribute('position');
  const original = position.array.slice();
  const pig = pigRig(rig, hips, torso, [{ pivot }], []);
  const arm = pig.arms[0];
  arm.lower.rotation.x = -1;
  stretchLimb(arm, 1.5);
  pig.update();
  expect(position.array).not.toEqual(original);
  arm.lower.rotation.x = 0;
  stretchLimb(arm, 1);
  pig.update();
  expect(position.array).toEqual(original);
});
