/// <reference path="../virtual.d.ts" />
import { Color, Group, MathUtils, Mesh, MeshMatcapMaterial, Quaternion, Vector3 } from 'three';
import { boot, ui } from 'virtual:avatar/puppet-astro';
import type { SceneProp } from '../../state/props';
import type { AvatarApi } from '../types';
import { createProps } from './props';
import { bootPivot, limb, solve, stretchLimb, type Bones, type Limb } from './rig';

interface Astro {
  rig: Group;
  hips: Group;
  chest: Group;
  head: Group;
  arms: Bones[];
  legs: Bones[];
  fit(): void;
  draw(emotion: string | null, sample: string | null, phase: number): void;
  dispose(): void;
}

export const names = {
  body: 'Whole character', head: 'Head', torso: 'Torso', hips: 'Hips',
  leftShoulder: 'Left shoulder', leftElbow: 'Left elbow', leftHand: 'Left hand',
  rightShoulder: 'Right shoulder', rightElbow: 'Right elbow', rightHand: 'Right hand',
  leftHip: 'Left hip', leftKnee: 'Left knee', leftFoot: 'Left foot',
  rightHip: 'Right hip', rightKnee: 'Right knee', rightFoot: 'Right foot',
};
export type Joint = keyof typeof names;
export const joints = Object.keys(names) as Joint[];
export const chains = [
  ['leftShoulder', 'leftElbow', 'leftHand'], ['rightShoulder', 'rightElbow', 'rightHand'],
  ['leftHip', 'leftKnee', 'leftFoot'], ['rightHip', 'rightKnee', 'rightFoot'],
] as const;
export const chainIndex = (key: Joint) => chains.findIndex(c => c.some(j => j === key));
export const movable = (key: Joint) => key === 'body' || chains.some(c => c[1] === key || c[2] === key);
export const world = (node: Group) => node.getWorldPosition(new Vector3());
export type XYZ = [number, number, number];
export type Rotation = [number, number, number, number];
export interface Pose {
  props?: SceneProp[];
  position: XYZ;
  scale: number;
  rotations: Record<Joint, Rotation>;
  lengths: number[];
  pins: Partial<Record<Joint, XYZ>>;
  stretch: boolean;
  emotion: string;
  eye: XYZ;
  target: XYZ;
}

export interface OnionLayer { pose: Pose; overlay: HTMLCanvasElement }

function guide(chain: Limb) {
  // A stable bend direction even when both bones are completely straight.
  return chain.upper.localToWorld(new Vector3(0, 0, chain.arm ? -1 : 1));
}

