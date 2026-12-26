/** The plain data that is saved, shared and sent. Nothing here needs a browser, so the server can use it too. */
import type { Design } from './design';
import type { DyeIndex } from './dyes';
import type { Mood, Part } from './instruments';

/** 0 is an upright thread (warp), 1 a crossing thread (weft). */
export type Axis = 0 | 1;

/** One drop of dye: which way the thread runs, which thread, how far along it, and the colour. */
export type Stain = [axis: Axis, thread: number, along: number, dye: DyeIndex];

/** A snip: which thread, where along it, and whether it has been sewn up again with gold. */
export type Cut = [axis: Axis, thread: number, along: number, mended: 0 | 1];

/** A cloth with everything the viewer has done to it. */
export interface Worn { design: Design; stains: Stain[]; cuts: Cut[] }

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

export const LONGEST_TAKE_MS = 180_000;
export const MAX_EVENTS = 20_000;
export const MAX_STAINS = 3000;
export const MAX_CUTS = 2000;

/** A performance, and the cloth it began on, so that playing it back repaints the picture. */
export interface Take extends Worn {
  ev: TapeEvent[];
  ms: number;
  /** Columns and rows of the cloth when it was recorded. */
  n: number;
  m: number;
}
