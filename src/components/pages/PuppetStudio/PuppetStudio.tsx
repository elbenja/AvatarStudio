import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { puppets } from 'virtual:puppet-library';
import type { CharacterId } from '../../../avatar/catalog';
import { characterById } from '../../../avatar/characters';
import { Logo } from '../../molecules/Logo/Logo';
import { createEditor, type Editor, type Inspection, type Tool } from '../../../avatar/puppet/editor';
import { chains, movable, jointNames, selectableJoints, type Joint, type OnionLayer, type Pose } from '../../../avatar/puppet/model';
import { duration, insertPreview, locate, onionPoses, sample, type Board, type OnionSettings } from '../../../state/storyboard';
import { createProject, loadProject, saveProject, switchCharacter, updateBoard, type Project } from '../../../state/puppetProject';
import { PuppetFiles } from '../../molecules/PuppetFiles/PuppetFiles';
import { Button } from '../../atoms/Button/Button';
import { OrbitLoader } from '../../atoms/OrbitLoader/OrbitLoader';
import { FrameInspector, type Guides } from '../../organisms/FrameInspector/FrameInspector';
import { PropInspector } from '../../organisms/PropInspector/PropInspector';
import { PoseInspector } from '../../organisms/PoseInspector/PoseInspector';
import { PlayerExport } from '../../organisms/PlayerExport/PlayerExport';
import { PuppetPresentation } from '../../organisms/PuppetPresentation/PuppetPresentation';
import { Storyboard } from '../../organisms/Storyboard/Storyboard';
import './PuppetStudio.css';

const handles: Joint[] = ['head', 'body', ...chains.flatMap(([, middle, end]) => [middle, end])];
const tools = { Pose: 'idle', Move: 'turn', Rotate: 'curve', View: 'image' } as const;
const panels = ['Character', 'Props', 'Frame'] as const;
const storage = 'sd-puppet-v3';

function autosave() {
  try {
    const raw = localStorage.getItem(storage) ?? localStorage.getItem('sd-puppet-astro-v2') ?? localStorage.getItem('sd-puppet-astro-v1');
    return { project: raw ? loadProject(raw) : undefined, saved: true };
  } catch { return { project: undefined, saved: false }; }
}

