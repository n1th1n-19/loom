// A take saved by the first version must open on its own cloth and play. By the old rule, seed 19 is "Shoal" and 30 is "Tree of life".
(async () => {
  const $ = (id) => document.getElementById(id);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  let started = 0;
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { started++; return start.apply(this, a); };
  const mine = $('hint').textContent;
  $('back').click();
  await wait(700);
  const first = $('hint').textContent;
  await wait(900);
  const second = $('hint').textContent;
  await wait(1200);
  out.push((/^Shoal/.test(first) ? 'PASS' : 'FAIL') + ' old take opens on its own cloth: ' + first);
  out.push((/^Tree of life/.test(second) ? 'PASS' : 'FAIL') + ' and changes to its next cloth: ' + second);
  out.push((started === 6 ? 'PASS' : 'FAIL') + ` old notes play on the new instruments: ${started}/6`);
  out.push(($('hint').textContent === mine ? 'PASS' : 'FAIL') + ' then returns to: ' + $('hint').textContent);
  return out.join('\n');
})()
