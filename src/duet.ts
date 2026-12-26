import type { Cloth } from './cloth';
import { clamp } from './math';
import { Kind, type Axis, type Happening, type TapeEvent, type Worn } from './model';
import { GRID, onGrid, whole } from './pack';
import { Closed, packDeed, parse, readDeed, readHung, type Deed, type Hung, type Reach } from './room';
import { ask, SERVER } from './share';
import { noteOf, perform, type Tape } from './tape';
import type { Sound } from './sound';
import type { Stage } from './stage';

export type Status = 'off' | 'joining' | 'waiting' | 'together' | 'lost' | 'full' | 'missing';

/** Deeds are sent together, this often. */
const SEND_MS = 50;
const PING_MS = 20_000;
/** How long to wait before each try to connect again. The last one repeats. */
const RETRY_MS = [500, 1000, 2000, 4000, 8000, 15_000];
/** Dye dries in less than this. */
const DRY_MS = 2500;
/** Nothing sent is further ahead than this. */
const AHEAD_MS = 1000;

type Doings = Extract<Deed, { ev: TapeEvent[] }>;

/** Two people playing one cloth. What you do shows at once, and is sent. What they do shows when it arrives. */
export class Duet {
  onChange: () => void = () => {};
  /** Called when the other person does something. */
  onTouch: () => void = () => {};
  status: Status = 'off';
  /** The room, as it appears in its link. */
  code = '';

  /** Tells the server that a new connection is the same person as the old one. */
  private readonly me = crypto.randomUUID();
  private socket?: WebSocket;
  /** The name of the cloth on the stage. Empty until the room has said what hangs in it. */
  private cloth = '';
  /** Whether the stage shows what the room does. Until then, what is done here waits in `outbox`. */
  private ready = false;
  private outbox: Deed[] = [];
  /** When the last of the outbox was begun. */
  private begun = 0;
  private hand?: Reach;
  private sending = 0;
  private pinging = 0;
  private retrying = 0;
  private tries = 0;
  private unanswered = false;
  private playback = false;
  /** When dye last fell here, and theirs. */
  private mineAt = -Infinity;
  private theirsAt = -Infinity;
  private settling = 0;
  /** Holes on this screen, each with the places it was cut at. Screens differ in how many threads they show. */
  private readonly holes = new Map<number, Map<number, number>>();
  private readonly stage: Stage;
  private readonly sound: Sound;
  private readonly tape: Tape;

  constructor(stage: Stage, sound: Sound, tape: Tape) {
    [this.stage, this.sound, this.tape] = [stage, sound, tape];
    window.addEventListener('online', () => this.status === 'lost' && this.connect());
  }

  get isOn(): boolean {
    return this.code !== '' || this.status === 'joining';
  }

  /** Open a room with the cloth on the stage. Throws a ShareError if that fails. */
  async open(): Promise<void> {
    const hung: Hung = { cloth: crypto.randomUUID(), worn: this.worn };
    this.cloth = hung.cloth;
    this.note(hung.worn);
    this.say('joining');
    try {
      const { code } = (await (await ask('/r', { method: 'POST', body: JSON.stringify(hung) })).json()) as { code: string };
      // They may have changed their mind meanwhile.
      if (this.cloth) this.join(code);
    } catch (error) {
      this.leave();
      throw error;
    }
  }

  join(code: string): void {
    if (!/^[A-Za-z0-9]{10}$/.test(code)) return this.say('missing');
    this.code = code;
    this.tries = 0;
    this.say('joining');
    this.connect();
  }

  leave(why: Status = 'off'): void {
    const { socket } = this;
    this.flush();
    this.socket = undefined;
    socket?.close();
    clearTimeout(this.retrying);
    clearTimeout(this.settling);
    this.settling = 0;
    clearInterval(this.pinging);
    [this.code, this.cloth, this.ready, this.outbox, this.hand] = ['', '', false, [], undefined];
    this.holes.clear();
    this.wave([0, 0, 0]);
    this.say(why);
  }

  /** During playback the stage shows another cloth, so nothing is sent or painted. */
  set away(on: boolean) {
    if (on === this.playback) return;
    if (on) this.flush();
    this.playback = on;
    if (on) this.wave([0, 0, 0]);
    else this.look();
  }

  /** Ask for the cloth as it stands, because this screen no longer matches it. */
  look(): void {
    if (!this.cloth) return;
    this.flush();
    this.ready = false;
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send('look');
  }

