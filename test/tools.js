// Dyes, moods, speed, cutting and mending: played, recorded, reloaded and played back.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  const say = (name, ok, extra = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`);
  const saved = () => JSON.parse(localStorage.getItem('loom-take'));
  const open = async () => {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;inset:0;width:900px;height:640px;z-index:9';
    f.src = location.pathname;
    document.body.append(f);
    await new Promise((r) => (f.onload = r));
    const w = f.contentWindow, $ = (id) => w.document.getElementById(id), cv = $('cloth');
    const app = { f, w, $, started: 0 };
    const start = w.AudioBufferSourceNode.prototype.start;
    w.AudioBufferSourceNode.prototype.start = function (...a) { app.started++; return start.apply(this, a); };
    const send = (type, x, y) => cv.dispatchEvent(new w.PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', bubbles: true }));
    app.press = async (x, y) => { send('pointerdown', x, y); send('pointerup', x, y); send('pointerleave', x, y); await wait(160); };
    app.drag = async (x, y, x2, y2) => {
      send('pointerdown', x, y);
      for (let k = 1; k <= 10; k++) { send('pointermove', x + ((x2 - x) * k) / 10, y + ((y2 - y) * k) / 10); await wait(16); }
      send('pointerup', x2, y2); send('pointerleave', x2, y2); await wait(160);
    };
    app.pick = (name, value) => w.document.querySelector(`input[name=${name}][value="${value}"]`).click();
    app.set = (id, value) => { $(id).value = value; $(id).dispatchEvent(new w.Event('change')); };
    app.record = async (play) => { $('rec').click(); await play(); $('rec').click(); return saved().ev; };
    // Brightness of one spot. The canvas can only be read in the frame that drew it.
    app.light = (x, y) => new Promise((r) => {
      send('pointermove', 880, 20);
      w.requestAnimationFrame(() => {
        const c = w.document.createElement('canvas');
        [c.width, c.height] = [900, 640];
        const g = c.getContext('2d');
        g.drawImage(cv, 0, 0, 900, 640);
        const d = g.getImageData(x - 3, y - 3, 6, 6).data;
        r(d.reduce((sum, v, i) => sum + (i % 4 < 3 ? v : 0), 0) / 108);
      });
    });
    await wait(300);
    return app;
  };

  localStorage.removeItem('loom-take');
  const a = await open();
  const notes = (ev) => ev.filter((e) => e[1] === 0);
  a.set('mood', 'sad');
  await wait(1200);
  a.pick('dye', 3);
  let ev = await a.record(() => a.drag(200, 200, 320, 260));
  say('the chosen dye is used', ev.filter((e) => e[1] === 2).length > 9 && ev.filter((e) => e[1] === 2).every((e) => e[5] === 3));
  say('notes keep their mood', notes(ev).length > 2 && notes(ev).every((e) => e[6] === 'sad'), `${notes(ev).length} notes`);

  a.pick('tool', 'scissors');
  const before = await a.light(100, 100);
  ev = await a.record(async () => {
    await a.drag(70, 70, 130, 130);
    a.pick('tool', 'hand');
    await a.press(100, 100);
  });
  const hole = await a.light(100, 100);
  say('scissors cut a hole', ev.some((e) => e[1] === 4) && hole < before / 3, `brightness ${before | 0} to ${hole | 0}`);
  const last = ev.findLast((e) => e[1] === 4)[0];
  say('a cut thread is silent and takes no dye', !ev.some((e) => e[0] > last + 80 && (e[1] === 0 || e[1] === 2)));

  a.pick('tool', 'needle');
  ev = await a.record(async () => {
    await a.drag(66, 66, 134, 134);
    a.pick('tool', 'hand');
    await a.press(100, 100);
  });
  const sewn = await a.light(100, 100);
  const lastMend = ev.findLast((e) => e[1] === 5)?.[0];
  say('the needle mends it', !!lastMend && sewn > hole * 3, `brightness ${hole | 0} to ${sewn | 0}`);
  say('a mended thread sounds again', ev.some((e) => e[0] > lastMend + 80 && e[1] === 0));
  say('a take remembers the holes it began with', saved().cuts.length > 10 && saved().cuts.every((c) => c[3] === 0));

  // On a small cloth, so that this times the music and not how fast a computer without a graphics card can draw.
  Object.assign(a.f.style, { width: '300px', height: '240px' });
  await wait(500);
  const steps = {};
  // A busy computer can only stretch a step, so when fast looks slow, measure again and keep the best.
  for (const speed of ['slow', 'fast', 'fast', 'fast']) {
    if (steps[speed] < 150) continue;
    a.set('speed', speed);
    ev = await a.record(async () => { a.$('listen').click(); await wait(2600); a.$('listen').click(); });
    const at = ev.filter((e) => e[1] === 1 && e[2] === 0).map((e) => e[0]);
    steps[speed] = Math.min(steps[speed] ?? Infinity, (at.at(-1) - at[0]) / (at.length - 1));
  }
  Object.assign(a.f.style, { width: '900px', height: '640px' });
  await wait(500);
  say('speed changes how fast it reads', steps.slow > 260 && steps.fast < 150, `${steps.slow | 0} ms and ${steps.fast | 0} ms a step`);

  // Leave a hole-then-mend take behind, and open the page again.
  a.$('again').click();
  await wait(300);
  a.pick('tool', 'scissors');
  await a.drag(70, 70, 130, 130);
  a.pick('tool', 'hand');
  ev = await a.record(async () => { await a.press(300, 100); await wait(700); a.pick('tool', 'needle'); await a.drag(66, 66, 134, 134); await wait(300); });
  a.f.remove();
  const b = await open();
  await wait(5200); // it weaves itself first
  const whole = await b.light(100, 100);
  b.$('back').click();
  await wait(700);
  const cut = await b.light(100, 100);
  await wait(saved().ms - 350);
  const healed = await b.light(100, 100);
  await wait(900);
  const own = await b.light(100, 100);
  say('after a reload, playback shows the hole, then the mend, then your own cloth', cut < 45 && healed > cut * 2 && Math.abs(own - whole) < 12, [whole, cut, healed, own].map((v) => v | 0).join(', '));
  say('and plays its notes', b.started === notes(ev).length, `${b.started}/${notes(ev).length}`);
  b.f.remove();
  localStorage.removeItem('loom-take');
  return out.join('\n');
})()
