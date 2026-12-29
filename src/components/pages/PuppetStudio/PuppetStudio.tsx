import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Logo } from '../../molecules/Logo/Logo';
import { createEditor, type Editor, type Inspection, type Tool } from '../../../avatar/puppet/editor';
import { chains, movable, names, type Joint, type OnionLayer, type Pose } from '../../../avatar/puppet/model';
import { duration, insertPreview, onionPoses, sample, type Board, type OnionSettings } from '../../../state/storyboard';
import { loadProject, saveProject } from '../../../state/puppetProject';
import { PuppetFiles } from '../../molecules/PuppetFiles/PuppetFiles';
import { Button } from '../../atoms/Button/Button';
import { OrbitLoader } from '../../atoms/OrbitLoader/OrbitLoader';
import { FrameInspector, type Guides } from '../../organisms/FrameInspector/FrameInspector';
import { PropInspector } from '../../organisms/PropInspector/PropInspector';
import { PoseInspector } from '../../organisms/PoseInspector/PoseInspector';
import { Storyboard } from '../../organisms/Storyboard/Storyboard';
import './PuppetStudio.css';

const handles: Joint[] = ['head', 'body', ...chains.flatMap(([, middle, end]) => [middle, end])];
const tools = { Pose: 'idle', Move: 'turn', Rotate: 'curve', View: 'image' } as const;
const panels = ['Astro', 'Props', 'Frame'] as const;
const storage = 'sd-puppet-astro-v1';