  /** Something was done here, `later` milliseconds from now. */
  tell(what: Happening, later = 0): void {
    if (!this.cloth || this.playback || what[0] === Kind.cloth) return;
    if (what[0] === Kind.mend) return this.sew(what[1], what[2]);
    if (what[0] === Kind.cut) this.remember(what[1], whole(what[2]), whole(what[3]));
    // Late sounds are worse than none.
    if (!this.ready && what[0] !== Kind.dye && what[0] !== Kind.cut) return;
    this.add(what, later);
    if (what[0] !== Kind.dye) return;
    this.mineAt = performance.now();
    this.dyed();
  }

  /**
   * When both dye one thread at once, each screen sees the drops fall in its own order, and the colours differ a little.
   * Once the cloth is dry, take the server's word for it.
   */
  private dyed(): void {
    const both = Math.abs(this.mineAt - this.theirsAt) < DRY_MS;
    if (!both && !this.settling) return;
    clearTimeout(this.settling);
    this.settling = window.setTimeout(() => {
      this.settling = 0;
      this.look();
    }, DRY_MS);
  }

  /** Another cloth was hung here. */
  wear(): void {
    if (!this.cloth || this.playback) return;
    const next = crypto.randomUUID();
    const { worn } = this;
    this.outbox.push({ cloth: this.cloth, next, worn });
    this.cloth = next;
    this.note(worn);
    this.soon();
  }

  /** The hand is here, or has left if `amount` is 0. */
  reach(x: number, y: number, amount: number): void {
    if (!this.ready || this.playback) return;
    const { width, height } = this.stage.cloth;
    this.hand = [clamp(x / width, 0, 1), clamp(y / height, 0, 1), amount];
    this.soon();
  }

  private get worn(): Worn {
    const { cloth } = this.stage;
    return onGrid(cloth.worn, cloth.cols, cloth.rows);
  }

  private say(status: Status): void {
    this.status = status;
    this.onChange();
  }

  // ---- sending

  private add(what: Happening, later = 0): void {
    const now = performance.now();
    let last = this.outbox.at(-1);
    if (!last || 'next' in last || last.cloth !== this.cloth) {
      last = { cloth: this.cloth, ev: [] };
      this.outbox.push(last);
      this.begun = now;
    }
    last.ev.push([Math.min(AHEAD_MS, now - this.begun + later), ...what]);
    this.soon();
  }

  private soon(): void {
    if (this.ready) this.sending ||= window.setTimeout(() => this.flush(), SEND_MS);
  }

  private flush(): void {
    clearTimeout(this.sending);
    this.sending = 0;
    const { socket, hand } = this;
    if (!this.ready || socket?.readyState !== WebSocket.OPEN) return;
    if (hand) {
      const last = this.outbox.at(-1);
      if (last && 'ev' in last && last.cloth === this.cloth) last.hand = hand;
      else this.outbox.push({ cloth: this.cloth, ev: [], hand });
      this.hand = undefined;
    }
    for (const deed of this.outbox) socket.send(JSON.stringify(packDeed(deed)));
    this.outbox = [];
  }

  // ---- holes

  private holeKey(axis: Axis, thread: number): number {
    return this.stage.cloth.place(axis, thread / GRID) * 2 + axis;
  }

  private remember(axis: Axis, thread: number, along: number): void {
    const key = this.holeKey(axis, thread);
    const places = this.holes.get(key) ?? new Map<number, number>();
    this.holes.set(key, places.set(thread, Math.min(along, places.get(thread) ?? along)));
  }

  private note({ cuts }: Worn): void {
    this.holes.clear();
    for (const [axis, thread, along, mended] of cuts) if (!mended) this.remember(axis, thread, along);
  }

  /** Mend every cut that this hole stands for. */
  private sew(axis: Axis, thread: number): void {
    const key = this.holeKey(axis, whole(thread));
    for (const [place, along] of this.holes.get(key) ?? []) this.add([Kind.mend, axis, place / GRID, along / GRID]);
    this.holes.delete(key);
  }

  // ---- the connection

  private connect(): void {
    clearTimeout(this.retrying);
    const socket = new WebSocket(`${SERVER.replace(/^http/, 'ws')}/r/${this.code}?me=${this.me}`);
    this.socket?.close();
    this.socket = socket;
    this.unanswered = false;
    socket.addEventListener('message', ({ data }) => {
      if (socket === this.socket) this.hear(String(data));
    });
    socket.addEventListener('close', ({ code }) => {
      if (socket !== this.socket) return;
      if (code === Closed.full) this.leave('full');
      else if (code === Closed.missing) this.leave('missing');
      else this.dropped();
    });
    clearInterval(this.pinging);
    this.pinging = window.setInterval(() => {
      // A connection can die without a word.
      if (this.unanswered) return this.dropped();
      if (socket.readyState !== WebSocket.OPEN) return;
      this.unanswered = true;
      socket.send('ping');
    }, PING_MS);
  }

