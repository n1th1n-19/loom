import { drawn } from './custom';
import { Dye, POTS, type DyeIndex, type Pot, type Rgb } from './dyes';
import { clamp, seeded } from './math';
import { FIRST, type Design } from './design';
import { MAX_STAINS, type Axis, type Cut, type Stain, type Worn } from './model';
import { picture } from './pictures';

interface Shake { axis: Axis; thread: number; since: number; size: number; speed: number }
interface Drop { along: number; dye: DyeIndex; since: number }
/** Dye spreading on one thread: its colours before, and the drops on it that are still wet, oldest first. */
interface Bleed { axis: Axis; thread: number; was: Uint8Array; drops: Drop[] }

const SHAKE_SECONDS = 1.8;
const BLEED_MS = 1600;
/** How near a hole the needle must pass to sew it, in crossings. */
const REACH = 9;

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
  private readonly cuts = new Map<number, Cut>();
  /** The one yellow upright thread. */
  gold = 0;
  /** RGBA for each crossing. In warp, alpha says whether the upright thread is on top. */
  warp = new Uint8Array();
  weft = new Uint8Array();
  /**
   * Four numbers for each thread: the sideways shift of the upright one and the crossing one,
   * then where each is cut. That is the crossing plus one, negative once mended, or 0 if whole.
   */
  offsets = new Float32Array();
  /** Goes up whenever the colours change, so that whoever draws them can tell. */
  version = 0;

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

  /** The dyes this cloth is made with. */
  get dyes(): Pot {
    return this.pot;
  }

  get worn(): Worn {
    return { design: this.design, stains: this.stains.map((s) => [...s]), cuts: [...this.cuts.values()].map((c) => [...c]) };
  }

  /** Take on a cloth and its history. Weave it to see it. */
  wear({ design, stains, cuts }: Worn): void {
    this.design = design;
    this.stains = stains;
    this.cuts.clear();
    for (const cut of cuts) this.cuts.set(key(cut[0], cut[1]), cut);
  }

  /** The thread at a fraction of the way across. */
  place(axis: Axis, fraction: number): number {
    const n = this.count(axis);
    return clamp(Math.round(fraction * n), 0, n - 1);
  }

  /** Move what was done to a cloth of n by m threads to the same places on this one. */
  fit({ design, stains, cuts }: Worn, n: number, m: number): Worn {
    const move = <T extends Stain | Cut>([axis, thread, along, last]: T): T => {
      const [threads, length] = axis ? [m, n] : [n, m];
      return [axis, this.place(axis, thread / threads), this.place(axis ? 0 : 1, along / length), last] as T;
    };
    return { design, stains: stains.map(move), cuts: cuts.map(move) };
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
    const unit = Math.min(width, height);
    const dyeAt = design.woven ? drawn(design.woven, width / unit / 2, height / unit / 2) : picture(design, r);
    // Feathered edges would blur letters and faces away.
    const feather = design.woven ? 0.1 : 1;
    this.warp = new Uint8Array(cols * rows * 4);
    this.weft = new Uint8Array(cols * rows * 4);
    this.offsets = new Float32Array(Math.max(cols, rows) * 4);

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
        const up = this.pot[dyeAt(x, y + warpSlip[i] * feather)];
        const acrossDye = dyeAt(x + weftSlip[j] * 0.6 * feather, y);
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
      if (thread >= this.count(axis)) continue;
      const colours = this.colours(axis, thread);
      this.soak(colours, along, dye, 1);
      this.colour(axis, thread, colours);
    }
    this.version++;
  }

  /** Set a thread trembling. */
  tremble(axis: Axis, thread: number, force: number, now = performance.now()): void {
    this.shakes.set(key(axis, thread), {
      axis,
      thread,
      since: now,
      size: this.pitch * 1.75 * force * (Math.random() < 0.5 ? -1 : 1),
      speed: 9 + 6 * Math.random(),
    });
  }

  /** Let a drop of dye bleed along a thread. */
  stain(axis: Axis, thread: number, along: number, dye: DyeIndex, now = performance.now()): void {
    const id = key(axis, thread);
    const bleed = this.bleeds.get(id) ?? { axis, thread, was: this.colours(axis, thread), drops: [] };
    bleed.drops.push({ along, dye, since: now });
    this.bleeds.set(id, bleed);
    this.stains.push([axis, thread, along, dye]);
    if (this.stains.length > MAX_STAINS) this.stains.shift();
  }

  /** A cut thread makes no sound until it is mended. */
  isCut(axis: Axis, thread: number): boolean {
    return this.cuts.get(key(axis, thread))?.[3] === 0;
  }

  /** How far along a cut thread its hole is, or undefined if it has none. */
  holeAt(axis: Axis, thread: number): number | undefined {
    const cut = this.cuts.get(key(axis, thread));
    return cut && !cut[3] ? cut[2] : undefined;
  }

  /** Snip a thread. Returns whether there was anything to cut. */
  cut(axis: Axis, thread: number, along: number): boolean {
    if (this.isCut(axis, thread)) return false;
    this.cuts.set(key(axis, thread), [axis, thread, along, 0]);
    return true;
  }

  /** Sew up a thread, if it is cut near this place. Returns whether it was. */
  mend(axis: Axis, thread: number, along: number): boolean {
    const cut = this.cuts.get(key(axis, thread));
    if (!cut || cut[3] || Math.abs(cut[2] - along) > REACH) return false;
    cut[3] = 1;
    return true;
  }

  /** Move every shake and bleed on. Returns whether anything is still moving. */
  advance(now: number, calm: boolean): boolean {
    let busy = false;
    this.offsets.fill(0);
    for (const [axis, thread, along, mended] of this.cuts.values()) {
      if (thread < this.count(axis)) this.offsets[thread * 4 + 2 + axis] = mended ? -along - 1 : along + 1;
    }
    for (const [id, q] of this.shakes) {
      const t = Math.max(0, now - q.since) / 1000;
      if (t > SHAKE_SECONDS) {
        this.shakes.delete(id);
        continue;
      }
      this.offsets[q.thread * 4 + q.axis] = q.size * Math.exp(-t * 2.8) * Math.cos(Math.PI * 2 * q.speed * t);
      busy = true;
    }
    for (const [id, b] of this.bleeds) {
      const age = ({ since }: Drop) => (calm ? 1 : clamp((now - since) / BLEED_MS, 0, 1));
      // Drops dry in the order they fell, so the thread ends up as it would if woven again.
      while (b.drops.length && age(b.drops[0]) >= 1) {
        const { along, dye } = b.drops.shift()!;
        this.soak(b.was, along, dye, 1);
      }
      const colours = b.was.slice();
      for (const drop of b.drops) this.soak(colours, drop.along, drop.dye, age(drop));
      this.colour(b.axis, b.thread, colours);
      if (b.drops.length) busy = true;
      else this.bleeds.delete(id);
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

  private colour(axis: Axis, thread: number, colours: Uint8Array): void {
    const into = axis ? this.weft : this.warp;
    for (let c = 0; c * 3 < colours.length; c++) {
      const k = this.at(axis, thread, c);
      for (let n = 0; n < 3; n++) into[k + n] = colours[c * 3 + n];
    }
    this.version++;
  }

  /** Add a drop of dye to a thread's colours, a fraction t of the way through spreading. */
  private soak(colours: Uint8Array, middle: number, dye: DyeIndex, t: number): void {
    const colour = this.pot[dye];
    const spread = 3 + 20 * Math.sqrt(t);
    const end = Math.min(colours.length / 3, middle + 63);
    for (let c = Math.max(0, middle - 62); c < end; c++) {
      const wet = 0.9 * Math.min(1, t * 3) * Math.exp(-(((c - middle) / spread) ** 2));
      for (let n = 0; n < 3; n++) colours[c * 3 + n] = colours[c * 3 + n] * (1 - wet) + colour[n] * wet;
    }
  }
}
