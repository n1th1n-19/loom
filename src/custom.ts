import type { Design, Woven } from './design';
import { Dye, POTS, type DyeIndex, type Rgb } from './dyes';
import type { Picture } from './pictures';

/** The most threads a woven picture may have each way. */
const WIDEST = 160;
const PHOTO_SHORT_SIDE = 120;
export const LONGEST_WORD = 24;

const { abs, floor, max, min, round } = Math;

/**
 * The dye at each point of a cloth woven from a word or a photo. `halfWidth` and
 * `halfHeight` are how far the cloth reaches from its centre.
 */
export function drawn({ kind, w, h, dyes }: Woven, halfWidth: number, halfHeight: number): Picture {
  const at = (u: number, v: number) => Number(dyes[v * w + u]) as DyeIndex;
  if (kind === 'photo') {
    // Fill the cloth, and let what doesn't fit run off the edges.
    const cell = max((2 * halfWidth) / w, (2 * halfHeight) / h);
    return (x, y) => at(min(w - 1, max(0, floor(x / cell + w / 2))), min(h - 1, max(0, floor(y / cell + h / 2))));
  }
  const cell = min((1.8 * halfWidth) / w, (1.1 * halfHeight) / h);
  const ground = at(0, 0);
  const trim = ground === Dye.madder ? Dye.rose : Dye.sky;
  const edge = (h / 2) * cell + 0.05;
  return (x, y) => {
    const [u, v] = [floor(x / cell + w / 2), floor(y / cell + h / 2)];
    if (u >= 0 && u < w && v >= 0 && v < h) return at(u, v);
    // A band of diamonds between two lines, above and below the word.
    const d = abs(y) - edge;
    if ((d > 0 && d < 0.014) || (d > 0.13 && d < 0.144)) return Dye.linen;
    const across = abs(x - round(x / 0.1) * 0.1);
    return across + abs(d - 0.072) < 0.044 ? trim : ground;
  };
}

const anySeed = () => 1 + floor(Math.random() * 1e6);

function sheet(w: number, h: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('No 2D canvas');
  return pen;
}

/** Every way of breaking the words into lines, from one line to one word a line. */
function layouts(text: string): string[][] {
  const words = text.split(/\s+/);
  return words.map((_, k) => {
    const lines: string[] = [];
    const per = Math.ceil(words.length / (k + 1));
    for (let i = 0; i < words.length; i += per) lines.push(words.slice(i, i + per).join(' '));
    return lines;
  });
}

/** Weave a word or a short line. `shape` is the cloth's width over its height: it decides where lines break. */
export async function weaveWord(typed: string, shape: number): Promise<Design | undefined> {
  const text = typed.trim().replace(/\s+/g, ' ').slice(0, LONGEST_WORD);
  if (!text) return undefined;
  const face = (px: number) => `${px}px "Jacquard 24", Georgia, serif`;
  await document.fonts.load(face(48), text).catch(() => {});

  const LINE = 0.92;
  const measure = (lines: string[], pen: CanvasRenderingContext2D) => max(...lines.map((line) => pen.measureText(line).width)) / 100;
  const pen = sheet(1, 1);
  pen.font = face(100);
  // Sizes are in units of the letter height. The best layout is the one that can be drawn largest.
  const sized = layouts(text).map((lines) => {
    const [w, h] = [measure(lines, pen) + 0.16, lines.length * LINE + 0.16];
    return { lines, w, h, scale: min((0.9 * shape) / w, 0.55 / h) };
  });
  const best = sized.reduce((a, b) => (b.scale > a.scale ? b : a));
  const px = min(WIDEST / best.w, 110 / best.h, 72);
  const [w, h] = [Math.ceil(best.w * px), Math.ceil(best.h * px)];

  const ink = sheet(w, h);
  ink.font = face(px);
  ink.textAlign = 'center';
  ink.textBaseline = 'alphabetic';
  best.lines.forEach((line, k) => ink.fillText(line, w / 2, (0.08 + (k + 0.76) * LINE) * px));
  const { data } = ink.getImageData(0, 0, w, h);
  const ground = Math.random() < 0.5 ? Dye.madder : Dye.indigo;
  let dyes = '';
  for (let i = 3; i < data.length; i += 4) dyes += data[i] > 110 ? Dye.linen : ground;
  return { v: 1, seed: anySeed(), picture: 0, pot: floor(Math.random() * POTS.length), woven: { kind: 'word', name: text, w, h, dyes } };
}

