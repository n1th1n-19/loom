import { Cloth } from './cloth';
import type { Take } from './model';
import { Renderer } from './renderer';
import type { Sound } from './sound';
import { notesOf, perform } from './tape';

const FPS = 30;
/** How long to stay after the last note, while it rings. */
const RINGING_MS = 1800;

/** Size of the cloth, and how many pixels to draw for each of its units. */
export const SHAPES = {
  tall: { width: 432, height: 768, scale: 2.5 },
  square: { width: 540, height: 540, scale: 2 },
} as const;
export type Shape = keyof typeof SHAPES;

export interface Film { file: Blob; type: 'mp4' | 'webm' }

/** Replay a take frame by frame into a video with its sound. Stops with an AbortError if `signal` says so. */
export async function film(take: Take, shape: Shape, sound: Sound, signal: AbortSignal, onProgress: (part: number) => void): Promise<Film> {
  const { AudioBufferSource, BufferTarget, canEncodeAudio, canEncodeVideo, CanvasSource, Mp4OutputFormat, Output, WebMOutputFormat } = await import('mediabunny');
  const { width, height, scale } = SHAPES[shape];
  const size = { width: width * scale, height: height * scale };

  // Instagram and TikTok take MP4 with H.264 and AAC. Many browsers have no AAC of their own.
  const mp4 = await canEncodeVideo('avc', size);
  if (mp4 && !(await canEncodeAudio('aac'))) (await import('@mediabunny/aac-encoder')).registerAacEncoder();
  if (!mp4 && !(await canEncodeVideo('vp9', size))) throw new Error('This browser cannot make videos');

  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [size.width, size.height];
  const renderer = new Renderer(canvas);
  const output = new Output({ format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target: new BufferTarget() });
  try {
    const pictures = new CanvasSource(canvas, { codec: mp4 ? 'avc' : 'vp9', bitrate: 10e6 });
    const music = new AudioBufferSource({ codec: mp4 ? 'aac' : 'opus', bitrate: 160e3 });
    output.addVideoTrack(pictures, { frameRate: FPS });
    output.addAudioTrack(music);
    await output.start();

    const length = take.ms + RINGING_MS;
    const mixed = music.add(await sound.mix(notesOf(take), take.ms, length));
    // Waited for below. Until then, a failure must not count as unhandled.
    mixed.catch(() => {});

    const cloth = new Cloth();
    cloth.resize(width, height);
    cloth.wear(cloth.fit(take, take.n, take.m));
    cloth.weave();
    let begun = -Infinity;
    let next = 0;
    const frames = Math.ceil((length / 1000) * FPS);
    for (let k = 0; k < frames; k++) {
      signal.throwIfAborted();
      const now = (k * 1000) / FPS;
      for (let e = take.ev[next]; e && e[0] <= now; e = take.ev[++next]) if (perform(cloth, e, now)) begun = now;
      cloth.advance(now, false);
      renderer.draw(cloth, { x: 0, y: 0, amount: 0 }, Math.min(99, (now - begun) / 1000));
      await pictures.add(k / FPS, 1 / FPS);
      if (k % 6 === 0) onProgress(k / frames);
    }
    await mixed;
    await output.finalize();
    return { file: new Blob([output.target.buffer!], { type: mp4 ? 'video/mp4' : 'video/webm' }), type: mp4 ? 'mp4' : 'webm' };
  } catch (error) {
    if (output.state === 'started') await output.cancel();
    throw error;
  } finally {
    renderer.release();
  }
}
