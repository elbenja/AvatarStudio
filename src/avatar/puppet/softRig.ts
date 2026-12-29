import { BufferGeometry, Group, MathUtils, Matrix4, Mesh, Vector3 } from 'three';
import { limb, solve, type Limb } from './rig';

function pivot(parent: Group, x: number, y: number, z: number) {
  const node = new Group();
  node.position.set(x, y, z);
  parent.add(node);
  return node;
}

function chain(upper: Group, a: number, b: number, arm: boolean) {
  const lower = pivot(upper, 0, -a, 0);
  return limb({ upper, lower, end: pivot(lower, 0, -b, 0) }, arm);
}

// These sculpts have continuous surfaces. Blend the transformed rest point
// across each hinge, keeping the paw or mitten at its original size.
function skinLimb({ upper, lower, end, a, b }: Limb) {
  const first = new Matrix4(), second = new Matrix4(), tip = new Matrix4();
  const temp = new Vector3(), scale = new Vector3(1, 1, 1);
  return {
    update() {
      upper.updateMatrix();
      lower.updateMatrix();
      end.updateMatrix();
      first.copy(upper.matrix);
      second.multiplyMatrices(first, lower.matrix);
      tip.multiplyMatrices(second, end.matrix);
      scale.y = -lower.position.y / a;
      first.scale(scale);
      second.scale(scale);
    },
    deform(p: Vector3) {
      const { x, y, z } = p;
      const bend = MathUtils.smoothstep(-y, a * 0.5, a + b * 0.45);
      const palm = MathUtils.smoothstep(-y, a + b * 0.5, a + b * 1.25);
      p.applyMatrix4(first);
      if (bend) p.lerp(temp.set(x, y + a, z).applyMatrix4(second), bend);
      if (palm) p.lerp(temp.set(x, y + a + b, z).applyMatrix4(tip), palm);
      return p;
    },
  };
}

function poseStep(link: Limb, lift: number, stride: number, pitch = 0) {
  const { upper, lower, end, arm, a, b } = link;
  const target = upper.position.clone().add(new Vector3(0, lift - a - b, stride));
  const pole = upper.position.clone().add(new Vector3(0, 0, arm ? -1 : 1));
  const parent = upper.parent!;
  solve(link, parent.localToWorld(target), parent.localToWorld(pole), false);
  end.quaternion.copy(upper.quaternion).multiply(lower.quaternion).invert();
  end.rotateX(pitch);
}

interface Paw {
  front: boolean;
  side: number;
  x: number;
  z: number;
  contact: Mesh;
}

// Pipo's skin is authored in hundredths of his height. Keep these units
// inside a normal-sized root so transforms, pins and props use world units.
export function dogRig(rig: Group, body: Group, neck: Group, head: Group, paws: Paw[]) {
  const root = new Group();
  rig.parent!.add(root);
  root.add(rig);
  rig.scale.setScalar(0.0318);
  const links = paws.map(({ x, z, front }) => chain(pivot(body, x, 1, z + 6), 11, 10, front));
  const skins = links.map(skinLimb);
  const pair = (front: boolean) => [1, -1].map(side => links[paws.findIndex(p => p.side === side && p.front === front)]);
  return {
    rig: root, hips: body, chest: neck, head, arms: pair(true), legs: pair(false),
    step(paw: Paw, lift: number, reach: number) {
      poseStep(links[paws.indexOf(paw)], lift, reach);
    },
    update(onion: boolean) {
      skins.forEach(s => s.update());
      paws.forEach(({ contact }, i) => {
        const at = links[i].end.getWorldPosition(contact.position);
        rig.worldToLocal(at);
        contact.visible = !onion && at.y < 8;
        at.y = 0.03;
      });
    },
    deform(p: Vector3, index: number) {
      const { x, z } = paws[index];
      p.set(p.x - x, p.y - 26, p.z - z);
      skins[index].deform(p).applyMatrix4(body.matrix);
    },
  };
}

// Chanchito's fur layers share one geometry. Update it once from rest.
function flex(group: Group, deform: (p: Vector3) => void) {
  const geometry: BufferGeometry = (group.children[0] as Mesh).geometry;
  const position = geometry.getAttribute('position'), rest = position.clone();
  const p = new Vector3();
  return () => {
    for (let i = 0; i < rest.count; i++) {
      deform(p.fromBufferAttribute(rest, i));
      position.setXYZ(i, p.x, p.y, p.z);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  };
}

export function pigRig(rig: Group, hips: Group, torso: Group, sleeves: { pivot: Group }[], feet: { hinge: Group }[]) {
  const chest = pivot(hips, 0, 0.45, 0);
  chest.attach(torso);
  const hood = torso.children[0] as Group;
  const face = torso.children.filter(c => !sleeves.some(a => a.pivot === c));
  const head = pivot(torso, 0, 1.065, 0);
  const bind = pivot(head, 0, -head.position.y, 0);
  bind.add(...face);
  const original = new Vector3(), inverse = new Matrix4();
  const bendNeck = flex(hood, p => {
    const weight = 1 - MathUtils.smoothstep(p.y, 0.8, 1.22);
    if (weight) p.lerp(original.copy(p).applyMatrix4(inverse), weight);
  });
  const arms = sleeves.map(({ pivot }) => chain(pivot, 0.22, 0.2, true));
  const bends = arms.map(arm => {
    const skin = skinLimb(arm);
    const update = flex(arm.upper.children[0] as Group, p => {
      skin.deform(p).applyMatrix4(inverse);
    });
    return () => {
      skin.update();
      inverse.copy(arm.upper.matrix).invert();
      update();
    };
  });
  const layers = sleeves[0].pivot.children[0].children as Mesh[];
  const cuff = layers[0].geometry.clone().scale(0.85, 0.48, 0.85);
  const legs = feet.map(({ hinge }) => {
    const link = chain(pivot(hips, hinge.position.x, 0.31, 0), 0.2, 0.18, false);
    // Reuse the plush material for the short legs hidden under the body.
    for (const segment of [link.upper, link.lower]) {
      for (let i = 0; i < layers.length; i += 3) segment.add(new Mesh(cuff, layers[i].material));
    }
    link.end.attach(hinge);
    return link;
  });
  return {
    rig, hips, chest, head, arms: arms.reverse(), legs: legs.reverse(),
    step(side: number, lift: number, stride: number, pitch: number) {
      poseStep(legs[side > 0 ? 0 : 1], lift, stride, pitch);
    },
    update() {
      head.updateMatrix();
      bind.updateMatrix();
      inverse.multiplyMatrices(head.matrix, bind.matrix).invert();
      bendNeck();
      bends.forEach(update => update());
    },
  };
}