export function createModel(box: HTMLElement) {
  const detached = document.createElement('div');
  detached.innerHTML = ui;
  const host = {
    get w() { return Math.max(2, box.clientWidth); },
    get h() { return Math.max(2, box.clientHeight); },
    bg: '#eef0f3', t: 0, speed: 0, bounce: 1,
    model: null as Astro | null, api: null as AvatarApi | null,
    attach(canvas: HTMLCanvasElement) { box.prepend(canvas); },
    byId(id: string) { return detached.querySelector('#' + id); },
    framing() { return { V: Math.max(4.65, 3.25 * host.h / host.w), panel: 0 }; },
    lean: () => 0, on() {}, onDoc() {},
  };
  boot(host);
  if (!host.api || !host.model) throw new Error('Missing Astro rig');
  const api = host.api, model = host.model;
  const { camera, controls, renderer, scene } = api;
  const { rig, hips, chest, head, arms, legs } = model;
  const props = createProps(scene);
  const limbs = [...arms.map(a => limb(a, true)), ...legs.map(l => limb(l, false))];
  const boots = limbs.slice(2).map(bootPivot);
  const nodes = { body: rig, hips, torso: chest, head } as Record<Joint, Group>;
  chains.forEach(([a, b, c], i) => {
    const link = limbs[i];
    nodes[a] = link.upper;
    nodes[b] = link.lower;
    nodes[c] = link.end;
  });
  controls.enablePan = true;
  controls.enableDamping = false;
  controls.minPolarAngle = 0.02;
  controls.maxPolarAngle = Math.PI - 0.02;
  controls.minDistance = 2.5;
  controls.maxDistance = 36;
  camera.near = 0.05;
  camera.far = 120;
  camera.updateProjectionMatrix();
  camera.position.set(1.8, 2.35, 10.3);
  controls.target.set(0, 1.64, 0);
  controls.update();
  let pins: Pose['pins'] = {};
  let stretch = false, emotion = 'Neutral';

  function snapshot(): Pose {
    const rotations = {} as Pose['rotations'];
    for (const k of joints) rotations[k] = nodes[k].quaternion.toArray();
    return {
      props: props.snapshot(),
      position: rig.position.toArray(), scale: rig.scale.x, rotations,
      lengths: limbs.map(l => -l.lower.position.y / l.a),
      pins: { ...pins }, stretch, emotion,
      eye: camera.position.toArray(), target: controls.target.toArray(),
    };
  }
  const home = snapshot();
  const onionMaterial = new MeshMatcapMaterial();

  function restore(p: Pose) {
    rig.position.fromArray(p.position);
    rig.scale.setScalar(p.scale);
    for (const k of joints) nodes[k].quaternion.fromArray(p.rotations[k]);
    limbs.forEach((l, i) => stretchLimb(l, p.lengths[i]));
    pins = { ...p.pins };
    stretch = p.stretch;
    emotion = p.emotion;
    camera.position.fromArray(p.eye);
    controls.target.fromArray(p.target);
    controls.update();
  }

  function hold() {
    chains.forEach(([, , end], i) => {
      const pin = pins[end];
      if (pin) solve(limbs[i], new Vector3(...pin), guide(limbs[i]), stretch);
    });
  }

  function move(key: Joint, point: Vector3) {
    if (key === 'body') {
      rig.position.copy(point);
      hold();
      return;
    }
    const i = chainIndex(key);
    const l = limbs[i], end = chains[i][2];
    if (key === end) {
      solve(l, point, guide(l), stretch);
      if (pins[end]) pins[end] = world(l.end).toArray();
    } else if (pins[end]) {
      solve(l, new Vector3(...pins[end]), point, stretch);
    } else {
      const delta = l.upper.parent!.worldToLocal(point.clone()).sub(l.upper.position);
      if (delta.lengthSq() < 1e-8) return;
      const old = new Vector3(0, -1, 0).applyQuaternion(l.upper.quaternion);
      l.upper.quaternion.premultiply(new Quaternion().setFromUnitVectors(old, delta.normalize()));
    }
  }

  function preset(name: string, phase: number) {
    const before = snapshot();
    restore(home);
    if (name !== 'Natural') {
      const motion = name === 'Float' || name === 'Dance';
      emotion = motion ? 'Neutral' : name;
      model.draw(motion ? null : name.toLowerCase(), motion ? name.toLowerCase() : 'stand', phase);
      chest.scale.setScalar(1);
    }
    rig.position.fromArray(before.position);
    rig.scale.setScalar(before.scale);
    rig.quaternion.fromArray(before.rotations.body);
    camera.position.fromArray(before.eye);
    controls.target.fromArray(before.target);
    controls.update();
  }

  function draw() {
    boots.forEach(update => update());
    model.draw(emotion === 'Neutral' ? null : emotion.toLowerCase(), null, 0);
  }

  // Render both saved compositions in one pass through the editor state.
  // White leaves the current shot untouched under multiply blending.
  function drawOnions(layers: OnionLayer[]) {
    const current = snapshot();
    const hidden = scene.children.filter(child => child !== rig && child.visible);
    try {
      hidden.forEach(child => { child.visible = false; });
      scene.overrideMaterial = onionMaterial;
      for (const { pose, overlay } of layers) {
        restore(pose);
        onionMaterial.color.setStyle(getComputedStyle(overlay).color);
        scene.background = new Color(0xffffff);
        draw();
        overlay.width = renderer.domElement.width;
        overlay.height = renderer.domElement.height;
        overlay.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
      }
    } finally {
      hidden.forEach(child => { child.visible = true; });
      scene.overrideMaterial = null;
      scene.background = new Color(host.bg);
      restore(current);
      draw();
    }
  }

  return {
    api, home, nodes, snapshot, props, move, hold, preset, draw, drawOnions,
    restore(pose: Pose) {
      restore(pose);
      props.restore(pose.props);
    },
    background(color: string) {
      host.bg = color;
      scene.background = new Color(color);
    },
    fit: model.fit,
    setEmotion(name: string) { emotion = name; },
    setScale(value: number) { rig.scale.setScalar(MathUtils.clamp(value, 0.1, 5)); hold(); },
    setStretch(value: boolean) {
      stretch = value;
      if (!value) {
        limbs.forEach(l => stretchLimb(l, 1));
        hold();
      }
    },
    pin(key: Joint) {
      if (pins[key]) delete pins[key];
      else pins[key] = world(nodes[key]).toArray();
    },
    reset(key: Joint, whole: boolean) {
      const i = chainIndex(key);
      if (i >= 0) delete pins[chains[i][2]];
      for (const k of whole && i >= 0 ? chains[i] : [key]) nodes[k].quaternion.fromArray(home.rotations[k]);
      if (whole && i >= 0) stretchLimb(limbs[i], 1);
      if (key === 'body') { rig.position.set(0, 0, 0); rig.scale.setScalar(1); }
      hold();
    },
    mirror(key: Joint) {
      const i = chainIndex(key), opposite = i ^ 1;
      const to = chains[opposite];
      delete pins[to[2]];
      chains[i].forEach((from, part) => {
        const { x, y, z, w } = nodes[from].quaternion;
        nodes[to[part]].quaternion.set(x, -y, -z, w);
      });
      stretchLimb(limbs[opposite], -limbs[i].lower.position.y / limbs[i].a);
    },
    dispose() {
      props.restore();
      controls.dispose();
      model.dispose();
      onionMaterial.dispose();
      scene.traverse(obj => {
        if (obj instanceof Mesh) {
          obj.geometry.dispose();
          for (const mat of [obj.material].flat()) mat.dispose();
        }
      });
      scene.environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
