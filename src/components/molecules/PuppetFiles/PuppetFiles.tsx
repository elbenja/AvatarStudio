import { useRef, useState } from 'react';
import { characterById } from '../../../avatar/characters';
import type { Editor } from '../../../avatar/puppet/editor';
import { createProject, loadProject, saveProject, updateBoard, type Project } from '../../../state/puppetProject';
import { download } from './download';
import { Button } from '../../atoms/Button/Button';
import { readImage } from '../../../state/props';
import { exportSequence } from './exportSequence';
import './PuppetFiles.css';

interface Props {
  project: Project;
  editor: Editor;
  change: (project: Project) => void;
  loading: boolean;
  present: () => void;
  openPlayer: () => void;
}

export function PuppetFiles({ project, editor, change, loading, present, openPlayer }: Props) {
  const input = useRef<HTMLInputElement>(null), sketch = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null), manager = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLDialogElement>(null);
  const exportJob = useRef<AbortController | null>(null);
  const [error, setError] = useState('');
  const [count, setCount] = useState(0);
  const { sequences, active } = project;
  const board = sequences[active];
  const ref = board.reference;
  const disabled = loading || !board.frames.length;
  const blank = { draft: editor.model.home, frames: [], index: -1 };
  const edit = (patch: Partial<typeof board>) => change(updateBoard(project, { ...board, ...patch }));
  function add(copy: boolean) {
    const name = copy ? board.name.slice(0, 57) + ' copy' : 'Sequence ' + (sequences.length + 1);
    const next = copy ? { ...board, name } : { ...blank, character: board.character, canvas: board.canvas, name };
    change({ ...project, active: sequences.length, sequences: [...sequences, next] });
  }
  function rename(field: HTMLInputElement, isProject: boolean) {
    const prior = isProject ? project.name : board.name;
    const name = field.value.trim() || prior;
    field.value = name;
    if (name === prior) return;
    if (isProject) change({ ...project, name });
    else change({ ...project, sequences: sequences.map((s, i) => i === active ? { ...s, name } : s) });
  }
  async function read(field: HTMLInputElement, isProject: boolean) {
    const file = field.files?.[0];
    if (!file) return;
    field.value = '';
    setError('');
    try {
      if (isProject) change(loadProject(await file.text()));
      else edit({ reference: { image: await readImage(file), opacity: 40 } });
      panel.current?.hidePopover();
    } catch {
      setError(isProject ? 'Choose a valid .puppet file.' : 'Choose a PNG, JPEG or WebP image.');
      panel.current?.showPopover();
    }
  }
  function save() {
    const file = new Blob([saveProject(project)], { type: 'application/json' });
    download(file, project.name + '.puppet');
    panel.current?.hidePopover();
  }
  async function deliver(format: 'pdf' | 'html') {
    const dialog = progress.current!;
    setError('');
    setCount(0);
    panel.current?.hidePopover();
    const job = new AbortController();
    exportJob.current = job;
    dialog.showModal();
    try {
      const file = await exportSequence(format, project.name, board, editor, setCount, job.signal);
      if (job.signal.aborted) return;
      download(file, project.name + ' - ' + board.name + '.' + format);
    } catch (err) {
      if (job.signal.aborted) return;
      console.error(err);
      setError('Export failed. Check your images and try again.');
      dialog.close();
      panel.current?.showPopover();
      return;
    }
    dialog.close();
  }
  return <>
    <Button label="File" kind="quiet" popoverTarget="sd-puppet-files" />
    <Button label={board.name} className="sd-sequence-name" kind="quiet" title={board.name}
      aria-label="Manage sequences" popoverTarget="sd-sequences" />
    <div ref={panel} id="sd-puppet-files" className="sd-puppet-files" popover="auto">
      <input ref={input} hidden type="file" accept=".puppet" onChange={e => read(e.currentTarget, true)} />
      <input ref={sketch} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e => read(e.currentTarget, false)} />
      <label>Project<input type="text" key={project.name} defaultValue={project.name} maxLength={64} aria-label="Project name"
        onBlur={e => rename(e.target, true)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>
      <p>Save a copy before switching projects.</p>
      <Button kind="quiet" label="New project" glyph="plus" onClick={() => { change(createProject(blank, board.character)); panel.current?.hidePopover(); }} />
      <Button kind="quiet" label="Open project…" glyph="folder" onClick={() => input.current?.click()} />
      <Button kind="quiet" label="Save .puppet" glyph="download" onClick={save} />
      <Button kind="quiet" label="Manage sequences…" glyph="layers" onClick={() => { panel.current?.hidePopover(); manager.current?.showPopover(); }} />
      <hr />
      <Button kind="quiet" label="Present" className="sd-file-present" disabled={disabled} onClick={present} />
      <Button kind="quiet" label="Export storyboard PDF" disabled={disabled} onClick={() => deliver('pdf')} />
      <Button kind="quiet" label="Export slides HTML" disabled={disabled} onClick={() => deliver('html')} />
      <Button kind="quiet" label="React player…" disabled={disabled}
        onClick={() => { panel.current?.hidePopover(); openPlayer(); }} />
      <p>Only PDFs include notes.</p>
      {error && <p role="alert">{error}</p>}
      <hr />
      <Button kind="quiet" label={ref ? 'Replace sketch…' : 'Import sketch…'} glyph="image" onClick={() => sketch.current?.click()} />
      {ref && <>
        <label>Sketch opacity
          <input type="range" value={ref.opacity} onChange={e => edit({ reference: { ...ref, opacity: Number(e.target.value) } })} />
        </label>
        <Button kind="quiet" label="Remove sketch" onClick={() => edit({ reference: undefined })} />
      </>}
      <p>Sketches appear only while editing.</p>
    </div>
    <div ref={manager} id="sd-sequences" className="sd-puppet-files" popover="auto">
      <strong>{project.name}</strong>
      {sequences.map((s, i) => <Button key={i} kind="quiet" pressed={i === active} label={s.name + ' · ' + characterById(s.character).name}
        glyphEnd={i === active ? 'check' : undefined} onClick={() => {
          if (i !== active) change({ ...project, active: i });
          manager.current?.hidePopover();
        }} />)}
      <hr />
      <label>Name<input type="text" key={active + board.name} defaultValue={board.name} maxLength={64} aria-label="Sequence name"
        onBlur={e => rename(e.target, false)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>
      <Button kind="quiet" glyph="plus" label="New sequence" onClick={() => add(false)} />
      <Button kind="quiet" label="Duplicate sequence" onClick={() => add(true)} />
      <Button kind="quiet" label="Remove sequence" disabled={sequences.length === 1} onClick={() =>
        change({ ...project, sequences: sequences.filter((_, i) => i !== active), active: Math.max(0, active - 1) })} />
    </div>
    <Button className="sd-header-present" kind="quiet" label="Present" disabled={disabled} onClick={present} />
    <dialog ref={progress} className="sd-export-progress" onCancel={() => exportJob.current?.abort()}>
      <span role="status">Rendering capture {count} of {board.frames.length}</span>
      <progress max={board.frames.length || 1} value={count} />
      <Button label="Cancel" onClick={() => { exportJob.current?.abort(); progress.current?.close(); }} />
    </dialog>
  </>;
}
