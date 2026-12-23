import { useMemo } from 'react';
import { characterById, type Character } from '../avatar/characters';
import type { CharacterId, Mood, Motion } from '../avatar/types';
import { useDownloads, type SaveState } from '../hooks/useDownloads';
import { usePrefersReducedMotion } from '../hooks/useMediaQuery';
import { useStudio, type StudioState } from './studio';
import { track } from '../analytics';
import { characterUrl, navigate } from '../router';

/** What a layout template receives: the state, named actions, and the downloads. Templates own no studio state. */
export interface StudioController {
  state: StudioState & { who: CharacterId };
  character: Character;
  actions: {
    setWho: (id: CharacterId) => void;
    setMood: (mood: Mood) => void;
    nextMood: () => void;
    setMotion: (motion: Motion) => void;
    setSpeed: (v: number) => void;
    setTurn: (v: number) => void;
    resetView: () => void;
    togglePause: () => void;
  };
  downloads: { png: SaveState; html: SaveState; savePng: () => void; saveHtml: () => void };
}

/** A layout template: the controller, plus whether the stage may start its 3D yet. */
export type StudioTemplateProps = StudioController & { live?: boolean };

export function useStudioController(character: Character, onDownloaded?: () => void): StudioController {
  const calm = usePrefersReducedMotion();
  const [state, dispatch] = useStudio(calm);
  const downloads = useDownloads(character, onDownloaded);

  const actions = useMemo<StudioController['actions']>(() => ({
    setWho: (who) => {
      const { slug } = characterById(who);
      track('pick', slug);
      navigate(characterUrl(slug));
    },
    setMood: (mood) => dispatch({ type: 'mood', mood }),
    nextMood: () => dispatch({ type: 'nextMood' }),
    setMotion: (motion) => dispatch({ type: 'motion', motion }),
    setSpeed: (speed) => dispatch({ type: 'speed', speed }),
    setTurn: (turn) => dispatch({ type: 'turn', turn }),
    resetView: () => dispatch({ type: 'turn', turn: 0 }),
    togglePause: () => dispatch({ type: 'togglePause' }),
  }), []);

  return { state: { ...state, who: character.id }, character, actions, downloads };
}
