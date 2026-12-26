const TAU = Math.PI * 2;
const { exp, min, random, sin } = Math;
const noise = () => random() * 2 - 1;

export interface Instrument {
  seconds: number;
  /** How far above the written pitch it sounds: 2 is an octave up. */
  up: number;
  /** Loudest sample. Sustained instruments are kept lower, because they sound louder. */
  peak: number;
  /**
   * Writes one note into `out`. `n` is its place on the scale.
   * Returns the playback rate that corrects its tuning, if it needs one.
   */
  make(out: Float32Array, pitch: number, rate: number, n: number): number | void;
}

/** A plucked string: a burst of noise that circulates and softens (Karplus-Strong). */
const harp: Instrument = {
  seconds: 2.4,
  up: 1,
  peak: 0.6,
  make(out, pitch, rate) {
    const period = Math.round(rate / pitch);
    let soft = 0;
    for (let i = 0; i < period; i++) out[i] = soft = soft * 0.55 + noise() * 0.45;
    for (let i = period; i < out.length; i++) {
      out[i] = 0.4985 * (out[i - period] + (i > period ? out[i - period - 1] : 0));
    }
    return (pitch * (period + 0.5)) / rate;
  },
};

const kalimba: Instrument = {
  seconds: 1.6,
  up: 2,
  peak: 0.6,
  make(out, pitch, rate) {
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      const tine = sin(TAU * pitch * t) * exp(-t * 4.2);
      const ring = 0.28 * sin(TAU * pitch * 5.4 * t) * exp(-t * 26);
      const thumb = 0.25 * noise() * exp(-t * 240);
      out[i] = tine + ring + thumb;
    }
  },
};

const box: Instrument = {
  seconds: 2.4,
  up: 4,
  peak: 0.6,
  make(out, pitch, rate) {
    const partials = [
      { times: 1, level: 1, decay: 2.2 },
      { times: 2.76, level: 0.4, decay: 4.5 },
      { times: 5.4, level: 0.2, decay: 9 },
    ].filter((p) => p.times * pitch < rate * 0.45);
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      for (const p of partials) out[i] += p.level * sin(TAU * pitch * p.times * t) * exp(-t * p.decay);
    }
  },
};

const flute: Instrument = {
  seconds: 1.3,
  up: 2,
  peak: 0.32,
  make(out, pitch, rate) {
    let air = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      const w = TAU * pitch * t + 0.315 * min(1, t * 2) * sin(TAU * 5.1 * t);
      air = air * 0.8 + noise() * 0.2;
      const breath = min(1, t / 0.07) * min(1, (1.3 - t) / 0.55);
      out[i] = breath * (sin(w) + 0.22 * sin(2 * w) + 0.07 * sin(3 * w) + air * (0.18 + 0.6 * exp(-t * 22)));
    }
  },
};

const cello: Instrument = {
  seconds: 1.8,
  up: 1,
  peak: 0.34,
  make(out, pitch, rate) {
    const partials = min(12, Math.floor(4200 / pitch));
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      const w = TAU * pitch * t + min(1, t * 1.6) * 0.32 * sin(TAU * 5.4 * t);
      let v = 0;
      for (let k = 1; k <= partials; k++) v += sin(k * w) / k ** 1.25;
      out[i] = v * min(1, t / 0.11) * min(1, (1.8 - t) / 0.8);
    }
  },
};

/** Deep skin on the low notes, a smaller drum in the middle, wood and shaker at the top. */
const drums: Instrument = {
  seconds: 0.7,
  up: 1,
  peak: 0.6,
  make(out, _pitch, rate, n) {
    const drum =
      n < 6
        ? { hz: 52 + n * 7, bend: 1.6, decay: 7, hiss: 0.12, hissDecay: 70 }
        : n < 11
          ? { hz: 120 + (n - 6) * 24, bend: 0.7, decay: 13, hiss: 0.22, hissDecay: 70 }
          : { hz: 620 + (n - 11) * 150, bend: 0, decay: 48, hiss: 0.3, hissDecay: 38 };
    let phase = 0;
    let before = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      const z = noise();
      phase += (TAU * drum.hz * (1 + drum.bend * exp(-t * 34))) / rate;
      out[i] = sin(phase) * exp(-t * drum.decay) + (z - before) * drum.hiss * exp(-t * drum.hissDecay);
      before = z;
    }
  },
};

export const INSTRUMENTS = { harp, kalimba, box, flute, cello, drums };
export type InstrumentName = keyof typeof INSTRUMENTS;

/** Pitch of a place on the scale: minor pentatonic, rising from a low G. */
export const pitchOf = (n: number): number => 98 * 2 ** ((Math.floor(n / 5) * 12 + [0, 3, 5, 7, 10][n % 5]) / 12);
