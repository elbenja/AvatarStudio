import type { Rotation, XYZ } from '../avatar/puppet/model';

export const kinds = ['Screen', 'Modal', 'Text', 'Image', 'Cube', 'Sphere', 'Plane', 'Platform'] as const;
export type PropKind = typeof kinds[number];
export type SceneProp = {
  id: string;
  position: XYZ;
  rotation: Rotation;
  scale: number;
} & (
  | { kind: 'Image'; image: string }
  | { kind: 'Screen' | 'Modal'; text: string; color: string; image?: string }
  | { kind: 'Text'; text: string; color: string }
  | { kind: 'Cube' | 'Sphere' | 'Plane' | 'Platform'; color: string }
);

// Store each imported image once, in first-use order, regardless of capture count.
export function imageTable() {
  const ids = new Map<string, number>();
  return {
    index(url: string) {
      if (!ids.has(url)) ids.set(url, ids.size);
      return ids.get(url)!;
    },
    images: () => Array.from(ids.keys()),
  };
}

export async function readImage(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/webp', 0.88);
}