/** How unlike two colours look. Weighted the way eyes are. */
const unlike = (r: number, g: number, b: number, c: Rgb): number => {
  const [dr, dg, db, mean] = [r - c[0], g - c[1], b - c[2], (r + c[0]) / 2];
  return (2 + mean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - mean) / 256) * db * db;
};

const nearest = (r: number, g: number, b: number, pot: readonly Rgb[]): number => {
  let [found, least] = [0, Infinity];
  pot.forEach((c, d) => {
    const far = unlike(r, g, b, c);
    if (far < least) [found, least] = [d, far];
  });
  return found;
};

/** Shrink a photo by halves, so that no detail is skipped. */
async function shrink(file: Blob): Promise<ImageData> {
  const photo = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = min(PHOTO_SHORT_SIDE / min(photo.width, photo.height), WIDEST / max(photo.width, photo.height));
  const [w, h] = [max(1, round(photo.width * scale)), max(1, round(photo.height * scale))];
  let from: CanvasImageSource = photo;
  let [fw, fh] = [photo.width, photo.height];
  for (;;) {
    const [tw, th] = [max(w, Math.ceil(fw / 2)), max(h, Math.ceil(fh / 2))];
    const pen = sheet(tw, th);
    // Clear parts of a picture become bare linen.
    pen.fillStyle = `rgb(${POTS[0][Dye.linen].join(' ')})`;
    pen.fillRect(0, 0, tw, th);
    pen.drawImage(from, 0, 0, fw, fh, 0, 0, tw, th);
    [from, fw, fh] = [pen.canvas, tw, th];
    if (tw === w && th === h) {
      photo.close();
      return pen.getImageData(0, 0, w, h);
    }
  }
}

/** Weave a photo. It is read here and never sent anywhere: only its six-colour weave is kept. */
export async function weavePhoto(file: Blob): Promise<Design> {
  const { width: w, height: h, data } = await shrink(file);
  const n = w * h;
  const pixels = new Float32Array(n * 3);
  const light = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) pixels[i * 3 + c] = data[i * 4 + c];
    light[i] = 0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2];
  }
  // Stretch the light to the range the dyes can show, and lift the colour a little.
  const sorted = light.slice().sort();
  const [dark, bright] = [sorted[floor(n * 0.03)], sorted[floor(n * 0.97)]];
  const gain = 185 / max(40, bright - dark);
  for (let i = 0; i < n; i++) {
    const to = 38 + (light[i] - dark) * gain;
    for (let c = 0; c < 3; c++) pixels[i * 3 + c] = min(255, max(0, to + (pixels[i * 3 + c] - light[i]) * 1.35));
  }
  const cost = (pot: readonly Rgb[]) => {
    let sum = 0;
    for (let i = 0; i < n; i += 3) {
      const [r, g, b] = pixels.subarray(i * 3, i * 3 + 3);
      sum += Math.sqrt(unlike(r, g, b, pot[nearest(r, g, b, pot)]));
    }
    return sum;
  };
  const costs = POTS.map(cost);
  const pot = costs.indexOf(min(...costs));

  // Pass each thread's error on to its neighbours, so mixed threads read as in-between colours.
  let dyes = '';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const d = nearest(pixels[i], pixels[i + 1], pixels[i + 2], POTS[pot]);
      dyes += d;
      for (let c = 0; c < 3; c++) {
        const off = (pixels[i + c] - POTS[pot][d][c]) * 0.7;
        const pass = (dx: number, dy: number, part: number) => {
          if (x + dx >= 0 && x + dx < w && y + dy < h) pixels[i + (dy * w + dx) * 3 + c] += off * part;
        };
        pass(1, 0, 7 / 16);
        pass(-1, 1, 3 / 16);
        pass(0, 1, 5 / 16);
        pass(1, 1, 1 / 16);
      }
    }
  }
  return { v: 1, seed: anySeed(), picture: 0, pot, woven: { kind: 'photo', name: 'Your picture', w, h, dyes } };
}
