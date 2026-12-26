export const clamp = (v: number, low: number, high: number): number => Math.max(low, Math.min(high, v));

export type Random = () => number;

/** Mulberry32: the same seed always weaves the same cloth. */
export function seeded(seed: number): Random {
  let n = seed | 0;
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
