import type { Character } from '../../../avatar/characters';
import './CharacterTile.css';

export interface CharacterTileProps {
  character: Character;
  on: boolean;
  /** Narrower at the same height, for a row that shows more of them. */
  slim?: boolean;
  onPick: (character: Character) => void;
}

export function CharacterTile({ character, on, slim, onPick }: CharacterTileProps) {
  return (
    <button
      type="button"
      className={'sd-tile' + (slim ? ' sd-tile--slim' : '') + (on ? ' is-on' : '')}
      aria-pressed={on}
      aria-label={character.title}
      onClick={() => onPick(character)}
    >
      <img src={character.tile} alt="" width={240} height={240} decoding="async" />
      <span className="sd-tile-name" aria-hidden="true">{character.name}</span>
    </button>
  );
}
