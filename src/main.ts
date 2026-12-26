import { Cloth } from './cloth';
import { weavePhoto, weaveWord } from './custom';
import { another, FIRST, nameOf, ofTheDay, same, type Design } from './design';
import { Duet, type Status } from './duet';
import { DYE_NAMES, type DyeIndex } from './dyes';
import type { Mood, Speed, Voice } from './instruments';
import { clamp } from './math';
import { Kind, type Axis, type Cut, type Stain } from './model';
import { holdsPhoto, type Shared } from './pack';
import { film, type Shape } from './film';
import { Player, type Tool } from './player';
import { large, small } from './portrait';
import { Shelf } from './shelf';
import { addressOf, fetchShared, share, ShareError, type Trouble } from './share';
import { Sound } from './sound';
import { Stage } from './stage';
import { Tape } from './tape';
import type { Tour } from './tour';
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
const consent = find('consent', HTMLElement);
const linked = find('linked', HTMLElement);
const link = find('link', HTMLInputElement);
const invited = find('invited', HTMLElement);
const invite = find('invite', HTMLInputElement);
const company = find('company', HTMLElement);
const shape = find('shape', HTMLSelectElement);
const status = find('tape', HTMLElement);
const [again, listen, mute, rec, back, layer, keep, fold] = ['again', 'listen', 'sound', 'rec', 'back', 'layer', 'keep', 'fold'].map(button);
const [today, picture, hang, movie, wardrobe] = ['today', 'picture', 'hang', 'film', 'open-wardrobe'].map(button);
const [sharing, agree, decline, copy] = ['share', 'agree', 'decline', 'copy'].map(button);
const [meet, copyInvite, around] = ['duet', 'copy-invite', 'around'].map(button);

