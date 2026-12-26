// The sharing server, asked directly. Start it first: cd worker && pnpm dev
import { createServer } from 'vite';

const API = process.env.API ?? 'http://localhost:8787';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4179';
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
const { pack, unpack, LARGEST } = await vite.ssrLoadModule('/src/pack.ts');
const { fromSeed } = await vite.ssrLoadModule('/src/design.ts');
let wrong = 0;
const check = (name, ok, extra = '') => {
  if (!ok) wrong++;
  console.log(ok ? 'PASS' : 'FAIL', name, extra);
};

const woven = { kind: 'word', name: 'Hi', w: 3, h: 2, dyes: '012345' };
const take = {
  design: fromSeed(19), stains: [[0, 40, 30, 1]], cuts: [[1, 20, 100, 1]], n: 190, m: 137, ms: 4321.6,
  ev: [[0, 0, 'harp', 3, 0.5, -0.25], [10.4, 0, 'hum', 0, 0.9, 0, 'sad'], [20, 1, 0, 0.5, 0.7], [30, 2, 1, 0.25, 0.75, 5], [40, 3, { ...fromSeed(5), woven }], [50, 4, 0, 0.1, 0.2], [60, 5, 0, 0.1, 0.2]],
};
const shared = { worn: { design: fromSeed(7), stains: [[0, 189, 0, 2], [1, 136, 189, 4]], cuts: [[0, 77, 66, 0]] }, n: 190, m: 137, mood: 'bright', speed: 'fast', voice: 'cello', take };
const text = pack(shared);

// ---- the format
const back = unpack(text);
const onGrid = (v, n) => Math.min(n - 1, Math.round((v / back.n) * n));
const places = back.worn.stains.map(([a, t, l, d]) => [a, onGrid(t, a ? 137 : 190), onGrid(l, a ? 190 : 137), d]);
check('every thread comes back to its own place', JSON.stringify(places) === JSON.stringify(shared.worn.stains));
check('packing twice changes nothing', pack(back) === text);
check('moods, words and times survive', back.take.ev[1][6] === 'sad' && back.take.ev[4][2].woven.dyes === '012345' && back.take.ms === 4322 && back.voice === 'cello');

// Break one value at a time, everywhere, in many ways. It must be refused or come out clean, and never throw.
const breakers = [null, -1, 1e9, 0.5, 'x', '<b>', [], {}, true, [[1]], NaN];
let [tries, refused, unclean] = [0, 0, 0];
const walk = (node) => {
  for (const key of Object.keys(node)) {
    const was = node[key];
    for (const bad of breakers) {
      node[key] = bad;
      tries++;
      const got = unpack(JSON.stringify(root));
      if (!got) refused++;
      else if (unpack(pack(got)) === undefined) unclean++;
    }
    node[key] = was;
    if (was && typeof was === 'object') walk(was);
  }
};
const root = JSON.parse(text);
walk(root);
check('broken data is refused', unclean === 0 && refused / tries > 0.85, `${refused} of ${tries} refused, the rest harmless`);

// ---- the server
const ask = (path, init = {}) => fetch(API + path, { ...init, headers: { origin: ORIGIN, ...init.headers } });
let r = await ask('/c', { method: 'POST', body: text });
const link = await r.json();
check('a cloth is stored', r.status === 201 && /^\w{10}$/.test(link.id) && link.key?.length === 24);
r = await ask(`/c/${link.id}`);
check('and comes back the same', r.status === 200 && (await r.text()) === text && r.headers.get('access-control-allow-origin') === ORIGIN);
r = await ask('/c', { method: 'POST', body: JSON.stringify({ ...JSON.parse(text), secret: '<script>' }) });
const extra = await r.json();
check('unknown fields are not stored', (await (await ask(`/c/${extra.id}`)).text()) === text);
check('nonsense is refused', (await ask('/c', { method: 'POST', body: '{"v":1}' })).status === 400);
check('too much is refused', (await ask('/c', { method: 'POST', body: 'x'.repeat(LARGEST + 1) })).status === 413);
check('other sites are refused', (await ask('/c', { method: 'POST', body: text, headers: { origin: 'https://example.com' } })).status === 403);
check('no site at all is refused', (await fetch(`${API}/c/${link.id}`)).status === 403);
check('the wrong key cannot delete', (await ask(`/c/${link.id}`, { method: 'DELETE', headers: { authorization: 'Bearer nope' } })).status === 403);
check('the right key can', (await ask(`/c/${link.id}`, { method: 'DELETE', headers: { authorization: `Bearer ${link.key}` } })).status === 200);
await ask(`/c/${extra.id}`, { method: 'DELETE', headers: { authorization: `Bearer ${extra.key}` } });
if (!process.env.API) check('then it is gone', (await ask(`/c/${link.id}`)).status === 404);
check('an unknown cloth is missing', (await ask('/c/AAAAAAAAAA')).status === 404);
// ---- rooms
await (await import('./rooms.mjs')).default({ vite, check, ask, API, ORIGIN });

const many = await Promise.all(Array.from({ length: 25 }, () => ask('/c', { method: 'POST', body: '{}' })));
check('too many at once are held back', many.some((m) => m.status === 429));
await vite.close();
process.exit(wrong ? 1 : 0);