export function PuppetStudio() {
  const box = useRef<HTMLDivElement>(null);
  const [initial] = useState(autosave);
  const [mounted, setEditor] = useState<Editor>();
  const [requested, setRequested] = useState<CharacterId>();
  const [info, setInfo] = useState<Inspection>();
  const [error, setError] = useState('');
  const [selected, select] = useState<Joint>('body');
  const [tool, setTool] = useState<Tool>('Pose');
  const [locked, setLock] = useState(false);
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<typeof panels[number]>('Character');
  const [propId, setPropId] = useState('');
  const [loading, setLoading] = useState(false);
  const [guides, setGuides] = useState<Guides>({ 'Rule of thirds': false, 'Center lines': false, 'Safe area': false });
  const [onion, setOnion] = useState<OnionSettings>({ enabled: false, previous: 30, next: 30 });
  const previousCanvas = useRef<HTMLCanvasElement>(null);
  const nextCanvas = useRef<HTMLCanvasElement>(null);
  const [player, setPlayer] = useState(false);
  const [presentationRatio, setPresentationRatio] = useState<number>();
  const [slide, setSlide] = useState<number>();
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState<number | null>(null);
  const [project, setProject] = useState<Project | undefined>(initial.project);
  const board = project?.sequences[project.active];
  const current = useRef(initial.project);
  const id = requested ?? board?.character ?? 'astronaut';
  const character = characterById(id);
  const names = jointNames(id);
  const available = selectableJoints(id);
  const joint = available.includes(selected) ? selected : 'body';
  const editor = mounted?.model.puppet.id === id ? mounted : undefined;
  const past = useRef<Project[]>([]), future = useRef<Project[]>([]);
  const [saved, setSaved] = useState(initial.saved);
  const preview = time !== null;
  const { previous, next } = board && !preview ? onionPoses(board, onion) : {};

  const canvas = board?.canvas ?? { color: '#eef0f3' };
  const presentation = presentationRatio !== undefined;
  const ratio = canvas.width && canvas.height ? canvas.width / canvas.height : presentationRatio;
  const props = info?.pose.props ?? [];
  const prop = props.find(p => p.id === propId) ?? props[0];
  const activeId = panel === 'Props' ? prop?.id ?? '' : undefined;

  function changePanel(next: typeof panels[number]) {
    setPanel(next);
    setTool(next === 'Character' ? 'Pose' : next === 'Props' && props.length ? 'Move' : 'View');
  }
  function pick(id: string) {
    setPropId(id);
    setTool('Move');
  }
  function seek(seconds: number | null) {
    setPlaying(false);
    setTime(seconds);
  }
  function step(index: number) {
    if (!board) return;
    const before = board.frames.slice(0, index);
    const prior = before.at(-1);
    seek(duration(before) + (prior && prior.ease !== 'Cut' ? prior.seconds : 0));
    setSlide(index);
  }
  function present() {
    if (!box.current) return;
    setPresentationRatio(box.current.clientWidth / box.current.clientHeight);
    step(0);
  }
  function exit() {
    setPresentationRatio(undefined);
    setSlide(undefined);
    seek(null);
  }
  function play() {
    if (!board) return;
    setSlide(undefined);
    if (!playing && (time === null || time >= duration(board.frames))) setTime(0);
    setPlaying(!playing);
  }
  function show(next: Project) {
    setRequested(undefined);
    current.current = next;
    setProject(next);
    seek(null);
  }
  function edit(board: Board) {
    if (current.current) changeProject(updateBoard(current.current, board));
  }
  function changeProject(next: Project) {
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
    let live = true;
    setError('');
    setEditor(undefined);
    const start = requestAnimationFrame(async () => {
      try {
        const puppet = await puppets[id].model();
        if (!live) return;
        instance = createEditor(box.current!, puppet, () => {
          if (instance) setInfo(instance.inspect());
        }, (draft: Pose) => {
          const prior = current.current?.sequences[current.current.active];
          if (prior && JSON.stringify(draft) !== JSON.stringify(prior.draft)) edit({ ...prior, draft });
        }, pick);
        const draft = instance.model.home;
        const prior = current.current;
        if (!prior) show(createProject({ draft, frames: [], index: -1 }, id));
        else if (prior.sequences[prior.active].character !== id) changeProject(switchCharacter(prior, id, draft));
        setInfo(instance.inspect());
        setEditor(instance);
      } catch (err) {
        if (!live) return;
        console.error(err);
        setError(character.name + ' could not load. Check WebGL and reload.');
        setRequested(undefined);
      }
    });
    return () => { live = false; cancelAnimationFrame(start); instance?.dispose(); };
  }, [id]);
  useEffect(() => {
    // Leave the previous autosave untouched until the first edit or import.
    if (!project || (!past.current.length && !future.current.length)) return;
    try {
      localStorage.setItem(storage, saveProject(project));
      setSaved(true);
    } catch { setSaved(false); }
  }, [project]);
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
    editor.restore(time === null ? board.draft : slide !== undefined ? board.frames[slide].pose : sample(board.frames, time));
  }, [editor, board, time, slide, loading]);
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
    if (presentation) return;
    function key(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement ||
        document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape' && !document.querySelector(':popover-open')) { seek(null); setOpen(false); changePanel('Character'); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        history(e.shiftKey);
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [presentation]);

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
    link.download = character.slug + '-pose.png';
    link.click();
  }
  const ready = editor && info && board && project;
  return (
    <main className={'sd-puppet' + (presentation ? ' sd-puppet--present' : '')}>
      {!presentation && <header>
        <h1 className="sd-visually-hidden">Puppet Studio</h1>
        <Logo studio="Puppet Studio" />
        {ready && !preview && <PuppetFiles project={project} editor={editor} change={changeProject} loading={loading} present={present} openPlayer={() => setPlayer(true)} />}
        {board && <span role="status" className={saved ? '' : 'sd-puppet-alert'}>{saved ? 'Saved locally' : 'Autosave unavailable'}</span>}
        <div className="sd-puppet-history">
          {[false, true].map(redo => <button key={String(redo)} aria-label={redo ? 'Redo' : 'Undo'}
            title={redo ? 'Redo' : 'Undo'} disabled={!(redo ? future : past).current.length} onClick={() => history(redo)}>
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"
              strokeWidth="1.7" style={{ transform: redo ? 'scaleX(-1)' : '' }}><path d="M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v2"/></svg>
          </button>)}
        </div>
        <Button label="Export PNG" glyph="download" kind="soft" disabled={!ready || loading} onClick={exportImage} />
      </header>}
      <div className={'sd-puppet-work' + (preview ? ' sd-puppet-work--preview' : '') + (open ? ' sd-puppet-work--open' : '')}>
        <div className="sd-puppet-stage">
          <div className="sd-puppet-viewport" ref={box} aria-label={character.name + ' posing viewport'}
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
              {handles.filter(key => available.includes(key)).map(key => <button key={key} data-joint={key} aria-label={names[key]} title={names[key]}
                aria-pressed={joint === key} className={info?.pose.pins[key] ? 'sd-pinned' : ''}
                onPointerDown={() => select(key)} onClick={() => select(key)} />)}
            </div>
          </div>
          {ready && !preview && <>
            <div className="sd-puppet-tools" role="group" aria-label="Tools">
              {(Object.keys(tools) as Tool[]).map(t => <Button key={t} label={t} glyph={tools[t]} kind="quiet"
                pressed={tool === t} disabled={panel === 'Props' && !prop && (t === 'Move' || t === 'Rotate')}
                onClick={() => {
                  if (t === 'Pose' || (panel === 'Frame' && t !== 'View')) setPanel('Character');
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
          {panel === 'Character' && <PoseInspector key={id} editor={editor} info={info} joint={joint}
            captured={!!board.frames.length} choose={next => { select('body'); setTool('Pose'); setRequested(next); }}
            select={key => { select(key); if (tool === 'Move' && !movable(key)) setTool('Rotate'); }} />}
          {panel === 'Props' && <PropInspector editor={editor} props={props} selected={prop} select={pick} />}
          {panel === 'Frame' && <FrameInspector canvas={canvas} change={canvas => edit({ ...board, canvas })}
            visible={guides} toggle={setGuides} />}
        </aside>}
      </div>
      {board && (presentation && time !== null ?
        <PuppetPresentation sequence={board} index={slide ?? locate(board.frames, time).index}
          playing={playing} step={step} play={play} exit={exit} /> :
        <Storyboard board={board} edit={edit} capture={capture} loading={loading || !editor} time={time} playing={playing}
          seek={seek} onion={onion} onOnion={setOnion} play={play} />)}
      {player && ready && <PlayerExport puppet={editor.model.puppet} sequence={board} aspect={editor.model.api.camera.aspect}
        close={() => setPlayer(false)} save={settings => edit({ ...board, player: settings })} />}
    </main>
  );
}
