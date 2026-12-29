import { expect, it } from 'vitest';
import { Group, Vector3 } from 'three';
import { solve, stretchLimb } from './rig';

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
