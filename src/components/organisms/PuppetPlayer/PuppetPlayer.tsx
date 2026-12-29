import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Vector3 } from 'three';
import { createModel, type Pose, type PuppetSource } from '../../../avatar/puppet/model';
import { scrollPose, type Clip } from '../../../state/puppetPlayer';
import { duration, sample, transitionPose, type PlayerSettings } from '../../../state/storyboard';

interface Props extends Partial<PlayerSettings> {
  clip: Clip;
  puppet: PuppetSource;
  children?: ReactNode;
  label?: string;
}

export function PuppetPlayer({ clip, puppet, mode = clip.settings.mode, idle = clip.settings.idle,
  anchor = clip.settings.anchor, children, label = puppet.name }: Props) {
  const track = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null);
  const sticky = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const activate = useRef<() => void>(() => {});
  const [model, setModel] = useState<ReturnType<typeof createModel>>();
  const [failed, setFailed] = useState(false);
  const { frames, aspect, color } = clip;
  const steps = mode === 'scroll' ? frames.length : 1;

  useEffect(() => {
    let instance: ReturnType<typeof createModel> | undefined;
    let live = true;
    setFailed(false);
    setModel(undefined);
    // Defer WebGL setup until mount, including in a server-rendered portfolio.
    const start = requestAnimationFrame(async () => {
      try {
        const view = instance = createModel(box.current!, puppet);
        view.api.controls.enabled = false;
        view.background(color);
        await view.props.prepare({ frames });
        if (live) setModel(view);
      } catch {
        if (live) setFailed(true);
      }
    });
    return () => { live = false; cancelAnimationFrame(start); instance?.dispose(); };
  }, [frames, color, puppet]);

  useEffect(() => {
    if (!model) return;
    const view = model;
    const host = box.current!, rail = track.current!, viewport = sticky.current!;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let index = 0, pose = frames[0].pose;
    let animation = 0, scroll = 0;
    let visible = false, started = false;
    const point = new Vector3();
    function draw(next: Pose) {
      pose = next;
      view.restore(pose);
      view.hold();
      view.draw();
      if (!slot.current) return;
      const node = anchor === 'leftHand' || anchor === 'rightHand'
        ? view.nodes[anchor] : view.props.get(anchor.slice(5));
      const slotNode = slot.current;
      if (!node) { slotNode.hidden = true; return; }
      node.localToWorld(point.set(0, anchor.startsWith('prop:') ? 0 : view.offset.hand, 0)).project(view.api.camera);
      slotNode.hidden = Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) > 1;
      slotNode.style.left = (point.x + 1) * 50 + '%';
      slotNode.style.top = (1 - point.y) * 50 + '%';
    }
    function scrub() {
      scroll = 0;
      const bounds = rail.getBoundingClientRect(), rect = viewport.getBoundingClientRect();
      const travel = bounds.height - rect.height;
      const next = scrollPose(frames, travel > 0 ? (rect.top - bounds.top) / travel : 0, reduced.matches);
      if (next !== pose) draw(next);
    }
    function onScroll() {
      if (!scroll) scroll = requestAnimationFrame(scrub);
    }
    function animate(seconds: number, render: (time: number) => Pose, done: () => void) {
      cancelAnimationFrame(animation);
      let start: number | undefined;
      function tick(now: number) {
        start ??= now;
        const time = (now - start) / 1000;
        if (time >= seconds) {
          animation = 0;
          done();
        } else {
          const next = render(time);
          if (next !== pose) draw(next);
          animation = requestAnimationFrame(tick);
        }
      }
      animation = requestAnimationFrame(tick);
    }
    function settle(at: number) {
      index = at;
      draw(frames[index].pose);
      if (idle && index === frames.length - 1 && index > 0 && !reduced.matches) {
        const last = frames[index];
        animate(last.hold + (last.ease === 'Cut' ? 0 : last.seconds),
          t => t < last.hold ? last.pose : transitionPose(last, frames[0], t - last.hold), () => settle(0));
      }
    }
    function play() {
      started = true;
      index = 0;
      draw(frames[0].pose);
      const last = frames.length - 1;
      animate(duration(frames) - frames[last].hold, t => sample(frames, t), () => settle(last));
    }
    activate.current = () => {
      if (mode === 'auto' && !reduced.matches) { play(); return; }
      if (animation) return;
      const from = frames[index], next = (index + 1) % frames.length;
      if (reduced.matches || from.ease === 'Cut' || !from.seconds) settle(next);
      else animate(from.seconds, t => transitionPose(from, frames[next], t), () => settle(next));
    };
    function reset() {
      cancelAnimationFrame(animation);
      animation = 0;
      started = false;
      settle(0);
      if (mode === 'scroll') scrub();
      if (visible && mode === 'auto' && !reduced.matches) play();
    }
    const observer = new ResizeObserver(() => {
      model.fit();
      draw(pose);
      if (mode === 'scroll') scrub();
    });
    observer.observe(host);
    observer.observe(viewport);
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !started && !reduced.matches) play();
    });
    if (mode === 'auto' && frames.length > 1) visibility.observe(host);
    if (mode === 'scroll') window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    reduced.addEventListener('change', reset);
    reset();
    return () => {
      cancelAnimationFrame(animation);
      cancelAnimationFrame(scroll);
      observer.disconnect();
      visibility.disconnect();
      reduced.removeEventListener('change', reset);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [model, mode, anchor, idle, frames]);

  // Layout travels with the single-file React download, without any studio CSS.
  const height = 'var(--sd-player-height, 100svh)';
  return <div ref={track} style={{ position: 'relative', width: '100%', background: color, overflow: 'clip',
    height: steps > 1 ? 'calc(' + height + ' * ' + steps + ')' : undefined }}>
    <div ref={sticky} style={steps > 1 ? { position: 'sticky', top: 0, height, display: 'grid', placeItems: 'center' } : undefined}>
      <div style={{ position: 'relative', width: '100%', maxWidth: 'calc(' + height + ' * ' + aspect + ')',
        margin: 'auto', aspectRatio: aspect }}>
        <div ref={box} role="img" aria-label={label} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }} />
        {!model && <span role="status" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
          {failed ? 'Unable to load ' + label + '. Check WebGL and images.' : 'Loading ' + label + '…'}</span>}
        {mode !== 'scroll' && frames.length > 1 && <button type="button" disabled={!model}
          aria-label={mode === 'tap' ? 'Next capture' : 'Play ' + label} onClick={() => activate.current()}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', padding: 0, border: 0,
            background: 'transparent', cursor: 'pointer', outlineOffset: -3 }} />}
        {anchor && <div ref={slot} hidden style={{ position: 'absolute', transform: 'translate(-50%, -50%)' }}>{children}</div>}
      </div>
    </div>
  </div>;
}
