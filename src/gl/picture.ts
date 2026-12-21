import type { Covers } from './covers';

/** A picture of a letter as it looks on the page, with every cover on it. */
export interface Picture { canvas: HTMLCanvasElement; box: HTMLElement; /** Offset from the box. */ x: number; y: number; w: number; h: number; /** Height without the blank end. */ real: number }

const MIN = 0.8;

/** Draws the letter in `box`. With `seen` only the part on the screen is drawn. */
export function picture(box: HTMLElement, covers: Covers, seen: boolean, longest = 1.35): Picture | null {
  const b = box.getBoundingClientRect(), sheet = box.closest('.sheet')!.getBoundingClientRect();
  const top = seen ? Math.max(b.top, 0) : b.top;
  const real = Math.min(b.bottom, top + sheet.width * longest, seen ? innerHeight : Infinity) - top;
  if (real < 80) return null;
  const w = sheet.width, h = Math.max(real, w * MIN);
  const d = Math.min(devicePixelRatio || 1, 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * d);
  canvas.height = Math.round(h * d);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // from here on everything is in window pixels
  ctx.setTransform(d, 0, 0, d, -sheet.left * d, -top * d);
  ctx.beginPath();
  ctx.rect(sheet.left, top, w, real);
  ctx.clip();
  covers.paint(ctx, top);

  const style = getComputedStyle(box);
  const range = document.createRange();
  const near = (r: DOMRect) => r.bottom > top && r.top < top + real;
  for (const node of box.childNodes) {
    range.selectNodeContents(node);
    if (!near(range.getBoundingClientRect())) continue;
    if (node instanceof HTMLElement) {
      const win = node.querySelector<HTMLElement>('.hid__win');
      if (!win) continue;
      const r = win.getBoundingClientRect(), s = getComputedStyle(win);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.roundRect(r.left, r.top, r.width, r.height, 2);
      ctx.fill();
      ctx.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily;
      ctx.fillStyle = s.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(win.textContent!, r.left + r.width / 2, r.top + r.height / 2 + 0.5);
      continue;
    }
    ctx.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    ctx.fillStyle = style.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const rise = ctx.measureText('x').fontBoundingBoxAscent;
    for (const m of (node.textContent ?? '').matchAll(/\S+/g)) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const r = range.getClientRects()[0];
      if (r && near(r)) ctx.fillText(m[0], r.left, r.top + rise);
    }
  }
  return { canvas, box, x: sheet.left - b.left, y: top - b.top, w, h, real };
}
