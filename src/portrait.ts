import type { Cloth } from './cloth';
import { Renderer } from './renderer';

const NOBODY = { x: 0, y: 0, amount: 0 };
const WOVEN = 99;

/** Draw the cloth as it is now on a canvas of its own, `width` pixels wide, and hand that to `use`. */
async function portrait<T>(cloth: Cloth, width: number, use: (canvas: HTMLCanvasElement) => T | Promise<T>): Promise<T> {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.round(width), Math.round((width * cloth.height) / cloth.width)];
  const renderer = new Renderer(canvas);
  try {
    if (!renderer.fits) throw new Error('Too large for this device');
    renderer.draw(cloth, NOBODY, WOVEN);
    return await use(canvas);
  } finally {
    renderer.release();
  }
}

export const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> =>
  new Promise((done, failed) => canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error('No picture'))), type, quality));

/** A large picture for a wall or a print: 4096 pixels on its long side, or as near as the device can draw. */
export async function large(cloth: Cloth): Promise<Blob> {
  const longest = Math.max(cloth.width, cloth.height);
  for (const side of [4096, 3072, 2048]) {
    try {
      return await portrait(cloth, (side * cloth.width) / longest, (canvas) => toBlob(canvas, 'image/jpeg', 0.92));
    } catch {
      // Try a smaller one.
    }
  }
  throw new Error('This device cannot draw the picture');
}

/** A small picture for the wardrobe. */
export const small = (cloth: Cloth): Promise<Blob> =>
  portrait(cloth, cloth.width, (canvas) => {
    // Cut a 4:3 piece from the middle, then shrink it.
    const [w, h] = [Math.min(canvas.width, (canvas.height * 4) / 3), Math.min(canvas.height, (canvas.width * 3) / 4)];
    const thumb = document.createElement('canvas');
    [thumb.width, thumb.height] = [320, 240];
    const pen = thumb.getContext('2d')!;
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h, 0, 0, 320, 240);
    return toBlob(thumb, 'image/jpeg', 0.85);
  });
