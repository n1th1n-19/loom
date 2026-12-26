// Leave the cloth alone and the wind should play it, softly, until it is touched. Runs in real time.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (id) => document.getElementById(id), cv = $('cloth');
  const at = [];
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { at.push(performance.now()); return start.apply(this, a); };
  const send = (type) => cv.dispatchEvent(new PointerEvent(type, { clientX: 200, clientY: 200, pointerId: 1, pointerType: 'mouse', bubbles: true }));
  const off = new URLSearchParams(location.search).has('still');
  if (off) $('wind').click();
  send('pointerdown'); send('pointerup'); send('pointerleave');
  const touched = performance.now();
  await wait(600);
  at.length = 0;
  if (off) {
    await wait(27000);
    return `${at.length ? 'FAIL' : 'PASS'} no wind when it is switched off: ${at.length} notes`;
  }
  for (let i = 0; i < 280 && at.length < 3; i++) await wait(100);
  const out = [`${at.length >= 3 && at[0] - touched > 19500 ? 'PASS' : 'FAIL'} the wind plays after ${((at[0] - touched) / 1000).toFixed(1)}s: ${at.length} notes`];
  send('pointermove');
  const n = at.length;
  await wait(2500);
  out.push(`${at.length === n ? 'PASS' : 'FAIL'} and stops when touched`);
  return out.join('\n');
})()
