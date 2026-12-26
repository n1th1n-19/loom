import { Dye, type DyeIndex } from './dyes';
import type { Design } from './design';
import type { Random } from './math';

/** The dye at a point. x and y run from the centre, in units of the cloth's short side. */
export type Picture = (x: number, y: number) => DyeIndex;

type Palette = readonly [DyeIndex, DyeIndex, DyeIndex, DyeIndex];

interface Loom {
  colours: Palette;
  r: Random;
  horizon: number;
  cx: number;
  radius: number;
  step: number;
  /** A fixed random number for each n, the same on every visit to this cloth. */
  chance(n: number): number;
}

const { madder, rose, indigo, sky, linen } = Dye;
const PALETTES: readonly Palette[] = [
  [madder, indigo, linen, rose],
  [indigo, madder, linen, sky],
  [linen, madder, indigo, rose],
  [madder, linen, indigo, sky],
];

const { abs, floor, hypot, min, sin } = Math;

/** v folded into a repeat of width n, measured from the middle of the repeat. */
const wrap = (v: number, n: number): number => (((v % n) + n) % n) - n / 2;

function lowSun({ colours: [A, B, C, D], horizon, cx, radius }: Loom): Picture {
  const lanes = [1.02, 0.86, 0.94, 0.62, 0.72, 0.4, 0.5, 0.24, 0.3];
  return (x, y) => {
    const d = hypot(x - cx, y - horizon + 0.1);
    const t = y - horizon;
    if (t < 0) return d < radius * 0.8 ? C : d < radius * 0.98 ? D : A;
    const lane = floor(t / 0.052);
    const into = t / 0.052 - lane;
    const half = radius * (lanes[lane] ?? 0.12);
    if (into < 0.56 && abs(x - cx - 0.03 * sin(lane * 2.4)) < half) return lane % 3 === 1 ? D : C;
    return B;
  };
}

function arches({ colours: [A, B, C, D], step }: Loom): Picture {
  const rings = [C, A, C, D, B, C];
  return (x, y) => {
    const px = ((x + 9) % 0.92) - 0.46;
    const top = y - 0.02;
    const d = top < 0 ? hypot(px, top) : abs(px);
    if (d < 0.42) return rings[floor(d / step) % 6];
    return y > 0.4 ? B : A;
  };
}

function lozenges({ colours: [A, B, C, D], step }: Loom): Picture {
  const rings = [C, B, C, A, D, A];
  return (x, y) => {
    if (abs(y) > 0.45) return B;
    const d = abs(((x + 9.5) % 1) - 0.5) + abs(y) * 0.95;
    return rings[floor(d / step) % 6];
  };
}

function moonOverWater({ colours: [A, B, C, D], horizon, cx }: Loom): Picture {
  return (x, y) => {
    const d = hypot(x - cx, y + 0.17);
    if (d < 0.25) return d < 0.17 ? C : D;
    if (y < horizon + 0.06) return A;
    const t = y - horizon;
    const half = 0.1 + 0.3 * abs(sin(t * 31));
    return abs(x - cx) < half && t % 0.07 < 0.038 ? C : B;
  };
}

function mountains({ colours: [A, B, C, D], cx, r }: Loom): Picture {
  const [far, mid, near] = [r(), r(), r()];
  const ridge = (x: number, base: number, height: number, often: number, shift: number) =>
    base - height * (1 - 2 * abs(wrap(x * often + shift, 1))) - 0.03 * abs(wrap(x * often * 4 + shift, 1));
  return (x, y) => {
    const front = ridge(x, 0.42, 0.2, 1.1, near);
    if (y > front) return (y - front) % 0.12 < 0.022 ? C : A;
    if (y > ridge(x, 0.22, 0.22, 1.6, mid)) return B;
    const back = ridge(x, 0.02, 0.24, 1.15, far);
    if (y > back) return y - back < 0.055 ? C : D;
    return hypot(x - cx * 3, y + 0.32) < 0.1 ? C : A;
  };
}

function waves({ colours: [A, B, C, D] }: Loom): Picture {
  const [wide, tall] = [0.42, 0.115];
  const rings = [B, B, D, B, C, A, C];
  return (x, y) => {
    // the lowest scale that reaches this point lies on top
    for (let k = floor((y + 3) / tall) + 2; ; k--) {
      const d = hypot(wrap(x + ((k & 1) * wide) / 2, wide), y + 3 - k * tall);
      if (d < wide / 2) return rings[min(6, floor(d / 0.031))];
    }
  };
}

function treeOfLife({ colours: [A, B, C, D] }: Loom): Picture {
  return (x, y) => {
    const px = abs(x);
    if (y > 0.38) return (y - 0.38) % 0.09 < 0.026 ? C : B;
    if (hypot(px, y + 0.4) < 0.05) return D;
    for (let k = 0; k < 4; k++) {
      const reach = 0.36 - k * 0.075;
      const root = 0.24 - k * 0.15;
      const fruit = hypot(px - reach, root - reach * 0.55 - y);
      if (fruit < 0.03) return B;
      if (fruit < 0.064) return k % 2 ? D : C;
      if (px < reach && abs(y - (root - px * 0.55)) < 0.013) return C;
    }
    return px < 0.024 + Math.max(0, y - 0.28) * 0.35 && y > -0.36 ? C : A;
  };
}

