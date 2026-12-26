import type { Axis } from './cloth';
import { Dye, type DyeIndex } from './dyes';
import { clamp } from './math';
import type { Part, Sound } from './sound';
import type { Stage } from './stage';
import { Kind, type Tape } from './tape';

/** Who joins in when the cloth plays itself. */
const ACCOMPANIMENT = {
  band: ['cello', 'choir', 'body', 'drums'],
  other: ['cello', 'choir', 'body'],
} as const satisfies Record<string, readonly Part[]>;

const STEPS = 48;
const STEP_MS = 190;
const HUM_MS = 5000;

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
  /** The dye on the hand. */
  dye: DyeIndex = Dye.madder;
  onListen: () => void = () => {};

  private step = 0;
  private reading = false;
  /** Counts each time the reading starts, so that an older start can tell it is out of date. */
  private readings = 0;
  private timer = 0;
  private lastNote = -1;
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

  /** Dip the hand in a dye that will show here. Near the yellow thread, that is always yellow. */
  dip(col: number, row: number): void {
    const { cloth } = this.stage;
    this.dye = Math.abs(col - cloth.gold) < 2 ? Dye.weld : cloth.contrasting(col, row);
  }

  pluck(axis: Axis, thread: number, along: number, force = 1): void {
    const { stage, sound, tape } = this;
    const { cloth } = stage;
    const [threads, length] = [cloth.count(axis), cloth.length(axis)];
    if (thread < 0 || thread >= threads) return;
    along = clamp(along, 0, length - 1);
    const isGold = !axis && thread === cloth.gold;
    const dye = isGold ? Dye.weld : this.dye;

    this.shake(axis, thread, force);
    tape.jot([Kind.dye, axis, thread / threads, along / length, dye]);
    tape.keep([axis, thread, along, dye]);
    cloth.stain(axis, thread, along, dye);
    stage.wake();

    const now = performance.now();
    const pan = clamp((axis ? along / length : thread / threads) * 1.4 - 0.7, -1, 1);
    if (isGold && sound.voice === 'people' && sound.canHum) {
      if (now - this.hummedAt > HUM_MS) {
        this.hummedAt = now;
        this.play(0, 0.9, pan, 0, 'hum');
      }
    } else if (isGold) {
      [5, 7, 9, 12].forEach((n, k) => this.play(n, 0.4, pan, k * 0.07));
    } else {
      const n = Math.floor((axis ? 1 - thread / threads : thread / threads) * 15.99);
      if (n === this.lastNote && now - this.lastAt <= 75) return;
      const part = sound.voice === 'people' ? (axis ? 'body' : 'choir') : axis ? 'flute' : 'harp';
      this.play(n, 0.35 + 0.4 * force, pan, 0, part);
      [this.lastNote, this.lastAt] = [n, now];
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
    this.tape.jot([Kind.note, part, n, volume, pan], delay * 1000);
    this.sound.play({ part, n, volume, pan }, delay);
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
    this.timer = window.setTimeout(this.read, STEP_MS);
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
      if (cloth.change(row, column, before) > 75) hits.push({ n, row });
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
    if (Math.abs(column - cloth.gold) <= cloth.cols / STEPS / 2) this.play(12, 0.4, pan, 0.09);
    this.step = (step + 1) % STEPS;
  };
}
