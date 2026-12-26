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
await server.close();
process.exit(wrong ? 1 : 0);