function start(stage: Stage, session: Partial<Session>): void {
  const { cloth, hand } = stage;
  const sound = new Sound();
  const tape = new Tape(stage, sound);
  const player = new Player(stage, sound, tape);
  const wind = new Wind(stage, sound);
  const duet = new Duet(stage, sound, tape);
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

  /** Settles the question that is open, if there is one. */
  let decide: (yes: boolean) => void = () => {};
  /** Before a photo's weave leaves this device, ask. Anything else may go at once. */
  const permit = async (what: Pick<Shared, 'worn' | 'take'>): Promise<boolean> => {
    if (!holdsPhoto(what)) return true;
    decide(false);
    const from = document.activeElement;
    if (panel.hidden) setFolded(false, false);
    consent.hidden = false;
    agree.focus();
    const yes = await new Promise<boolean>((resolve) => (decide = resolve));
    decide = () => {};
    consent.hidden = true;
    if (from instanceof HTMLElement) from.focus();
    return yes;
  };
  agree.addEventListener('click', () => decide(true));
  decline.addEventListener('click', () => decide(false));

  const unlink = () => {
    linked.hidden = true;
    decide(false);
    // The address in the bar should not promise a cloth that is no longer up.
    if (location.search.startsWith('?c=')) history.replaceState(null, '', location.pathname);
  };

  let shown: Design | undefined;
  stage.onWeave = () => {
    // The same cloth may be woven again, for a new size of screen or to match the other person's.
    if (!shown || !same(shown, cloth.design)) {
      showName();
      showDyes();
      player.restart();
    }
    shown = cloth.design;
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
    duet.away = isPlaying;
  };

  // ---- wind
  wind.isBusy = () => player.listening || tape.isPlaying || tape.isRecording;
  for (const type of ['pointerdown', 'pointermove', 'keydown']) document.addEventListener(type, () => wind.settle(), { passive: true });

  // ---- pointer
  let held: { id: number; x: number; y: number } | undefined;
  let tour: Tour | undefined;
  /** Threads crossed since the last time this was looked at. */
  let crossed = 0;
  const strum = () => {
    if (crossed > 5) tour?.did('played');
    crossed = 0;
  };
  const reach = (e: PointerEvent) => {
    hand.reach(e.offsetX, e.offsetY, stage.calm ? 0.3 : 0.58);
    duet.reach(e.offsetX, e.offsetY, 0.58);
    stage.wake();
  };
  const letGo = () => {
    hand.leave();
    duet.reach(0, 0, 0);
    stage.wake();
  };
  const drop = (e: PointerEvent) => {
    if (held?.id === e.pointerId) {
      held = undefined;
      strum();
    }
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
        crossed++;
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
    const [x, y] = [(col - 0.5) * cloth.pitch, (row - 0.5) * cloth.pitch];
    hand.reach(x, y, stage.calm ? 0.3 : 0.5);
    duet.reach(x, y, 0.5);
    if (!e.repeat) player.dip(col, row);
    if (move[0]) player.touch(0, col, row, 0.8);
    else player.touch(1, row, col, 0.8);
    if (++crossed > 5) strum();
  });
  canvas.addEventListener('blur', letGo);

  // ---- the label
  const change = (design: Design) => {
    unlink();
    if (tape.isPlaying && !tape.isRecording) tape.stop(false);
    tape.jot([Kind.cloth, design]);
    stage.hang({ design, stains: [], cuts: [] }, true);
    duet.wear();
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
    tour?.end();
    change(design);
    setFolded(true, false); // or it would cover the word
  });
  const weaveFile = async (file?: Blob | null) => {
    if (!file) return;
    tour?.end();
    try {
      const design = await weavePhoto(file);
      if (duet.isOn && !(await permit({ worn: { design, stains: [], cuts: [] } }))) return showName();
      change(design);
      hint.textContent = 'Your picture, woven here. The photo itself has not left this device.';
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
  const showDrawer = (tab?: HTMLElement) => {
    for (const each of tabs) {
      each.setAttribute('aria-expanded', String(each === tab));
      find(each.getAttribute('aria-controls')!, HTMLElement).hidden = each !== tab;
    }
  };
  for (const tab of tabs) tab.addEventListener('click', () => showDrawer(tab.getAttribute('aria-expanded') === 'true' ? undefined : tab));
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
  listen.addEventListener('click', () => {
    void player.listen(!player.listening);
    if (player.listening) tour?.did('listened');
  });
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
  const putAway = async (name: string, shown: Cloth, take = tape.current, link?: Kept['link']) => {
    const { worn, cols: n, rows: m } = shown;
    const kept: Kept = { id: crypto.randomUUID(), name, at: Date.now(), worn, n, m, mood: sound.mood, preview: await small(shown) };
    if (take) kept.take = take;
    if (link) kept.link = link;
    await put(kept);
  };
  const shelf = new Shelf(find('wardrobe', HTMLDialogElement), async ({ worn, n, m, mood: was, take }) => {
    if (duet.isOn && !(await permit({ worn }))) return;
    if (tape.isRecording) tape.finish();
    if (player.listening) void player.listen(false);
    unlink();
    tape.load(take);
    mood.value = sound.mood = was;
    stage.hang(cloth.fit(worn, n, m), false);
    duet.wear();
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
  wardrobe.addEventListener('click', () => {
    tour?.end();
    void shelf.show();
  });

  // ---- sharing
  const TROUBLE: Record<Trouble, string> = {
    missing: 'That cloth is not there. The link may be wrong, or it was taken down.',
    busy: 'That was a lot of sharing. Wait a minute, then try again.',
    large: 'This tune is too long to share. Record a shorter one.',
    offline: 'The sharing server could not be reached. Check your connection, then try again.',
  };
  const explain = (error: unknown) => TROUBLE[error instanceof ShareError ? error.trouble : 'offline'];
  const current = (): Shared => ({ worn: cloth.worn, n: cloth.cols, m: cloth.rows, mood: sound.mood, speed: player.speed, voice: sound.voice, take: tape.current });

  const copyFrom = (field: HTMLInputElement) =>
    navigator.clipboard.writeText(field.value).then(
      () => 'Link copied.',
      () => {
        field.select();
        return 'Copy the link above.';
      },
    );
  const send = async (what: Shared) => {
    sharing.disabled = true;
    try {
      tape.say('Sharing.');
      const made = await share(what);
      link.value = addressOf(made.id);
      linked.hidden = false;
      tape.say(await copyFrom(link));
      // Keep it, because the key to take the link down lives in the wardrobe.
      const shown = new Cloth();
      shown.resize(cloth.width, cloth.height);
      shown.wear(shown.fit(what.worn, what.n, what.m));
      shown.weave();
      shown.advance(performance.now(), true);
      await putAway(nameOf(what.worn.design), shown, what.take, made).then(
        () => tape.say(`${tape.message} ${what.take ? 'It opens this cloth, with your tune.' : 'It opens this cloth.'} You can take it down in the wardrobe.`),
        () => tape.say(`${tape.message} This browser could not keep the key, so the link cannot be taken down from here.`),
      );
    } catch (error) {
      tape.say(explain(error));
    }
    sharing.disabled = false;
  };
  sharing.addEventListener('click', async () => {
    linked.hidden = true;
    const what = current();
    if (await permit(what)) await send(what);
  });
  copy.addEventListener('click', async () => tape.say(await copyFrom(link)));

  const openLink = async (id: string) => {
    hint.textContent = 'Fetching the cloth you were sent.';
    try {
      const { worn, n, m, take, ...rest } = await fetchShared(id);
      tape.load(take, true);
      mood.value = sound.mood = rest.mood;
      speed.value = player.speed = rest.speed;
      voice.value = sound.voice = rest.voice;
      stage.hang(cloth.fit(worn, n, m), true);
      void sound.gather();
      hint.textContent = `${nameOf(worn.design)}, a cloth shared with you.${take ? ' Press Play back to hear its tune.' : ' Drag across the threads to play it.'}`;
      if (take) showDrawer(tabs[2]);
    } catch (error) {
      hint.textContent = explain(error);
    }
  };

  // ---- playing together
  const COMPANY: Record<Status, string> = {
    off: '',
    joining: 'Opening the room.',
    waiting: 'Send this link to one person, and you both play this cloth.',
    together: 'Two of you are playing.',
    lost: 'The connection dropped. Trying again.',
    full: 'Two people are already playing in that room.',
    missing: 'That room is gone. A room closes a day after everyone has left.',
  };
  let were: Status = 'off';
  let copied = '';
  duet.onChange = () => {
    const { status: now, code, isOn } = duet;
    meet.textContent = isOn ? 'Leave' : 'Play together';
    invited.hidden = !code;
    if (code) invite.value = `${location.origin}${location.pathname}?r=${code}`;
    company.textContent = were === 'together' && now === 'waiting' ? 'They left. The link still works.' : now === 'waiting' ? `${copied} ${COMPANY[now]}`.trim() : COMPANY[now];
    if (now === 'together' && were !== 'lost') hint.textContent = 'You are playing together. Touch the cloth to hear each other.';
    if (now === 'full' || now === 'missing') hint.textContent = COMPANY[now];
    // Loading the page again comes back to the room.
    if (code) history.replaceState(null, '', invite.value);
    else if (location.search.startsWith('?r=')) history.replaceState(null, '', location.pathname);
    were = now;
  };
  duet.onTouch = () => wind.settle();
  tape.onJot = (what, later) => duet.tell(what, later);
  stage.onResize = () => duet.look();
  meet.addEventListener('click', async () => {
    tour?.end();
    copied = '';
    if (duet.isOn) return duet.leave();
    if (tape.isPlaying) tape.stop();
    if (!(await permit({ worn: cloth.worn }))) return;
    sound.wake();
    linked.hidden = true;
    try {
      await duet.open();
      copied = await copyFrom(invite);
      duet.onChange();
    } catch (error) {
      company.textContent = explain(error);
    }
  });
  copyInvite.addEventListener('click', async () => {
    copied = '';
    company.textContent = await copyFrom(invite);
  });

  fold.addEventListener('click', () => setFolded(!panel.hidden));

  // ---- the first visit
  const showAround = async (step = 0) => {
    if (tour) return;
    around.disabled = true;
    try {
      const { Tour } = await import('./tour');
      tour = new Tour({
        fold: (folded) => setFolded(folded, false),
        open: (id) => showDrawer(tabs.find((tab) => tab.getAttribute('aria-controls') === id)),
        onEnd: () => {
          tour = undefined;
          remember(NEW, false);
          if (recall(FOLDED)) setFolded(true, false);
        },
      });
      tour.begin(step);
    } catch {
      // Without the tour, the page still explains itself.
    }
    around.disabled = false;
  };
  around.addEventListener('click', () => void showAround());
  /** Wait until the cloth is woven and the hand is off it. Someone who already plays can skip the first step. */
  const greet = () => {
    if (held || document.hidden) setTimeout(greet, 700);
    else void showAround(touched ? 1 : 0);
  };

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

  const asked = new URLSearchParams(location.search);
  const [sent, room] = [asked.get('c'), asked.get('r')];
  if (sent) void openLink(sent);
  else if (room) duet.join(room);

  // Those who came for a cloth or a person are left to it, and shown around on another visit.
  if (!recall(MOVED) && !tape.current) remember(NEW, true);
  if (recall(NEW) && !sent && !room) setTimeout(greet, stage.calm ? 800 : 5200);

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
/** Set on a first visit, until the tour has been seen or closed. */
const NEW = 'loom-new';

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
