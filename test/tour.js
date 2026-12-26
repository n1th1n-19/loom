// A first visit: the tour starts by itself, moves on when you play, never covers what it points at, and comes only once.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  const say = (name, ok, extra = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`);
  const open = async (width, height, address = location.pathname) => {
    const f = document.createElement('iframe');
    f.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px;z-index:9`;
    f.src = address;
    document.body.append(f);
    await new Promise((r) => (f.onload = r));
    const w = f.contentWindow, d = w.document, $ = (id) => d.getElementById(id);
    const app = { f, w, $, width, height };
    app.until = async (test, seconds = 10) => { for (let i = 0; i < seconds * 20 && !test(); i++) await wait(50); return !!test(); };
    app.card = () => d.querySelector('.driver-popover');
    app.title = () => app.card()?.querySelector('.driver-popover-title').textContent ?? '';
    app.press = (name) => app.card().querySelector(`.driver-popover-${name}-btn`).click();
    app.step = (title) => app.until(() => app.title() === title);
    const fire = (type, x, y) => $('cloth').dispatchEvent(new w.PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', bubbles: true }));
    app.drag = async () => { fire('pointerdown', 40, 60); for (let x = 50; x <= 200; x += 15) { fire('pointermove', x, 60); await wait(16); } fire('pointerup', 200, 60); };
    // The card and what it points at must both be in view, apart, and open to the finger.
    app.clear = (id) => {
      const [c, t] = [app.card(), $(id)].map((e) => e.getBoundingClientRect());
      const inside = (r) => r.left >= 0 && r.top >= 0 && r.right <= width + 1 && r.bottom <= height + 1;
      const apart = c.right <= t.left + 1 || c.left >= t.right - 1 || c.bottom <= t.top + 1 || c.top >= t.bottom - 1;
      const hit = d.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2);
      return { ok: inside(c) && inside(t) && apart && $(id).contains(hit), why: [inside(c) ? '' : 'card out of view', inside(t) ? '' : `target out of view`, apart ? '' : 'covered', $(id).contains(hit) ? '' : `blocked by ${hit?.tagName}.${hit?.className}`].filter(Boolean).join(', ') };
    };
    return app;
  };

  localStorage.clear();
  const phone = await open(390, 700);
  const opened = performance.now();
  await phone.until(() => phone.card(), 15);
  const waited = (performance.now() - opened) / 1000;
  say('it waits until the cloth is woven', waited > 4.5, `${waited.toFixed(1)} s`);
  say('then starts by itself', await phone.step('Touch the cloth'));
  await wait(700);
  const seen = phone.w.document.elementFromPoint(120, 120);
  say('the cloth is free to play', seen === phone.$('cloth') && phone.$('panel').hidden, seen?.id);
  await phone.drag();
  say('playing moves it on', await phone.step('Now let it play'));
  for (const [title, id] of [['Now let it play', 'listen'], ['Make it yours', 'cloth-tools'], ['Keep what you play', 'take'], ['Play with someone', 'duet']]) {
    await phone.step(title);
    await wait(800);
    const { ok, why } = phone.clear(id);
    say(`phone: ${title}`, ok, why);
    if (id === 'listen') {
      phone.$('listen').click();
      say('Listen works during it, and moves it on', phone.$('listen').textContent === 'Stop' && (await phone.step('Make it yours')));
      phone.$('listen').click();
    } else phone.press('next');
  }
  say('it ends', await phone.until(() => !phone.card()) && !phone.$('panel').hidden);
  phone.f.remove();

  const back = await open(390, 700);
  say('and does not come back', !(await back.until(() => back.card(), 7)));
  back.f.remove();

  const desk = await open(980, 740);
  desk.$('around').click();
  say('the label can start it again', await desk.step('Touch the cloth'));
  desk.press('next');
  for (const [title, id] of [['Now let it play', 'listen'], ['Make it yours', 'cloth-tools'], ['Keep what you play', 'take'], ['Play with someone', 'duet']]) {
    await desk.step(title);
    await wait(800);
    const { ok, why } = desk.clear(id);
    say(`desktop: ${title}`, ok, why);
    if (id !== 'duet') desk.press('next');
  }
  desk.w.dispatchEvent(new desk.w.KeyboardEvent('keydown', { key: 'ArrowRight' }));
  desk.w.dispatchEvent(new desk.w.KeyboardEvent('keyup', { key: 'ArrowRight' }));
  await wait(300);
  const stayed = !!desk.card();
  desk.w.dispatchEvent(new desk.w.KeyboardEvent('keydown', { key: 'Escape' }));
  say('arrow keys are left to the cloth, and Escape closes it', stayed && (await desk.until(() => !desk.card(), 2)));
  desk.$('around').click();
  await desk.step('Touch the cloth');
  desk.press('next'); await desk.step('Now let it play'); desk.press('next'); await desk.step('Make it yours');
  desk.$('typed').value = 'Ada';
  desk.$('word').requestSubmit();
  say('weaving a name ends it and shows the name', (await desk.until(() => /^Ada/.test(desk.$('hint').textContent) && !desk.card())) && desk.$('panel').hidden, desk.$('hint').textContent);
  desk.f.remove();

  localStorage.clear();
  const guest = await open(390, 700, `${location.pathname}?c=AAAAAAAAAA`);
  say('someone sent a cloth is left to it', !(await guest.until(() => guest.card(), 7)));
  localStorage.clear();
  return out.join('\n');
})()
