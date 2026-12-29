import { useState } from 'react';
import { EMOTIONS, characterById } from '../../../avatar/characters';
import type { Editor, Inspection } from '../../../avatar/puppet/editor';
import { chainIndex, chains, joints, movable, names, type Joint } from '../../../avatar/puppet/model';
import { Button } from '../../atoms/Button/Button';
import './PoseInspector.css';

interface Props {
  editor: Editor;
  info: Inspection;
  joint: Joint;
  select: (joint: Joint) => void;
}

function Field({ label, value, step, change }: { label: string; value: number; step: number; change: (value: number) => void }) {
  const [draft, setDraft] = useState<string>();
  return <input type="number" step={step} aria-label={label} value={draft ?? Number(value.toFixed(2))}
    onChange={e => setDraft(e.target.value)}
    onKeyDown={e => {
      if (e.key === 'Enter') e.currentTarget.blur();
      if (e.key === 'Escape') { setDraft(undefined); e.currentTarget.value = String(value); e.currentTarget.blur(); }
    }}
    onBlur={e => {
      const next = e.currentTarget.valueAsNumber;
      if (draft !== undefined && Number.isFinite(next) && next !== value) change(next);
      setDraft(undefined);
    }} />;
}

export function PoseInspector({ editor, info, joint, select }: Props) {
  const [preset, setPreset] = useState('Natural');
  const [phase, setPhase] = useState(25);
  const { model, finish } = editor;
  const { pose } = info;
  const i = chainIndex(joint);
  const end = chains[i]?.[2];
  const apply = (name: string, percent: number) => {
    setPreset(name);
    setPhase(percent);
    model.preset(name, percent / 100);
    finish();
  };
  function axes(kind: 'position' | 'rotation') {
    const rotation = kind === 'rotation';
    return <div key={joint + kind}>
      <span>{rotation ? 'Rotation (°)' : 'Position'}</span>
      <div className="sd-axes">{['X', 'Y', 'Z'].map((axis, index) => <label key={axis}>
        <b>{axis}</b>
        <Field label={names[joint] + ' ' + kind + ' ' + axis} value={info[kind][index]} step={rotation ? 5 : 0.05}
          change={n => editor.setAxis(kind, index, n)} />
      </label>)}</div>
    </div>;
  }
  return (
    <aside className="sd-inspector" aria-label="Pose inspector">
      <section>
        <div className="sd-inspector-title">
          <img src={characterById('astronaut').tile} alt="" />
          <strong>Astro</strong>
          <Button kind="soft" label="Natural pose" onClick={() => { apply('Natural', 25); select('body'); }} />
        </div>
        <label>Start from
          <select aria-label="Start from" value={preset} onChange={e => apply(e.target.value, phase)}>
            {['Natural', 'Float', 'Dance', ...EMOTIONS].map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        {(preset === 'Float' || preset === 'Dance') && <label>Motion phase
          <input type="range" min={0} max={100} value={phase} onChange={e => apply(preset, Number(e.target.value))} />
        </label>}
        <label>Expression
          <select aria-label="Expression" value={pose.emotion} onChange={e => { model.setEmotion(e.target.value); finish(); }}>
            {['Neutral', ...EMOTIONS].map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
      </section>
      <section>
        <h2>Transform</h2>
        <select aria-label="Selected joint" value={joint} onChange={e => select(e.target.value as Joint)}>
          {joints.map(k => <option key={k} value={k}>{names[k]}</option>)}
        </select>
        {movable(joint) && axes('position')}
        {axes('rotation')}
        {joint === 'body' && <label>Scale
          <Field label="Character scale" value={pose.scale} step={0.05} change={n => { model.setScale(n); finish(); }} />
        </label>}
        <div className="sd-inspector-actions">
          <Button label={joint === 'body' ? 'Reset transform' : 'Reset joint'} onClick={() => { model.reset(joint, false); finish(); }} />
          {end && <Button label="Reset limb" onClick={() => { model.reset(joint, true); finish(); }} />}
        </div>
      </section>
      <section>
        <h2>Rig</h2>
        <label>Allow stretch
          <input type="checkbox" role="switch" checked={pose.stretch} onChange={e => { model.setStretch(e.target.checked); finish(); }} />
        </label>
        {end && <>
          <label>Pin {names[end].toLowerCase()}
            <input type="checkbox" role="switch" checked={!!pose.pins[end]} onChange={() => { model.pin(end); finish(); }} />
          </label>
          <Button label={'Mirror to ' + (i % 2 ? 'left' : 'right')} onClick={() => { model.mirror(joint); finish(); }} />
        </>}
        <p>{end ? 'Pin the hand or foot to keep it in place while moving the body.' :
          'Drag a joint to pose Astro. Select a hand or foot to pin it in place.'}</p>
      </section>
    </aside>
  );
}
