import { driver, type DriveStep, type Driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import './tour.css';

/** What the newcomer can do to move the tour on, instead of pressing Next. */
export type Done = 'played' | 'listened';

export interface Page {
  /** Fold the label away, or open it. */
  fold: (folded: boolean) => void;
  /** Open the drawer of the label with this id. */
  open: (drawer: string) => void;
  /** Called once when the tour ends, however it ends. */
  onEnd: () => void;
}

interface Doing { doing: Done; pause: number }

/** A first walk around the page. Loaded only when someone takes it. */
export class Tour {
  private readonly driver: Driver;
  private timer = 0;

  constructor({ fold, open, onEnd }: Page) {
    const drawer = (id: string) => () => {
      fold(false);
      open(id);
    };
    const steps: DriveStep[] = [
      {
        element: '#cloth',
        data: { doing: 'played', pause: 1200 } satisfies Doing,
        onHighlightStarted: () => fold(true),
        popover: { title: 'Touch the cloth', description: 'Drag across the threads. Each one sounds, and keeps a little of your dye.' },
      },
      {
        element: '#listen',
        data: { doing: 'listened', pause: 5000 } satisfies Doing,
        onHighlightStarted: drawer('play'),
        popover: { title: 'Now let it play', description: 'Press Listen. The cloth reads its own picture as music, and your dye changes the tune.' },
      },
      {
        element: '#cloth-tools',
        onHighlightStarted: drawer('cloth-tools'),
        popover: { title: 'Make it yours', description: 'Choose a dye. Cut a thread to silence it, then mend it with gold. Or weave in your name or a photo.' },
      },
      {
        element: '#take',
        onHighlightStarted: drawer('take'),
        popover: { title: 'Keep what you play', description: 'Record a tune and play it back. Save it as a sound or a video, or share the cloth with a link.' },
      },
      {
        element: '#duet',
        onHighlightStarted: drawer('play'),
        popover: { title: 'Play with someone', description: 'Send a link to one person, and you both play the same cloth.' },
      },
    ];
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.driver = driver({
      steps,
      animate: !calm,
      smoothScroll: !calm,
      popoverClass: 'loom-tour',
      overlayColor: '#16090f',
      overlayOpacity: 0.6,
      // A stray touch should not end it, and the arrow keys belong to the cloth.
      overlayClickBehavior: 'none',
      allowKeyboardControl: false,
      stagePadding: 6,
      stageRadius: 0,
      showProgress: true,
      progressText: '{{current}} of {{total}}',
      nextBtnText: 'Next',
      prevBtnText: 'Back',
      doneBtnText: 'Start playing',
      closeBtnLabel: 'Close the tour',
      onDeselected: () => clearTimeout(this.timer),
      onDestroyed: () => {
        clearTimeout(this.timer);
        window.removeEventListener('keydown', this.leave);
        onEnd();
      },
    });
  }

  begin(step = 0): void {
    window.addEventListener('keydown', this.leave);
    this.driver.drive(step);
  }

  /** They have found their own way, so stop pointing. */
  end(): void {
    this.driver.destroy();
  }

  /** The newcomer did something. If this step was waiting for it, let them enjoy it, then go on. */
  did(what: Done): void {
    const step = this.driver.getActiveStep();
    const wait = step?.data as Doing | undefined;
    if (wait?.doing !== what) return;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.driver.moveNext(), wait.pause);
  }

  private readonly leave = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.end();
  };
}
