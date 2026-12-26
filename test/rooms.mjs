// Two people in a room, at the level of messages. Run by server.mjs.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function rooms({ vite, check, ask, API, ORIGIN }) {
  const { alter, readDeed, packDeed } = await vite.ssrLoadModule('/src/room.ts');
  const { fromSeed } = await vite.ssrLoadModule('/src/design.ts');
  const worn = (seed) => ({ design: fromSeed(seed), stains: [], cuts: [] });

  // ---- the messages
  const good = JSON.stringify(packDeed({ cloth: 'a', ev: [[3, 0, 'harp', 3, 0.5, 0], [4, 2, 1, 0.25, 0.75, 5], [5, 4, 0, 0.1, 0.2]], hand: [0.5, 0.25, 0.58] }));
  check('a message comes back the same', JSON.stringify(packDeed(readDeed(JSON.parse(good)))) === good);
  let [tries, refused, unclean] = [0, 0, 0];
  for (const root of [JSON.parse(good), { cloth: 'a', next: 'b', worn: worn(5) }]) {
    const walk = (node) => {
      for (const key of Object.keys(node)) {
        const was = node[key];
        for (const bad of [null, -1, 1e9, 0.5, 'x y', '<b>', [], {}, true, [[1]]]) {
          node[key] = bad;
          tries++;
          const got = readDeed(root);
          if (!got) refused++;
          else if (!readDeed(JSON.parse(JSON.stringify(packDeed(got))))) unclean++;
        }
        node[key] = was;
        if (was && typeof was === 'object') walk(was);
      }
    };
    walk(root);
  }
  check('broken messages are refused', !unclean && refused / tries > 0.85, `${refused} of ${tries} refused, the rest harmless`);
  const cloth = worn(5);
  const cutAt = (along) => alter(cloth, [4, 0, 0.5, along]);
  cutAt(0.6); cutAt(0.2); cutAt(0.4);
  check('two cuts at once settle the same in any order', cloth.cuts.length === 1 && cloth.cuts[0][2] === 2000);
  alter(cloth, [5, 0, 0.5, 0.2]);
  check('and can be mended', cloth.cuts[0][3] === 1);

  // ---- the room
  const enter = async (code, me, origin = ORIGIN) => {
    const socket = new WebSocket(`${API.replace(/^http/, 'ws')}/r/${code}?me=${me}`, { headers: { origin } });
    const person = { socket, heard: [], closed: 0, send: (m) => socket.send(typeof m === 'string' ? m : JSON.stringify(m)) };
    socket.onmessage = ({ data }) => person.heard.push(data === 'pong' ? data : JSON.parse(data));
    socket.onclose = ({ code: why }) => (person.closed = why);
    socket.onerror = () => {};
    person.until = async (test) => {
      for (let i = 0; i < 100 && !test(person); i++) await wait(50);
      return !!test(person);
    };
    await person.until((p) => p.closed || p.heard.some((h) => h.here));
    return person;
  };
  const here = (p) => p.heard.findLast((h) => h.here)?.here;
  const settle = () => wait(process.env.API ? 1500 : 400);

  let r = await ask('/r', { method: 'POST', body: JSON.stringify({ cloth: 'one', worn: worn(19) }) });
  const { code } = await r.json();
  check('a room is opened', r.status === 201 && /^\w{10}$/.test(code));
  r = await ask('/r', { method: 'POST', body: '{"cloth":"x"}' });
  check('nonsense opens no room', r.status === 400, r.status);
  check('other sites cannot enter', (await enter(code, 'evil', 'https://example.com')).closed === 1006);
  check('an unknown room says so', (await enter('AAAAAAAAAA', 'a')).closed === 4004);

  const a = await enter(code, 'a');
  const b = await enter(code, 'b');
  check('two people get the same cloth', JSON.stringify(here(a)) === JSON.stringify(here(b)) && here(b).worn.design.seed === 19);
  check('and learn that the other is there', await a.until((p) => p.heard.some((h) => h.people === 2)));
  check('a third is refused', (await enter(code, 'c')).closed === 4001);

  a.send(good.replace('"a"', '"one"'));
  check('what one does reaches the other', await b.until((p) => p.heard.some((h) => h.ev?.length === 3 && h.hand)));
  check('but does not come back', !a.heard.some((h) => h.ev));
  a.send({ cloth: 'one', next: 'two', worn: worn(7) });
  b.send({ cloth: 'one', next: 'three', worn: worn(8) });
  await settle();
  const winner = here(a) && [a, b].flatMap((p) => p.heard.filter((h) => h.next));
  check('only one of two new cloths is hung', winner.length === 1, winner.map((w) => w.next).join());
  const now = winner[0].next;
  a.send({ cloth: 'one', ev: [[0, 2, 0, 100, 100, 1]] });
  a.send({ cloth: now, ev: [[0, 2, 0, 200, 200, 2], [0, 4, 1, 300, 300]] });
  a.send('look');
  await a.until((p) => here(p).cloth === now);
  const kept = here(a);
  check('late dye does not land on a new cloth', JSON.stringify([kept.worn.stains, kept.worn.cuts]) === '[[[0,200,200,2]],[[1,300,300,0]]]');
  a.send('ping');
  check('a ping is answered', await a.until((p) => p.heard.includes('pong')));

  // The same person again, as after a dropped connection.
  const again = await enter(code, 'a');
  check('someone who drops can come back', !again.closed && (await a.until((p) => p.closed === 4009)));
  b.send('{"cloth":7}');
  check('a broken message ends the connection', await b.until((p) => p.closed === 4000));
  check('and the other person is told', await again.until((p) => p.heard.at(-1).people === 1));
  again.socket.close();
  await settle();
  const later = await enter(code, 'd');
  check('an empty room keeps its cloth', JSON.stringify(here(later)) === JSON.stringify(kept), here(later) ? JSON.stringify(here(later).worn.stains) : `closed ${later.closed}`);
  later.socket.close();
}
