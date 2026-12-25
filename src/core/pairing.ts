import { Channel } from './channel';
import type { Kind } from './commands';
import { newKey } from './crypto';
import { Relay } from './relay';

/** Two devices that trust each other. The key never leaves them. */
export interface Link {
  key: string;
  /** Name of the other person or device. */
  name: string;
  kind?: Kind;
  lang?: string;
  addedAt: number;
  /** Windows only, set on the PC itself: skip the Allow question for this phone. */
  always?: boolean;
}

const PREFIX = 'TAPBRIDGE1';

export function readCode(text: string): { key: string; name: string } | null {
  const m = /^TAPBRIDGE1:([A-Za-z0-9_-]{43}):(.{0,120})$/.exec(text.trim());
  if (!m) return null;
  try {
    return { key: m[1], name: decodeURIComponent(m[2]) };
  } catch {
    return null;
  }
}

/**
 * Shown on the device that will be controlled. The QR holds a one-time key. The
 * lasting key is only made, and only sent, after the owner says yes on that device.
 */
export class PairAsHome {
  private ch: Channel;
  private made: Link | null = null;
  asking: string | null = null;
  onChange: (() => void) | null = null;
  onPaired: ((l: Link) => void) | null = null;

  constructor(
    private relay: Relay,
    private me: { name: string; kind: Kind; lang: string },
    private once = newKey()
  ) {
    this.ch = new Channel(relay, this.once, 'home', (n) => {
      if (n.k !== 'pair-ask' || typeof n.name !== 'string') return;
      if (this.made) return this.reply();
      if (!this.asking) {
        this.asking = n.name.slice(0, 40) || '?';
        this.onChange?.();
      }
    });
  }

  get code() {
    return `${PREFIX}:${this.once}:${encodeURIComponent(this.me.name.slice(0, 30))}`;
  }

  accept() {
    if (!this.asking || this.made) return;
    this.made = { key: newKey(), name: this.asking, addedAt: this.relay.now() };
    this.reply();
    this.onPaired?.(this.made);
  }

  refuse() {
    this.ch.send({ k: 'pair-no' });
    this.asking = null;
    this.onChange?.();
  }

  /** Safe to keep open for a while after pairing, to answer a repeated question. */
  close() {
    this.ch.close();
  }

  private reply() {
    this.ch.send({ k: 'pair-ok', key: this.made!.key, ...this.me });
  }
}

export class PairAsHelper {
  private ch: Channel;
  private last = 0;
  private ticked: number;
  private waited = 0;
  state: 'asking' | 'paired' | 'refused' | 'timeout' = 'asking';
  onChange: (() => void) | null = null;
  onPaired: ((l: Link) => void) | null = null;

  constructor(
    private relay: Relay,
    code: { key: string; name: string },
    private myName: string
  ) {
    this.ticked = relay.now();
    this.ch = new Channel(relay, code.key, 'helper', (n) => {
      if (this.state !== 'asking') return;
      if (n.k === 'pair-ok' && /^[A-Za-z0-9_-]{43}$/.test(n.key)) {
        this.finish('paired');
        this.onPaired?.({
          key: n.key,
          name: String(n.name || code.name || '?').slice(0, 40),
          kind: n.kind === 'windows' ? 'windows' : 'android',
          lang: typeof n.lang === 'string' ? n.lang : undefined,
          addedAt: relay.now(),
        });
      } else if (n.k === 'pair-no') this.finish('refused');
    });
    this.tick();
  }

  tick() {
    if (this.state !== 'asking') return;
    const now = this.relay.now();
    // Time spent frozen in the background does not count as waiting.
    this.waited += Math.min(now - this.ticked, 3_000);
    this.ticked = now;
    if (this.waited > 120_000) return this.finish('timeout');
    if (now - this.last >= 2_500) {
      this.last = now;
      this.ch.send({ k: 'pair-ask', name: this.myName });
    }
  }

  close() {
    this.ch.close();
  }

  private finish(s: 'paired' | 'refused' | 'timeout') {
    this.state = s;
    this.ch.close();
    this.onChange?.();
  }
}
