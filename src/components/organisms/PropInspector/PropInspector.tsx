import { useRef, useState } from 'react';
import { Euler, MathUtils, Quaternion } from 'three';
import type { Editor } from '../../../avatar/puppet/editor';
import type { XYZ } from '../../../avatar/puppet/model';
import { kinds, readImage, type PropKind, type SceneProp } from '../../../state/props';
import { Button } from '../../atoms/Button/Button';
import { NumberField } from '../../atoms/NumberField/NumberField';
import { TransformAxes } from '../../molecules/TransformAxes/TransformAxes';
import './PropInspector.css';

interface Props {
  editor: Editor;
  props: SceneProp[];
  selected?: SceneProp;
  select: (id: string) => void;
}

export function PropInspector({ editor, props, selected: prop, select }: Props) {
  const file = useRef<HTMLInputElement>(null);
  const content = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const { model, finish } = editor;
  function apply(next: SceneProp[]) {
    model.props.restore(next);
    finish();
  }
  function update(next: SceneProp) {
    apply(model.props.snapshot().map(p => p.id === next.id ? next : p));
  }
  function add(kind: PropKind, image?: string) {
    if (kind === 'Image' && !image) {
      file.current!.click();
      return;
    }
    const current = model.props.snapshot();
    const base = { id: crypto.randomUUID(), ...editor.placement(current.length) };
    const color = '#4754cb';
    let next: SceneProp;
    if (kind === 'Image') next = { ...base, kind, image: image! };
    else if (kind === 'Text') next = { ...base, kind, text: 'Hello there', color: '#242535' };
    else if (kind === 'Screen' || kind === 'Modal') {
      next = { ...base, kind, color, text: kind === 'Screen' ? 'Selected work' : 'View project' };
    } else if (kind === 'Platform') {
      const { position: [x, y, z], scale } = model.snapshot();
      next = { ...base, kind, color, position: [x, y - 0.09 * scale, z], scale, rotation: [0, 0, 0, 1] };
    } else next = { ...base, kind, color };
    apply([...current, next]);
    select(next.id);
  }
  async function upload(input: HTMLInputElement, replace: boolean) {
    const source = input.files?.[0];
    if (!source) return;
    input.value = '';
    setError('');
    try {
      const image = await readImage(source);
      if (!input.isConnected) return;
      const target = model.props.snapshot().find(p => p.id === prop?.id);
      if (!replace) add('Image', image);
      else if (target && (target.kind === 'Screen' || target.kind === 'Modal' || target.kind === 'Image')) {
        update({ ...target, image });
      }
    } catch { setError('Choose a PNG, JPEG or WebP image.'); }
  }
  const rotation = new Euler();
  if (prop) rotation.setFromQuaternion(new Quaternion(...prop.rotation));
  const accept = 'image/png,image/jpeg,image/webp';
  return <>
    <section>
      <h2>Add prop</h2>
      <div className="sd-prop-add">
        {kinds.map(kind => <Button key={kind} label={kind} aria-label={'Add ' + kind} kind="quiet" onClick={() => add(kind)} />)}
        <input hidden type="file" ref={file} accept={accept} onChange={e => upload(e.currentTarget, false)} />
      </div>
      {error && <p role="alert">{error}</p>}
      {!prop && <p>Add a prop, then move or rotate it in the scene. Capture two positions to animate between them.</p>}
    </section>
    {prop && <section key={prop.id}>
      <select aria-label="Selected prop" value={prop.id} onChange={e => select(e.target.value)}>
        {props.map((p, i) => <option key={p.id} value={p.id}>{i + 1} · {p.kind}{'text' in p && ' — ' + p.text}</option>)}
      </select>
      {'text' in prop && <input type="text" aria-label="Prop text" placeholder="Title" maxLength={90} value={prop.text}
        onChange={e => update({ ...prop, text: e.target.value })} />}
      {(prop.kind === 'Screen' || prop.kind === 'Modal' || prop.kind === 'Image') &&
        <div className="sd-inspector-actions">
          <input hidden type="file" ref={content} accept={accept} onChange={e => upload(e.currentTarget, true)} />
          <Button glyph="image" label={prop.image ? 'Replace image…' : 'Add image…'}
            onClick={() => content.current?.click()} />
          {prop.kind !== 'Image' && prop.image && <Button label="Clear" onClick={() => update({ ...prop, image: undefined })} />}
        </div>}
      {'color' in prop && <label>Color<input type="color" value={prop.color}
        onChange={e => update({ ...prop, color: e.target.value })} /></label>}
      <TransformAxes name={prop.kind} position={prop.position}
        rotation={[rotation.x, rotation.y, rotation.z].map(MathUtils.radToDeg)}
        change={(kind, i, value) => {
          if (kind === 'position') {
            const position: XYZ = [...prop.position];
            position[i] = value;
            update({ ...prop, position });
          } else {
            rotation[(['x', 'y', 'z'] as const)[i]] = MathUtils.degToRad(value);
            update({ ...prop, rotation: new Quaternion().setFromEuler(rotation).toArray() });
          }
        }} />
      <label>Scale <NumberField label="Prop scale" value={prop.scale} step={0.05}
        change={n => update({ ...prop, scale: MathUtils.clamp(n, 0.01, 20) })} /></label>
      <div className="sd-inspector-actions">
        <Button label="Reset transform" onClick={() => update({ ...prop, ...editor.placement(props.indexOf(prop)) })} />
        <Button label="Remove" onClick={() => apply(props.filter(p => p.id !== prop.id))} />
      </div>
    </section>}
  </>;
}
