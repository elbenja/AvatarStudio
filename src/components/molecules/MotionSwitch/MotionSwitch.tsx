import type { Character } from '../../../avatar/characters';
import type { Motion } from '../../../avatar/types';
import { Button } from '../../atoms/Button/Button';
import type { Glyph } from '../../atoms/Icon/Icon';
import { Section, Well } from '../../atoms/Section/Section';
import './MotionSwitch.css';

export interface MotionSwitchProps {
  motion: Motion;
  /** The selected character's move, such as Pipo's "Trot". */
  moveLabel: Character['moveLabel'];
  onChange: (motion: Motion) => void;
  /** Side by side on a phone sheet; stacked in the sidebar. */
  row?: boolean;
  /** The sidebar can fold it away; a phone sheet shows it whole. */
  collapsible?: boolean;
}

/** Three toggles that act as one choice: standing still, the character's move, or its dance. */
export function MotionSwitch({ motion, moveLabel, onChange, row, collapsible = true }: MotionSwitchProps) {
  const choices: Array<{ motion: Motion; glyph: Glyph; label: string }> = [
    { motion: 'idle', glyph: 'idle', label: 'Idle' },
    { motion: 'move', glyph: 'walk', label: moveLabel },
    { motion: 'dance', glyph: 'note', label: 'Dance' },
  ];
  return (
    <Section title="Motion" collapsible={collapsible}>
      <Well>
        <div className={row ? 'sd-moves sd-moves--row' : 'sd-moves'} role="group" aria-label="Movement">
          {choices.map((c) => (
            <Button key={c.motion} kind={c.motion === motion ? 'solid' : 'soft'} glyph={c.glyph} label={c.label} wide pressed={c.motion === motion} onClick={() => onChange(c.motion)} />
          ))}
        </div>
      </Well>
    </Section>
  );
}
