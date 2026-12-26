import { Cloth, type Axis, type Cut, type Stain } from './cloth';
import { weavePhoto, weaveWord } from './custom';
import { another, FIRST, nameOf, ofTheDay, type Design } from './design';
import { DYE_NAMES, type DyeIndex } from './dyes';
import { clamp } from './math';
import { film, type Shape } from './film';
import { Player, type Speed, type Tool } from './player';
import { large, small } from './portrait';
import { Shelf } from './shelf';
import { Sound, type Mood, type Voice } from './sound';
import { Stage } from './stage';
import { Kind, Tape } from './tape';
import { put, type Kept } from './wardrobe';
import { Wind } from './wind';

/** What survives when the host swaps in a new version of the page. */
interface Session { design: Design; log: Stain[]; cuts: Cut[]; muted: boolean; voice: Voice; mood: Mood; speed: Speed }

function find<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`#${id} is missing`);
  return element;
}
const button = (id: string) => find(id, HTMLButtonElement);

const canvas = find('cloth', HTMLCanvasElement);
const hint = find('hint', HTMLElement);
const voice = find('voice', HTMLSelectElement);
const mood = find('mood', HTMLSelectElement);
const speed = find('speed', HTMLSelectElement);
const windy = find('wind', HTMLInputElement);
const tabs = [...document.querySelectorAll<HTMLButtonElement>('.tab')];
const choices = (name: string) => [...document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)];
const [tools, dyes] = [choices('tool'), choices('dye')];
const loop = find('loop', HTMLInputElement);
const label = find('label', HTMLElement);
const panel = find('panel', HTMLElement);
const more = find('more', HTMLElement);
const filming = find('filming', HTMLElement);
const word = find('word', HTMLFormElement);
const typed = find('typed', HTMLInputElement);
const photo = find('photo', HTMLInputElement);
const shape = find('shape', HTMLSelectElement);
const status = find('tape', HTMLElement);
const [again, listen, mute, rec, back, layer, keep, fold] = ['again', 'listen', 'sound', 'rec', 'back', 'layer', 'keep', 'fold'].map(button);
const [today, picture, hang, movie, wardrobe] = ['today', 'picture', 'hang', 'film', 'open-wardrobe'].map(button);

