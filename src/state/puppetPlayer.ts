import { duration, sample, type Board, type PlaybackFrame, type PlayerSettings } from './storyboard';

export const defaults: PlayerSettings = { mode: 'scroll', idle: false, anchor: '' };

export function clipFor(board: Board, aspect: number) {
  const { width, height, color } = board.canvas ?? {};
  return {
    aspect: width && height ? width / height : aspect,
    color: color ?? '#eef0f3',
    settings: board.player ?? defaults,
    frames: board.frames.map(({ pose, ease, hold, seconds }) => ({ pose, ease, hold, seconds })),
  };
}
export type Clip = ReturnType<typeof clipFor>;

// The player needs only the captured poses and the images used on their props.
export function playerData(clip: Clip) {
  const images: string[] = [];
  const data = JSON.stringify(clip, (key, value) => {
    if (key !== 'image') return value;
    if (!images.includes(value)) images.push(value);
    return images.indexOf(value);
  });
  return JSON.stringify({ images, data });
}

export function scrollPose(frames: PlaybackFrame[], progress: number, reduced: boolean) {
  const total = duration(frames);
  const t = Math.max(0, Math.min(1, progress));
  if (reduced || !total || t === 0 || t === 1) return frames[Math.round(t * (frames.length - 1))].pose;
  return sample(frames, t * total);
}