function shoal({ colours: [A, B, C, D] }: Loom): Picture {
  return (x, y) => {
    const row = floor((y + 3) / 0.2);
    const u = wrap(x + row * 0.17, 0.5) * (row & 1 ? 1 : -1);
    const v = wrap(y + 3, 0.2);
    if (hypot(u - 0.1, v + 0.012) < 0.013) return B;
    if ((u / 0.155) ** 2 + (v / 0.064) ** 2 < 1) return u > 0.05 || floor((u + 1) / 0.036) % 2 ? C : D;
    if (u < -0.12 && u > -0.215 && abs(v) < (-u - 0.1) * 0.62) return C;
    return row % 4 === 1 ? A : B;
  };
}

function comet({ colours: [, B, C, D], chance }: Loom): Picture {
  const tail = [C, B, D, B, C, B, D];
  return (x, y) => {
    const [dx, dy] = [x + 0.26, y - 0.16];
    const along = dx * 0.86 - dy * 0.5;
    const across = dx * 0.5 + dy * 0.86;
    const d = hypot(dx, dy);
    if (d < 0.1) return C;
    if (d < 0.145) return D;
    const w = 0.13 + along * 0.16;
    if (along > 0 && abs(across) < w) return tail[floor(((across + w) / w) * 3.49)];
    const star = chance(floor(x / 0.17) * 13 + floor(y / 0.17) * 57) > 0.72;
    return star && abs(wrap(x, 0.17)) + abs(wrap(y, 0.17)) < 0.02 ? C : B;
  };
}

function bloom({ colours: [A, B, C, D] }: Loom): Picture {
  const rings = [A, D, C, D, A, C];
  return (x, y) => {
    const d = hypot(x, y + 0.04);
    const q = d / (0.3 + 0.14 * abs(Math.cos(Math.atan2(y + 0.04, x) * 4)));
    if (d < 0.05) return B;
    if (d < 0.1) return C;
    if (q < 1) return rings[min(5, floor(q * 6))];
    return abs(y) > 0.47 && abs(y) < 0.5 ? C : B;
  };
}

function steps({ colours: [A, B, C, D] }: Loom): Picture {
  const bands = [A, C, B, D, B, C];
  return (x, y) => bands[floor((y + 3 - floor(abs(wrap(x, 0.64)) / 0.04) * 0.04) / 0.08) % 6];
}

function village({ colours: [A, B, C, D], cx, chance }: Loom): Picture {
  const streets = [
    { shift: 0.12, base: 0.58, wall: A, window: C },
    { shift: 0, base: 0.32, wall: D, window: B },
  ];
  return (x, y) => {
    for (const { shift, base, wall, window } of streets) {
      const n = floor((x + shift) / 0.24);
      const u = wrap(x + shift, 0.24);
      const eaves = base - 0.26 - 0.16 * chance(n + shift * 99);
      if (abs(u) >= 0.112 || y <= eaves - 0.1 + abs(u) * 0.85) continue;
      if (y < eaves) return C;
      const pane = abs(wrap(u, 0.1)) > 0.022 && abs(wrap(y - eaves, 0.11)) < 0.03;
      return pane && chance(n * 7 + floor((y - eaves) / 0.11) * 3 + (u > 0 ? 1 : 0)) > 0.3 ? window : wall;
    }
    return hypot(x - cx * 2, y + 0.34) < 0.085 ? C : B;
  };
}

/**
 * Add new ones at the end only: saved cloths remember their place in this list.
 * palettes: how many of PALETTES suit the picture, counted from the first.
 */
export const PICTURES: readonly { name: string; palettes: number; draw(loom: Loom): Picture }[] = [
  { name: 'Low sun', palettes: 4, draw: lowSun },
  { name: 'Arches', palettes: 4, draw: arches },
  { name: 'Lozenges', palettes: 4, draw: lozenges },
  { name: 'Moon over water', palettes: 4, draw: moonOverWater },
  { name: 'Mountains', palettes: 4, draw: mountains },
  { name: 'Waves', palettes: 1, draw: waves },
  { name: 'Tree of life', palettes: 2, draw: treeOfLife },
  { name: 'Shoal', palettes: 1, draw: shoal },
  { name: 'Comet', palettes: 1, draw: comet },
  { name: 'Bloom', palettes: 4, draw: bloom },
  { name: 'Steps', palettes: 2, draw: steps },
  { name: 'Village at night', palettes: 1, draw: village },
];

/** The seed of the cloth every visit opens with. It always takes the first palette. */
export const FIRST_SEED = 7;

export function picture({ seed, picture: which }: Design, r: Random): Picture {
  const { palettes, draw } = PICTURES[which];
  const colours = PALETTES[seed === FIRST_SEED || palettes === 1 ? 0 : floor(r() * palettes)];
  const horizon = 0.06 + r() * 0.1;
  const cx = (r() - 0.5) * 0.16;
  const radius = 0.36 + r() * 0.05;
  const step = 0.075 + r() * 0.02;
  const chance = (n: number) => {
    const v = sin(n * 127.1 + seed) * 43758.5453;
    return v - floor(v);
  };
  return draw({ colours, r, horizon, cx, radius, step, chance });
}
