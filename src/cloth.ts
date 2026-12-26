import { Dye, POTS, type DyeIndex, type Pot, type Rgb } from './dyes';
import { clamp, seeded } from './math';
import { FIRST, type Design } from './design';
import { picture } from './pictures';

/** 0 is an upright thread (warp), 1 a crossing thread (weft). */
export type Axis = 0 | 1;

/** One drop of dye: which way the thread runs, which thread, how far along it, and the colour. */
export type Stain = [axis: Axis, thread: number, along: number, dye: DyeIndex];

interface Shake { axis: Axis; thread: number; since: number; size: number; speed: number }
interface Bleed { axis: Axis; thread: number; along: number; dye: DyeIndex; since: number; was: Uint8Array }

const MAX_STAINS = 3000;
const SHAKE_SECONDS = 1.8;
const BLEED_MS = 1600;

const key = (axis: Axis, thread: number) => axis * 1e4 + thread;

/** Whether the upright thread lies on top at a crossing, for each of the four weaves. */
const WEAVES: readonly ((i: number, j: number) => boolean)[] = [
  (i, j) => ((i + j) & 3) < 2,
  (i, j) => (((j >> 3) & 1 ? i - j : i + j) & 3) < 2,
  (i, j) => ((Math.abs((i % 16) - 8) + Math.abs((j % 16) - 8)) & 3) < 2,
  (i, j) => ((i + j) & 1) === 0,
];
const WEAVE_FOR_DYE = [0, 0, 1, 2, 3, 0];

/** The threads, their colours and how they move. Knows nothing about the screen or sound. */
export class Cloth {
  width = 0;
  height = 0;
  /** Distance between neighbouring threads, in CSS pixels. */
  pitch = 1;
  cols = 0;
  rows = 0;
  design: Design = FIRST;
  stains: Stain[] = [];
  /** The one yellow upright thread. */
  gold = 0;
  /** RGBA for each crossing. In warp, alpha says whether the upright thread is on top. */
  warp = new Uint8Array();
  weft = new Uint8Array();
  /** Sideways shift of each thread: pairs of upright, crossing. */
  offsets = new Float32Array();
  /** The colours have changed since they were last drawn. */
  dirty = true;

