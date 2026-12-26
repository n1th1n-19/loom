import { pack, unpack, type Shared } from './pack';

export const SERVER = location.hostname === 'localhost' ? 'http://localhost:8787' : 'https://loom-api.daystack.space';

/** Where a shared cloth is, and the key that can take it down. */
export interface Link { id: string; key: string }

export type Trouble = 'missing' | 'busy' | 'large' | 'offline';

/** A failure with a reason the page can explain. */
export class ShareError extends Error {
  readonly trouble: Trouble;
  constructor(trouble: Trouble) {
    super(trouble);
    this.trouble = trouble;
  }
}

export async function ask(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(SERVER + path, { ...init, signal: AbortSignal.timeout(20_000) }).catch(() => {
    throw new ShareError('offline');
  });
  if (response.ok) return response;
  throw new ShareError(({ 404: 'missing', 429: 'busy', 413: 'large' } as const)[response.status as 404] ?? 'offline');
}

export const addressOf = (id: string): string => `${location.origin}${location.pathname}?c=${id}`;

export async function share(shared: Shared): Promise<Link> {
  return (await ask('/c', { method: 'POST', body: pack(shared) })).json() as Promise<Link>;
}

export async function fetchShared(id: string): Promise<Shared> {
  const shared = /^[A-Za-z0-9]{10}$/.test(id) ? unpack(await (await ask(`/c/${id}`)).text()) : undefined;
  if (!shared) throw new ShareError('missing');
  return shared;
}

/** Take a link down. One that is already gone counts as done. */
export async function takeDown({ id, key }: Link): Promise<void> {
  await ask(`/c/${id}`, { method: 'DELETE', headers: { authorization: `Bearer ${key}` } }).catch((error) => {
    if (!(error instanceof ShareError) || error.trouble !== 'missing') throw error;
  });
}
