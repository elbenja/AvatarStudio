import { useCallback, useId, useRef, useState } from 'react';
import { track } from '../../../analytics';
import { Button } from '../../atoms/Button/Button';
import { Popover } from '../Popover/Popover';
import './StartVoice.css';

const TALKING = `${import.meta.env.BASE_URL}characters/glace-talk-cutout.webp`;

/** Voice chat isn't built yet: the button opens a popover that says what it will be. */
export function StartVoice() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const popId = useId();
  const close = useCallback(() => setOpen(false), []);

  return (
    <div className="sd-voice">
      {open && (
        <div id={popId}>
          <Popover
            title="Voice Chat"
            trigger={trigger}
            onClose={close}
            media={<img src={TALKING} alt="" width={158} height={190} />}
            actions={<Button kind="float" label="Got it" onClick={close} />}
          >
            It talks, listens, and reacts. Coming soon.
          </Popover>
        </div>
      )}
      <Button
        ref={trigger}
        kind="go"
        size="lg"
        glyph="mic"
        label="Start Voice"
        badge="Soon"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        onClick={() => { if (!open) track('voice-open'); setOpen((o) => !o); }}
      />
    </div>
  );
}