function start(stage: Stage, session: Partial<Session>): void {
  const { cloth, hand } = stage;
  const sound = new Sound();
  const tape = new Tape(stage, sound);
  const player = new Player(stage, sound, tape);
  const wind = new Wind(stage, sound);
  let touched = false;

  const save = () => {
    const state: Session = { design: cloth.design, log: cloth.stains, cuts: cloth.worn.cuts, muted: sound.muted, voice: sound.voice, mood: sound.mood, speed: player.speed };
    window.claude?.hot?.snapshot(() => state);
  };
  const showName = () => {
    hint.textContent = nameOf(cloth.design) + (touched ? '' : '. Drag across the threads to play it.');
  };
  const HOLDING: Record<Tool, () => void> = {
    hand: showName,
    scissors: () => (hint.textContent = 'Cut a thread and it falls silent.'),
    needle: () => (hint.textContent = 'Draw the needle over a hole to sew it up with gold.'),
  };
  const hold = (tool: Tool) => {
    player.tool = tool;
    for (const input of tools) input.checked = input.value === tool;
    HOLDING[tool]();
  };
  const showDyes = () => {
    cloth.dyes.forEach((colour, d) => {
      label.style.setProperty(`--dye-${d}`, `rgb(${colour.join(' ')})`);
      dyes[d].nextElementSibling!.textContent = DYE_NAMES[cloth.design.pot][d];
    });
  };
  const showMute = () => {
    mute.textContent = sound.muted ? 'Unmute' : 'Mute';
  };

  stage.onWeave = () => {
    showName();
    showDyes();
    player.restart();
    save();
  };
  sound.onWaiting = (waiting) => {
    if (waiting) hint.textContent = 'Fetching the sounds.';
    else showName();
  };
  sound.onLoadFailed = () => {
    hint.textContent = 'The sounds did not load. Check your connection, then try again.';
  };
  player.onListen = () => {
    listen.textContent = player.listening ? 'Stop' : 'Listen';
  };
  tape.onRoll = () => {
    if (player.listening) void player.listen(false);
  };
  tape.onChange = () => {
    const { isPlaying, isRecording, message } = tape;
    rec.textContent = isRecording ? 'Stop' : 'Record';
    rec.toggleAttribute('data-on', isRecording);
    back.textContent = isPlaying ? 'Stop' : 'Play back';
    back.hidden = more.hidden = filming.hidden = !tape.current || isRecording;
    layer.hidden = back.hidden || isPlaying;
    if (status.textContent !== message) status.textContent = message;
  };

  // ---- wind
  wind.isBusy = () => player.listening || tape.isPlaying || tape.isRecording;
  for (const type of ['pointerdown', 'pointermove', 'keydown']) document.addEventListener(type, () => wind.settle(), { passive: true });

  // ---- pointer
  let held: { id: number; x: number; y: number } | undefined;
  const reach = (e: PointerEvent) => {
    hand.reach(e.offsetX, e.offsetY, stage.calm ? 0.3 : 0.58);
    stage.wake();
  };
  const letGo = () => {
    hand.leave();
    stage.wake();
  };
  const drop = (e: PointerEvent) => {
    if (held?.id === e.pointerId) held = undefined;
    if (e.pointerType !== 'mouse') letGo();
  };
  canvas.addEventListener('pointerdown', (e) => {
    sound.wake();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer has already gone. Its first pluck still counts.
    }
    held = { id: e.pointerId, x: e.offsetX, y: e.offsetY };
    reach(e);
    const [col, row] = [cloth.threadAt(e.offsetX), cloth.threadAt(e.offsetY)];
    player.dip(col, row);
    player.touch(0, col, row);
    player.touch(1, row, col, 0.6);
    if (!touched && player.tool === 'hand') {
      touched = true;
      showName();
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    reach(e);
    if (held?.id !== e.pointerId) return;
    const { x, y } = held;
    const [dx, dy] = [e.offsetX - x, e.offsetY - y];
    const force = clamp(Math.hypot(dx, dy) / 40, 0.35, 1);
    // Pluck every thread the hand passed over since the last event, in order.
    const cross = (axis: Axis, from: number, to: number) => {
      const [first, last] = [cloth.threadAt(from), cloth.threadAt(to)];
      const way = Math.sign(last - first);
      for (let i = first; i !== last; ) {
        i += way;
        const k = (i - first) / (last - first);
        player.touch(axis, i, cloth.threadAt(axis ? x + dx * k : y + dy * k), force);
      }
    };
    cross(0, x, e.offsetX);
    cross(1, y, e.offsetY);
    held = { id: held.id, x: e.offsetX, y: e.offsetY };
  });
  canvas.addEventListener('pointerup', (e) => {
    sound.wake();
    drop(e);
  });
  canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('pointerleave', letGo);

  // ---- keyboard: a cursor that starts in the middle
  const cursor = { x: 0.5, y: 0.5 };
  const arrows: Record<string, readonly [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  };
  canvas.addEventListener('keydown', (e) => {
    const move = arrows[e.key];
    if (!move) return;
    e.preventDefault();
    sound.wake();
    const col = clamp(Math.round(cursor.x * cloth.cols) + move[0], 1, cloth.cols - 2);
    const row = clamp(Math.round(cursor.y * cloth.rows) + move[1], 1, cloth.rows - 2);
    [cursor.x, cursor.y] = [col / cloth.cols, row / cloth.rows];
    hand.reach((col - 0.5) * cloth.pitch, (row - 0.5) * cloth.pitch, stage.calm ? 0.3 : 0.5);
    if (!e.repeat) player.dip(col, row);
    if (move[0]) player.touch(0, col, row, 0.8);
    else player.touch(1, row, col, 0.8);
  });
  canvas.addEventListener('blur', letGo);

  // ---- the label
  const change = (design: Design) => {
    if (tape.isPlaying && !tape.isRecording) tape.stop(false);
    tape.jot([Kind.cloth, design]);
    stage.hang({ design, stains: [], cuts: [] }, true);
    hold('hand');
  };
  again.addEventListener('click', () => change(another(cloth.design)));
  today.addEventListener('click', () => {
    const now = new Date();
    change(ofTheDay(now));
    const date = now.toLocaleDateString(undefined, { day: 'numeric', month: 'long', timeZone: 'UTC' });
    hint.textContent = `${nameOf(cloth.design)}, the cloth for ${date}. Everyone has the same one today.`;
  });
  word.addEventListener('submit', async (e) => {
    e.preventDefault();
    const design = await weaveWord(typed.value, cloth.width / cloth.height);
    if (!design) return typed.focus();
    typed.blur();
    change(design);
    setFolded(true, false); // or it would cover the word
  });
  const weaveFile = async (file?: Blob | null) => {
    if (!file) return;
    try {
      change(await weavePhoto(file));
      hint.textContent = 'Your picture, woven here. It has not left this device.';
      setFolded(true, false);
    } catch {
      hint.textContent = 'This browser could not read that file as a picture. Try a JPEG or PNG.';
    }
  };
  photo.addEventListener('change', () => {
    void weaveFile(photo.files?.[0]);
    photo.value = '';
  });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    void weaveFile(e.dataTransfer?.files[0]);
  });
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      for (const each of tabs) {
        const open = each === tab && each.getAttribute('aria-expanded') !== 'true';
        each.setAttribute('aria-expanded', String(open));
        find(each.getAttribute('aria-controls')!, HTMLElement).hidden = !open;
      }
    });
  }
  for (const input of tools) input.addEventListener('change', () => hold(input.value as Tool));
  for (const input of dyes) {
    input.addEventListener('change', () => {
      player.pot = input.value ? (Number(input.value) as DyeIndex) : undefined;
      if (player.tool !== 'hand') hold('hand');
    });
  }
  mood.addEventListener('change', async () => {
    sound.mood = mood.value as Mood;
    sound.wake();
    save();
    if ((await sound.gather()) && !player.listening) player.demonstrate();
  });
  speed.addEventListener('change', () => {
    player.speed = speed.value as Speed;
    save();
  });
  windy.addEventListener('change', () => {
    wind.enabled = windy.checked;
    remember(STILL, !windy.checked);
  });
  voice.addEventListener('change', async () => {
    const chosen = voice.value as Voice;
    sound.voice = chosen;
    sound.wake();
    save();
    if (!(await sound.gather())) return;
    if (!player.listening && sound.voice === chosen) player.demonstrate();
  });
  listen.addEventListener('click', () => void player.listen(!player.listening));
  mute.addEventListener('click', () => {
    sound.muted = !sound.muted;
    sound.wake();
    showMute();
    save();
  });
  rec.addEventListener('click', () => (tape.isRecording ? tape.finish() : tape.record()));
  layer.addEventListener('click', () => tape.record(true));
  back.addEventListener('click', () => (tape.isPlaying ? tape.stop() : void tape.play()));
  loop.addEventListener('change', () => {
    tape.loop = loop.checked;
  });
  keep.addEventListener('click', async () => {
    keep.disabled = true;
    tape.say('Preparing the sound file.');
    const result = await saveFile('loom-take.wav', () => tape.file());
    keep.disabled = false;
    if (!tape.isRecording && !tape.isPlaying) tape.say(result);
  });
  picture.addEventListener('click', async () => {
    picture.disabled = true;
    tape.say('Drawing a large picture.');
    tape.say(await saveFile(`loom-${fileName(nameOf(cloth.design))}.jpg`, () => large(cloth)));
    picture.disabled = false;
  });
  let shooting: AbortController | undefined;
  movie.addEventListener('click', async () => {
    const take = tape.current;
    if (shooting) return shooting.abort();
    if (!take) return;
    const { signal } = (shooting = new AbortController());
    movie.textContent = 'Cancel';
    tape.say('Making the video.');
    let result: string;
    try {
      const made = await film(take, shape.value as Shape, sound, signal, (part) => tape.say(`Making the video, ${Math.round(part * 100)}%. Keep this page open.`));
      result = await saveFile(`loom-${fileName(nameOf(take.design))}.${made.type}`, async () => made.file);
      if (made.type === 'webm') result += ' This browser can only make WebM, which Instagram and TikTok refuse.';
    } catch {
      result = signal.aborted ? 'No video was made.' : 'The video could not be made in this browser. Try a recent Chrome, Edge or Safari.';
    }
    shooting = undefined;
    movie.textContent = 'Save video';
    tape.say(result);
  });

  // ---- the wardrobe
  /** Put a cloth away as it looks on this screen. */
  const putAway = async (name: string, shown: Cloth, take = tape.current) => {
    const { worn, cols: n, rows: m } = shown;
    const kept: Kept = { id: crypto.randomUUID(), name, at: Date.now(), worn, n, m, mood: sound.mood, preview: await small(shown) };
    if (take) kept.take = take;
    await put(kept);
  };
  const shelf = new Shelf(find('wardrobe', HTMLDialogElement), ({ worn, n, m, mood: was, take }) => {
    if (tape.isRecording) tape.finish();
    if (player.listening) void player.listen(false);
    tape.load(take);
    mood.value = sound.mood = was;
    stage.hang(cloth.fit(worn, n, m), false);
    hold('hand');
  });
  hang.addEventListener('click', async () => {
    hang.disabled = true;
    try {
      await putAway(nameOf(cloth.design), cloth);
      tape.say(tape.current ? 'In the wardrobe, with your tune.' : 'In the wardrobe.');
    } catch {
      tape.say('It was not kept. This browser may be full, or in a private window.');
    }
    hang.disabled = false;
  });
  wardrobe.addEventListener('click', () => void shelf.show());
  fold.addEventListener('click', () => setFolded(!panel.hidden));

  // ---- begin
  if (session.voice) voice.value = sound.voice = session.voice;
  if (session.mood) mood.value = sound.mood = session.mood;
  if (session.speed) speed.value = player.speed = session.speed;
  wind.enabled = windy.checked = !recall(STILL);
  sound.muted = session.muted ?? false;
  tape.loop = loop.checked;
  showMute();
  tape.changed();
  stage.hang({ design: session.design ?? FIRST, stains: session.log ?? [], cuts: session.cuts ?? [] }, !session.design);
  stage.open();
  void sound.gather();

  // The one take that earlier versions kept moves into the wardrobe, once.
  const old = tape.current;
  if (old && !recall(MOVED)) {
    const then = new Cloth();
    then.resize(cloth.width, cloth.height);
    then.wear(then.fit(old, old.n, old.m));
    then.weave();
    putAway('Your first tune', then, old).then(() => remember(MOVED, true), () => {});
  } else remember(MOVED, true);
}