  private dropped(): void {
    const { socket } = this;
    this.socket = undefined;
    socket?.close();
    clearInterval(this.pinging);
    this.ready = false;
    this.hand = undefined;
    this.wave([0, 0, 0]);
    this.retrying = window.setTimeout(() => this.connect(), RETRY_MS[Math.min(this.tries++, RETRY_MS.length - 1)]);
    this.say('lost');
  }

  // ---- hearing

  private hear(text: string): void {
    this.unanswered = false;
    if (text === 'pong') return;
    const news = (parse(text) ?? {}) as { people?: number; here?: unknown };
    if (news.people !== undefined) {
      this.tries = 0;
      const hung = readHung(news.here);
      if (hung) this.catchUp(hung);
      const status = news.people > 1 ? 'together' : 'waiting';
      if (status === 'waiting') this.wave([0, 0, 0]);
      if (status !== this.status) this.say(status);
      return;
    }
    const deed = readDeed(news);
    if (!deed) return;
    this.onTouch();
    if ('next' in deed) this.hang(deed);
    else this.follow(deed);
  }

  /** Show the room's cloth, then do again whatever was done here while it was on its way. */
  private catchUp({ cloth, worn }: Hung): void {
    if (this.playback) return;
    const { outbox, stage } = this;
    const isFirst = !this.cloth;
    this.put(worn, isFirst);
    this.cloth = cloth;
    this.outbox = outbox.filter((deed) => {
      if (deed.cloth !== this.cloth) return false;
      if ('next' in deed) {
        this.cloth = deed.next;
        this.put(deed.worn, true);
        return true;
      }
      deed.ev = deed.ev.filter((e) => e[1] === Kind.dye || e[1] === Kind.cut || e[1] === Kind.mend);
      for (const e of deed.ev) this.paint(stage.cloth, e);
      return true;
    });
    this.ready = true;
    this.flush();
  }

  private put(worn: Worn, fresh: boolean): void {
    this.stage.hang(this.stage.cloth.fit(worn, GRID, GRID), fresh);
    this.note(worn);
  }

  private hang({ next, worn }: Extract<Deed, { next: string }>): void {
    // While waiting for the cloth, it will come with this already done.
    if (!this.ready || this.playback) return;
    this.outbox = [];
    this.cloth = next;
    this.put(worn, true);
    this.tape.write([Kind.cloth, worn.design]);
  }

  private follow({ cloth, ev, hand }: Doings): void {
    if (this.playback) return;
    const { stage, sound, tape } = this;
    for (const event of ev) {
      const [at, ...what] = event;
      if (what[0] === Kind.note) sound.play(noteOf(what), at / 1000);
      else if (!this.ready || cloth !== this.cloth) continue;
      else this.paint(stage.cloth, event);
      if (what[0] === Kind.dye) {
        this.theirsAt = performance.now();
        this.dyed();
      }
      tape.write(what, at);
    }
    if (hand) this.wave(hand);
    stage.wake();
  }

  private paint(on: Cloth, event: TapeEvent): void {
    const [, ...what] = event;
    if (what[0] === Kind.shake && this.stage.calm) return;
    if (what[0] === Kind.cut || what[0] === Kind.mend) {
      const [kind, axis] = what;
      const [thread, along] = [whole(what[2]), whole(what[3])];
      const mine = on.place(axis, what[2]);
      const hole = on.holeAt(axis, mine);
      if (kind === Kind.mend) {
        const places = this.holes.get(this.holeKey(axis, thread));
        places?.delete(thread);
        // It may stand for several cut threads on a larger screen. It is whole when they all are.
        if (hole !== undefined && !places?.size) on.mend(axis, mine, hole);
        return;
      }
      this.remember(axis, thread, along);
      // Both cut this thread at once. The server keeps the cut nearer its start, so do the same.
      if (hole !== undefined && on.place(axis ? 0 : 1, what[3]) < hole) on.mend(axis, mine, hole);
    }
    perform(on, event);
  }

  private wave([x, y, amount]: Reach): void {
    const { other, cloth } = this.stage;
    if (amount) other.reach(x * cloth.width, y * cloth.height, this.stage.calm ? Math.min(amount, 0.3) : amount);
    else other.leave();
    this.stage.wake();
  }
}
