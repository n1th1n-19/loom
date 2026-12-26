import { Cloth } from './cloth';
import type { Worn } from './model';
import { Renderer } from './renderer';

const WEAVING_SECONDS = 5;
const FINISHED = -1e5;

/** The hand that parts the threads: it eases after the pointer and springs open and shut. */
class Hand {
  x = 0;
  y = 0;
  amount = 0;
  private toX = 0;
  private toY = 0;
  private goal = 0;
  private speed = 0;

  reach(x: number, y: number, goal: number): void {
    if (this.amount < 0.02) [this.x, this.y] = [x, y];
    [this.toX, this.toY, this.goal] = [x, y, goal];
  }

  leave(): void {
    this.goal = 0;
  }

  /** Returns whether the hand is still moving. */
  advance(dt: number, calm: boolean): boolean {
    if (calm) {
      [this.x, this.y, this.amount, this.speed] = [this.toX, this.toY, this.goal, 0];
      return false;
    }
    this.speed += ((this.goal - this.amount) * 170 - this.speed * 17) * dt;
    this.amount += this.speed * dt;
    const ease = 1 - Math.exp(-dt * 18);
    this.x += (this.toX - this.x) * ease;
    this.y += (this.toY - this.y) * ease;
    const springing = Math.abs(this.speed) + Math.abs(this.goal - this.amount) > 0.002;
    const travelling = this.amount > 0.01 && Math.hypot(this.toX - this.x, this.toY - this.y) > 0.1;
    if (springing || travelling) return true;
    [this.amount, this.speed] = [this.goal, 0];
    return false;
  }
}

/** Puts the cloth on the canvas and redraws it only while something moves. */
export class Stage {
  readonly cloth = new Cloth();
  readonly hand = new Hand();
  /** The hand of someone playing along from elsewhere. */
  readonly other = new Hand();
  readonly canvas: HTMLCanvasElement;
  /** Called whenever a cloth has been woven or rewoven. */
  onWeave: () => void = () => {};
  /** Called after onWeave when the cloth was rewoven for a new size of screen. */
  onResize: () => void = () => {};

  private readonly quiet = matchMedia('(prefers-reduced-motion: reduce)');
  private renderer: Renderer;
  private begun = performance.now();
  private frame = 0;
  private last = 0;

  /** Throws when WebGL 2 is missing. */
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.renderer = new Renderer(canvas);
      this.wake();
    });
  }

  /** The viewer asked for less motion. */
  get calm(): boolean {
    return this.quiet.matches;
  }

  open(): void {
    this.fit();
    new ResizeObserver(() => this.fit()).observe(this.canvas);
  }

  /** Put up a cloth. A fresh one weaves itself; otherwise it appears finished. */
  hang(worn: Worn, fresh: boolean): void {
    this.cloth.wear(worn);
    this.begun = fresh ? performance.now() : FINISHED;
    if (!this.cloth.width) return;
    this.cloth.weave();
    this.onWeave();
    this.wake();
  }

  wake(): void {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.draw);
  }

  private fit(): void {
    const { canvas, cloth } = this;
    const { clientWidth: width, clientHeight: height } = canvas;
    const ratio = Math.min(2, devicePixelRatio || 1);
    if (!width || !height) return;
    if (width === cloth.width && height === cloth.height && canvas.width === Math.round(width * ratio)) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    cloth.resize(width, height);
    cloth.weave();
    this.onWeave();
    this.onResize();
    this.wake();
  }

  private readonly draw = (now: number): void => {
    this.frame = 0;
    const dt = Math.min(0.033, (now - this.last) / 1000) || 0.016;
    this.last = now;
    const age = this.calm ? 99 : (now - this.begun) / 1000;
    const moving = [age < WEAVING_SECONDS, this.hand.advance(dt, this.calm), this.other.advance(dt, this.calm), this.cloth.advance(now, this.calm)];
    this.renderer.draw(this.cloth, this.hand, age, this.other);
    if (moving.includes(true) && !this.frame) this.frame = requestAnimationFrame(this.draw);
  };
}
