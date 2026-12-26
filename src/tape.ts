import type { Axis, Cloth, Cut, Stain, Worn } from './cloth';
import { readDesign, same, type Design } from './design';
import type { DyeIndex } from './dyes';
import { wav, type Mood, type Note, type Part, type Sound } from './sound';
import type { Stage } from './stage';

/** These numbers are in saved takes. Add new ones, but never change one. */
export const Kind = { note: 0, shake: 1, dye: 2, cloth: 3, cut: 4, mend: 5 } as const;

/** What happened, without when. Places are fractions of the cloth, so a take fits any screen. */
export type Happening =
  | [kind: typeof Kind.note, part: Part, n: number, volume: number, pan: number, mood?: Mood]
  | [kind: typeof Kind.shake, axis: Axis, thread: number, force: number]
  | [kind: typeof Kind.dye, axis: Axis, thread: number, along: number, dye: DyeIndex]
  | [kind: typeof Kind.cloth, design: Design]
  | [kind: typeof Kind.cut | typeof Kind.mend, axis: Axis, thread: number, along: number];
export type TapeEvent = [at: number, ...Happening];

/** A performance, and the cloth it began on, so that playing it back repaints the picture. */
export interface Take extends Worn {
  ev: TapeEvent[];
  ms: number;
  /** Columns and rows of the cloth when it was recorded. */
  n: number;
  m: number;
}

interface Recording extends Omit<Take, 'ms'> { began: number; over: boolean }
interface Playing { next: number; began: number; timer: number }

const STORE = 'loom-take';
const LIMIT_MS = 180_000;
const MAX_EVENTS = 20_000;
const LEAD_IN_MS = 150;
const AHEAD_MS = 60;
/** A start time that never arrives: the clock waits for the recordings to load. */
const NOT_YET = Infinity;

