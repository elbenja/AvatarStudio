import { useEffect, useRef } from 'react';
import { Studio } from './pages/Studio';
import { GetYoursPage } from './pages/GetYours';
import { trackPage } from './analytics';
import { characterFromPath, GET_YOURS_PATH, usePath } from './router';

/** Both pages, index.html and get-yours.html, start here: the path picks which one shows. */
export function App() {
  const path = usePath();
  const getYours = path === GET_YOURS_PATH;
  // GoatCounter counts the page the document opened on; the ones reached in place are counted here.
  const counted = useRef(path);
  useEffect(() => {
    document.title = getYours ? 'Get Yours · Avatar Studio' : 'Avatar Studio · Silverdesk Lab';
    if (counted.current === path) return;
    counted.current = path;
    trackPage();
  }, [path, getYours]);
  return getYours ? <GetYoursPage /> : <Studio linkedCharacter={characterFromPath(path)} />;
}
