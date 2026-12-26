// Every cloth from the first version, which had only a seed, must still weave exactly the same threads.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
const { Cloth } = await server.ssrLoadModule('/src/cloth.ts');
const { fromSeed, nameOf, readDesign } = await server.ssrLoadModule('/src/design.ts');
const wanted = JSON.parse(readFileSync(new URL('old-cloths.json', import.meta.url), 'utf8'));
let wrong = 0;
const check = (name, ok) => {
  if (!ok) wrong++;
  console.log(ok ? 'PASS' : 'FAIL', name);
};

const different = Object.entries(wanted).filter(([key, value]) => {
  const [seed, width, height] = key.split(' ').map(Number);
  const cloth = new Cloth();
  cloth.design = fromSeed(seed);
  cloth.resize(width, height);
  cloth.weave();
  const hash = createHash('sha256').update(cloth.warp).update(cloth.weft).update(String(cloth.gold)).digest('hex').slice(0, 16);
  return value !== `${hash} ${nameOf(cloth.design)}`;
});
check(`${Object.keys(wanted).length} old cloths are unchanged ${different.map(([key]) => key).join(', ')}`, !different.length);
check('a bare seed is read as its old cloth', readDesign(19)?.picture === 7 && readDesign(19)?.pot === 1);
check('a saved design is read back', readDesign({ v: 1, seed: 5, picture: 11, pot: 4 })?.picture === 11);
const bad = [null, undefined, 'x', -1, 1.5, {}, { v: 2, seed: 1, picture: 1, pot: 1 }, { v: 1, seed: 1, picture: 999, pot: 1 }, { v: 1, seed: 1, picture: 1, pot: -1 }];
check('nonsense is refused', bad.every((d) => readDesign(d) === undefined));

const { choose } = await server.ssrLoadModule('/src/instruments.ts');
const names = ['40', '52', '64', '76', '52s'];
const heard = (n, mood, volume = 0.5) => {
  const { name, rate } = choose('harp', n, volume, mood, names);
  return Math.round(parseInt(name, 10) + 12 * Math.log2(rate));
};
const scale = (mood) => [5, 6, 7, 8, 9, 10].map((n) => heard(n, mood) - 55).join(' ');
check('each mood has its own scale', scale('calm') === '0 3 5 7 10 12' && scale('bright') === '0 2 4 7 9 12' && scale('sad') === '0 2 3 7 8 12' && scale('mysterious') === '0 1 5 7 10 12');
check('a hard note is short', choose('cello', 5, 0.7, 'calm', names).name === '52s' && choose('cello', 5, 0.5, 'calm', names).name === '52');

const cloth = new Cloth();
cloth.resize(900, 640);
cloth.weave();
const cuts = [cloth.cut(0, 10, 50), cloth.cut(0, 10, 60), cloth.isCut(0, 10), cloth.isCut(1, 10), cloth.mend(0, 10, 90), cloth.mend(0, 10, 55), cloth.isCut(0, 10), cloth.cut(0, 10, 20)];
check('threads cut once, mend only near the hole, and can be cut again', cuts.join() === 'true,false,true,false,false,true,false,true');
await server.close();
process.exit(wrong ? 1 : 0);
