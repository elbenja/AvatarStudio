import { useEffect, useRef, useState } from 'react';
import type { Sequence } from '../../../state/puppetProject';
import { duration } from '../../../state/storyboard';
import { Button } from '../../atoms/Button/Button';
import './PuppetPresentation.css';

interface Props {
  sequence: Sequence;
  index: number;
  playing: boolean;
  step: (index: number) => void;
  play: () => void;
  exit: () => void;
}

export function PuppetPresentation({ sequence, index, playing, step, play, exit }: Props) {
  const [notes, setNotes] = useState(false);
  const controls = useRef<HTMLDivElement>(null);
  const { frames, name } = sequence;
  const last = frames.length - 1;
  const canPlay = last > 0 && duration(frames) > 0;
  useEffect(() => { controls.current?.focus(); }, []);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') exit();
      else if (e.key === 'ArrowLeft' && index > 0) step(index - 1);
      else if (e.key === 'ArrowRight' && index < last) step(index + 1);
      else if (e.key === ' ' && canPlay && !(e.target instanceof HTMLButtonElement)) play();
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [index, last, canPlay, play, step, exit]);
  return <>
    <button className="sd-presentation-advance" aria-label={index === last ? 'Restart sequence' : 'Advance sequence'}
      onClick={() => step(index === last ? 0 : index + 1)} />
    <div className="sd-presentation-bar" tabIndex={-1} ref={controls} role="group" aria-label="Presentation controls">
      <strong>{name}</strong>
      <Button label="←" aria-label="Previous capture" disabled={!index} onClick={() => step(index - 1)} />
      <span className="sd-mono" aria-live="polite">{index + 1} / {frames.length}</span>
      <Button label="→" aria-label="Next capture" disabled={index === last} onClick={() => step(index + 1)} />
      {canPlay && <Button kind="solid" label={playing ? 'Pause' : 'Play'} onClick={play} />}
      {frames.some(f => f.note) && <Button label="Notes" pressed={notes} onClick={() => setNotes(!notes)} />}
      <Button label="Exit" onClick={exit} />
      {notes && frames[index].note && <p>{frames[index].note}</p>}
    </div>
  </>;
}
