import { LARGEST, pack, unpack } from '../../src/pack';
import { parse, readHung } from '../../src/room';
import type { Room } from './room';

export { Room } from './room';

interface Env {
  /** The one site that may use this. A plain http://localhost allows any port, for development. */
  SITE: string;
  CLOTHS: KVNamespace<string>;
  ROOMS: DurableObjectNamespace<Room>;
  SHARING: RateLimit;
  OPENING: RateLimit;
  MEETING: RateLimit;
}

/** Kept beside each cloth: a hash of the key that can delete it. */
interface Owner { key: string }

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function code(length: number): string {
  let out = '';
  while (out.length < length) {
    // Skip the last few byte values, so that every letter is equally likely.
    for (const byte of crypto.getRandomValues(new Uint8Array(length))) if (byte < 228 && out.length < length) out += LETTERS[byte % 57];
  }
  return out;
}

async function hash(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Read a body, but never more than `most` bytes of it. */
async function read(request: Request, most: number): Promise<string | undefined> {
  if (Number(request.headers.get('content-length')) > most) return undefined;
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let [text, size] = ['', 0];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length;
    if (size > most) {
      await reader.cancel();
      return undefined;
    }
    text += decoder.decode(value, { stream: true });
  }
}

const isSite = (origin: string, site: string) => origin === site || (site === 'http://localhost' && new URL(origin).hostname === 'localhost');

export default {
  async fetch(request, env): Promise<Response> {
    const origin = request.headers.get('origin') ?? '';
    const headers = { 'access-control-allow-origin': origin || env.SITE, vary: 'origin', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    const answer = (status: number, body: object) => Response.json(body, { status, headers });

    if (!origin || !URL.canParse(origin) || !isSite(origin, env.SITE)) return new Response('Only the Loom site can use this.', { status: 403 });
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: { ...headers, 'access-control-allow-methods': 'GET, POST, DELETE', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400' } });
    }
    // Cloths are under /c, and rooms for two under /r.
    const [, place, id] = /^\/([cr])(?:\/([A-Za-z0-9]{10}))?$/.exec(new URL(request.url).pathname) ?? [];
    if (!place) return answer(404, { error: 'missing' });

    const visitor = request.headers.get('cf-connecting-ip') ?? 'unknown';
    const limit = request.method === 'GET' ? env.OPENING : place === 'r' ? env.MEETING : env.SHARING;
    if (!(await limit.limit({ key: visitor })).success) return answer(429, { error: 'busy' });

    if (place === 'r') {
      if (request.method === 'GET' && id) {
        if (request.headers.get('upgrade') !== 'websocket') return answer(426, { error: 'websocket' });
        return env.ROOMS.getByName(id).fetch(request);
      }
      if (request.method !== 'POST' || id) return answer(405, { error: 'method' });
      const text = await read(request, LARGEST);
      if (text === undefined) return answer(413, { error: 'large' });
      const hung = readHung(parse(text));
      if (!hung) return answer(400, { error: 'unreadable' });
      const name = code(10);
      await env.ROOMS.getByName(name).begin(hung);
      return answer(201, { code: name });
    }

    if (request.method === 'POST' && !id) {
      const text = await read(request, LARGEST);
      if (text === undefined) return answer(413, { error: 'large' });
      const shared = unpack(text);
      if (!shared) return answer(400, { error: 'unreadable' });
      const [name, key] = [code(10), code(24)];
      const metadata: Owner = { key: await hash(key) };
      // Pack it again, so that only what Loom understands is ever stored.
      await env.CLOTHS.put(name, pack(shared), { metadata });
      return answer(201, { id: name, key });
    }

    if (request.method === 'GET' && id) {
      const text = await env.CLOTHS.get(id);
      return text === null ? answer(404, { error: 'missing' }) : new Response(text, { headers: { ...headers, 'content-type': 'application/json' } });
    }

    if (request.method === 'DELETE' && id) {
      const { metadata } = await env.CLOTHS.getWithMetadata<Owner>(id);
      if (!metadata) return answer(404, { error: 'missing' });
      const key = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
      if ((await hash(key)) !== metadata.key) return answer(403, { error: 'key' });
      await env.CLOTHS.delete(id);
      return answer(200, {});
    }
    return answer(405, { error: 'method' });
  },
} satisfies ExportedHandler<Env>;
