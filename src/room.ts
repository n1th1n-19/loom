/** What two people playing together send each other, and how the server keeps their cloth. Needs no browser. */
import { GRID, readEvents, readWorn, packEvents, whole, type PackedEvent, type PackedWorn } from './pack';
import { Kind, MAX_CUTS, MAX_STAINS, type Happening, type TapeEvent, type Worn } from './model';

/** Where a hand is, as fractions of the screen, and how far it parts the threads. 0 means it has left. */
export type Reach = [x: number, y: number, amount: number];

/** Each cloth hung in a room has a name of its own, so that what was done to an old one never lands on the next. */
export interface Hung { cloth: string; worn: Worn }

/** `ev` holds what was done to a cloth. `next` hangs another in its place. Worn cloths are GRID threads each way. */
export type Deed = { cloth: string; ev: TapeEvent[]; hand?: Reach } | { cloth: string; next: string; worn: Worn };

/** From the server: the cloth as it stands, or how many people are here. */
export type News = Deed | { here: Hung; people: number } | { people: number };

/** Why the server closes a connection. */
export const Closed = { unreadable: 4000, full: 4001, missing: 4004, replaced: 4009 } as const;

type Packed = { cloth?: unknown; ev?: PackedEvent[]; hand?: number[]; next?: unknown; worn?: PackedWorn };

const isName = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);

/** What a message says, or undefined if it is not JSON. */
export function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function readHung(from: unknown): Hung | undefined {
  const { cloth, worn } = (from ?? {}) as Packed;
  const read = isName(cloth) ? readWorn(worn) : undefined;
  return read && { cloth: cloth as string, worn: read };
}

export function packDeed(deed: Deed): object {
  if ('next' in deed) return deed;
  const { cloth, ev, hand } = deed;
  return { cloth, ev: packEvents(ev), ...(hand && { hand: hand.map(whole) }) };
}

/** Undefined for anything that packDeed would not make. */
export function readDeed(from: unknown): Deed | undefined {
  const { cloth, ev, hand, next } = (from ?? {}) as Packed;
  if (!isName(cloth)) return undefined;
  if (next !== undefined) {
    const hung = readHung(from);
    return hung && isName(next) ? { ...hung, next } : undefined;
  }
  const read = readEvents(ev, 1000);
  if (!read || read.some((e) => e[1] === Kind.cloth)) return undefined;
  if (hand === undefined) return { cloth, ev: read };
  const isHand = Array.isArray(hand) && hand.length === 3 && hand.every((v) => Number.isInteger(v) && v >= 0 && v <= GRID);
  return isHand ? { cloth, ev: read, hand: hand.map((v) => v / GRID) as Reach } : undefined;
}

/** Do to the server's copy of a cloth what was done to it on someone's screen. */
export function alter({ stains, cuts }: Worn, what: Happening): void {
  if (what[0] === Kind.dye) {
    stains.push([what[1], whole(what[2]), whole(what[3]), what[4]]);
    if (stains.length > MAX_STAINS) stains.shift();
  } else if (what[0] === Kind.cut || what[0] === Kind.mend) {
    const [kind, axis, thread, along] = [what[0], what[1], whole(what[2]), whole(what[3])];
    const at = cuts.findIndex((c) => c[0] === axis && c[1] === thread);
    const hole = cuts[at];
    if (kind === Kind.mend) {
      if (hole) hole[3] = 1;
      return;
    }
    // When both cut one thread at the same moment, the cut nearer its start stands, here and on both screens.
    if (hole && !hole[3] && hole[2] <= along) return;
    if (hole) cuts.splice(at, 1);
    if (cuts.length < MAX_CUTS) cuts.push([axis, thread, along, 0]);
  }
}
