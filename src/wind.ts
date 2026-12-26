import type { Sound } from './sound';
import type { Stage } from './stage';

const FIRST_GUST_MS = 20_000;
const LEAST_REST_MS = 9_000;
const MOST_REST_MS = 22_000;
const STEPS = 34;
const STEP_MS = 110;
/** How many threads each side of the front the wind reaches, as a part of the cloth's width. */
const BREADTH = 0.035;

/** When nobody has touched the cloth for a while, a gust crosses it and plays it softly. */
export class Wind {
  /** Whether something else has the cloth: recording, playback, or the cloth playing itself. */
  isBusy: () => boolean = () => false;

  private on = true;
  private timer = 0;
  private readonly stage: Stage;
  private readonly sound: Sound;

  constructor(stage: Stage, sound: Sound) {
    this.stage = stage;
    this.sound = sound;
    this.wait(FIRST_GUST_MS);
    document.addEventListener('visibilitychange', () => this.settle());
  }

  get enabled(): boolean {
    return this.on;
  }

  set enabled(on: boolean) {
    this.on = on;
    this.settle();
  }

  /** The cloth was touched, so the air goes still and the wait begins again. */
  settle(): void {
    this.wait(FIRST_GUST_MS);
  }

  private get isStill(): boolean {
    return !this.on || document.hidden || this.stage.calm || this.sound.muted || this.isBusy();
  }

  private wait(ms: number): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      if (this.isStill) this.wait(FIRST_GUST_MS);
      else this.gust(0, Math.random() < 0.5);
    }, ms);
  }

  private gust(step: number, leftward: boolean): void {
    if (this.isStill) return this.settle();
    if (step > STEPS) return this.wait(LEAST_REST_MS + Math.random() * (MOST_REST_MS - LEAST_REST_MS));
    const { cloth } = this.stage;
    const { cols, rows } = cloth;
    // It rises, then dies away.
    const strength = Math.sin((Math.PI * step) / STEPS);
    const front = leftward ? 1 - step / STEPS : step / STEPS;
    for (let k = 0; k < 7; k++) {
      const col = Math.round((front + (Math.random() - 0.5) * 2 * BREADTH) * cols);
      if (col >= 0 && col < cols) cloth.tremble(0, col, strength * (0.35 + 0.4 * Math.random()));
    }
    cloth.tremble(1, Math.floor(Math.random() * rows), strength * 0.4);
    this.stage.wake();

    const thread = Math.min(cols - 1, Math.floor(front * cols));
    if (Math.random() < 0.3 && !cloth.isCut(0, thread)) {
      const n = Math.floor(front * 15.99);
      const { mood } = this.sound;
      this.sound.play({ part: this.sound.partFor(n, 'harp'), n, volume: 0.08 + 0.16 * strength, pan: front * 1.4 - 0.7, mood });
    }
    this.timer = window.setTimeout(() => this.gust(step + 1, leftward), STEP_MS);
  }
}
