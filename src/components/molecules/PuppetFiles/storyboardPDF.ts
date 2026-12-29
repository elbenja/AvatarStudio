import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { Sequence } from '../../../state/puppetProject';
import { duration } from '../../../state/storyboard';

const ink = rgb(0.1, 0.1, 0.12), muted = rgb(0.35, 0.37, 0.42), blue = rgb(0.12, 0.35, 0.81);
const seconds = (n: number) => Number(n.toFixed(3)) + 's';

function lines(text: string, width: number, measure: (s: string) => number) {
  const result: string[] = [];
  let line = '';
  for (const char of text.replace(/\s+/g, ' ')) {
    if (measure(line + char) > width) {
      const space = line.lastIndexOf(' ');
      const cut = space > 0 ? space : line.length;
      result.push(line.slice(0, cut));
      line = line.slice(cut).trimStart();
    }
    line += char;
  }
  return [...result, line];
}

// Keep standard text searchable. Use the browser's font fallback for other scripts.
async function label(page: PDFPage, font: PDFFont, text: string, x: number, y: number,
  width: number, size: number, rows: number) {
  const supported = new Set(font.getCharacterSet());
  const plain = text.replace(/\s+/g, ' ');
  const native = [...plain].every(c => supported.has(c.codePointAt(0)!));
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const face = (n: number) => (font.name.endsWith('Bold') ? 'bold ' : '') + n + 'px Arial, sans-serif';
  function wrap() {
    ctx.font = face(size);
    return lines(plain, width, s => native ? font.widthOfTextAtSize(s, size) : ctx.measureText(s).width);
  }
  let parts = wrap();
  while (parts.length > rows && size > 4) { size -= 0.5; parts = wrap(); }
  if (native) {
    parts.forEach((line, i) => page.drawText(line, { x, y: y - i * size * 1.4, font, size, color: ink }));
    return;
  }
  const height = (parts.length + 0.2) * size * 1.4;
  canvas.width = Math.ceil(width * 3);
  canvas.height = Math.ceil(height * 3);
  ctx.scale(3, 3);
  ctx.fillStyle = '#19191f';
  ctx.font = face(size);
  parts.forEach((line, i) => ctx.fillText(line, 0, size + i * size * 1.4));
  page.drawImage(await page.doc.embedPng(canvas.toDataURL()), { x, y: y + size - height, width, height });
}

export async function storyboardPDF(name: string, sequence: Sequence, images: string[]) {
  const doc = await PDFDocument.create();
  doc.setTitle(name + ' · ' + sequence.name);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const { frames } = sequence;
  const pages = Math.ceil(frames.length / 3);
  let time = 0;
  for (let n = 0; n < pages; n++) {
    const page = doc.addPage([595, 842]);
    const rule = (y: number) => page.drawLine({ start: { x: 32, y }, end: { x: 563, y }, thickness: 0.7, color: rgb(0.84, 0.85, 0.87) });
    await label(page, bold, name, 32, 790, 420, 22, 1);
    await label(page, regular, sequence.name, 32, 768, 420, 12, 1);
    page.drawText('STORYBOARD', { x: 488, y: 795, font: bold, size: 10, color: blue });
    page.drawText(frames.length + ' shots  /  ' + seconds(duration(frames)), { x: 455, y: 769, font: regular, size: 10, color: muted });
    for (let i = n * 3; i < Math.min(n * 3 + 3, frames.length); i++) {
      const f = frames[i], top = 745 - i % 3 * 230;
      rule(top);
      const image = await doc.embedJpg(images[i]);
      const { width, height } = image.scaleToFit(306, 192);
      page.drawImage(image, { x: 32 + (306 - width) / 2, y: top - 115 - height / 2, width, height });
      page.drawText(String(i + 1).padStart(2, '0'), { x: 357, y: top - 39, size: 22, font: bold, color: blue });
      page.drawText(seconds(time), { x: 410, y: top - 38, size: 11, font: regular, color: muted });
      const last = i === frames.length - 1;
      const transition = last ? 'End' : f.ease === 'Cut' ? 'Cut' : f.ease + ' ' + seconds(f.seconds);
      page.drawText('Hold ' + seconds(f.hold) + '   /   ' + transition, { x: 357, y: top - 61, size: 10, font: bold, color: muted });
      if (f.note) await label(page, regular, f.note, 357, top - 86, 206, 11, 9);
      time += f.hold + (last || f.ease === 'Cut' ? 0 : f.seconds);
    }
    rule(55);
    page.drawText('Silverdesk   /   Puppet Studio', { x: 32, y: 31, size: 10, font: bold, color: muted });
    page.drawText((n + 1) + '  /  ' + pages, { x: 521, y: 31, size: 10, font: regular, color: muted });
  }
  return new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' });
}
