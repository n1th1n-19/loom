import { DurableObject } from 'cloudflare:workers';
import { LARGEST } from '../../src/pack';
import { alter, Closed, packDeed, parse, readDeed, type Hung } from '../../src/room';

/** An empty room is deleted after this. */
const EMPTY_MS = 24 * 3600_000;
const SAVE_MS = 3000;
/** Browsers ping every 20 seconds, or once a minute in a hidden tab. Longer than this, and they have gone. */
const SILENT_MS = 150_000;

/** One cloth, and the two people playing it. It sleeps between messages, and costs nothing while it does. */
export class Room extends DurableObject {
  private hung?: Hung;
  private saving?: ReturnType<typeof setTimeout>;

  constructor(state: DurableObjectState, env: Cloudflare.Env) {
    super(state, env);
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    void state.blockConcurrencyWhile(async () => {
      this.hung = await state.storage.get<Hung>('hung');
    });
  }

  async begin(hung: Hung): Promise<void> {
    this.hung = hung;
    await this.ctx.storage.put('hung', hung);
    await this.ctx.storage.setAlarm(Date.now() + EMPTY_MS);
  }

  override async fetch(request: Request): Promise<Response> {
    const me = new URL(request.url).searchParams.get('me')?.slice(0, 40) || 'someone';
    const [client, server] = Object.values(new WebSocketPair());
    const welcome = new Response(null, { status: 101, webSocket: client });
    const refuse = (code: number, reason: string) => {
      server.accept();
      server.close(code, reason);
      return welcome;
    };
    if (!this.hung) return refuse(Closed.missing, 'missing');
    // Someone whose connection dropped may be back before the old one is known to be dead.
    for (const old of this.people()) {
      if (this.ctx.getTags(old).includes(me) || this.isSilent(old)) old.close(Closed.replaced, 'replaced');
    }
    if (this.people().length >= 2) return refuse(Closed.full, 'full');
    server.serializeAttachment(Date.now());
    this.ctx.acceptWebSocket(server, [me]);
    this.show(server);
    this.count();
    return welcome;
  }

  override webSocketMessage(from: WebSocket, message: string | ArrayBuffer): void {
    const { hung } = this;
    if (!hung) return from.close(Closed.missing, 'missing');
    if (message === 'look') return this.show(from);
    const deed = typeof message === 'string' && message.length <= LARGEST ? readDeed(parse(message)) : undefined;
    if (!deed) return from.close(Closed.unreadable, 'unreadable');
    const isCurrent = deed.cloth === hung.cloth;
    if ('next' in deed) {
      // If both hang a new cloth at once, the first to arrive wins, and the other person is sent it.
      if (!isCurrent) return;
      this.hung = { cloth: deed.next, worn: deed.worn };
    } else if (isCurrent) {
      for (const [, ...what] of deed.ev) alter(hung.worn, what);
    }
    if ('next' in deed || deed.ev.length) this.saving ??= setTimeout(() => void this.save(), SAVE_MS);
    // Pack it again, so that only what Loom understands is ever passed on.
    const text = JSON.stringify(packDeed(deed));
    for (const other of this.people(from)) other.send(text);
  }

  override async webSocketClose(from: WebSocket): Promise<void> {
    try {
      from.close();
    } catch {
      // It was closed from this side.
    }
    await this.left(from);
  }

  override async webSocketError(from: WebSocket): Promise<void> {
    await this.left(from);
  }

  override async alarm(): Promise<void> {
    if (this.people().length) return this.ctx.storage.setAlarm(Date.now() + EMPTY_MS);
    this.hung = undefined;
    await this.ctx.storage.deleteAll();
  }

  private async left(who: WebSocket): Promise<void> {
    this.count(who);
    if (this.people(who).length || !this.hung) return;
    await this.save();
    await this.ctx.storage.setAlarm(Date.now() + EMPTY_MS);
  }

  private async save(): Promise<void> {
    if (this.saving) clearTimeout(this.saving);
    this.saving = undefined;
    if (this.hung) await this.ctx.storage.put('hung', this.hung);
  }

  private people(but?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((w) => w !== but && w.readyState === WebSocket.OPEN);
  }

  private isSilent(who: WebSocket): boolean {
    const joined = who.deserializeAttachment() as number;
    const heard = this.ctx.getWebSocketAutoResponseTimestamp(who)?.getTime() ?? joined;
    return Date.now() - Math.max(joined, heard) > SILENT_MS;
  }

  private show(to: WebSocket): void {
    to.send(JSON.stringify({ here: this.hung, people: this.people().length }));
  }

  private count(but?: WebSocket): void {
    const people = this.people(but);
    for (const each of people) each.send(JSON.stringify({ people: people.length }));
  }
}