export function PuppetStudio() {
  const box = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<Editor>();
  const [info, setInfo] = useState<Inspection>();
  const [error, setError] = useState('');
  const [joint, select] = useState<Joint>('body');
  const [tool, setTool] = useState<Tool>('Pose');
  const [locked, setLock] = useState(false);
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<typeof panels[number]>('Astro');
  const [propId, setPropId] = useState('');
  const [loading, setLoading] = useState(false);
  const [guides, setGuides] = useState<Guides>({ 'Rule of thirds': false, 'Center lines': false, 'Safe area': false });
  const [onion, setOnion] = useState<OnionSettings>({ enabled: false, previous: 30, next: 30 });
  const previousCanvas = useRef<HTMLCanvasElement>(null);
  const nextCanvas = useRef<HTMLCanvasElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState<number | null>(null);
  const [board, setBoard] = useState<Board>();
  const current = useRef<Board | undefined>(undefined);
  const past = useRef<Board[]>([]), future = useRef<Board[]>([]);
  const [saved, setSaved] = useState(true);
  const preview = time !== null;
  const { previous, next } = board && !preview ? onionPoses(board, onion) : {};

  const canvas = board?.canvas ?? { color: '#eef0f3' };
  const ratio = canvas.width && canvas.height ? canvas.width / canvas.height : undefined;
  const props = info?.pose.props ?? [];
  const prop = props.find(p => p.id === propId) ?? props[0];
  const activeId = panel === 'Props' ? prop?.id ?? '' : undefined;

  function changePanel(next: typeof panels[number]) {
    setPanel(next);
    setTool(next === 'Astro' ? 'Pose' : next === 'Props' && props.length ? 'Move' : 'View');
  }
  function pick(id: string) {
    setPropId(id);
    setTool('Move');
  }
  function seek(seconds: number | null) {
    setPlaying(false);
    setTime(seconds);
  }
  function show(next: Board) {
    current.current = next;
    setBoard(next);
    seek(null);
  }
  function edit(next: Board) {
    if (current.current) past.current = [...past.current.slice(-79), current.current];
    future.current = [];
    show(next);
  }
  function history(redo: boolean) {
    const next = (redo ? future : past).current.pop();
    if (!next || !current.current) return;
    (redo ? past : future).current.push(current.current);
    show(next);
  }
  useEffect(() => {
    let instance: Editor | undefined;
    const start = requestAnimationFrame(() => {
      try {
        instance = createEditor(box.current!, () => {
          if (instance) setInfo(instance.inspect());
        }, (draft: Pose) => {
          const prior = current.current;
          if (prior && JSON.stringify(draft) !== JSON.stringify(prior.draft)) edit({ ...prior, draft });
        }, pick);
        setEditor(instance);
        let initial: Board = { draft: instance.model.home, frames: [], index: -1 };
        try {
          const raw = localStorage.getItem(storage);
          if (raw) {
            const data = loadProject(raw, instance.model.home);
            instance.restore(data.draft);
            initial = data;
          }
        } catch { instance.restore(initial.draft); }
        show(initial);
      } catch (err) {
        console.error(err);
        setError('Astro could not load. Check that WebGL is enabled, then reload.');
      }
    });
    return () => { cancelAnimationFrame(start); instance?.dispose(); };
  }, []);
  useEffect(() => {
    if (!board) return;
    try {
      localStorage.setItem(storage, saveProject(board));
      setSaved(true);
    } catch { setSaved(false); }
  }, [board]);
  useEffect(() => {
    editor?.configure(joint, tool, locked, preview, activeId);
  }, [editor, joint, tool, locked, preview, activeId]);
  useEffect(() => {
    if (!editor || !board) return;
    setError('');
    editor.model.background(canvas.color);
    const pending = editor.model.props.prepare(board);
    setLoading(!!pending);
    if (!pending) return;
    let live = true;
    pending.then(() => { if (live) setLoading(false); }, () => {
      if (live) { setLoading(false); setError('A prop image could not be loaded. Replace it in Props.'); }
    });
    return () => { live = false; };
  }, [editor, board, canvas.color]);
  useEffect(() => {
    if (!editor || !board) return;
    editor.restore(time === null ? board.draft : sample(board.frames, time));
  }, [editor, board, time, loading]);
  useEffect(() => {
    if (!editor || !box.current || (!previous && !next)) return;
    const layers: OnionLayer[] = [];
    if (previous && previousCanvas.current) layers.push({ pose: previous, overlay: previousCanvas.current });
    if (next && nextCanvas.current) layers.push({ pose: next, overlay: nextCanvas.current });
    // Only a new neighbour or viewport size needs another 3D render. Opacity is CSS.
    const observer = new ResizeObserver(() => editor.model.drawOnions(layers));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [editor, previous, next]);
  useEffect(() => {
    if (!board || !playing) return;
    const total = duration(board.frames);
    let start: number | undefined, id: number;
    const tick = (now: number) => {
      start ??= now - (time ?? 0) * 1000;
      const elapsed = (now - start) / 1000;
      setTime(Math.min(total, elapsed));
      if (elapsed >= total) setPlaying(false);
      else id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, board]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'Escape' && !document.querySelector(':popover-open')) { seek(null); setOpen(false); changePanel('Astro'); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        history(e.shiftKey);
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  function capture(overwrite: boolean) {
    if (!board || !editor) return;
    if (time !== null) {
      // Apply the exact scrub time, including any pin corrections, before copying the pose.
      editor.restore(sample(board.frames, time));
      edit({ ...board, ...insertPreview(board.frames, time, editor.model.snapshot(), editor.image(true)) });
      return;
    }
    const frames = board.frames.slice();
    const index = board.index + (overwrite ? 0 : 1);
    const timing = overwrite ? frames[index] : { hold: 0.5, seconds: 1, ease: 'Smooth' as const };
    const draft = editor.model.snapshot();
    frames.splice(index, overwrite ? 1 : 0, { ...timing, reference: board.reference, pose: draft, image: editor.image(true) });
    edit({ ...board, draft, frames, index });
  }
  function exportImage() {
    if (!editor) return;
    const link = document.createElement('a');
    link.href = editor.image();
    link.download = 'astro-pose.png';
    link.click();
  }
  const ready = editor && info && board;
  return (
    <main className="sd-puppet">
      <header>
        <h1 className="sd-visually-hidden">Puppet Studio</h1>
        <Logo studio="Puppet Studio" />
        {ready && !preview && <PuppetFiles board={board} home={editor.model.home} edit={edit} />}
        {board && <span role="status" className={saved ? '' : 'sd-puppet-alert'}>{saved ? 'Saved locally' : 'Autosave unavailable'}</span>}
        <div className="sd-puppet-history">
          {[false, true].map(redo => <button key={String(redo)} aria-label={redo ? 'Redo' : 'Undo'}
            title={redo ? 'Redo' : 'Undo'} disabled={!(redo ? future : past).current.length} onClick={() => history(redo)}>
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"
              strokeWidth="1.7" style={{ transform: redo ? 'scaleX(-1)' : '' }}><path d="M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v2"/></svg>
          </button>)}
        </div>
        <Button label="Export PNG" glyph="download" kind="soft" disabled={!ready || loading} onClick={exportImage} />
      </header>
      <div className={'sd-puppet-work' + (preview ? ' sd-puppet-work--preview' : '') + (open ? ' sd-puppet-work--open' : '')}>
        <div className="sd-puppet-stage">
          <div className="sd-puppet-viewport" ref={box} aria-label="Astro posing viewport"
            style={ratio ? { '--ratio': ratio } as CSSProperties : undefined}>
            {!editor && !error && <OrbitLoader on />}
            {error && <p role="alert">{error}</p>}
            {board?.reference && !preview &&
              <img className="sd-puppet-ghost" alt="" src={board.reference.image} style={{ opacity: board.reference.opacity / 100, objectFit: 'contain' }} />}
            {previous && <canvas className="sd-puppet-onion sd-puppet-onion--previous" ref={previousCanvas} aria-hidden="true" style={{ opacity: onion.previous / 100 }} />}
            {next && <canvas className="sd-puppet-onion sd-puppet-onion--next" ref={nextCanvas} aria-hidden="true" style={{ opacity: onion.next / 100 }} />}
            {!preview && guides['Rule of thirds'] && <div className="sd-frame-guides" />}
            {!preview && guides['Center lines'] && <div className="sd-frame-guides sd-frame-guides--center" />}
            {!preview && guides['Safe area'] && <div className="sd-frame-safe" />}
            <div hidden={!ready || preview || tool !== 'Pose'}>
              {handles.map(key => <button key={key} data-joint={key} aria-label={names[key]} title={names[key]}
                aria-pressed={joint === key} className={info?.pose.pins[key] ? 'sd-pinned' : ''}
                onPointerDown={() => select(key)} onClick={() => select(key)} />)}
            </div>
          </div>
          {ready && !preview && <>
            <div className="sd-puppet-tools" role="group" aria-label="Tools">
              {(Object.keys(tools) as Tool[]).map(t => <Button key={t} label={t} glyph={tools[t]} kind="quiet"
                pressed={tool === t} disabled={panel === 'Props' && !prop && (t === 'Move' || t === 'Rotate')}
                onClick={() => {
                  if (t === 'Pose' || (panel === 'Frame' && t !== 'View')) setPanel('Astro');
                  if (t === 'Move' && panel !== 'Props' && !movable(joint)) select('body');
                  setTool(t);
                }} />)}
            </div>
            <Button className="sd-puppet-toggle" kind="float" label={open ? 'Close' : 'Inspector'} pressed={open}
              aria-expanded={open} onClick={() => setOpen(!open)} />
            <div className="sd-puppet-camera">
              <select aria-label="Camera view" value="" disabled={locked} onChange={e => editor.view(e.target.value)}>
                <option value="" disabled>Camera</option><option>Front</option><option>Side</option><option>Top</option>
              </select>
              <Button label={locked ? 'Unlock' : 'Lock'} kind="quiet" pressed={locked} onClick={() => setLock(!locked)} />
              <Button label="Reset camera" kind="quiet" disabled={locked} onClick={() => editor.view('Reset')} />
            </div>
            <span className="sd-puppet-hint">{locked ? 'Camera locked' : 'Drag to orbit · Right-drag to pan · Scroll to zoom'}</span>
          </>}
        </div>
        {ready && !preview && <aside className="sd-inspector" aria-label="Inspector">
          <div className="sd-inspector-tabs" role="group" aria-label="Inspector panels">
            {panels.map(name => <Button key={name} label={name} kind="quiet" pressed={panel === name}
              onClick={e => { changePanel(name); e.currentTarget.closest('aside')!.scrollTop = 0; }} />)}
          </div>
          {panel === 'Astro' && <PoseInspector editor={editor} info={info} joint={joint}
            select={key => { select(key); if (tool === 'Move' && !movable(key)) setTool('Rotate'); }} />}
          {panel === 'Props' && <PropInspector editor={editor} props={props} selected={prop} select={pick} />}
          {panel === 'Frame' && <FrameInspector canvas={canvas} change={canvas => edit({ ...board, canvas })}
            visible={guides} toggle={setGuides} />}
        </aside>}
      </div>
      {board && <Storyboard board={board} edit={edit} capture={capture} loading={loading} time={time} playing={playing}
        seek={seek} onion={onion} onOnion={setOnion}
        play={() => {
          if (!playing && (time === null || time >= duration(board.frames))) setTime(0);
          setPlaying(!playing);
        }} />}
    </main>
  );
}
