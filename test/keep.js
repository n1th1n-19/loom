// Weaving a photo, the wardrobe, and saving a picture and a video.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  const say = (name, ok, extra = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`);
  const open = async () => {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;inset:0;width:640px;height:480px;z-index:9';
    f.src = location.pathname;
    document.body.append(f);
    await new Promise((r) => (f.onload = r));
    const w = f.contentWindow, $ = (id) => w.document.getElementById(id);
    const app = { f, w, $, saved: undefined, name: '' };
    w.URL.createObjectURL = ((make) => (blob) => { app.saved = blob; return make.call(w.URL, blob); })(w.URL.createObjectURL);
    w.HTMLAnchorElement.prototype.click = function () { app.name = this.download; };
    app.until = async (test, seconds = 10) => { for (let i = 0; i < seconds * 20 && !test(); i++) await wait(50); return !!test(); };
    app.cards = async () => { $('open-wardrobe').click(); await app.until(() => /Kept in|Nothing/.test(w.document.querySelector('dialog p').textContent)); return [...w.document.querySelectorAll('dialog li')]; };
    app.close = () => w.document.querySelector('dialog button').click();
    await app.until(() => $('hint').textContent.startsWith('Low sun'));
    return app;
  };
  await new Promise((r) => (indexedDB.deleteDatabase('loom').onsuccess = r));
  localStorage.clear();
  // A take from an earlier version, which should move into the wardrobe by itself.
  localStorage.setItem('loom-take', JSON.stringify({ ev: [[100, 0, 'harp', 3, 0.5, 0], [300, 2, 0, 0.5, 0.5, 2], [500, 0, 'harp', 9, 0.7, 0]], ms: 900, seed: 19, log: [], n: 200, m: 140 }));
  let a = await open();
  await a.until(() => localStorage.getItem('loom-moved'));
  let cards = await a.cards();
  say('the old take moves into the wardrobe', cards.length === 1 && cards[0].querySelector('input').value === 'Your first tune');
  a.close();

  // A photo with a dark circle on light ground.
  const c = document.createElement('canvas');
  [c.width, c.height] = [1200, 900];
  const g = c.getContext('2d');
  g.fillStyle = '#eee'; g.fillRect(0, 0, 1200, 900);
  g.fillStyle = '#223a7a'; g.beginPath(); g.arc(600, 450, 250, 0, 7); g.fill();
  const file = new File([await new Promise((r) => c.toBlob(r))], 'p.png', { type: 'image/png' });
  const before = a.w.performance.getEntriesByType('resource').length;
  let sent = 0;
  for (const [on, name] of [[a.w, 'fetch'], [a.w.XMLHttpRequest.prototype, 'send'], [a.w.navigator, 'sendBeacon']]) { const f = on[name]; on[name] = function (...x) { sent++; return f.apply(this, x); }; }
  const files = new a.w.DataTransfer();
  files.items.add(file);
  a.$('photo').files = files.files;
  a.$('photo').dispatchEvent(new a.w.Event('change'));
  await a.until(() => /^Your picture/.test(a.$('hint').textContent));
  await wait(300);
  say('a photo is woven', /not left this device/.test(a.$('hint').textContent));
  say('and nothing is sent anywhere', sent === 0 && a.w.performance.getEntriesByType('resource').length === before);

  a.$('hang').click();
  await a.until(() => /In the wardrobe/.test(a.$('tape').textContent));
  cards = await a.cards();
  const input = cards[0].querySelector('input');
  input.value = 'Blue moon';
  input.dispatchEvent(new a.w.Event('change'));
  await wait(200);
  a.f.remove();
  a = await open();
  cards = await a.cards();
  say('the wardrobe and new names survive a reload', cards.length === 2 && cards[0].querySelector('input').value === 'Blue moon');
  cards[0].querySelector('button').click();
  say('a kept photo opens', a.$('hint').textContent.startsWith('Your picture'), a.$('hint').textContent);
  cards = await a.cards();
  const press = (text) => [...cards[0].querySelectorAll('button')].find((b) => b.textContent === text).click();
  press('Delete');
  press('Keep');
  press('Delete');
  press('Delete for good');
  await wait(300);
  a.close();
  cards = await a.cards();
  say('deleting asks first, then deletes only that one', cards.length === 1 && cards[0].querySelector('input').value === 'Your first tune');
  cards[0].querySelector('button').click();

  a.saved = undefined;
  a.$('picture').click();
  await a.until(() => a.saved?.type === 'image/jpeg' && a.name, 20);
  const big = await createImageBitmap(a.saved);
  say('a large picture is saved', big.width === 4096 && a.name.endsWith('.jpg'), `${a.name}, ${big.width}x${big.height}, ${(a.saved.size / 1e6).toFixed(1)} MB`);

  a.saved = undefined;
  a.name = '';
  a.$('shape').value = 'square';
  a.$('film').click();
  await a.until(() => a.name || /could not/.test(a.$('tape').textContent), 60);
  if (a.name) {
    const film = document.createElement('video');
    film.src = URL.createObjectURL(a.saved);
    await new Promise((r) => { film.onloadedmetadata = r; film.onerror = r; });
    const sound = await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(await a.saved.arrayBuffer());
    const peak = sound.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    say('a video is saved with its sound', film.videoWidth === 1080 && film.videoHeight === 1080 && Math.abs(film.duration - 2.7) < 0.2 && peak > 0.03 && /\.mp4$/.test(a.name),
      `${a.name}, ${film.videoWidth}x${film.videoHeight}, ${film.duration.toFixed(2)}s, sound peak ${peak.toFixed(2)}`);
  } else say('a video is saved', false, a.$('tape').textContent);
  a.name = '';
  a.$('film').click();
  await wait(150);
  a.$('film').click();
  await a.until(() => /No video/.test(a.$('tape').textContent));
  say('a video can be cancelled', !a.name && a.$('film').textContent === 'Save video', a.$('tape').textContent);
  a.f.remove();
  localStorage.clear();
  return out.join('\n');
})()
