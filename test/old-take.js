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
  // The sounds may still be on their way.
  for (let i = 0; i < 200 && !/ of /.test($('tape').textContent); i++) await wait(50);
  const until = async (name) => {
    for (let i = 0; i < 60 && !$('hint').textContent.startsWith(name); i++) await wait(50);
    return $('hint').textContent;
  };
  const first = await until('Shoal');
  const second = await until('Tree of life');
  await until(mine);
  await wait(200);
  out.push((/^Shoal/.test(first) ? 'PASS' : 'FAIL') + ' old take opens on its own cloth: ' + first);
  out.push((/^Tree of life/.test(second) ? 'PASS' : 'FAIL') + ' and changes to its next cloth: ' + second);
  out.push((started === 6 ? 'PASS' : 'FAIL') + ` old notes play on the new instruments: ${started}/6`);
  out.push(($('hint').textContent === mine ? 'PASS' : 'FAIL') + ' then returns to: ' + $('hint').textContent);
  return out.join('\n');
})()