const FOLDED = 'loom-folded';
const STILL = 'loom-still';
const MOVED = 'loom-moved';

const fileName = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'cloth';

/** Keep a yes or no on this device. */
function remember(name: string, yes: boolean): void {
  try {
    localStorage.setItem(name, yes ? '1' : '');
  } catch {
    // Storage is blocked. The choice still lasts until the page closes.
  }
}

function recall(name: string): boolean {
  try {
    return localStorage.getItem(name) === '1';
  } catch {
    return false;
  }
}

/** Shrink the label to a menu icon, or open it again. The viewer's own choice is remembered on this device. */
function setFolded(folded: boolean, chosen = true): void {
  panel.hidden = folded;
  label.toggleAttribute('data-folded', folded);
  fold.setAttribute('aria-expanded', String(!folded));
  fold.title = folded ? 'Show the controls' : 'Hide the controls';
  if (chosen) remember(FOLDED, folded);
}

async function saveFile(filename: string, make: () => Promise<Blob>): Promise<string> {
  try {
    const data = await make();
    if (window.claude?.use) {
      const downloads = await window.claude.use('downloads');
      if (!downloads) throw new Error('Downloads are not available here');
      await downloads.save({ filename, data });
    } else {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(data);
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    }
    return `Saved as ${filename}.`;
  } catch {
    return 'The file was not saved. You can try again.';
  }
}

function boot(state: unknown): void {
  let stage: Stage;
  try {
    stage = new Stage(canvas);
  } catch {
    hint.textContent = 'This piece needs WebGL 2, which this browser has turned off.';
    return;
  }
  start(stage, (state ?? {}) as Partial<Session>);
}

if (recall(FOLDED)) setFolded(true);
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(boot);
else boot(hot?.data);
