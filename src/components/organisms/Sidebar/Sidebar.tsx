import { characterById } from '../../../avatar/characters';
import type { CharacterId, Mood, Motion } from '../../../avatar/types';
import { GET_YOURS_URL } from '../../../config';
import { Button } from '../../atoms/Button/Button';
import { CharacterPicker } from '../../molecules/CharacterPicker/CharacterPicker';
import { EmotionPicker } from '../../molecules/EmotionPicker/EmotionPicker';
import { MotionSwitch } from '../../molecules/MotionSwitch/MotionSwitch';
import './Sidebar.css';

export interface SidebarProps {
  who: CharacterId;
  mood: Mood;
  motion: Motion;
  onWho: (id: CharacterId) => void;
  onMood: (mood: Mood) => void;
  onMotion: (motion: Motion) => void;
}

export function Sidebar({ who, mood, motion, onWho, onMood, onMotion }: SidebarProps) {
  return (
    <aside className="sd-side" aria-label="Character controls">
      <div className="sd-side-top">
        <Button href={GET_YOURS_URL} kind="solid" wide glyph="bag" glyphEnd="arrow" label="Get yours" />
      </div>
      <CharacterPicker who={who} onPick={onWho} />
      <EmotionPicker mood={mood} onPick={onMood} />
      <MotionSwitch motion={motion} moveLabel={characterById(who).moveLabel} onChange={onMotion} />
    </aside>
  );
}
