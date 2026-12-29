import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { clipFor, playerData } from '../../../state/puppetPlayer';
import type { PlayerSettings } from '../../../state/storyboard';
import type { Sequence } from '../../../state/puppetProject';
import { download } from '../../molecules/PuppetFiles/download';
import { Button } from '../../atoms/Button/Button';
import { PuppetPlayer } from '../PuppetPlayer/PuppetPlayer';
import './PlayerExport.css';

interface Props {
  sequence: Sequence;
  aspect: number;
  close: () => void;
  save: (settings: PlayerSettings) => void;
}

const modes = { scroll: 'Scroll', tap: 'Click / tap', auto: 'Auto' } as const;

export function PlayerExport({ sequence, aspect, close, save }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const clip = useMemo(() => clipFor(sequence, aspect), [sequence, aspect]);
  const [settings, setSettings] = useState(clip.settings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const { mode, idle, anchor } = settings;
  const props = new Map<string, string>();
  for (const frame of clip.frames) {
    for (const p of frame.pose.props ?? []) props.set('prop:' + p.id, p.kind + ('text' in p ? ' · ' + p.text : ''));
  }
  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => panel.close();
  }, []);
  useEffect(() => { preview.current!.scrollTop = 0; }, [mode]);

  function finish() {
    if (settings !== clip.settings) save(settings);
    close();
  }
  async function exportPlayer() {
    setBusy(true);
    setError(false);
    try {
      const { default: source } = await import('virtual:puppet-player-source');
      if (!dialog.current?.open) return;
      const data = playerData({ ...clip, settings });
      const file = new Blob([`"use client";
// Install three@0.170.0 in your React project. Import AstroGuide from "./AstroGuide".
// <AstroGuide /> uses your sequence settings. Override mode with "scroll", "tap" or "auto".
// Pass a React child for the selected HTML anchor, e.g. <AstroGuide><a href="#work">Work</a></AstroGuide>.
`, source, `
const __astroData = ${data};
const __astroClip = JSON.parse(__astroData.data, (key, value) => key === "image" ? __astroData.images[value] : value);
`], { type: 'text/javascript' });
      download(file, 'AstroGuide.jsx');
      finish();
    } catch { setError(true); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} className="sd-player-export" aria-labelledby="sd-player-heading" onCancel={close}>
    <header>
      <h2 id="sd-player-heading">React player</h2>
      <span title={sequence.name}>{sequence.name}</span>
      <Button label="Close" kind="quiet" onClick={close} />
    </header>
    <div className="sd-player-layout">
      <div className="sd-player-demo">
        <div className="sd-player-bounds" style={{ '--aspect': clip.aspect } as CSSProperties}>
          <div className="sd-player-preview" ref={preview}>
            <PuppetPlayer clip={clip} {...settings}>
              <span className="sd-player-anchor">Your link ↗</span>
            </PuppetPlayer>
          </div>
        </div>
        <p>{clip.frames.length === 1 ? 'Capture another pose to animate.' : mode === 'scroll' ?
          'Scroll over the preview to scrub.' : mode === 'tap' ? 'Click or tap to advance.' : 'Click or tap to replay.'}</p>
      </div>
      <section>
        <strong>Playback</strong>
        <div className="sd-player-modes" role="group" aria-label="Playback mode">
          {(Object.keys(modes) as PlayerSettings['mode'][]).map(key => <Button key={key} label={modes[key]}
            kind="quiet" pressed={mode === key} onClick={() => setSettings({ ...settings, mode: key })} />)}
        </div>
        {mode !== 'scroll' && <label><input type="checkbox" checked={idle}
          onChange={e => setSettings({ ...settings, idle: e.target.checked })} />Return to first pose</label>}
        <label htmlFor="sd-player-anchor">HTML anchor</label>
        <select id="sd-player-anchor" value={anchor} onChange={e => setSettings({ ...settings, anchor: e.target.value })}>
          <option value="">None</option>
          <option value="leftHand">Left hand</option>
          <option value="rightHand">Right hand</option>
          {[...props].map(([id, name], i) => <option key={id} value={id}>{i + 1} · {name}</option>)}
        </select>
        <p>Attach a link or button to this point.</p>
        <strong>In your React app</strong>
        <code>npm install three@0.170.0</code>
        <code>{"import AstroGuide from './AstroGuide'"}</code>
        <code>{anchor ? '<AstroGuide>\n  <a href="#work">Work</a>\n</AstroGuide>' : '<AstroGuide />'}</code>
      </section>
    </div>
    <footer>
      {error && <span role="alert">Couldn’t load the player. Try again.</span>}
      <Button label="Save settings" onClick={finish} />
      <Button kind="solid" label={busy ? 'Preparing…' : 'Download JSX'} glyph="download" disabled={busy} onClick={exportPlayer} />
    </footer>
  </dialog>;
}
