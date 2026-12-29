import { useRef, useState } from 'react';
import type { Pose } from '../../../avatar/puppet/model';
import type { Board } from '../../../state/storyboard';
import { loadProject, saveProject } from '../../../state/puppetProject';
import { Button } from '../../atoms/Button/Button';
import './PuppetFiles.css';

interface Props {
  board: Board;
  home: Pose;
  edit: (board: Board) => void;
}

async function readSketch(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/webp', 0.88);
}

export function PuppetFiles({ board, home, edit }: Props) {
  const project = useRef<HTMLInputElement>(null), sketch = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const ref = board.reference;
  async function read(input: HTMLInputElement, isProject: boolean) {
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    setError('');
    try {
      if (isProject) edit(loadProject(await file.text(), home));
      else edit({ ...board, reference: { image: await readSketch(file), opacity: 40 } });
      panel.current?.hidePopover();
    } catch {
      setError(isProject ? 'Choose a valid Astro .puppet file.' : 'Choose a PNG, JPEG or WebP image.');
      panel.current?.showPopover();
    }
  }
  function save() {
    const file = new Blob([saveProject(board)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'astro-storyboard.puppet';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 4000);
    panel.current?.hidePopover();
  }
  return <>
    <Button label="File" kind="quiet" popoverTarget="sd-puppet-files" />
    <div ref={panel} id="sd-puppet-files" className="sd-puppet-files" popover="auto">
      <input ref={project} hidden type="file" accept=".puppet" onChange={e => read(e.currentTarget, true)} />
      <input ref={sketch} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e => read(e.currentTarget, false)} />
      <Button kind="quiet" label="Open project…" onClick={() => project.current?.click()} />
      <Button kind="quiet" label="Save .puppet" glyph="download" onClick={save} />
      <hr />
      <Button kind="quiet" label={ref ? 'Replace sketch…' : 'Import sketch…'} glyph="image" onClick={() => sketch.current?.click()} />
      {ref && <>
        <label>Sketch opacity
          <input type="range" value={ref.opacity} onChange={e => edit({ ...board, reference: { ...ref, opacity: Number(e.target.value) } })} />
        </label>
        <Button kind="quiet" label="Remove sketch" onClick={() => edit({ ...board, reference: undefined })} />
      </>}
      <p>Sketches stay with each capture and are hidden in playback and PNGs.</p>
      {error && <p role="alert">{error}</p>}
    </div>
  </>;
}
