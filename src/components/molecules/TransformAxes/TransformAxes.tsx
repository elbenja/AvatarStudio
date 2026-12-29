import { NumberField } from '../../atoms/NumberField/NumberField';
import './TransformAxes.css';

interface Props {
  name: string;
  position?: number[];
  rotation: number[];
  change: (kind: 'rotation' | 'position', axis: number, value: number) => void;
}

export function TransformAxes({ name, position, rotation, change }: Props) {
  function axes(kind: 'position' | 'rotation', values: number[]) {
    const rotate = kind === 'rotation';
    return <div key={name + kind}>
      <span>{rotate ? 'Rotation (°)' : 'Position'}</span>
      <div className="sd-axes">{['X', 'Y', 'Z'].map((axis, index) => <label key={axis}>
        <b>{axis}</b>
        <NumberField label={name + ' ' + kind + ' ' + axis} value={values[index]} step={rotate ? 5 : 0.05}
          change={n => change(kind, index, n)} />
      </label>)}</div>
    </div>;
  }
  return <>{position && axes('position', position)}{axes('rotation', rotation)}</>;
}
