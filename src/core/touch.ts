import type { Command, Stroke } from './commands';

export interface Finger {
  id: number;
  x: number;
  y: number;
}

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const LONG_MS = 500;
const STILL = 10;

/**
 * Records what the helper's fingers do over the picture of the other phone and
 * replays it there. A long press is sent while the finger is still down, so the
 * menu it opens appears without waiting for the finger to lift.
 */
export class PhoneTouch {
  private t0 = 0;
  private fingers = new Map<number, { pts: number[]; from: number; to: number; x0: number; y0: number; moved: boolean }>();
  private sent = false;
  private down = false;

  constructor(
    private size: () => { w: number; h: number },
    private send: (c: Command) => void
  ) {}

  start(f: Finger[], now: number) {
    this.fingers.clear();
    this.t0 = now;
    this.sent = false;
    this.down = true;
    this.move(f, now);
  }

  move(f: Finger[], now: number) {
    if (!this.down) return;
    for (const { id, x, y } of f) {
      const it = this.fingers.get(id);
      if (!it) {
        if (this.fingers.size < 2) {
          this.fingers.set(id, { pts: [x, y], from: now, to: now, x0: x, y0: y, moved: false });
        }
        continue;
      }
      it.to = now;
      if (Math.hypot(x - it.x0, y - it.y0) > STILL) it.moved = true;
      const n = it.pts.length;
      if (it.moved && Math.hypot(x - it.pts[n - 2], y - it.pts[n - 1]) >= 2) it.pts.push(x, y);
    }
  }

  /** Call every 50 ms or so while a finger is down. */
  tick(now: number) {
    if (!this.down || this.sent || now - this.t0 < LONG_MS || this.fingers.size !== 1) return;
    const [it] = this.fingers.values();
    if (it.moved) return;
    this.sent = true;
    this.send({ c: 'g', s: [this.stroke(it, 0, 700)] });
  }

  end(now: number) {
    if (!this.down) return;
    this.down = false;
    if (this.sent) return;
    const all = [...this.fingers.values()];
    this.send({
      c: 'g',
      s: all.map((it) =>
        it.moved
          ? this.stroke(it, it.from - this.t0, Math.max(40, (all.length > 1 ? it.to : now) - it.from))
          : this.stroke(it, it.from - this.t0, 60)
      ),
    });
  }

  cancel() {
    this.down = false;
  }

  private stroke(it: { pts: number[] }, o: number, d: number): Stroke {
    const { w, h } = this.size();
    let pts = it.pts;
    if (pts.length > 240) {
      const step = Math.ceil(pts.length / 2 / 118);
      const few: number[] = [];
      for (let i = 0; i < pts.length - 2; i += step * 2) few.push(pts[i], pts[i + 1]);
      few.push(pts[pts.length - 2], pts[pts.length - 1]);
      pts = few;
    }
    return {
      p: pts.map((v, i) => r4(Math.min(1, Math.max(0, v / (i % 2 ? h : w))))),
      o: Math.min(5000, Math.round(o)),
      d: Math.min(10000, Math.round(d)),
    };
  }
}

/**
 * Turns the helper's phone into a trackpad for a PC, with the usual gestures:
 * move, tap to click, double-tap-and-hold to drag, long press or two-finger tap
 * for right-click, two fingers to scroll, pinch to zoom the picture.
 */
export class Trackpad {
  x = 0.5;
  y = 0.5;
  zoom = 1;
  private t0 = 0;
  private lastTap = -Infinity;
  private last = new Map<number, Finger>();
  private far = 0;
  private most = 0;
  private dragging = false;
  private fired = false;
  private down = false;
  private mode: 'none' | 'scroll' | 'pinch' = 'none';
  private gap0 = 0;
  private gap = 0;
  private mid = { x: 0, y: 0 };
  private mid0 = { x: 0, y: 0 };

  constructor(
    /** Size of the picture on this phone, at zoom 1. */
    private size: () => { w: number; h: number },
    private send: (c: Command) => void,
    private changed: () => void
  ) {}

