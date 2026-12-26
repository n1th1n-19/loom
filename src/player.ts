import { Dye, type DyeIndex } from './dyes';
import type { Speed } from './instruments';
import { clamp } from './math';
import { Kind, type Axis } from './model';
import type { Part, Sound } from './sound';
import type { Stage } from './stage';
import type { Tape } from './tape';

/** Who joins in when the cloth plays itself. */
const ACCOMPANIMENT = {
  band: ['cello', 'choir', 'body', 'drums'],
  other: ['cello', 'choir', 'body'],
} as const satisfies Record<string, readonly Part[]>;

const STEPS = 48;
const HUM_MS = 5000;
/** Milliseconds for each step when the cloth plays itself. */
const SPEEDS: Record<Speed, number> = { slow: 280, normal: 190, fast: 125 };

/** What is in the hand. */
export type Tool = 'hand' | 'scissors' | 'needle';

const BASS = [0, 3, 1, 2, 0, 4];
const CHOIR = [5, 8, 6, 7, 5, 9];
/** Stomp, snap, clap, snap. */
const BEAT = [
  { n: 0, volume: 0.7 },
  { n: 11, volume: 0.3 },
  { n: 8, volume: 0.55 },
  { n: 11, volume: 0.3 },
];
const BAND_DRUMS = [0, 13, 8, 13];

/** Turns touches, and the picture itself, into notes, movement and dye. */
export class Player {
  tool: Tool = 'hand';
  speed: Speed = 'normal';
  /** The pot the viewer chose. Without one, each dip is a surprise. */
  pot?: DyeIndex;
  onListen: () => void = () => {};

  /** The dye on the hand. */
  private dye: DyeIndex = Dye.madder;
  private step = 0;
  /** When the next step should be read. */
  private due = 0;
  private reading = false;
  /** Counts each time the reading starts, so that an older start can tell it is out of date. */
  private readings = 0;
  private timer = 0;
  private lastNote = NaN;
  private lastAt = 0;
  private hummedAt = -Infinity;
  private readonly stage: Stage;
  private readonly sound: Sound;
  private readonly tape: Tape;

  constructor(stage: Stage, sound: Sound, tape: Tape) {
    this.stage = stage;
    this.sound = sound;
    this.tape = tape;
  }

  get listening(): boolean {
    return this.reading;
  }

  /** Dip the hand in the chosen dye, or else in one that will show here: near the yellow thread, that is yellow. */
  dip(col: number, row: number): void {
    const { cloth } = this.stage;
    this.dye = this.pot ?? (Math.abs(col - cloth.gold) < 2 ? Dye.weld : cloth.contrasting(col, row));
  }

  /** The hand reaches a thread, with whatever is in it. */
  touch(axis: Axis, thread: number, along: number, force = 1): void {
    const { cloth } = this.stage;
    if (thread < 0 || thread >= cloth.count(axis)) return;
    along = clamp(along, 0, cloth.length(axis) - 1);
    if (this.tool === 'scissors') this.snip(axis, thread, along);
    else if (this.tool === 'needle') this.sew(axis, thread, along);
    else this.pluck(axis, thread, along, force);
  }

  private snip(axis: Axis, thread: number, along: number): void {
    const { cloth } = this.stage;
    if (!cloth.cut(axis, thread, along)) return;
    this.tape.jot([Kind.cut, axis, thread / cloth.count(axis), along / cloth.length(axis)]);
    this.tape.keep({ cut: [axis, thread, along, 0] });
    this.shake(axis, thread, 1);
    if (this.isRepeat(-1)) return;
    this.play(11, 0.3, this.panAt(axis, thread, along), 0, 'body');
  }

  private sew(axis: Axis, thread: number, along: number): void {
    const { cloth } = this.stage;
    const hole = cloth.holeAt(axis, thread);
    if (hole === undefined || !cloth.mend(axis, thread, along)) return;
    // Note where the hole was, not the needle. On a screen with more threads, the needle would be too far away.
    this.tape.jot([Kind.mend, axis, thread / cloth.count(axis), hole / cloth.length(axis)]);
    this.tape.keep({ cut: [axis, thread, along, 1] });
    this.shake(axis, thread, 0.6);
    const n = this.noteOf(axis, thread);
    if (!this.isRepeat(n)) this.play(n, 0.5, this.panAt(axis, thread, along), 0, axis ? 'flute' : 'harp');
  }

  private noteOf(axis: Axis, thread: number): number {
    const across = thread / this.stage.cloth.count(axis);
    return Math.floor((axis ? 1 - across : across) * 15.99);
  }

  private panAt(axis: Axis, thread: number, along: number): number {
    const { cloth } = this.stage;
    return clamp((axis ? along / cloth.length(1) : thread / cloth.count(0)) * 1.4 - 0.7, -1, 1);
  }

  /** Whether this sound was made a moment ago. Fast drags cross many threads that share a note. */
  private isRepeat(n: number): boolean {
    const now = performance.now();
    if (n === this.lastNote && now - this.lastAt <= 75) return true;
    [this.lastNote, this.lastAt] = [n, now];
    return false;
  }

