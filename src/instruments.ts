/** Shared cloths remember places in these lists. Add to the end only. */
export const PARTS = ['harp', 'kalimba', 'box', 'flute', 'cello', 'drums', 'choir', 'body', 'hum'] as const;
export const MOODS = ['calm', 'bright', 'sad', 'mysterious'] as const;
export const SPEED_NAMES = ['slow', 'normal', 'fast'] as const;
/** What the viewer picks from the menu. */
export const VOICES = ['harp', 'people', 'kalimba', 'box', 'flute', 'cello', 'drums', 'band'] as const;

/** Each part is a folder in recordings/. */
export type Part = (typeof PARTS)[number];
export type Mood = (typeof MOODS)[number];
export type Speed = (typeof SPEED_NAMES)[number];
export type Voice = (typeof VOICES)[number];
/** Recorded people: a choir on the scale, claps and stomps, and one hummed tune. */
export type PeopleName = 'choir' | 'body' | 'hum';
export type InstrumentName = Exclude<Part, PeopleName>;

/** Octaves above the written note. `box` was a music box, and is now a glockenspiel. */
const RAISED: Partial<Record<Part, number>> = { kalimba: 1, flute: 1, box: 2 };

/** At this volume and above, the cello is plucked and the flute is tongued, if there is a recording of it. */
const SHORT_FROM = 0.6;

/** Five steps to the octave, in semitones. Every one has a fifth, so the bass and choir always agree with it. */
const SCALES: Record<Mood, readonly number[]> = {
  calm: [0, 3, 5, 7, 10],
  bright: [0, 2, 4, 7, 9],
  sad: [0, 2, 3, 7, 8],
  mysterious: [0, 1, 5, 7, 10],
};

/** A place on the scale as a MIDI note, rising from a low G. */
export const noteAt = (n: number, mood: Mood): number => 43 + Math.floor(n / 5) * 12 + SCALES[mood][n % 5];

/** Bass drum, two frame drums, three congas, then five strokes of a darbuka. */
const DRUM_AT = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 6, 7, 8, 9, 10];
const bodyAt = (n: number): string => (n < 3 ? 'stomp' : n < 6 ? 'chest' : n < 10 ? 'clap' : n < 13 ? 'snap' : 'pop');

const either = (a: string, b: string): string => (Math.random() < 0.5 ? a : b);

/**
 * Which recording to play, and how fast, for a place on the scale. Pitched recordings are
 * named after their exact MIDI note, with an "s" for a short note.
 */
export function choose(part: Part, n: number, volume: number, mood: Mood, names: string[]): { name: string; rate: number } {
  if (part === 'hum') return { name: 'hum', rate: 1 };
  if (part === 'body') return { name: bodyAt(n) + either('0', '1'), rate: 1 };
  if (part === 'drums') return { name: DRUM_AT[n] + either('a', 'b'), rate: 1 };

  const wanted = noteAt(n, mood) + 12 * (RAISED[part] ?? 0);
  const short = volume >= SHORT_FROM && names.some((name) => name.endsWith('s'));
  let nearest = Infinity;
  for (const name of names) {
    const note = parseInt(name, 10);
    if (name.endsWith('s') === short && Math.abs(note - wanted) < Math.abs(nearest - wanted)) nearest = note;
  }
  return { name: nearest + (short ? 's' : ''), rate: 2 ** ((wanted - nearest) / 12) };
}
