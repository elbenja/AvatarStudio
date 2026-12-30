import { useEffect, useReducer, useState } from 'react';
import type { CharacterId } from '../avatar/catalog';
import type { Pose } from '../avatar/puppet/model';
import type { Board } from './storyboard';
import { imageTable } from './props';
import { createProject, loadProject, saveProject, switchCharacter, updateBoard, type Project } from './puppetProject';

const storage = 'sd-puppet-v3';
const historyLimit = 80;
interface History {
  project?: Project;
  past: Project[];
  future: Project[];
}
type Action =
  | { type: 'mount'; character: CharacterId; home: Pose }
  | { type: 'change'; project: Project }
  | { type: 'edit'; board: Board }
  | { type: 'pose'; draft: Pose }
  | { type: 'undo' | 'redo' };

// Compare small image IDs instead of copying base64 data into both strings.
function samePose(a: Pose, b: Pose) {
  const { index } = imageTable();
  const encode = (key: string, value: unknown) => key === 'image' && typeof value === 'string' ? index(value) : value;
  return JSON.stringify(a, encode) === JSON.stringify(b, encode);
}

export function projectReducer(state: History, action: Action): History {
  const { project, past, future } = state;
  if (!project) {
    if (action.type !== 'mount') return state;
    const board = { draft: action.home, frames: [], index: -1 };
    return { ...state, project: createProject(board, action.character) };
  }
  const board = project.sequences[project.active];
  let next: Project;
  switch (action.type) {
    case 'undo':
      if (!past.length) return state;
      return { project: past.at(-1), past: past.slice(0, -1), future: [...future, project] };
    case 'redo':
      if (!future.length) return state;
      return { project: future.at(-1), past: [...past, project], future: future.slice(0, -1) };
    case 'mount':
      if (board.character === action.character) return state;
      next = switchCharacter(project, action.character, action.home);
      break;
    case 'pose':
      if (samePose(action.draft, board.draft)) return state;
      next = updateBoard(project, { ...board, draft: action.draft });
      break;
    case 'edit':
      next = updateBoard(project, action.board);
      break;
    case 'change':
      next = action.project;
      break;
  }
  return { project: next, past: [...past, project].slice(-historyLimit), future: [] };
}

function readAutosave() {
  try {
    const raw = localStorage.getItem(storage) ?? localStorage.getItem('sd-puppet-astro-v2') ?? localStorage.getItem('sd-puppet-astro-v1');
    return { project: raw ? loadProject(raw) : undefined, saved: true };
  } catch { return { project: undefined, saved: false }; }
}

export function usePuppetProject() {
  const [initial] = useState(readAutosave);
  const [{ project, past, future }, dispatch] = useReducer(projectReducer, { project: initial.project, past: [], future: [] });
  const [status, setStatus] = useState(initial.saved ? 'Saved locally' : 'Autosave unavailable');
  const edited = !!(past.length || future.length);
  useEffect(() => {
    // Batch rapid slider and text edits. Never replace an unreadable save on mount.
    if (!project || !edited) return;
    setStatus('Saving…');
    function cancel() {
      clearTimeout(timer);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    }
    const flush = () => {
      cancel();
      try {
        localStorage.setItem(storage, saveProject(project));
        setStatus('Saved locally');
      } catch { setStatus('Autosave unavailable'); }
    };
    function onVisibility() { if (document.hidden) flush(); }
    const timer = window.setTimeout(flush, 200);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return cancel;
  }, [project, edited]);
  return { project, status, dispatch, canUndo: !!past.length, canRedo: !!future.length };
}
