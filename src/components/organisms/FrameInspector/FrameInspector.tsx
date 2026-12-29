import type { CanvasSettings } from '../../../state/storyboard';
import { NumberField } from '../../atoms/NumberField/NumberField';
import './FrameInspector.css';

const presets = {
  'Desktop · 16:9': [16, 9], 'Tablet · 4:3': [4, 3], 'Mobile · 9:16': [9, 16], 'Square · 1:1': [1, 1],
};
export const guides = ['Rule of thirds', 'Center lines', 'Safe area'] as const;
export type Guides = Record<typeof guides[number], boolean>;

interface Props {
  canvas: CanvasSettings;
  change: (canvas: CanvasSettings) => void;
  visible: Guides;
  toggle: (next: Guides) => void;
}

export function FrameInspector({ canvas, change, visible, toggle }: Props) {
  const { width, height, color } = canvas;
  const preset = !width ? 'Fit viewport' : Object.entries(presets).find(([, [w, h]]) =>
    w === width && h === height)?.[0] ?? 'Custom';
  function dimension(key: 'width' | 'height', value: number) {
    const other = key === 'width' ? height! : width!;
    const n = Math.min(8192, other * 10, Math.max(Math.ceil(other / 10), Math.round(value)));
    change({ ...canvas, [key]: n });
  }
  return <>
    <section>
      <h2>Storyboard canvas</h2>
      <select aria-label="Aspect ratio" value={preset} onChange={e => {
        const value = e.target.value;
        if (value === 'Fit viewport') return change({ color });
        const [width, height] = value === 'Custom' ? [1440, 900] : presets[value as keyof typeof presets];
        change({ width, height, color });
      }}>
        <option>Fit viewport</option>
        {Object.keys(presets).map(name => <option key={name}>{name}</option>)}
        <option>Custom</option>
      </select>
      {preset === 'Custom' && <div className="sd-frame-size">
        <label>W<NumberField label="Frame width" value={width!} step={1} change={n => dimension('width', n)} /></label>
        <label>H<NumberField label="Frame height" value={height!} step={1} change={n => dimension('height', n)} /></label>
      </div>}
      <label>Background<input type="color" value={color} onChange={e => change({ ...canvas, color: e.target.value })} /></label>
      <p>Aspect ratio and background apply to the whole storyboard. PNGs use the viewport resolution.</p>
    </section>
    <section>
      <h2>Composition guides</h2>
      {guides.map(name => <label key={name}>{name}
        <input type="checkbox" role="switch" checked={visible[name]} onChange={e => toggle({ ...visible, [name]: e.target.checked })} />
      </label>)}
      <p>Guides and sketches are hidden in preview and exports.</p>
    </section>
  </>;
}