  private pluck(axis: Axis, thread: number, along: number, force: number): void {
    const { stage, sound, tape } = this;
    const { cloth } = stage;
    const [threads, length] = [cloth.count(axis), cloth.length(axis)];
    if (cloth.isCut(axis, thread)) return this.shake(axis, thread, force * 0.3);
    const isGold = !axis && thread === cloth.gold;
    const dye = isGold ? Dye.weld : this.dye;

    this.shake(axis, thread, force);
    tape.jot([Kind.dye, axis, thread / threads, along / length, dye]);
    tape.keep({ stain: [axis, thread, along, dye] });
    cloth.stain(axis, thread, along, dye);
    stage.wake();

    const now = performance.now();
    const pan = this.panAt(axis, thread, along);
    // The hummed tune has a mood of its own, so only the calm scale suits it.
    if (isGold && sound.voice === 'people' && sound.mood === 'calm' && sound.canHum) {
      if (now - this.hummedAt > HUM_MS) {
        this.hummedAt = now;
        this.play(0, 0.9, pan, 0, 'hum');
      }
    } else if (isGold) {
      [5, 7, 9, 12].forEach((n, k) => this.play(n, 0.4, pan, k * 0.07));
    } else {
      const n = this.noteOf(axis, thread);
      if (this.isRepeat(n)) return;
      const part = sound.voice === 'people' ? (axis ? 'body' : 'choir') : axis ? 'flute' : 'harp';
      this.play(n, 0.35 + 0.4 * force, pan, 0, part);
    }
  }

  /** A short phrase to show what an instrument sounds like. */
  demonstrate(): void {
    [0, 4, 7, 10, 12].forEach((n, k) => this.play(n, 0.45, k * 0.2 - 0.4, k * 0.13));
  }

  async listen(on: boolean): Promise<void> {
    clearTimeout(this.timer);
    this.reading = on;
    this.onListen();
    if (!on) return;
    this.step = 0;
    this.sound.wake();
    const reading = ++this.readings;
    const ready = await this.sound.gather([...this.sound.players, ...ACCOMPANIMENT[this.sound.voice === 'band' ? 'band' : 'other']]);
    if (!this.reading || reading !== this.readings) return;
    if (ready) return this.read();
    this.reading = false;
    this.onListen();
  }

  /** A new cloth is read from its left edge. */
  restart(): void {
    this.step = 0;
  }

  private play(n: number, volume: number, pan: number, delay = 0, wanted?: Part): void {
    const part = this.sound.partFor(n, wanted);
    const { mood } = this.sound;
    this.tape.jot(mood === 'calm' ? [Kind.note, part, n, volume, pan] : [Kind.note, part, n, volume, pan, mood], delay * 1000);
    this.sound.play({ part, n, volume, pan, mood }, delay);
  }

  private shake(axis: Axis, thread: number, force: number): void {
    const { stage } = this;
    this.tape.jot([Kind.shake, axis, thread / stage.cloth.count(axis), force]);
    if (!stage.calm) stage.cloth.tremble(axis, thread, force);
    stage.wake();
  }

  /**
   * The cloth read as a score, left to right. High threads are high notes, and a thread
   * sounds wherever its colour changes. Dye the cloth and the tune changes.
   */
  private readonly read = (): void => {
    // Time each step from when the last one was due, so that small delays don't add up and drag the tempo.
    const now = performance.now();
    const ms = SPEEDS[this.speed];
    this.due = (now - this.due > ms ? now : this.due) + ms;
    this.timer = window.setTimeout(this.read, this.due - now);
    if (document.hidden) return;
    const { step } = this;
    const { cloth } = this.stage;
    const { voice } = this.sound;
    const columnAt = (k: number) => clamp(Math.round(((k + 0.5) / STEPS) * cloth.cols), 1, cloth.cols - 2);
    const column = columnAt(step);
    const before = columnAt(step ? step - 1 : STEPS - 1);
    const pan = (step / STEPS) * 1.4 - 0.7;

    const hits: { n: number; row: number }[] = [];
    for (let n = 0; n < 16; n++) {
      const row = clamp(Math.round((1 - (n + 0.5) / 16) * cloth.rows), 0, cloth.rows - 1);
      if (!cloth.isCut(1, row) && cloth.change(row, column, before) > 75) hits.push({ n, row });
    }
    const most = Math.min(voice === 'people' ? 2 : 3, hits.length);
    for (let k = 0; k < most; k++) {
      const { n, row } = hits[Math.floor(((k + 0.5) / most) * hits.length)];
      this.play(n, 0.42, pan, k * 0.035);
      this.shake(1, row, 0.6);
    }

    if (step % 8 === 0) {
      const bar = step / 8;
      this.play(BASS[bar], 0.5, 0, 0, 'cello');
      if (voice !== 'people') {
        this.play(CHOIR[bar], 0.34, -0.3, 0, 'choir');
        this.play(CHOIR[bar] + 2, 0.26, 0.3, 0.02, 'choir');
      }
    }
    // People keep time under every instrument.
    if (step % 2 === 0) {
      const beat = (step / 2) % 4;
      const strong = step % 4 === 0;
      this.play(BEAT[beat].n, BEAT[beat].volume, strong ? -0.1 : 0.25, 0, 'body');
      if (voice === 'band') this.play(BAND_DRUMS[beat], strong ? 0.45 : 0.22, 0, 0, 'drums');
    }

    this.shake(0, column, 0.9);
    if (!cloth.isCut(0, cloth.gold) && Math.abs(column - cloth.gold) <= cloth.cols / STEPS / 2) this.play(12, 0.4, pan, 0.09);
    this.step = (step + 1) % STEPS;
  };
}
