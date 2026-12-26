// Two people play one cloth: they stay matched through dye, cuts, new cloths, playback, resizing and lost connections.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  const say = (name, ok, extra = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`);
  const live = location.hostname !== 'localhost';
  const open = async (address, width = 480, height = 360) => {
    const f = document.createElement('iframe');
    f.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px;z-index:9`;
    f.src = address;
    document.body.append(f);
    // Keep hold of the sockets, and count the notes, from before the page's script runs.
    const app = { f, sockets: [], sent: [], notes: 0 };
    await new Promise((r) => (f.onload = r));
    const page = f.contentWindow, $ = (id) => page.document.getElementById(id);
    Object.assign(app, { w: page, $ });
    const real = page.WebSocket, send = real.prototype.send;
    real.prototype.send = function (m) { if (!app.sockets.includes(this)) app.sockets.push(this); app.sent.push(m); return send.call(this, m); };
    const start = page.AudioBufferSourceNode.prototype.start;
    page.AudioBufferSourceNode.prototype.start = function (...a) { app.notes++; return start.apply(this, a); };
    app.until = async (test, seconds = 12) => { for (let i = 0; i < seconds * 20 && !test(); i++) await wait(50); return !!test(); };
    app.fire = (type, x, y) => $('cloth').dispatchEvent(new page.PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', bubbles: true }));
    app.drag = async (x, y, x2, y2, leave = true) => {
      app.fire('pointerdown', x, y);
      for (let k = 1; k <= 10; k++) { app.fire('pointermove', x + ((x2 - x) * k) / 10, y + ((y2 - y) * k) / 10); await wait(16); }
      app.fire('pointerup', x2, y2);
      if (leave) app.fire('pointerleave', x2, y2);
    };
    app.pick = (tool) => page.document.querySelector(`input[name=tool][value=${tool}]`).click();
    app.company = () => $('company').textContent;
    app.look = () => new Promise((r) => {
      page.dispatchEvent(new Event('x'));
      app.fire('pointermove', width - 5, height - 5);
      page.requestAnimationFrame(() => {
        const c = document.createElement('canvas');
        [c.width, c.height] = [350, 250];
        const g = c.getContext('2d');
        g.drawImage($('cloth'), 0, 0, 350, 250);
        app.fire('pointerleave', width - 5, height - 5);
        r(g.getImageData(0, 0, 250, 150).data);
      });
    });
    await app.until(() => !$('hint').textContent.startsWith('Drag across'));
    $('wind').click(); // still air, so that only hands move the threads
    return app;
  };
  const unlike = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) n++; return n / (a.length / 4); };
  const matched = async (name, x, y) => {
    await wait(live ? 6500 : 6000); // woven, still, and dry
    const d = unlike(await x.look(), await y.look());
    say(name, d < 0.01, `${(d * 100).toFixed(2)}% differs`);
  };

  localStorage.clear();
  localStorage.setItem('loom-moved', '1');
  const a = await open(location.pathname);
  a.$('today').click();
  await a.drag(60, 60, 260, 100);
  a.$('duet').click();
  await a.until(() => a.$('invite').value && /Send this link/.test(a.company()));
  const link = a.$('invite').value;
  say('playing together gives a link', /\?r=\w{10}$/.test(link) && a.w.location.href === link, a.company());
  const b = await open(link);
  say('the second person joins', (await a.until(() => /Two of you/.test(a.company()))) && (await b.until(() => /Two of you/.test(b.company()))), b.$('hint').textContent);
  await matched('and gets the same cloth, dye and all', a, b);

  const before = await b.look();
  a.fire('pointermove', 200, 120);
  await wait(900);
  const parted = unlike(before, await b.look());
  a.fire('pointerleave', 200, 120);
  await wait(1200);
  say('the other hand shows on the cloth', parted > 0.01 && unlike(before, await b.look()) < 0.002, `${(parted * 100).toFixed(1)}% moved, then back`);

  b.fire('pointerdown', 470, 350); b.fire('pointerup', 470, 350); // a touch, so that sound may play
  await b.until(() => false, 1);
  b.notes = 0;
  await a.drag(80, 200, 300, 220);
  await b.until(() => b.notes > 3, 5);
  say('the other is heard', b.notes > 3, `${b.notes} notes`);
  a.pick('scissors'); b.pick('scissors');
  await Promise.all([a.drag(100, 120, 200, 160), b.drag(300, 250, 200, 140), wait(10)]);
  await wait(500);
  a.pick('needle'); b.pick('hand');
  await Promise.all([a.drag(300, 250, 240, 184), b.drag(50, 280, 400, 60)]);
  a.pick('hand');
  await matched('both at once, with dye, scissors and needle', a, b);

  a.$('again').click(); b.$('again').click();
  await wait(1500);
  say('two new cloths at once settle on one', a.$('hint').textContent === b.$('hint').textContent, a.$('hint').textContent);
  a.$('rec').click();
  await b.drag(60, 200, 300, 100);
  await wait(500);
  a.$('rec').click();
  const take = JSON.parse(localStorage.getItem('loom-take') ?? 'null');
  say('a recording has the other person in it', take?.ev.some((e) => e[1] === 0) && take.ev.some((e) => e[1] === 2), `${take?.ev.length} events`);
  a.$('back').click();
  await a.until(() => a.$('back').textContent === 'Stop');
  await b.drag(100, 40, 350, 260);
  await a.until(() => a.$('back').textContent === 'Play back');
  await matched('what was missed during playback is caught up', a, b);

  // The connection drops while both go on playing.
  b.sockets.at(-1).close();
  await b.drag(200, 40, 210, 280);
  await a.drag(320, 40, 330, 280);
  say('a lost connection comes back', await b.until(() => /Two of you/.test(b.company())));
  await matched('with nothing lost', a, b);

  a.f.style.width = '380px';
  await wait(800);
  await a.drag(100, 100, 300, 200);
  a.f.style.width = '480px';
  await matched('and a change of size does no harm', a, b);

  const c = await open(link, 400, 300);
  await c.until(() => /already/.test(c.company()));
  say('a third person is refused', /already playing/.test(c.company()) && !c.w.location.search, c.company());
  c.f.remove();

  const p = document.createElement('canvas');
  [p.width, p.height] = [400, 300];
  const g = p.getContext('2d');
  g.fillStyle = '#ddd'; g.fillRect(0, 0, 400, 300);
  g.fillStyle = '#a22'; g.fillRect(120, 80, 150, 150);
  const file = new File([await new Promise((r) => p.toBlob(r))], 'secret.png', { type: 'image/png' });
  const weave = async () => { const files = new a.w.DataTransfer(); files.items.add(file); a.$('photo').files = files.files; a.$('photo').dispatchEvent(new a.w.Event('change')); await a.until(() => !a.$('consent').hidden); };
  const was = b.$('hint').textContent;
  a.sent.length = 0;
  await weave();
  a.$('decline').click();
  await wait(600);
  say('a photo is not sent without a yes', !a.sent.some((m) => m.includes('photo')) && b.$('hint').textContent === was);
  await weave();
  a.$('agree').click();
  await b.until(() => b.$('hint').textContent !== was);
  say('which the other person is told by name', b.$('hint').textContent !== was, b.$('hint').textContent);
  say('and only its weave with one', a.sent.some((m) => m.includes('"photo"')) && !a.sent.some((m) => m.includes('secret') || m.includes('data:')));
  await matched('which both then see', a, b);

  b.$('duet').click();
  say('leaving tells the other', (await a.until(() => /They left/.test(a.company()))) && !b.w.location.search && b.$('duet').textContent === 'Play together', a.company());
  a.$('duet').click();
  const d = await open(`${location.pathname}?r=AAAAAAAAAA`, 400, 300);
  await d.until(() => /gone/.test(d.company()));
  say('a room that is gone says so', /gone/.test(d.company()), d.company());
  localStorage.clear();
  return out.join('\n');
})()
