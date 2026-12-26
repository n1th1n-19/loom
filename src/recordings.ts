import type { Part } from './instruments';

export interface Clip {
  buffer: AudioBuffer;
  /** Seconds of silence to skip, which MP3 adds in front. */
  offset: number;
}

const FILES = import.meta.glob<string>('./recordings/*/*.mp3', { query: '?url', import: 'default', eager: true });

/** Decodes without a live AudioContext, so recordings can load before the first touch. */
const decoder = () => new OfflineAudioContext(1, 1, 44100);

const loaded = new Map<Part, Map<string, Clip>>();
const loading = new Map<Part, Promise<void>>();

/** The recordings of one instrument, once they have arrived. */
export const clipsOf = (part: Part): Map<string, Clip> | undefined => loaded.get(part);

/** Fetch these instruments, each only once. A failed one can be tried again. */
export async function gather(parts: readonly Part[]): Promise<void> {
  await Promise.all(
    parts.map((part) => {
      const busy = loading.get(part) ?? fetchPart(part);
      loading.set(part, busy);
      busy.catch(() => loading.delete(part));
      return busy;
    }),
  );
}

async function fetchPart(part: Part): Promise<void> {
  const context = decoder();
  const clips = new Map<string, Clip>();
  const folder = `./recordings/${part}/`;
  await Promise.all(
    Object.entries(FILES)
      .filter(([path]) => path.startsWith(folder))
      .map(async ([path, url]) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`${url}: ${response.status}`);
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        clips.set(path.slice(folder.length, -'.mp3'.length), { buffer, offset: start(buffer) });
      }),
  );
  loaded.set(part, clips);
}

function start(buffer: AudioBuffer): number {
  const data = buffer.getChannelData(0);
  const peak = data.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  const first = data.findIndex((v) => Math.abs(v) >= peak * 0.025);
  return Math.max(0, first / buffer.sampleRate - 0.002);
}