  private two(f: Finger[]) {
    const [a, b] = f;
    return { gap: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  }

  start(f: Finger[], now: number) {
    this.t0 = now;
    this.far = 0;
    this.most = 0;
    this.fired = false;
    this.down = true;
    this.mode = 'none';
    this.last.clear();
    this.dragging = now - this.lastTap < 280;
    this.move(f, now);
  }

  move(f: Finger[], _now: number) {
    if (!this.down) return;
    if (f.length >= 2) {
      const { gap, mid } = this.two(f);
      if (this.most < 2) {
        this.gap0 = this.gap = gap;
        this.mid0 = this.mid = mid;
      } else {
        if (this.mode === 'none') {
          if (Math.abs(gap - this.gap0) > 28) this.mode = 'pinch';
          else if (Math.hypot(mid.x - this.mid0.x, mid.y - this.mid0.y) > 10) this.mode = 'scroll';
        }
        if (this.mode === 'pinch' && this.gap > 0) {
          this.zoom = Math.min(5, Math.max(1, (this.zoom * gap) / this.gap));
          this.changed();
        }
        if (this.mode === 'scroll') {
          const dx = mid.x - this.mid.x;
          const dy = mid.y - this.mid.y;
          if (dx || dy) this.send({ c: 'w', dx: Math.round(dx * 3), dy: Math.round(dy * 3) });
        }
        this.gap = gap;
        this.mid = mid;
      }
      this.most = 2;
    } else if (f.length === 1 && this.most < 2) {
      this.most = 1;
      const was = this.last.get(f[0].id);
      if (was) {
        const dx = f[0].x - was.x;
        const dy = f[0].y - was.y;
        this.far += Math.hypot(dx, dy);
        if (this.far > 5 && (dx || dy)) {
          if (this.dragging && !this.fired) {
            this.fired = true;
            this.send({ c: 'b', b: 'l', d: 1 });
          }
          const { w, h } = this.size();
          // Slow movement is exact, quick movement covers more ground.
          const gain = 1.1 + Math.min(1.6, Math.hypot(dx, dy) / 14);
          this.x = Math.min(1, Math.max(0, this.x + (dx * gain) / (w * this.zoom)));
          this.y = Math.min(1, Math.max(0, this.y + (dy * gain) / (h * this.zoom)));
          this.at();
        }
      }
    }
    this.last = new Map(f.map((v) => [v.id, v]));
  }

  tick(now: number) {
    if (this.down && !this.fired && !this.dragging && this.most === 1 && this.far <= 5 && now - this.t0 >= LONG_MS) {
      this.fired = true;
      this.click('r');
    }
  }

  end(now: number) {
    if (!this.down) return;
    this.down = false;
    const quick = now - this.t0 < 300;
    if (this.dragging && this.fired) this.send({ c: 'b', b: 'l', d: 0 });
    else if (this.fired) return;
    else if (this.most === 2) {
      if (quick && this.mode === 'none') this.click('r');
    } else if (this.far <= 5 && quick) {
      this.click('l');
      this.lastTap = this.dragging ? -Infinity : now;
      return;
    }
    this.lastTap = -Infinity;
  }

  cancel() {
    if (this.dragging && this.fired) this.send({ c: 'b', b: 'l', d: 0 });
    this.down = false;
  }

  click(b: 'l' | 'r') {
    this.at();
    this.send({ c: 'b', b, d: 1 });
    this.send({ c: 'b', b, d: 0 });
  }

  private at() {
    this.send({ c: 'm', x: r4(this.x), y: r4(this.y) });
    this.changed();
  }
}

/** Where to place the zoomed picture so the pointer stays in view. */
export function follow(view: { w: number; h: number }, pic: { w: number; h: number }, x: number, y: number) {
  const place = (v: number, p: number, at: number) =>
    p <= v ? (v - p) / 2 : Math.min(0, Math.max(v - p, v / 2 - at * p));
  return { left: place(view.w, pic.w, x), top: place(view.h, pic.h, y) };
}

export function fit(view: { w: number; h: number }, w: number, h: number) {
  const k = Math.min(view.w / w, view.h / h);
  return { w: Math.floor(w * k), h: Math.floor(h * k) };
}