const clock = (ms: number): string => {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/** What earlier versions saved: a seed for the design, `log` for the stains, and no cuts. */
type SavedTake = Partial<Take> & { seed?: number; log?: Stain[] };

/** Reads a take saved by any version. */
export function readTake(json: string | null): Take | undefined {
  try {
    const saved = JSON.parse(json ?? 'null') as SavedTake | null;
    const design = readDesign(saved?.design ?? saved?.seed);
    if (!saved?.ev?.length || !saved.ms || !saved.n || !saved.m || !design) return undefined;
    const { ms, log = [], stains = log, cuts = [], n, m } = saved;
    const ev = saved.ev.flatMap((e): TapeEvent[] => {
      if (e[1] !== Kind.cloth) return [e];
      const next = readDesign(e[2]);
      return next ? [[e[0], Kind.cloth, next]] : [];
    });
    return { ev, ms, design, stains, cuts, n, m };
  } catch {
    return undefined;
  }
}

const noteOf = (e: Extract<Happening, [typeof Kind.note, ...unknown[]]>): Note => ({ part: e[1], n: e[2], volume: e[3], pan: e[4], mood: e[5] });

/** Every note of a take, with its time in milliseconds. */
export const notesOf = (take: Take): (Note & { at: number })[] =>
  take.ev.flatMap(([at, ...e]) => (e[0] === Kind.note ? [{ at, ...noteOf(e) }] : []));

/** Do to a cloth what was done to it then. Notes are left to others. Returns whether it is now a new cloth. */
export function perform(cloth: Cloth, [, ...e]: TapeEvent, now?: number): boolean {
  switch (e[0]) {
    case Kind.shake:
      cloth.tremble(e[1], cloth.place(e[1], e[2]), e[3], now);
      break;
    case Kind.dye:
      cloth.stain(e[1], cloth.place(e[1], e[2]), cloth.place(e[1] ? 0 : 1, e[3]), e[4], now);
      break;
    case Kind.cut:
      cloth.cut(e[1], cloth.place(e[1], e[2]), cloth.place(e[1] ? 0 : 1, e[3]));
      break;
    case Kind.mend:
      cloth.mend(e[1], cloth.place(e[1], e[2]), cloth.place(e[1] ? 0 : 1, e[3]));
      break;
    case Kind.cloth:
      cloth.wear({ design: e[1], stains: [], cuts: [] });
      cloth.weave();
      return true;
  }
  return false;
}

const partsOf = (take: Take): Part[] => [...new Set(take.ev.flatMap((e) => (e[1] === Kind.note ? [e[2]] : [])))];

function recall(): string | null {
  try {
    return localStorage.getItem(STORE);
  } catch {
    return null;
  }
}

export class Tape {
  loop = false;
  /** Called when the buttons or the message should change. */
  onChange: () => void = () => {};
  /** Called just before playback starts. */
  onRoll: () => void = () => {};
  message = '';

  private take = readTake(recall());
  private recording?: Recording;
  private playing?: Playing;
  /** The viewer's own cloth, put back when playback ends. */
  private kept?: Worn;
  private ticker = 0;
  private readonly stage: Stage;
  private readonly sound: Sound;

  constructor(stage: Stage, sound: Sound) {
    this.stage = stage;
    this.sound = sound;
  }

  get current(): Take | undefined {
    return this.take;
  }

  /** Put another take on, or none. */
  load(take?: Take): void {
    this.stop(false);
    this.take = take;
    this.save();
    this.changed();
  }

  private save(): void {
    try {
      if (this.take) localStorage.setItem(STORE, JSON.stringify(this.take));
      else localStorage.removeItem(STORE);
    } catch {
      // Storage is full or blocked. The take still plays until the page closes.
    }
  }

  get isRecording(): boolean {
    return !!this.recording;
  }

  get isPlaying(): boolean {
    return !!this.playing;
  }

  /** Write down something that happened, if recording. `later` is milliseconds from now. */
  jot(what: Happening, later = 0): void {
    const { recording } = this;
    const at = performance.now();
    if (recording && at >= recording.began) recording.ev.push([at - recording.began + later, ...what]);
  }

  /** What is done by hand during playback stays on the viewer's own cloth, if that is the one showing. */
  keep(done: { stain?: Stain; cut?: Cut }): void {
    const { kept } = this;
    if (!kept || !same(kept.design, this.stage.cloth.design)) return;
    if (done.stain) kept.stains.push(done.stain);
    const { cut } = done;
    if (cut) kept.cuts = [...kept.cuts.filter((c) => c[0] !== cut[0] || c[1] !== cut[1]), cut];
  }

  record(over = false): void {
    this.stop();
    this.sound.wake();
    const { worn, cols, rows } = this.stage.cloth;
    this.recording = { began: performance.now(), over, ev: [], ...worn, n: cols, m: rows };
    if (over) void this.play();
    else this.changed();
  }

  finish(): void {
    const done = this.recording;
    if (!done) return;
    const ms = Math.min(LIMIT_MS, performance.now() - done.began);
    this.recording = undefined;
    if (done.over) this.stop(false);
    if (!done.ev.length) {
      this.changed();
      this.say(this.take ? 'Nothing was played, so your earlier take is kept.' : 'Nothing was played. Press Record, then drag across the threads.');
      return;
    }
    const under = done.over ? this.take : undefined;
    // A new take starts just before its first sound. A layer keeps its place against the take below.
    const lead = under ? 0 : Math.max(0, done.ev.reduce((least, e) => Math.min(least, e[0]), Infinity) - LEAD_IN_MS);
    for (const e of done.ev) e[0] = Math.round(e[0] - lead);
    const ev = [...(under?.ev ?? []), ...done.ev].sort((a, b) => a[0] - b[0]).slice(0, MAX_EVENTS);
    this.take = under
      ? { ...under, ev, ms: Math.max(under.ms, ms) }
      : { ev, ms: ms - lead, design: done.design, stains: done.stains, cuts: done.cuts, n: done.n, m: done.m };
    this.save();
    this.changed();
  }

  async play(): Promise<void> {
    const { take, recording } = this;
    if (!take) return;
    this.sound.wake();
    if (recording) recording.began = NOT_YET;
    const playing: Playing = { next: 0, began: NOT_YET, timer: 0 };
    this.playing = playing;
    this.changed();
    await this.sound.gather(partsOf(take));
    if (this.playing !== playing) return;
    this.kept = this.stage.cloth.worn;
    this.onRoll();
    this.rewind(take);
    playing.began = performance.now() + 120;
    if (recording) recording.began = playing.began;
    this.tick();
    this.reel(take, playing);
  }

  /** Stop playback. The viewer's own cloth comes back unless `putBack` is false. */
  stop(putBack = true): void {
    if (!this.playing) return;
    clearTimeout(this.playing.timer);
    this.playing = undefined;
    const { kept } = this;
    this.kept = undefined;
    if (kept && putBack) this.stage.hang(kept, false);
    this.changed();
  }

  async file(): Promise<Blob> {
    if (!this.take) throw new Error('Nothing is recorded');
    return wav(await this.sound.mix(notesOf(this.take), this.take.ms));
  }

  say(message: string): void {
    this.message = message;
    this.onChange();
  }

  /** Refresh the clock, the message and the buttons. */
  changed(): void {
    this.tick();
  }

  private tick(): void {
    clearTimeout(this.ticker);
    const now = performance.now();
    const { recording, playing, take } = this;
    if (recording && now - recording.began >= LIMIT_MS) return this.finish();
    if (recording) this.say(`${recording.over ? 'Adding a layer' : 'Recording'}, ${clock(now - recording.began)}`);
    else if (playing && take) this.say(`${clock(Math.min(now - playing.began, take.ms))} of ${clock(take.ms)}`);
    else this.say(take ? `Your take: ${clock(take.ms)}` : '');
    if (recording || playing) this.ticker = window.setTimeout(() => this.tick(), 250);
  }

  private rewind(take: Take): void {
    this.stage.hang(this.stage.cloth.fit(take, take.n, take.m), false);
  }

  private reel(take: Take, playing: Playing): void {
    if (this.playing !== playing) return;
    const now = performance.now() - playing.began;
    for (let e = take.ev[playing.next]; e && e[0] < now + AHEAD_MS; e = take.ev[++playing.next]) this.repeat(e, now);
    if (now > take.ms && !this.recording) {
      if (!this.loop) return this.stop();
      this.rewind(take);
      playing.next = 0;
      playing.began = performance.now();
    }
    playing.timer = window.setTimeout(() => this.reel(take, playing), 20);
  }

  private repeat(event: TapeEvent, now: number): void {
    const { stage } = this;
    const [at, ...e] = event;
    if (e[0] === Kind.note) this.sound.play(noteOf(e), Math.max(0, at - now) / 1000);
    else if (e[0] === Kind.cloth) stage.hang({ design: e[1], stains: [], cuts: [] }, true);
    else if (e[0] !== Kind.shake || !stage.calm) perform(stage.cloth, event);
    stage.wake();
  }
}
