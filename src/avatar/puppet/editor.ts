import { Group, MathUtils, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { createModel, movable, world, type Joint, type Pose, type PuppetSource } from './model';

export type Tool = 'Pose' | 'Move' | 'Rotate' | 'View';
export type Editor = ReturnType<typeof createEditor>;
export type Inspection = ReturnType<Editor['inspect']>;

export function createEditor(box: HTMLElement, puppet: PuppetSource, changed: () => void, commit: (pose: Pose) => void, pick: (id: string) => void) {
  const model = createModel(box, puppet);
  const { renderer, camera, scene, controls } = model.api;
  const canvas = renderer.domElement;
  const transform = new TransformControls(camera, canvas);
  const helper = transform.getHelper(), proxy = new Group();
  scene.add(helper, proxy);
  transform.setSize(0.72);
  let selected: Joint = 'body', tool: Tool = 'Pose', locked = false, preview = false;
  let propId: string | undefined;
  let pending = 0, restoring = false;
  const handles = Array.from(box.querySelectorAll<HTMLButtonElement>('[data-joint]'));
  const point = new Vector3();
  // Offset the end handles toward the palm and sole to separate them from
  // elbows and knees in narrow viewports. The IK target stays at the pivot.
  const { head, body, foot, hand } = model.offset;
  const offset: Partial<Record<Joint, number>> = {
    head, body, leftFoot: foot, rightFoot: foot, leftHand: hand, rightHand: hand,
  };
  function render() {
    pending = 0;
    model.draw();
    if (tool !== 'Pose' || preview) return;
    for (const el of handles) {
      const joint = el.dataset.joint as Joint;
      const node = model.nodes[joint];
      point.set(0, offset[joint] ?? 0, 0);
      node.localToWorld(point).project(camera);
      el.style.visibility = Math.abs(point.z) > 1 ? 'hidden' : '';
      el.style.left = (point.x + 1) * 50 + '%';
      el.style.top = (1 - point.y) * 50 + '%';
    }
  }
  const request = () => { if (!pending) pending = requestAnimationFrame(render); };
  function sync() {
    controls.enabled = !locked && !preview && !transform.dragging;
    const key = movable(selected) ? selected : 'body';
    const prop = propId && model.props.get(propId);
    if (preview || tool === 'Pose' || tool === 'View' || (propId !== undefined && !prop)) transform.detach();
    else if (prop) {
      transform.setMode(tool === 'Rotate' ? 'rotate' : 'translate');
      transform.setSpace(tool === 'Rotate' ? 'local' : 'world');
      transform.attach(prop);
    } else if (tool === 'Rotate') {
      transform.setMode('rotate');
      transform.setSpace('local');
      transform.attach(model.nodes[selected]);
    } else {
      proxy.position.copy(world(model.nodes[key]));
      transform.setMode('translate');
      transform.setSpace('world');
      transform.attach(proxy);
    }
    transform.enabled = helper.visible;
    request();
  }
  function finish() {
    sync();
    changed();
    commit(model.snapshot());
  }
  controls.addEventListener('change', request);
  controls.addEventListener('end', () => {
    if (!restoring && !transform.dragging && !preview) finish();
  });
  transform.addEventListener('change', request);
  transform.addEventListener('mouseDown', () => { controls.enabled = false; });
  transform.addEventListener('objectChange', () => {
    if (propId === undefined) {
      if (tool === 'Move') model.move(movable(selected) ? selected : 'body', proxy.position);
      else model.hold();
    }
    request();
    changed();
  });
  transform.addEventListener('dragging-changed', e => {
    if (!e.value) finish();
  });

  const ray = new Raycaster(), plane = new Plane();
  function hit(x: number, y: number) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2((x - rect.left) * 2 / rect.width - 1, 1 - (y - rect.top) * 2 / rect.height), camera);
    return ray.ray.intersectPlane(plane, new Vector3());
  }
  const events = new AbortController();
  let down: Vector2 | undefined;
  canvas.addEventListener('pointerdown', e => {
    down = propId !== undefined && !preview && !transform.dragging && e.button === 0
      ? new Vector2(e.clientX, e.clientY) : undefined;
  }, { signal: events.signal });
  canvas.addEventListener('pointerup', e => {
    if (!down || down.distanceTo(new Vector2(e.clientX, e.clientY)) > 4) return;
    hit(e.clientX, e.clientY);
    const first = ray.intersectObjects(model.props.objects(), false)[0];
    if (first) pick(first.object.name);
  }, { signal: events.signal });
  for (const button of handles) {
    const joint = button.dataset.joint as Joint;
    button.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary) return;
      button.setPointerCapture(e.pointerId);
      const node = model.nodes[joint], start = world(node);
      const rotation = node.rotation.clone();
      plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new Vector3()), start);
      const origin = hit(e.clientX, e.clientY)!;
      const drag = (event: PointerEvent) => {
        if (event.pointerId !== e.pointerId) return;
        if (movable(joint)) {
          const at = hit(event.clientX, event.clientY);
          if (at) model.move(joint, at.sub(origin).add(start));
        } else {
          node.rotation.set(rotation.x + (event.clientY - e.clientY) / 120,
            rotation.y + (event.clientX - e.clientX) / 120, rotation.z);
          model.hold();
        }
        request();
        changed();
      };
      button.addEventListener('pointermove', drag);
      button.addEventListener('lostpointercapture', () => {
        button.removeEventListener('pointermove', drag);
        finish();
      }, { once: true });
    }, { signal: events.signal });
  }
  const resize = new ResizeObserver(() => {
    cancelAnimationFrame(pending);
    model.fit();
    render();
  });
  resize.observe(box);
  sync();

  return {
    model, finish,
    inspect() {
      const node = model.nodes[selected];
      const { x, y, z } = node.rotation;
      return {
        position: world(node).toArray(),
        rotation: [x, y, z].map(MathUtils.radToDeg),
        pose: model.snapshot(),
      };
    },
    configure(joint: Joint, next: Tool, lock: boolean, playing: boolean, id?: string) {
      propId = id;
      selected = joint;
      tool = next;
      locked = lock;
      preview = playing;
      sync();
      changed();
    },
    restore(pose: Pose) {
      restoring = true;
      model.restore(pose);
      if (preview) model.hold();
      restoring = false;
      sync();
      // The inspector is hidden during playback. Refresh it once on exit.
      if (!preview) changed();
    },
    setAxis(kind: 'rotation' | 'position', axis: number, value: number) {
      const node = model.nodes[selected];
      if (kind === 'position') model.move(selected, world(node).setComponent(axis, value));
      else {
        node.rotation[(['x', 'y', 'z'] as const)[axis]] = MathUtils.degToRad(value);
        model.hold();
      }
      finish();
    },
    placement(index: number) {
      const distance = controls.target.distanceTo(camera.position);
      const height = 2 * distance * Math.tan(MathUtils.degToRad(camera.fov / 2));
      const width = height * camera.aspect;
      const scale = Math.min(height / 4.65, width / 6.8);
      const offset = new Vector3((index % 2 ? -1 : 1) * width * 0.24, 0, (index % 5) * 0.1)
        .applyQuaternion(camera.quaternion);
      return {
        position: controls.target.clone().add(offset).toArray(),
        rotation: camera.quaternion.toArray(), scale: MathUtils.clamp(scale, 0.01, 20),
      };
    },
    view(name: string) {
      const home = model.home;
      if (name === 'Reset') {
        camera.position.fromArray(home.eye);
        controls.target.fromArray(home.target);
      } else {
        const direction = name === 'Front' ? [0, 0, 1] : name === 'Side' ? [1, 0, 0] : [0, 1, 0.02];
        const distance = camera.position.distanceTo(controls.target);
        camera.position.fromArray(direction).setLength(distance).add(controls.target);
      }
      controls.update();
      finish();
    },
    // Render saved poses independently of the unsaved draft and DOM overlays.
    still(pose: Pose) {
      const draft = model.snapshot();
      restoring = true;
      helper.visible = false;
      try {
        model.restore(pose);
        model.draw();
        return canvas.toDataURL('image/jpeg', 0.94);
      } finally {
        model.restore(draft);
        restoring = false;
        sync();
        model.draw();
      }
    },
    image(thumb = false) {
      const shown = helper.visible;
      helper.visible = false;
      model.draw();
      helper.visible = shown;
      request();
      if (!thumb) return canvas.toDataURL('image/png');
      const still = document.createElement('canvas');
      const scale = 240 / Math.max(canvas.width, canvas.height);
      still.width = Math.max(1, Math.round(scale * canvas.width));
      still.height = Math.max(1, Math.round(scale * canvas.height));
      still.getContext('2d')!.drawImage(canvas, 0, 0, still.width, still.height);
      return still.toDataURL('image/webp', 0.8);
    },
    dispose() {
      events.abort();
      resize.disconnect();
      cancelAnimationFrame(pending);
      scene.remove(helper, proxy);
      transform.dispose();
      model.dispose();
    },
  };
}
