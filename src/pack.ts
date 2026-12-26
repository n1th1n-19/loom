import { readDesign, type Design } from './design';
import type { DyeIndex } from './dyes';
import { MOODS, PARTS, SPEED_NAMES, VOICES, type Mood, type Speed, type Voice } from './instruments';
import { Kind, LONGEST_TAKE_MS, MAX_CUTS, MAX_EVENTS, MAX_STAINS, type Axis, type Cut, type Happening, type Stain, type Take, type TapeEvent, type Worn } from './model';

/** Places are sent as whole numbers from 0 to this, across the cloth. So a shared cloth is GRID threads each way. */
export const GRID = 9999;
/** No share is larger than this, in characters. */
export const LARGEST = 700_000;

export interface Shared {
  worn: Worn;
  /** Columns and rows that the worn cloth's places are counted in. */
  n: number;
  m: number;
  mood: Mood;
  speed: Speed;
  voice: Voice;
  take?: Take;
}

type Row = number[];
export type PackedEvent = (number | Design)[];
export interface PackedWorn { design: Design; stains: Row[]; cuts: Row[] }
interface Packed extends PackedWorn {
  v: 1;
  mood: Mood;
  speed: Speed;
  voice: Voice;
  take?: PackedWorn & { ms: number; ev: PackedEvent[] };
}

const { round } = Math;
export const whole = (v: number) => round(v * GRID);
const cents = (v: number) => round(v * 100);

const placed = <T extends Stain | Cut>(list: T[], n: number, m: number): T[] =>
  list.map(([axis, thread, along, last]) => [axis, whole(thread / (axis ? m : n)), whole(along / (axis ? n : m)), last] as T);

/** A cloth of n by m threads, as one of GRID threads each way. */
export const onGrid = ({ design, stains, cuts }: Worn, n: number, m: number): Worn => ({ design, stains: placed(stains, n, m), cuts: placed(cuts, n, m) });

function packEvent([at, ...e]: TapeEvent): PackedEvent {
  const when = [round(at), e[0]];
  switch (e[0]) {
    case Kind.note:
      return [...when, PARTS.indexOf(e[1]), e[2], cents(e[3]), cents(e[4]), MOODS.indexOf(e[5] ?? 'calm')];
    case Kind.shake:
      return [...when, e[1], whole(e[2]), cents(e[3])];
    case Kind.dye:
      return [...when, e[1], whole(e[2]), whole(e[3]), e[4]];
    case Kind.cloth:
      return [...when, e[1]];
    default:
      return [...when, e[1], whole(e[2]), whole(e[3])];
  }
}

export const packEvents = (ev: TapeEvent[]): PackedEvent[] => ev.map(packEvent);

export function pack({ worn, n, m, mood, speed, voice, take }: Shared): string {
  const packed: Packed = { v: 1, ...onGrid(worn, n, m), mood, speed, voice };
  if (take) {
    packed.take = {
      ...onGrid(take, take.n, take.m),
      ms: round(take.ms),
      ev: packEvents(take.ev),
    };
  }
  return JSON.stringify(packed);
}

/** Thrown inside unpack at the first thing that is not as pack makes it. */
class Wrong extends Error {}

function int(v: unknown, least: number, most: number): number {
  if (!Number.isInteger(v) || (v as number) < least || (v as number) > most) throw new Wrong();
  return v as number;
}

function rows(v: unknown, most: number): unknown[][] {
  if (!Array.isArray(v) || v.length > most || !v.every(Array.isArray)) throw new Wrong();
  return v;
}

function known<T extends string>(v: unknown, names: readonly T[]): T {
  if (!names.includes(v as T)) throw new Wrong();
  return v as T;
}

function design(v: unknown): Design {
  const read = typeof v === 'object' ? readDesign(v) : undefined;
  if (!read) throw new Wrong();
  return read;
}

const axis = (v: unknown) => int(v, 0, 1) as Axis;
const place = (v: unknown) => int(v, 0, GRID);

const worn = (from: Record<string, unknown>): Worn => ({
  design: design(from.design),
  stains: rows(from.stains, MAX_STAINS).map((s): Stain => [axis(s[0]), place(s[1]), place(s[2]), int(s[3], 0, 5) as DyeIndex]),
  cuts: rows(from.cuts, MAX_CUTS).map((c): Cut => [axis(c[0]), place(c[1]), place(c[2]), int(c[3], 0, 1) as 0 | 1]),
});

function happening(e: unknown[]): Happening {
  const kind = int(e[1], 0, 5) as Happening[0];
  switch (kind) {
    case Kind.note: {
      const mood = MOODS[int(e[6], 0, MOODS.length - 1)];
      const part = PARTS[int(e[2], 0, PARTS.length - 1)];
      return [kind, part, int(e[3], 0, 15), int(e[4], 0, 100) / 100, int(e[5], -100, 100) / 100, mood];
    }
    case Kind.shake:
      return [kind, axis(e[2]), place(e[3]) / GRID, int(e[4], 0, 100) / 100];
    case Kind.dye:
      return [kind, axis(e[2]), place(e[3]) / GRID, place(e[4]) / GRID, int(e[5], 0, 5) as DyeIndex];
    case Kind.cloth:
      return [kind, design(e[2])];
    default:
      return [kind, axis(e[2]), place(e[3]) / GRID, place(e[4]) / GRID];
  }
}

const events = (v: unknown, longest: number) => rows(v, MAX_EVENTS).map((e): TapeEvent => [int(e[0], 0, longest), ...happening(e)]);

/** Run a reader, and give undefined if it finds anything wrong. */
function checked<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch (error) {
    if (error instanceof Wrong || error instanceof SyntaxError) return undefined;
    throw error;
  }
}

export const readEvents = (v: unknown, longest: number): TapeEvent[] | undefined => checked(() => events(v, longest));
export const readWorn = (v: unknown): Worn | undefined => checked(() => worn((v ?? {}) as Record<string, unknown>));

/** Reads what pack wrote. Anything else, from anyone, gives undefined. */
export function unpack(text: string): Shared | undefined {
  if (text.length > LARGEST) return undefined;
  return checked(() => {
    const from = JSON.parse(text) as Record<string, unknown> | null;
    if (from?.v !== 1) return undefined;
    const shared: Shared = {
      worn: worn(from),
      n: GRID,
      m: GRID,
      mood: known(from.mood, MOODS),
      speed: known(from.speed, SPEED_NAMES),
      voice: known(from.voice, VOICES),
    };
    if (from.take !== undefined) {
      const take = (from.take ?? {}) as Record<string, unknown>;
      const ev = events(take.ev, LONGEST_TAKE_MS + 1000);
      if (!ev.length) return undefined;
      shared.take = { ...worn(take), ev, ms: int(take.ms, 1, LONGEST_TAKE_MS), n: GRID, m: GRID };
    }
    return shared;
  });
}

/** Whether a photo's weave is anywhere in it. */
export const holdsPhoto = ({ worn, take }: Pick<Shared, 'worn' | 'take'>): boolean =>
  [worn.design, take?.design, ...(take?.ev ?? []).map((e) => (e[1] === Kind.cloth ? e[2] : undefined))].some((d) => d?.woven?.kind === 'photo');