  private pot: Pot = POTS[0];
  private readonly shakes = new Map<number, Shake>();
  private readonly bleeds = new Map<number, Bleed>();

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.pitch = Math.max(4.5, Math.min(width, height) / 136);
    this.cols = Math.ceil(width / this.pitch) + 2;
    this.rows = Math.ceil(height / this.pitch) + 2;
  }

  /** How many threads run this way. */
  count(axis: Axis): number {
    return axis ? this.rows : this.cols;
  }

  /** How many crossings lie along a thread that runs this way. */
  length(axis: Axis): number {
    return axis ? this.cols : this.rows;
  }

  threadAt(pixel: number): number {
    return Math.floor(pixel / this.pitch) + 1;
  }

  weave(): void {
    const { cols, rows, pitch, width, height, design } = this;
    this.pot = POTS[design.pot];
    const r = seeded(design.seed);
    const dyeAt = picture(design, r);
    const unit = Math.min(width, height);
    this.warp = new Uint8Array(cols * rows * 4);
    this.weft = new Uint8Array(cols * rows * 4);
    this.offsets = new Float32Array(Math.max(cols, rows) * 2);

    // Each thread was dyed before weaving and slips a little: that is what feathers the edges.
    const slips = (n: number) => {
      let v = 0;
      return Array.from({ length: n }, () => (v = v * 0.45 + (r() - 0.5) * 0.046));
    };
    const warpSlip = slips(cols);
    const weftSlip = slips(rows);
    const warpTone = warpSlip.map(() => 0.9 + r() * 0.17);
    const weftTone = weftSlip.map(() => 0.86 + r() * 0.17);
    this.gold = clamp(Math.round(cols * (r() < 0.5 ? 0.2 : 0.8)), 1, cols - 2);

    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = ((i - 0.5) * pitch - width / 2) / unit;
        const y = ((j - 0.5) * pitch - height / 2) / unit;
        const k = (j * cols + i) * 4;
        const isGold = i === this.gold;
        const up = this.pot[dyeAt(x, y + warpSlip[i])];
        const acrossDye = dyeAt(x + weftSlip[j] * 0.6, y);
        const across = this.pot[acrossDye];
        for (let c = 0; c < 3; c++) {
          this.warp[k + c] = isGold ? this.pot[Dye.weld][c] : Math.min(255, up[c] * warpTone[i]);
          this.weft[k + c] = Math.min(255, across[c] * weftTone[j]);
        }
        this.warp[k + 3] = (isGold ? j % 4 > 0 : WEAVES[WEAVE_FOR_DYE[acrossDye]](i, j)) ? 255 : 0;
        this.weft[k + 3] = 255;
      }
    }

    this.shakes.clear();
    this.bleeds.clear();
    for (const [axis, thread, along, dye] of this.stains) {
      if (thread < this.count(axis)) this.soak(axis, thread, along, dye, 1, this.colours(axis, thread));
    }
    this.dirty = true;
  }

  /** Set a thread trembling. */
  tremble(axis: Axis, thread: number, force: number): void {
    this.shakes.set(key(axis, thread), {
      axis,
      thread,
      since: performance.now(),
      size: this.pitch * 1.75 * force * (Math.random() < 0.5 ? -1 : 1),
      speed: 9 + 6 * Math.random(),
    });
  }

  /** Let a drop of dye bleed along a thread. */
  stain(axis: Axis, thread: number, along: number, dye: DyeIndex): void {
    this.bleeds.set(key(axis, thread), { axis, thread, along, dye, since: performance.now(), was: this.colours(axis, thread) });
    this.stains.push([axis, thread, along, dye]);
    if (this.stains.length > MAX_STAINS) this.stains.shift();
  }

  /** Move every shake and bleed on. Returns whether anything is still moving. */
  advance(now: number, calm: boolean): boolean {
    let busy = false;
    this.offsets.fill(0);
    for (const [id, q] of this.shakes) {
      const t = Math.max(0, now - q.since) / 1000;
      if (t > SHAKE_SECONDS) {
        this.shakes.delete(id);
        continue;
      }
      this.offsets[q.thread * 2 + q.axis] = q.size * Math.exp(-t * 2.8) * Math.cos(Math.PI * 2 * q.speed * t);
      busy = true;
    }
    for (const [id, b] of this.bleeds) {
      const t = calm ? 1 : clamp((now - b.since) / BLEED_MS, 0, 1);
      this.soak(b.axis, b.thread, b.along, b.dye, t, b.was);
      if (t >= 1) this.bleeds.delete(id);
      else busy = true;
    }
    return busy;
  }

  /** A dye that will show on the thread under the hand. */
  contrasting(col: number, row: number): DyeIndex {
    const k = this.crossing(clamp(col, 0, this.cols - 1), clamp(row, 0, this.rows - 1));
    const here: Rgb = [this.weft[k], this.weft[k + 1], this.weft[k + 2]];
    const choices = ([Dye.madder, Dye.rose, Dye.indigo, Dye.sky, Dye.linen] as const).filter((d) => {
      const c = this.pot[d];
      return Math.hypot(c[0] - here[0], c[1] - here[1], c[2] - here[2]) > 110;
    });
    return choices[Math.floor(Math.random() * choices.length)] ?? Dye.linen;
  }

  /** How different the crossing threads look between two columns of one row. */
  change(row: number, colA: number, colB: number): number {
    const [a, b, { weft }] = [this.crossing(colA, row), this.crossing(colB, row), this];
    return Math.hypot(weft[a] - weft[b], weft[a + 1] - weft[b + 1], weft[a + 2] - weft[b + 2]);
  }

  private crossing(col: number, row: number): number {
    return (row * this.cols + col) * 4;
  }

  private at(axis: Axis, thread: number, along: number): number {
    return axis ? this.crossing(along, thread) : this.crossing(thread, along);
  }

  private colours(axis: Axis, thread: number): Uint8Array {
    const from = axis ? this.weft : this.warp;
    const n = this.length(axis);
    const out = new Uint8Array(n * 3);
    for (let c = 0; c < n; c++) {
      const k = this.at(axis, thread, c);
      out.set(from.subarray(k, k + 3), c * 3);
    }
    return out;
  }

  /** Dye a thread as it looks a fraction t of the way through bleeding, starting from its old colours. */
  private soak(axis: Axis, thread: number, middle: number, dye: DyeIndex, t: number, was: Uint8Array): void {
    const into = axis ? this.weft : this.warp;
    const colour = this.pot[dye];
    const spread = 3 + 20 * Math.sqrt(t);
    const end = Math.min(this.length(axis), middle + 63);
    for (let c = Math.max(0, middle - 62); c < end; c++) {
      const wet = 0.9 * Math.min(1, t * 3) * Math.exp(-(((c - middle) / spread) ** 2));
      const k = this.at(axis, thread, c);
      for (let n = 0; n < 3; n++) into[k + n] = was[c * 3 + n] * (1 - wet) + colour[n] * wet;
    }
    this.dirty = true;
  }
}
