import { POTS } from './dyes';
import { seeded } from './math';
import { FIRST_SEED, PICTURES } from './pictures';

/**
 * Everything needed to weave the same cloth again. The picture and the dyes are written
 * down, not worked out, so saved cloths survive new ones being added to the end of
 * PICTURES and POTS.
 */
export interface Design {
  v: 1;
  /** Decides the small things: slips, tones, where the yellow thread runs. */
  seed: number;
  picture: number;
  pot: number;
  /** A word or photo to weave in place of the picture. */
  woven?: Woven;
}

/** A small picture in six dyes. */
export interface Woven {
  kind: 'word' | 'photo';
  name: string;
  /** Size in threads, each at most 160. */
  w: number;
  h: number;
  /** The dye of each crossing, row by row: one digit, 0 to 5. */
  dyes: string;
}

/** The first version kept only a seed. These numbers must never change, or old takes lose their cloth. */
const OLD_PICTURES = 12;
const OLD_POTS = 5;

export const fromSeed = (seed: number): Design =>
  seed === FIRST_SEED
    ? { v: 1, seed, picture: 0, pot: 0 }
    : { v: 1, seed, picture: seed % OLD_PICTURES, pot: Math.floor(seed / OLD_PICTURES) % OLD_POTS };

/** The cloth every visit opens with. */
export const FIRST = fromSeed(FIRST_SEED);

/** Any other cloth, with a different picture from this one. */
export function another(than: Design): Design {
  const pick = (n: number) => Math.floor(Math.random() * n);
  const picture = (than.picture + 1 + pick(PICTURES.length - 1)) % PICTURES.length;
  return { v: 1, seed: 1 + pick(1e6), picture, pot: pick(POTS.length) };
}

export const same = (a: Design, b: Design): boolean =>
  a.seed === b.seed && a.picture === b.picture && a.pot === b.pot && a.woven?.dyes === b.woven?.dyes;

export const nameOf = (design: Design): string => design.woven?.name ?? PICTURES[design.picture].name;

/** These numbers must never change, or a day's cloth would change with them. */
const DAILY_PICTURES = 12;
const DAILY_POTS = 5;

/** The same cloth for everyone, all day. Days begin at midnight UTC. */
export function ofTheDay(date: Date): Design {
  const day = Math.floor(date.getTime() / 86_400_000);
  const r = seeded(day * 7919);
  // Go through all the pictures in turn, so that none comes back within twelve days.
  return { v: 1, seed: 1 + Math.floor(r() * 1e6), picture: (day * 5) % DAILY_PICTURES, pot: Math.floor(r() * DAILY_POTS) };
}

/** Reads a saved design, or a bare seed from the first version. Undefined if it is neither. */
export function readDesign(saved: unknown): Design | undefined {
  if (Number.isInteger(saved) && (saved as number) > 0) return fromSeed(saved as number);
  const d = saved as Partial<Design> | null | undefined;
  const whole = (v: unknown, below: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < below;
  if (d?.v !== 1 || !whole(d.seed, 2 ** 31) || !whole(d.picture, PICTURES.length) || !whole(d.pot, POTS.length)) return undefined;
  const design: Design = { v: 1, seed: d.seed, picture: d.picture, pot: d.pot };
  if (d.woven === undefined) return design;
  const { kind, name, w, h, dyes }: Partial<Woven> = d.woven ?? {};
  const sound =
    (kind === 'word' || kind === 'photo') && typeof name === 'string' && name.length <= 24 &&
    whole(w, 161) && whole(h, 161) && w > 0 && h > 0 && typeof dyes === 'string' && dyes.length === w * h && /^[0-5]+$/.test(dyes);
  return sound ? { ...design, woven: { kind, name, w, h, dyes } } : undefined;
}
