import { useEffect, useMemo, useRef } from 'react';
import { Button } from '../../atoms/Button/Button';
import { duration, type Board, type Frame, type OnionSettings } from '../../../state/storyboard';
import './Storyboard.css';

interface Props {
  board: Board;
  edit: (next: Board) => void;
  capture: (overwrite: boolean) => void;
  time: number | null;
  playing: boolean;
  loading: boolean;
  play: () => void;
  seek: (seconds: number | null) => void;
  onion: OnionSettings;
  onOnion: (settings: OnionSettings) => void;
}

function reorder(board: Board, edit: Props['edit'], from: number, to: number) {
  if (from < 0 || to === from) return;
  const next = board.frames.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  edit({ ...board, frames: next, index: to, draft: next[to].pose, reference: next[to].reference });
}

export function Storyboard({ board, edit, capture, time, playing, loading, play, seek, onion, onOnion }: Props) {
  const { frames, index } = board;
  const frame = frames[index], preview = time !== null;
  const total = useMemo(() => duration(frames), [frames]);
  const strip = useRef<HTMLDivElement>(null);
  const dragged = useRef(-1);
  useEffect(() => {
    strip.current?.children[index]?.scrollIntoView({ block: 'nearest', inline: onion.enabled ? 'center' : 'nearest' });
  }, [index, frames.length, onion.enabled]);
  function patch(data: Partial<Frame>) {
    edit({ ...board, frames: frames.map((f, i) => i === index ? { ...f, ...data } : f) });
  }
  // Scrubbing changes the clock on every frame, but the strip stays the same.
  const thumbnails = useMemo(() => frames.map((f, i) => (
    <button type="button" key={i} aria-pressed={i === index && !preview} aria-label={'Capture ' + (i + 1)}
      onClick={() => edit({ ...board, draft: f.pose, reference: f.reference, index: i })} draggable
      onDragStart={e => { dragged.current = i; e.dataTransfer.setData('text/plain', String(i)); }}
      onDragEnd={() => { dragged.current = -1; }} onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); reorder(board, edit, dragged.current, i); }}>
      <img src={f.image} alt="" draggable={false} />
      {f.note && <i aria-label="Has directing note" title={f.note} />}
      <span>{String(i + 1).padStart(2, '0')}</span>
    </button>
  )), [board, edit, frames, index, preview]);
  const remove = () => {
    const next = frames.filter((_, i) => i !== index);
    const at = Math.min(index, next.length - 1);
    edit({ ...board, frames: next, index: at, draft: next[at]?.pose ?? board.draft, reference: next[at] ? next[at].reference : board.reference });
  };
  const duplicate = () => {
    const next = frames.slice();
    next.splice(index + 1, 0, frame);
    edit({ ...board, frames: next, index: index + 1, draft: frame.pose, reference: frame.reference });
  };
  return (
    <section className="sd-story" aria-label="Storyboard">
      <div className="sd-story-bar">
        <strong>Storyboard</strong>
        <Button kind="quiet" glyph={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} onClick={play} disabled={loading || frames.length < 2 || !total} />
        {time !== null && <Button kind="soft" label="Exit preview" onClick={() => seek(null)} />}
        <input aria-label="Scrub storyboard" type="range" min="0" max={total} step="0.01" disabled={loading || frames.length < 2 || !total}
          value={time ?? 0} onChange={e => seek(Number(e.target.value))} />
        <span className="sd-mono">
          {time === null ? total.toFixed(1) : <>{time.toFixed(1)}<span className="sd-story-total"> / {total.toFixed(1)}</span></>}s
        </span>
        {frame && time === null && <Button label="Update" kind="soft" disabled={loading} onClick={() => capture(true)} />}
        <Button kind="solid" label="Capture" glyph="plus" disabled={loading} onClick={() => capture(false)} />
      </div>
      <div className="sd-story-row">
        <div ref={strip} className="sd-story-strip">
          {thumbnails}
          {frame && <button type="button" className="sd-story-add" aria-label={time === null ? 'Insert capture after selection' : 'Insert capture at playhead'} disabled={loading} onClick={() => capture(false)}>+</button>}
          {!frame && <div className="sd-story-empty">
            <div aria-hidden="true"><i /><i /><i /></div>
            <span>Pose your character and capture a frame.<br />Capture a second pose to animate between them.</span>
          </div>}
        </div>
        {frame && <div className="sd-story-options" style={{ visibility: time === null ? undefined : 'hidden' }}>
          <div>
            <label>Hold <input type="number" min="0" max="120" step="0.1" aria-label="Hold seconds" title="Hold this pose before moving" value={Number(frame.hold.toFixed(3))}
              onChange={e => patch({ hold: Math.min(120, Math.max(0, Number(e.target.value))) })} /> s</label>
            <label>Move <input type="number" min="0" max="120" step="0.1" aria-label="Transition seconds" title="Time to the next capture" value={Number(frame.seconds.toFixed(3))}
              disabled={frame.ease === 'Cut'} onChange={e => patch({ seconds: Math.min(120, Math.max(0, Number(e.target.value))) })} /> s</label>
            <select aria-label="Transition easing" title="Transition to the next capture" value={frame.ease} onChange={e => patch({ ease: e.target.value as Frame['ease'] })}>
              <option>Smooth</option><option>Linear</option><option>Cut</option>
            </select>
          </div>
          <div>
            <button type="button" aria-label="Move capture earlier" onClick={() => reorder(board, edit, index, index - 1)} disabled={index === 0}>←</button>
            <button type="button" aria-label="Move capture later" onClick={() => reorder(board, edit, index, index + 1)} disabled={index === frames.length - 1}>→</button>
            <button type="button" popoverTarget="sd-story-note">{frame.note ? 'Edit note' : 'Note'}</button>
            <div popover="auto" className="sd-story-note" id="sd-story-note" onBeforeToggle={e => {
              const area = e.currentTarget.querySelector('textarea')!;
              if (e.newState === 'open') area.value = frame.note ?? '';
              else {
                const note = area.value.trim() || undefined;
                if (note !== frame.note) patch({ note });
              }
            }}>
              <label htmlFor="sd-note">Directing note · {String(index + 1).padStart(2, '0')}</label>
              <textarea id="sd-note" key={index} aria-label="Directing note" autoFocus maxLength={240} rows={5}
                placeholder="Action, camera movement or direction…" defaultValue={frame.note} />
              <Button kind="solid" label="Done" popoverTarget="sd-story-note" popoverTargetAction="hide" />
            </div>
            <button type="button" onClick={duplicate}>Duplicate</button>
            <button type="button" onClick={remove}>Delete</button>
          </div>
        </div>}
        {frames.length > 1 && <div className="sd-story-onion" style={{ visibility: time === null ? undefined : 'hidden' }}>
          <label className="sd-story-onion-toggle">
            <input type="checkbox" checked={onion.enabled} onChange={e => onOnion({ ...onion, enabled: e.target.checked })} />
            Onion skin
          </label>
          {(['previous', 'next'] as const).map(side => {
            const at = index + (side === 'previous' ? -1 : 1);
            const name = side === 'previous' ? 'Previous' : 'Next';
            const number = frames[at] ? String(at + 1).padStart(2, '0') : '–';
            const value = frames[at] ? onion[side] : 0;
            return (
              <label key={side} className={'sd-story-layer sd-story-layer--' + side}>
                <span>{name} {number}</span>
                <input type="range" aria-label={name + ' onion skin opacity'} aria-valuetext={value + '%'}
                  min={0} max={80} value={value} disabled={!onion.enabled || !frames[at]}
                  onChange={e => onOnion({ ...onion, [side]: Number(e.target.value) })} />
                <span className="sd-mono">{frames[at] ? value + '%' : '–'}</span>
              </label>
            );
          })}
        </div>}
      </div>
    </section>
  );
}
