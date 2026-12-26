// Share a cloth and a photo, open the links as a new visitor, and take one down.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  const say = (name, ok, extra = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`);
  const open = async (address) => {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;inset:0;width:700px;height:500px;z-index:9';
    f.src = address;
    document.body.append(f);
    await new Promise((r) => (f.onload = r));
    const w = f.contentWindow, $ = (id) => w.document.getElementById(id), cv = $('cloth');
    const app = { f, w, $, posts: [] };
    const real = w.fetch;
    w.fetch = (url, init) => { if (init?.method === 'POST') app.posts.push(init.body); return real.call(w, url, init); };
    app.until = async (test, seconds = 10) => { for (let i = 0; i < seconds * 20 && !test(); i++) await wait(50); return !!test(); };
    const send = (type, x, y) => cv.dispatchEvent(new w.PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', bubbles: true }));
    app.drag = async (x, y, x2, y2) => {
      send('pointerdown', x, y);
      for (let k = 1; k <= 10; k++) { send('pointermove', x + ((x2 - x) * k) / 10, y + ((y2 - y) * k) / 10); await wait(16); }
      send('pointerup', x2, y2); send('pointerleave', x2, y2); await wait(200);
    };
    app.look = () => new Promise((r) => {
      send('pointermove', 690, 490);
      w.requestAnimationFrame(() => {
        const c = document.createElement('canvas');
        [c.width, c.height] = [350, 250];
        const g = c.getContext('2d');
        g.drawImage(cv, 0, 0, 350, 250);
        // Not the corner where the pointer is.
        r(g.getImageData(0, 0, 250, 150).data);
      });
    });
    await app.until(() => !$('hint').textContent.startsWith('Drag across'));
    return app;
  };
  const unlike = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) n++; return n / (a.length / 4); };

  localStorage.clear();
  localStorage.setItem('loom-moved', '1');
  const a = await open(location.pathname);
  a.$('today').click();
  a.$('rec').click();
  await a.drag(60, 60, 260, 130);
  a.w.document.querySelector('input[value=scissors]').click();
  await a.drag(80, 150, 180, 220);
  a.$('rec').click();
  a.$('mood').value = 'bright'; a.$('mood').dispatchEvent(new a.w.Event('change'));
  await wait(6000); // woven, and the dye is dry
  const mine = await a.look();
  const own = localStorage.getItem('loom-take');
  a.$('share').click();
  await a.until(() => /You can take it down|cannot be|could not/.test(a.$('tape').textContent), 15);
  const link = a.$('link').value;
  say('sharing gives a link', /\?c=\w{10}$/.test(link), a.$('tape').textContent);

  // A new visitor, who has a take of their own.
  const theirs = own.replace(/"ms":[\d.]+/, '"ms":777');
  localStorage.setItem('loom-take', theirs);
  const b = await open(link);
  await b.until(() => /shared with you|could not|not there/.test(b.$('hint').textContent));
  say('the link opens the cloth', /shared with you\. Press Play back/.test(b.$('hint').textContent) && b.$('mood').value === 'bright' && !b.$('back').hidden, b.$('hint').textContent);
  await wait(6000);
  const seen = unlike(mine, await b.look());
  say('it looks the same, dye, holes and all', seen < 0.01, `${(seen * 100).toFixed(2)}% differs`);
  say('and leaves the visitor their own take', localStorage.getItem('loom-take') === theirs);
  b.$('again').click();
  say('a new cloth clears the address', !b.w.location.search);

  const c = document.createElement('canvas');
  [c.width, c.height] = [800, 600];
  const g = c.getContext('2d');
  g.fillStyle = '#ddd'; g.fillRect(0, 0, 800, 600);
  g.fillStyle = '#a22'; g.fillRect(250, 150, 300, 300);
  const files = new b.w.DataTransfer();
  files.items.add(new File([await new Promise((r) => c.toBlob(r))], 'secret-name.png', { type: 'image/png' }));
  b.$('photo').files = files.files;
  b.$('photo').dispatchEvent(new b.w.Event('change'));
  await b.until(() => /^Your picture/.test(b.$('hint').textContent));
  b.posts.length = 0;
  b.$('share').click();
  await wait(500);
  say('a photo asks before anything is sent', !b.$('consent').hidden && !b.posts.length);
  b.$('decline').click();
  await wait(300);
  say('and sends nothing if you say no', b.$('consent').hidden && !b.posts.length);
  b.$('share').click();
  b.$('agree').click();
  await b.until(() => /You can take it down|cannot be|could not/.test(b.$('tape').textContent), 15);
  const sent = JSON.parse(b.posts[0]);
  say('only the weave is sent', b.posts.length === 1 && Object.keys(sent.design.woven).join() === 'kind,name,w,h,dyes' && sent.design.woven.dyes.length <= 25600 && !b.posts[0].includes('secret'), `${sent.design.woven.w}x${sent.design.woven.h} threads, ${(b.posts[0].length / 1000).toFixed(0)} KB in all`);

  const photo = b.$('link').value;
  b.$('open-wardrobe').click();
  await b.until(() => b.w.document.querySelector('dialog li'));
  await wait(200);
  // Both links are this test's own, so take both down.
  for (const down of [...b.w.document.querySelectorAll('dialog li button')].filter((x) => x.textContent === 'Take link down')) {
    down.click();
    await b.until(() => !down.isConnected);
  }
  const left = [...b.w.document.querySelectorAll('dialog li button')].filter((x) => x.textContent === 'Take link down').length;
  say('links can be taken down from the wardrobe', left === 0, b.w.document.querySelector('dialog p').textContent);
  if (location.hostname === 'localhost') {
    const d = await open(photo);
    await d.until(() => /not there/.test(d.$('hint').textContent));
    say('and then they are gone', /not there/.test(d.$('hint').textContent), d.$('hint').textContent);
  }
  localStorage.clear();
  return out.join('\n');
})()
