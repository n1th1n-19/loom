// Renders every note of every instrument through Save sound, and measures pitch, loudness and peak.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let heard;
  const render = OfflineAudioContext.prototype.startRendering;
  OfflineAudioContext.prototype.startRendering = async function () { return (heard = await render.call(this)); };
  HTMLAnchorElement.prototype.click = function () {};
  const notes = [...Array(16).keys()];
  const GAP = 3200;
  const take = (part) => ({
    ev: notes.map((n) => [n * GAP, 0, part, n, 0.5, 0]), ms: notes.length * GAP, seed: 7, log: [], n: 200, m: 140,
  });
  // Low notes need a long look: half a second can only tell 98 Hz from 100 Hz.
  const frame = async (part) => {
    localStorage.setItem('loom-take', JSON.stringify(take(part)));
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;width:600px;height:400px;left:0;top:0';
    f.src = location.pathname;
    document.body.append(f);
    await new Promise((r) => (f.onload = r));
    await wait(50);
    const w = f.contentWindow;
    let got;
    const r = w.OfflineAudioContext.prototype.startRendering;
    w.OfflineAudioContext.prototype.startRendering = async function () { return (got = await r.call(this)); };
    w.HTMLAnchorElement.prototype.click = () => {};
    w.document.getElementById('keep').click();
    for (let i = 0; i < 200 && !got; i++) await wait(50);
    f.remove();
    return got;
  };
  const up = { harp: 0, kalimba: 12, box: 24, flute: 12, cello: 0, choir: 0 };
  const out = [];
  for (const part of ['harp', 'kalimba', 'box', 'flute', 'cello', 'choir', 'drums', 'body']) {
    const audio = await frame(part);
    if (!audio) { out.push(`FAIL ${part}: nothing rendered`); continue; }
    const [d, rate] = [audio.getChannelData(0), audio.sampleRate];
    let peak = 0;
    for (const v of d) peak = Math.max(peak, Math.abs(v));
    const loud = [], off = [];
    for (const n of notes) {
      const at = Math.round((n * GAP * rate) / 1000);
      let sum = 0;
      for (let i = at; i < at + rate * 0.3; i++) sum += d[i] ** 2;
      loud.push(Math.sqrt(sum / (rate * 0.3)));
      if (!(part in up)) continue;
      const want = 440 * 2 ** ((43 + up[part] + Math.floor(n / 5) * 12 + [0, 3, 5, 7, 10][n % 5] - 69) / 12);
      // The pitch an ear settles on: the power within a semitone, averaged. Vibrato has no single peak.
      let power = 0, weighed = 0;
      const [a, len] = [at + Math.round(rate * 0.1), Math.round(rate * 1.2)];
      for (let c = -90; c <= 90; c += 3) {
        const w = (2 * Math.PI * want * 2 ** (c / 1200)) / rate;
        let re = 0, im = 0;
        for (let i = 0; i < len; i += 4) {
          const v = d[a + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / len));
          re += v * Math.cos(w * i);
          im += v * Math.sin(w * i);
        }
        const p = re * re + im * im;
        power += p;
        weighed += p * c;
      }
      off.push(Math.round(weighed / power));
    }
    const worst = off.reduce((m, c) => (Math.abs(c) > Math.abs(m) ? c : m), 0);
    const ok = peak < 0.95 && Math.min(...loud) > 0.005 && Math.abs(worst) <= 15;
    out.push(`${ok ? 'PASS' : 'FAIL'} ${part}: peak ${peak.toFixed(2)}, loudness ${Math.min(...loud).toFixed(3)} to ${Math.max(...loud).toFixed(3)}, ` +
      (off.length ? `at most ${worst} cents off` : 'no pitch') + (ok ? '' : ' by note: ' + off.join(' ')));
  }
  localStorage.removeItem('loom-take');
  return out.join('\n');
})()
