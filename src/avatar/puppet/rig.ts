import { Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three';

export interface Bones { upper: Group; lower: Group; end: Group }
export interface Limb extends Bones { a: number; b: number; arm: boolean }

export function limb(bones: Bones, arm: boolean): Limb {
  return { ...bones, arm, a: -bones.lower.position.y, b: -bones.end.position.y };
}

// Stretch only the sculpted segments. Scaling a joint itself would shear its children.
export function stretchLimb(chain: Limb, ratio: number) {
  chain.lower.position.y = -chain.a * ratio;
  chain.end.position.y = -chain.b * ratio;
  for (const joint of [chain.upper, chain.lower]) {
    for (const child of joint.children) if (child instanceof Mesh) child.scale.y = ratio;
  }
}

export function solve(chain: Limb, target: Vector3, pole: Vector3, stretch: boolean) {
  const { upper, lower, arm } = chain;
  const parent = upper.parent!;
  const axis = parent.worldToLocal(target.clone()).sub(upper.position);
  const distance = axis.length();
  if (distance < 1e-8) axis.set(0, -1, 0);
  else axis.normalize();
  const ratio = stretch ? Math.min(3, Math.max(1, distance / (chain.a + chain.b))) : 1;
  stretchLimb(chain, ratio);
  const a = chain.a * ratio, b = chain.b * ratio;
  const reach = Math.min(a + b, Math.max(Math.abs(a - b) + 1e-7, distance));
  const along = (a * a + reach * reach - b * b) / (2 * reach);
  const across = Math.sqrt(Math.max(0, a * a - along * along));

  // Project the bend guide onto the plane perpendicular to shoulder → wrist.
  const bend = parent.worldToLocal(pole.clone()).sub(upper.position).projectOnPlane(axis);
  if (bend.lengthSq() < 1e-8) {
    bend.set(0, 0, arm ? -1 : 1).projectOnPlane(axis);
    if (bend.lengthSq() < 1e-8) bend.set(1, 0, 0).projectOnPlane(axis);
  }
  bend.normalize();
  const y = axis.clone().multiplyScalar(along).addScaledVector(bend, across).normalize().negate();
  const x = axis.clone().cross(bend).multiplyScalar(arm ? 1 : -1);
  upper.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
  const angle = Math.acos(Math.min(1, Math.max(-1, (reach * reach - a * a - b * b) / (2 * a * b))));
  lower.rotation.set(arm ? -angle : angle, 0, 0);
}

// Astro's boot and shin are one continuous mesh. Blend the ankle rotation
// across the cuff, always from the original vertices so edits never accumulate.
export function bootPivot({ lower, end, b }: Limb) {
  const mesh = lower.children.find(c => c instanceof Mesh) as Mesh;
  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  const rest = position.clone(), normals = normal.clone();
  const last = new Quaternion();
  const p = new Vector3(), n = new Vector3(), q = new Quaternion();
  return () => {
    if (last.equals(end.quaternion)) return;
    last.copy(end.quaternion);
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(rest, i);
      p.y += b;
      const weight = Math.min(1, Math.max(0, (0.09 - p.y) / 0.17));
      if (weight === 0) continue;
      q.identity().slerp(last, weight);
      p.applyQuaternion(q);
      position.setXYZ(i, p.x, p.y - b, p.z);
      n.fromBufferAttribute(normals, i).applyQuaternion(q);
      normal.setXYZ(i, n.x, n.y, n.z);
    }
    position.needsUpdate = normal.needsUpdate = true;
    geometry.computeBoundingSphere();
  };
}
