import type { Editor } from '../../../avatar/puppet/editor';
import type { Sequence } from '../../../state/puppetProject';

export async function exportSequence(format: 'pdf' | 'html', name: string, sequence: Sequence,
  editor: Editor, progress: (count: number) => void, signal: AbortSignal) {
  const images: string[] = [];
  for (const [i, frame] of sequence.frames.entries()) {
    progress(i + 1);
    await new Promise(resolve => requestAnimationFrame(resolve));
    signal.throwIfAborted();
    images.push(editor.still(frame.pose));
  }
  if (format === 'pdf') {
    const { storyboardPDF } = await import('./storyboardPDF');
    return storyboardPDF(name, sequence, images);
  }
  return slides(name + ' · ' + sequence.name, images);
}

// Only rendered JPEGs and a plain-text title leave the editor.
function slides(title: string, images: string[]) {
  const safe = title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return new Blob([`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safe}</title>
<style>
body{margin:0;height:100dvh;display:grid;grid-template-rows:minmax(0,1fr) auto;background:#17181b;color:white;font:14px system-ui}
button{border:0;background:transparent;color:inherit;cursor:pointer;font:inherit;padding:0}
button:focus-visible{outline:2px solid #90b9ff;outline-offset:-3px}
img{display:block;width:100%;height:100%;object-fit:contain}
nav{display:flex;align-items:center;justify-content:center;gap:18px;padding:12px}
nav button{padding:0 14px;border-radius:10px;background:#323438;height:44px}
button:disabled{opacity:.4;cursor:default}
strong{margin-right:auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media(max-width:560px){strong{display:none}}
</style>
<button id="stage" aria-label="Advance presentation"><img alt=""></button>
<nav><strong>${safe}</strong><button id="back">Previous</button><span aria-live="polite"></span><button id="next">Next</button></nav>
<script>
const images=${JSON.stringify(images)};
const back=document.querySelector('#back'),next=document.querySelector('#next');
let i=0;
function show(n){
  i=Math.max(0,Math.min(n,images.length-1));
  const image=document.querySelector('img');
  image.src=images[i];
  image.alt='Capture '+(i+1);
  document.querySelector('span').textContent=(i+1)+' / '+images.length;
  back.disabled=i===0;
  next.disabled=i===images.length-1;
}
back.onclick=()=>show(i-1);
next.onclick=()=>show(i+1);
document.querySelector('#stage').onclick=()=>show((i+1)%images.length);
document.onkeydown=e=>{
  if(e.key==='ArrowRight')show(i+1);
  if(e.key==='ArrowLeft')show(i-1);
};
show(0);
</script></html>`], { type: 'text/html' });
}
