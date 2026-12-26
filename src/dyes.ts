export type Rgb = readonly [number, number, number];

/** Every pot fills the same six roles, so a picture can be dyed from any of them. */
export const Dye = { madder: 0, rose: 1, indigo: 2, sky: 3, linen: 4, weld: 5 } as const;
export type DyeIndex = (typeof Dye)[keyof typeof Dye];
export type Pot = readonly [Rgb, Rgb, Rgb, Rgb, Rgb, Rgb];

/** What to call each dye, in the same order as POTS. */
export const DYE_NAMES: readonly (readonly string[])[] = [
  ['red', 'rose', 'indigo', 'sky blue', 'linen', 'yellow'],
  ['brown', 'tan', 'dark slate', 'sage', 'linen', 'yellow'],
  ['crimson', 'pink', 'plum', 'lilac', 'linen', 'yellow'],
  ['teal', 'mint', 'navy', 'coral', 'linen', 'yellow'],
  ['orange', 'apricot', 'wine', 'dusty pink', 'linen', 'lemon'],
];

/** Add new ones at the end only: saved cloths remember their place in this list. */
export const POTS: readonly Pot[] = [
  // madder and indigo
  [[172, 38, 40], [219, 122, 104], [30, 45, 98], [104, 142, 178], [232, 218, 186], [250, 196, 30]],
  // walnut and iron
  [[122, 64, 42], [208, 142, 96], [30, 50, 58], [112, 152, 148], [236, 222, 190], [250, 196, 30]],
  // cochineal
  [[164, 24, 80], [228, 128, 146], [50, 28, 74], [150, 128, 188], [238, 222, 206], [255, 192, 40]],
  // sea
  [[14, 102, 110], [118, 188, 176], [16, 38, 72], [230, 118, 90], [236, 226, 202], [250, 204, 50]],
  // marigold
  [[206, 98, 24], [238, 172, 90], [90, 24, 44], [194, 82, 94], [242, 228, 198], [252, 232, 70]],
];
