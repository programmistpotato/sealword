import { Envelope, GONE, REST, STAMP } from './envelope';
import { still } from './gl';
import type { Picture } from './picture';

const ease = (x: number) => x * x * (3 - 2 * x);

/** Sends letters away and brings answers in, on a canvas over the whole page. */
export class Post {
  private canvas = document.createElement('canvas');
  private env: Envelope;
  private frame = 0;
  private finish?: () => void;

  constructor() {
    this.canvas.className = 'post';
    this.canvas.ariaHidden = 'true';
    this.canvas.hidden = true;
    this.env = new Envelope(this.canvas);
    document.body.append(this.canvas);
  }

  /** Runs the scene, backwards for an answer. `stamp` tells where on the screen the wax hits. */
  play(pic: Picture, back: boolean, stamp?: (x: number, y: number) => void, done?: () => void) {
    this.stop();
    this.env.load(pic);
    this.canvas.hidden = false;
    this.finish = done;
    const start = performance.now(), length = back ? 1.75 : 2.7;
    let hit = false;
    const tick = (now: number) => {
      const x = Math.min(1, Math.max(0, now - start) / 1000 / length), t = back ? GONE * (1 - ease(x) * 0.35 - x * 0.65) : GONE * x;
      // the page may scroll under the letter
      const b = pic.box.getBoundingClientRect();
      const from = { x: b.left + pic.x + pic.w / 2 - innerWidth / 2, y: innerHeight / 2 - (b.top + pic.y + pic.h / 2) };
      this.env.draw(t, { from, half: Math.min(250, innerWidth * 0.4) });
      if (!hit && (back ? t < STAMP : t > STAMP)) { hit = true; stamp?.(innerWidth / 2, innerHeight / 2); }
      if (x < 1) this.frame = requestAnimationFrame(tick); else this.stop();
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** Ends the scene at once. */
  stop() {
    cancelAnimationFrame(this.frame);
    this.canvas.hidden = true;
    const f = this.finish;
    this.finish = undefined;
    f?.();
  }
}

/** The same scene further down the page. There the scroll folds and seals the letter, and the pointer tilts it. */
export class Showcase {
  private env: Envelope;
  private frame = 0;
  private seen = false;
  private t = 0.3;
  private tilt: [number, number] = [0, 0];
  private aim: [number, number] = [0, 0];

  constructor(private canvas: HTMLCanvasElement, private take: () => Picture | null) {
    this.env = new Envelope(canvas);
    new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; if (this.seen) { this.refresh(); this.kick(); } }, { rootMargin: '200px' }).observe(canvas);
    for (const e of ['scroll', 'resize']) addEventListener(e, () => this.kick(), { passive: true });
    canvas.addEventListener('pointermove', (e) => {
      const b = canvas.getBoundingClientRect();
      this.aim = [((e.clientY - b.top) / b.height - 0.5) * 0.7, ((e.clientX - b.left) / b.width - 0.5) * 1.1];
      this.kick();
    });
    canvas.addEventListener('pointerleave', () => { this.aim = [0, 0]; this.kick(); });
  }

  /** The letter on the page has changed. */
  refresh() { const p = this.seen && this.take(); if (p) { this.env.load(p); this.kick(); } }

  private kick() { if (this.seen && !this.frame) this.frame = requestAnimationFrame(this.tick); }
  private tick = () => {
    this.frame = 0;
    const b = this.canvas.getBoundingClientRect();
    // starts as the scene comes into view and is sealed just above the middle of the screen
    const x = Math.min(1, Math.max(0, (innerHeight - b.top - b.height * 0.55) / (innerHeight * 0.62)));
    const to = still.matches ? REST : 0.3 + (REST - 0.3) * x, k = still.matches ? 1 : 0.14;
    this.t += (to - this.t) * k;
    for (const i of [0, 1] as const) this.tilt[i] += (this.aim[i] - this.tilt[i]) * k;
    this.env.draw(this.t, { rosette: true, half: Math.min(b.height * 0.56, b.width * 0.38), tilt: still.matches ? [0, 0] : this.tilt });
    if (Math.abs(to - this.t) > 1e-3 || Math.abs(this.aim[0] - this.tilt[0]) + Math.abs(this.aim[1] - this.tilt[1]) > 1e-3) this.kick();
  };
}
