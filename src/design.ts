import { POTS } from './dyes';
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
  a.seed === b.seed && a.picture === b.picture && a.pot === b.pot;

export const nameOf = (design: Design): string => PICTURES[design.picture].name;

/** Reads a saved design, or a bare seed from the first version. Undefined if it is neither. */
export function readDesign(saved: unknown): Design | undefined {
  if (Number.isInteger(saved) && (saved as number) > 0) return fromSeed(saved as number);
  const d = saved as Partial<Design> | null | undefined;
  const whole = (v: unknown, below: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < below;
  if (d?.v !== 1 || !whole(d.seed, 2 ** 31) || !whole(d.picture, PICTURES.length) || !whole(d.pot, POTS.length)) return undefined;
  return { v: 1, seed: d.seed, picture: d.picture, pot: d.pot };
}
