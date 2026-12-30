import {
  BoxGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, type Scene,
} from 'three';
import type { SceneProp } from '../../state/props';
import type { Pose } from './model';

function panel(p: Extract<SceneProp, { text: string } | { kind: 'Image' }>, image?: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const screen = p.kind === 'Screen';
  canvas.width = 1280;
  canvas.height = screen ? 800 : 920;
  function rect(x: number, y: number, w: number, h: number, radius: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
  }
  function label(text: string, x: number, y: number, size: number, color: string, width: number) {
    ctx.font = '600 ' + size + 'px Arial, sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(text, x, y, width);
  }
  if (p.kind === 'Image') {
    if (image) {
      canvas.width = image.width;
      canvas.height = image.height;
      ctx.drawImage(image, 0, 0);
    }
  } else if (p.kind === 'Text') {
    canvas.height = 210;
    ctx.textAlign = 'center';
    label(p.text, 640, 160, 160, p.color, 1270);
  } else {
    rect(0, 0, 1280, canvas.height, screen ? 38 : 68, '#ffffff');
    ctx.clip();
    if (screen) {
      for (const x of [40, 78, 116]) rect(x, 32, 22, 22, 11, '#adb2bc');
      rect(288, 18, 704, 50, 25, '#edeff3');
      ctx.textAlign = 'center';
      label(p.text, 640, 52, 28, '#484f5c', 620);
    } else {
      label(p.text, 68, 820, 72, '#171924', 970);
      rect(1090, 724, 132, 132, 66, p.color);
      label('↗', 1119, 817, 82, '#ffffff', 80);
    }
    const x = screen ? 0 : 32, y = screen ? 86 : 32;
    const w = 1280 - x * 2, h = screen ? 714 : 630;
    rect(x, y, w, h, screen ? 0 : 48, p.color);
    ctx.clip();
    if (image) {
      const scale = Math.min(w / image.width, h / image.height);
      const iw = image.width * scale, ih = image.height * scale;
      ctx.drawImage(image, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    } else {
      // An abstract cover until the author adds their own screenshot.
      ctx.translate(screen ? 1060 : 890, 370);
      ctx.rotate(-0.6);
      for (let i = 0; i < 5; i++) {
        rect(-320 + i * 26, -380 + i * 132, 742, 190, 95, i % 2 ? '#ffac73' : '#ffe2ca');
      }
      ctx.resetTransform();
      if (screen) {
        ctx.textAlign = 'left';
        label(p.text, 72, 470, 100, '#ffffff', 580);
      }
    }
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const ratio = canvas.width / canvas.height;
  const width = screen ? 3.5 : Math.min(2.7, 2.7 * ratio);
  return new Mesh(new PlaneGeometry(width, width / ratio),
    new MeshBasicMaterial({ map, side: DoubleSide, transparent: true, alphaTest: 0.01 }));
}

function shape(p: SceneProp, image?: HTMLImageElement) {
  if ('text' in p || p.kind === 'Image') return panel(p, image);
  const geometry = p.kind === 'Sphere' ? new SphereGeometry(0.58, 48, 32)
    : p.kind === 'Platform' ? new CylinderGeometry(1.45, 1.45, 0.18, 64)
    : p.kind === 'Plane' ? new PlaneGeometry(2.5, 1.6) : new BoxGeometry(1, 1, 1);
  return new Mesh(geometry, new MeshStandardMaterial({ color: p.color, side: DoubleSide }));
}

function sameStyle(a: SceneProp, b: SceneProp) {
  return a.kind === b.kind && (!('text' in a) || ('text' in b && a.text === b.text))
    && (!('color' in a) || ('color' in b && a.color === b.color));
}

export function createProps(scene: Scene) {
  type Layer = { mesh: ReturnType<typeof shape>; prop: SceneProp; image?: HTMLImageElement };
  const layers = new Map<string, Layer>();
  const images = new Map<string, HTMLImageElement>();
  let ordered: Layer[] = [];
  const root = new Group();
  scene.add(root);

  // Decode once before playback, including assets that first appear in later captures.
  function prepare(board: { draft?: Pose; frames: { pose: Pose }[] }) {
    const urls = new Set<string>();
    for (const pose of [board.draft, ...board.frames.map(f => f.pose)]) {
      for (const p of pose?.props ?? []) if ('image' in p && p.image) urls.add(p.image);
    }
    for (const url of images.keys()) if (!urls.has(url)) images.delete(url);
    const pending = [];
    for (const url of urls) {
      let img = images.get(url);
      if (!img) {
        img = new Image();
        img.src = url;
        images.set(url, img);
      }
      if (!img.complete || !img.naturalWidth) pending.push(img.decode());
    }
    if (pending.length) return Promise.all(pending);
  }
  function remove(id: string) {
    const layer = layers.get(id)!;
    root.remove(layer.mesh);
    layer.mesh.geometry.dispose();
    layer.mesh.material.map?.dispose();
    layer.mesh.material.dispose();
    layers.delete(id);
  }
  function restore(props: SceneProp[] = []) {
    const active = new Set(props.map(p => p.id));
    for (const id of layers.keys()) if (!active.has(id)) remove(id);
    ordered = props.map(p => {
      let layer = layers.get(p.id);
      const img = 'image' in p && p.image ? images.get(p.image) : undefined;
      const image = img?.complete && img.naturalWidth ? img : undefined;
      if (layer && (layer.image !== image || !sameStyle(layer.prop, p))) {
        remove(p.id);
        layer = undefined;
      }
      if (!layer) {
        layer = { mesh: shape(p, image), prop: p, image };
        layer.mesh.name = p.id;
        root.add(layer.mesh);
        layers.set(p.id, layer);
      }
      layer.prop = p;
      layer.mesh.position.fromArray(p.position);
      layer.mesh.quaternion.fromArray(p.rotation);
      layer.mesh.scale.setScalar(p.scale);
      return layer;
    });
  }
  function snapshot(): SceneProp[] {
    return ordered.map(({ prop, mesh }) => ({
      ...prop, position: mesh.position.toArray(), rotation: mesh.quaternion.toArray(), scale: mesh.scale.x,
    }));
  }
  return { prepare, restore, snapshot, objects: () => root.children, get: (id: string) => layers.get(id)?.mesh };
}
