import { choose, type InstrumentName, type Mood, type Part, type PeopleName } from './instruments';
import { clamp } from './math';
import { clipsOf, gather } from './recordings';

export type { Mood, Part } from './instruments';
/** What the viewer picks from the menu. */
export type Voice = InstrumentName | 'people' | 'band';

/** A note without a mood is calm. */
export interface Note { part: Part; n: number; volume: number; pan: number; mood?: Mood }

const LEVEL = 0.55;
/** A note that waited longer than this for its recording is dropped. */
const TOO_LATE = 0.5;

const isPeople = (part: Part): part is PeopleName => part === 'choir' || part === 'body' || part === 'hum';

/** Every part that touching the cloth can call for. */
const PLAYERS: Partial<Record<Voice, readonly Part[]>> = {
  people: ['choir', 'body', 'hum'],
  band: ['harp', 'kalimba', 'box', 'flute'],
};

/** Output, a little room echo, and a compressor. The same for live playing and for saved files. */
function room(context: BaseAudioContext): GainNode {
  const input = context.createGain();
  const compressor = context.createDynamicsCompressor();
  const echo = context.createConvolver();
  const wet = context.createGain();
  const length = Math.floor(context.sampleRate * 1.8);
  const impulse = context.createBuffer(2, length, context.sampleRate);
  for (let side = 0; side < 2; side++) {
    const data = impulse.getChannelData(side);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  echo.buffer = impulse;
  wet.gain.value = 0.22;
  input.gain.value = LEVEL;
  input.connect(compressor);
  input.connect(echo).connect(wet).connect(compressor);
  compressor.connect(context.destination);
  return input;
}

export class Sound {
  voice: Voice = 'harp';
  mood: Mood = 'calm';
  /** Called when recordings are slow to arrive (true), and again when they have (false). */
  onWaiting: (waiting: boolean) => void = () => {};
  onLoadFailed: () => void = () => {};

  private context?: AudioContext;
  private output?: GainNode;
  private silent = false;

  get muted(): boolean {
    return this.silent;
  }

  set muted(on: boolean) {
    this.silent = on;
    if (this.output) this.output.gain.value = on ? 0 : LEVEL;
  }

  get canHum(): boolean {
    return !!clipsOf('hum');
  }

  /** Browsers allow sound only after a touch or key, so call this from one. */
  wake(): void {
    if (!this.context) {
      const Context = window.AudioContext ?? window.webkitAudioContext;
      if (!Context) return;
      this.context = new Context();
      this.output = room(this.context);
      this.muted = this.silent;
    }
    if (this.context.state !== 'running') this.context.resume().catch(() => {});
  }

  /** Fetch recordings: by default, those of the chosen voice. Returns whether they are ready. */
  async gather(parts: readonly Part[] = this.players): Promise<boolean> {
    let waiting = false;
    const slow = setTimeout(() => this.onWaiting((waiting = true)), 400);
    const ready = await gather(parts).then(() => true, () => false);
    clearTimeout(slow);
    if (waiting) this.onWaiting(false);
    if (!ready) this.onLoadFailed();
    return ready;
  }

  /** The parts that touching the cloth can call for. */
  get players(): readonly Part[] {
    return PLAYERS[this.voice] ?? [this.voice as InstrumentName];
  }

  /** Who plays a note. In the band, each part of the cloth has its own player. */
  partFor(n: number, wanted?: Part): Part {
    if (wanted && isPeople(wanted)) return wanted;
    if (this.voice === 'people') return 'choir';
    if (this.voice !== 'band') return this.voice;
    return wanted ?? (n > 10 ? 'box' : n > 5 ? 'kalimba' : 'harp');
  }

  /** Play now, or after `delay` seconds. */
  play(note: Note, delay = 0): void {
    const { context, output } = this;
    if (!context || !output || this.silent) return;
    const when = context.currentTime + delay;
    if (clipsOf(note.part)) return this.emit(output, when, note);
    // The first notes may come before their recordings do.
    void gather([note.part]).then(
      () => context.currentTime - when < TOO_LATE && this.emit(output, Math.max(when, context.currentTime), note),
      () => this.onLoadFailed(),
    );
  }

  /** Render notes to a stereo WAV file, faster than real time. `at` is in milliseconds. */
  async render(notes: (Note & { at: number })[], ms: number): Promise<Blob> {
    await gather([...new Set(notes.map((note) => note.part))]);
    const rate = 44100;
    const context = new OfflineAudioContext(2, Math.ceil((ms / 1000 + 2.5) * rate), rate);
    const output = room(context);
    for (const note of notes) this.emit(output, Math.max(0, note.at) / 1000, note);
    return wav(await context.startRendering());
  }

  private emit(to: AudioNode, when: number, { part, n, volume, pan, mood = 'calm' }: Note): void {
    const clips = clipsOf(part);
    if (!clips) return;
    const { name, rate } = choose(part, clamp(n, 0, 15), volume, mood, [...clips.keys()]);
    const clip = clips.get(name);
    if (!clip) return;
    const { context } = to;
    const source = new AudioBufferSourceNode(context, { buffer: clip.buffer, playbackRate: rate });
    const gain = new GainNode(context, { gain: volume });
    const side = new StereoPannerNode(context, { pan });
    source.connect(gain).connect(side).connect(to);
    source.start(when, clip.offset);
  }
}

function wav(audio: AudioBuffer): Blob {
  const [left, right] = [audio.getChannelData(0), audio.getChannelData(1)];
  const bytes = left.length * 4;
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const text = (at: number, s: string) => [...s].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + bytes, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); // header size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 2, true); // channels
  view.setUint32(24, audio.sampleRate, true);
  view.setUint32(28, audio.sampleRate * 4, true);
  view.setUint16(32, 4, true); // bytes per frame
  view.setUint16(34, 16, true); // bits per sample
  text(36, 'data');
  view.setUint32(40, bytes, true);
  let peak = 0.01;
  for (let i = 0; i < left.length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  for (let i = 0; i < left.length; i++) {
    view.setInt16(44 + i * 4, (left[i] * 29000) / peak, true);
    view.setInt16(46 + i * 4, (right[i] * 29000) / peak, true);
  }
  return new Blob([view], { type: 'audio/wav' });
}
