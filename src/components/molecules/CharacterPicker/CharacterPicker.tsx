import { useEffect, useRef, useState } from 'react';
import { CHARACTERS } from '../../../avatar/characters';
import type { CharacterId } from '../../../avatar/types';
import { CharacterTile } from '../../atoms/CharacterTile/CharacterTile';
import { Section } from '../../atoms/Section/Section';
import './CharacterPicker.css';

export interface CharacterPickerProps {
  who: CharacterId;
  onPick: (id: CharacterId) => void;
  /** One row that scrolls sideways on a phone sheet; a two-column grid in the sidebar. */
  row?: boolean;
  /** The sidebar can fold it away; a phone sheet shows it whole. */
  collapsible?: boolean;
}

export function CharacterPicker({ who, onPick, row, collapsible = true }: CharacterPickerProps) {
  const listRef = useRef<HTMLDivElement>(null);
  // Which ends of the row have tiles out of view: those ends fade.
  const [more, setMore] = useState({ before: false, after: false });

  useEffect(() => {
    const list = listRef.current;
    if (!row || !list) return;
    const read = () => {
      const before = list.scrollLeft > 1;
      const after = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
      setMore((m) => (m.before === before && m.after === after ? m : { before, after }));
    };
    read();
    list.addEventListener('scroll', read, { passive: true });
    const resize = new ResizeObserver(read);
    resize.observe(list);
    return () => { list.removeEventListener('scroll', read); resize.disconnect(); };
  }, [row]);

  // The picked tile is brought whole into the row.
  useEffect(() => {
    const list = listRef.current;
    const tile = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !list || !tile) return;
    const start = tile.offsetLeft;
    const end = start + tile.offsetWidth;
    if (start < list.scrollLeft) list.scrollTo({ left: start });
    else if (end > list.scrollLeft + list.clientWidth) list.scrollTo({ left: end - list.clientWidth });
  }, [row, who]);

  const className = 'sd-chars' + (row ? ' sd-chars--row' : '') + (more.before ? ' has-before' : '') + (more.after ? ' has-after' : '');
  return (
    <Section title="Character" collapsible={collapsible}>
      <div ref={listRef} className={className}>
        {CHARACTERS.map((c) => (
          <CharacterTile key={c.id} character={c} on={c.id === who} slim={row} onPick={(picked) => onPick(picked.id)} />
        ))}
      </div>
    </Section>
  );
}
