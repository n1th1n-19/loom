import { addressOf, takeDown } from './share';
import { list, put, remove, type Kept } from './wardrobe';

const LONGEST_NAME = 40;
const FAILED = 'This browser would not open the wardrobe. Private windows often keep nothing.';

/** The wardrobe on screen: a card for each cloth, to open, rename or delete. */
export class Shelf {
  private readonly dialog: HTMLDialogElement;
  private readonly cards: HTMLElement;
  private readonly note: HTMLElement;
  private readonly onOpen: (kept: Kept) => void;
  private pictures: string[] = [];

  constructor(dialog: HTMLDialogElement, onOpen: (kept: Kept) => void) {
    this.dialog = dialog;
    this.onOpen = onOpen;
    this.cards = dialog.querySelector('ul')!;
    this.note = dialog.querySelector('p')!;
    dialog.querySelector('button')!.addEventListener('click', () => dialog.close());
    // A press on the dimmed page around it closes it too.
    dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
    dialog.addEventListener('close', () => this.clear());
  }

  async show(): Promise<void> {
    this.clear();
    this.note.textContent = '';
    this.dialog.showModal();
    try {
      const all = await list();
      this.cards.append(...all.map((kept) => this.card(kept)));
      this.count();
    } catch {
      this.note.textContent = FAILED;
    }
  }

  private count(): void {
    this.note.textContent = this.cards.childElementCount
      ? 'Kept in this browser only. Clearing its data empties the wardrobe.'
      : 'Nothing here yet. Press "Keep this cloth" to hang one up.';
  }

  private clear(): void {
    this.cards.replaceChildren();
    this.pictures.forEach((url) => URL.revokeObjectURL(url));
    this.pictures = [];
  }

  private card(kept: Kept): HTMLElement {
    const card = document.createElement('li');
    const picture = new Image(320, 240);
    picture.src = URL.createObjectURL(kept.preview);
    this.pictures.push(picture.src);
    picture.alt = '';
    picture.className = 'aspect-4/3 w-full object-cover';

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'block w-full cursor-pointer outline-offset-2 hover:opacity-85 focus-visible:outline-3 focus-visible:outline-madder';
    open.append(picture);
    open.addEventListener('click', () => {
      this.dialog.close();
      this.onOpen(kept);
    });

    const name = document.createElement('input');
    [name.value, name.maxLength, name.className] = [kept.name, LONGEST_NAME, 'choice w-full'];
    const label = () => {
      open.setAttribute('aria-label', `Open ${kept.name}`);
      name.setAttribute('aria-label', `Name of ${kept.name}`);
    };
    label();
    name.addEventListener('change', async () => {
      const typed = name.value.trim();
      if (typed) kept.name = typed;
      name.value = kept.name;
      label();
      await put(kept).catch(() => (this.note.textContent = 'The new name was not saved. You can try again.'));
    });
    name.addEventListener('keydown', (e) => e.key === 'Enter' && name.blur());

    const facts = document.createElement('span');
    facts.className = 'text-sm';
    facts.textContent = new Date(kept.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + (kept.take ? ', with a tune' : '');

    // Deleting asks once more, in place.
    const [bin, really, back] = ['Delete', 'Delete for good', 'Keep'].map((text) => {
      const button = document.createElement('button');
      [button.type, button.className, button.textContent] = ['button', 'action', text];
      return button;
    });
    const row = document.createElement('div');
    row.className = 'flex items-center justify-between gap-2';
    const usual = () => row.replaceChildren(facts, bin);
    usual();
    bin.addEventListener('click', () => {
      row.replaceChildren(really, back);
      back.focus();
    });
    back.addEventListener('click', () => {
      usual();
      bin.focus();
    });
    really.addEventListener('click', async () => {
      try {
        await remove(kept.id);
        card.remove();
        this.count();
        this.dialog.querySelector('button')!.focus();
      } catch {
        usual();
        this.note.textContent = 'It was not deleted. You can try again.';
      }
    });

    card.append(open, name, row);
    if (kept.link) card.append(this.shared(kept));
    return card;
  }

  /** Copy a shared cloth's link again, or take it down. */
  private shared(kept: Kept): HTMLElement {
    const row = document.createElement('div');
    row.className = 'flex items-center justify-between gap-2';
    const [copy, down] = ['Copy link', 'Take link down'].map((text) => {
      const button = document.createElement('button');
      [button.type, button.className, button.textContent] = ['button', 'action', text];
      return button;
    });
    copy.addEventListener('click', () =>
      navigator.clipboard.writeText(addressOf(kept.link!.id)).then(
        () => (this.note.textContent = 'Link copied.'),
        () => (this.note.textContent = addressOf(kept.link!.id)),
      ),
    );
    down.addEventListener('click', async () => {
      down.disabled = true;
      try {
        await takeDown(kept.link!);
        delete kept.link;
        await put(kept);
        row.remove();
        this.note.textContent = 'The link is down. It can take a minute to stop working everywhere.';
      } catch {
        down.disabled = false;
        this.note.textContent = 'The link could not be taken down. Check your connection, then try again.';
      }
    });
    row.append(copy, down);
    return row;
  }
}
