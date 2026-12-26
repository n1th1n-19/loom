import { INSTRUMENTS, pitchOf, type InstrumentName } from './instruments';
import { clamp } from './math';

/** Recorded people: a choir on the scale, claps and stomps, and one hummed tune. */
export type PeopleName = 'choir' | 'body' | 'hum';
export type Part = InstrumentName | PeopleName;
/** What the viewer picks from the menu. */
export type Voice = InstrumentName | 'people' | 'band';

export interface Note { part: Part; n: number; volume: number; pan: number }

interface Clip { buffer: AudioBuffer; rate: number; offset: number }

const LEVEL = 0.55;
const RECORDINGS = import.meta.glob<string>('./recordings/*.mp3', { query: '?url', import: 'default', eager: true });

export const isPeople = (part: Part): part is PeopleName => part === 'choir' || part === 'body' || part === 'hum';

/** Which body sound a place on the scale makes, low to high. There are two takes of each. */
const bodySound = (n: number): string =>
  (n < 3 ? 'stomp' : n < 6 ? 'chest' : n < 10 ? 'clap' : n < 13 ? 'snap' : 'pop') + (Math.random() < 0.5 ? 0 : 1);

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
  onLoadFailed: () => void = () => {};

  private context?: AudioContext;
  private output?: GainNode;
  private silent = false;
  private readonly made = new Map<string, Clip>();
  private readonly recorded = new Map<string, Clip>();
  private loading?: Promise<void>;

  get muted(): boolean {
    return this.silent;
  }

  set muted(on: boolean) {
    this.silent = on;
    if (this.output) this.output.gain.value = on ? 0 : LEVEL;
  }

  get canHum(): boolean {
    return this.recorded.has('hum');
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
    void this.gather();
  }

  /** Fetch the recordings once. A failed attempt can be tried again. */
  gather(): Promise<void> {
    return (this.loading ??= this.load().catch(() => {
      this.loading = undefined;
      this.onLoadFailed();
    }));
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
    if (this.context && this.output && !this.silent) this.emit(this.output, this.context.currentTime + delay, note);
  }

  /** Render notes to a stereo WAV file, faster than real time. `at` is in milliseconds. */
  async render(notes: (Note & { at: number })[], ms: number): Promise<Blob> {
    this.wake();
    await this.gather();
    const rate = 44100;
    const context = new OfflineAudioContext(2, Math.ceil((ms / 1000 + 2.5) * rate), rate);
    const output = room(context);
    for (const note of notes) this.emit(output, Math.max(0, note.at) / 1000, note);
    return wav(await context.startRendering());
  }

  private emit(to: AudioNode, when: number, { part, n, volume, pan }: Note): void {
    const clip = this.clip(part, n);
    if (!clip) return;
    const { context } = to;
    const source = new AudioBufferSourceNode(context, { buffer: clip.buffer, playbackRate: clip.rate });
    const gain = new GainNode(context, { gain: volume });
    const side = new StereoPannerNode(context, { pan });
    source.connect(gain).connect(side).connect(to);
    source.start(when, clip.offset);
  }

  private clip(part: Part, n: number): Clip | undefined {
    if (!isPeople(part)) return this.instrument(part, n);
    const name = part === 'choir' ? `choir${clamp(n, 0, 15)}` : part === 'body' ? bodySound(n) : 'hum';
    // Until the recordings arrive, the harp stands in if people were asked for.
    return this.recorded.get(name) ?? (this.voice === 'people' ? this.instrument('harp', n) : undefined);
  }

  private instrument(name: InstrumentName, n: number): Clip | undefined {
    const id = name + n;
    const ready = this.made.get(id);
    if (ready || !this.context) return ready;
    const { seconds, up, peak, make } = INSTRUMENTS[name];
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(1, Math.floor(sampleRate * seconds), sampleRate);
    const data = buffer.getChannelData(0);
    const rate = make(data, pitchOf(n) * up, sampleRate, n) ?? 1;
    const loudest = data.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
    const fade = Math.min(4000, data.length);
    for (let i = 0; i < data.length; i++) data[i] *= (peak / loudest) * Math.min(1, (data.length - 1 - i) / fade);
    const clip = { buffer, rate, offset: 0 };
    this.made.set(id, clip);
    return clip;
  }

  private async load(): Promise<void> {
    const { context } = this;
    if (!context) throw new Error('No sound yet');
    await Promise.all(
      Object.entries(RECORDINGS).map(async ([path, url]) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`${url}: ${response.status}`);
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        // MP3 adds a little silence in front. Skip it, so notes land on time.
        const first = buffer.getChannelData(0).findIndex((v) => Math.abs(v) >= 0.02);
        const name = path.slice(path.lastIndexOf('/') + 1, -'.mp3'.length);
        this.recorded.set(name, { buffer, rate: 1, offset: Math.max(0, first / buffer.sampleRate - 0.002) });
      }),
    );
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
