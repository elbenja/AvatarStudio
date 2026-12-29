import { useState } from 'react';
import type { CharacterId } from '../../../avatar/catalog';
import { CHARACTERS, EMOTIONS, characterById } from '../../../avatar/characters';
import type { Editor, Inspection } from '../../../avatar/puppet/editor';
import { chainIndex, chains, selectableJoints, movable, jointNames, type Joint } from '../../../avatar/puppet/model';
import { NumberField } from '../../atoms/NumberField/NumberField';
import { TransformAxes } from '../../molecules/TransformAxes/TransformAxes';
import { Button } from '../../atoms/Button/Button';
import './PoseInspector.css';

interface Props {
  editor: Editor;
  captured: boolean;
  choose: (id: CharacterId) => void;
  info: Inspection;
  joint: Joint;
  select: (joint: Joint) => void;
}

export function PoseInspector({ editor, info, joint, select, captured, choose }: Props) {
  const [preset, setPreset] = useState('Natural');
  const [phase, setPhase] = useState(25);
  const { model, finish } = editor;
  const { id, moveLabel } = model.puppet;
  const names = jointNames(id);
  const { pose } = info;
  const i = chainIndex(joint);
  const end = chains[i]?.[2];
  const apply = (name: string, percent: number) => {
    setPreset(name);
    setPhase(percent);
    model.preset(name, percent / 100);
    finish();
  };
  return (
    <>
      <section>
        <div className="sd-inspector-title">
          <img src={characterById(id).tile} alt="" />
          <select aria-label="Character" aria-describedby={captured ? 'sd-character-hint' : undefined}
            value={id} onChange={e => choose(e.target.value as CharacterId)}>
            {CHARACTERS.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <Button kind="soft" label="Natural pose" onClick={() => { apply('Natural', 25); select('body'); }} />
        </div>
        {captured && <p id="sd-character-hint">Switching starts a new sequence.</p>}
        <label>Start from
          <select aria-label="Start from" value={preset} onChange={e => apply(e.target.value, phase)}>
            {['Natural', moveLabel, 'Dance', ...EMOTIONS].map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        {(preset === moveLabel || preset === 'Dance') && <label>Motion phase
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
          {selectableJoints(id).map(k => <option key={k} value={k}>{names[k]}</option>)}
        </select>
        <TransformAxes name={names[joint]} position={movable(joint) ? info.position : undefined}
          rotation={info.rotation} change={editor.setAxis} />
        {joint === 'body' && <label>Scale
          <NumberField label="Character scale" value={pose.scale} step={0.05} change={n => { model.setScale(n); finish(); }} />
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
        <p>{end ? 'Pin the ' + names[end].toLowerCase() + ' to keep it in place while moving the body.' :
          'Drag a joint to pose ' + model.puppet.name + '.'}</p>
      </section>
    </>
  );
}
