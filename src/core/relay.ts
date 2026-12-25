import { concat, fromUtf8, utf8 } from './bytes';
import { newId } from './crypto';

/**
 * Carries small encrypted notes between two phones while they set up a direct
 * connection. It talks MQTT 3.1.1 over secure WebSockets to several free public
 * servers at once, so one of them being down does not matter. The servers only
 * ever see random mailbox names and encrypted text.
 */
export const PUBLIC_RELAYS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

export interface SocketLike {
  binaryType: string;
  onopen: ((e: any) => void) | null;
  onmessage: ((e: any) => void) | null;
  onclose: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  send(data: any): void;
  close(): void;
}
export type SocketFactory = (url: string) => SocketLike;

const str = (s: string) => {
  const b = utf8(s);
  return concat(Uint8Array.of(b.length >> 8, b.length & 255), b);
};

const packet = (head: number, ...body: Uint8Array[]) => {
  const b = concat(...body);
  const len: number[] = [];
  let n = b.length;
  do {
    len.push((n % 128) | (n >= 128 ? 128 : 0));
    n = Math.floor(n / 128);
  } while (n > 0);
  return concat(Uint8Array.of(head, ...len), b);
};

const PING_MS = 25_000;
const DEAD_MS = 60_000;
const DIAL_MS = 12_000;
/** After the app was in the background, how long an old line gets to prove it still works. */
const PROBE_MS = 3_000;

class Line {
  up = false;
  private sock: SocketLike | null = null;
  private buf: Uint8Array = new Uint8Array(0);
  private heard = 0;
  private pinged = 0;
  private dialed = 0;
  private wait = 0;
  private probed = 0;
  private nextId = 1;

  constructor(
    private url: string,
    private make: SocketFactory,
    private owner: Relay
  ) {}

  dial(now: number) {
    this.drop();
    this.probed = 0;
    this.dialed = now;
    let s: SocketLike;
    try {
      s = this.make(this.url);
    } catch {
      return;
    }
    this.sock = s;
    s.binaryType = 'arraybuffer';
    s.onopen = () => {
      if (this.sock !== s) return;
      // CONNECT, clean session, keep-alive 60 s
      this.write(packet(0x10, str('MQTT'), Uint8Array.of(4, 2, 0, 60), str('tb' + newId())));
    };
    s.onmessage = (e) => {
      if (this.sock !== s || typeof e.data === 'string') return;
      this.buf = concat(this.buf, new Uint8Array(e.data));
      this.read();
    };
    s.onerror = () => {};
    s.onclose = () => {
      if (this.sock === s) this.lost();
    };
  }

  drop() {
    const s = this.sock;
    this.sock = null;
    this.lost();
    if (s) {
      s.onopen = s.onmessage = s.onclose = null;
      s.onerror = () => {};
      try {
        s.close();
      } catch {}
    }
  }

  private lost() {
    this.sock = null;
    this.buf = new Uint8Array(0);
    if (this.up) {
      this.up = false;
      this.owner.changed();
    }
  }

  tick(now: number) {
    if (this.up) {
      const silent = this.probed > 0 && this.heard < this.probed && now - this.probed > PROBE_MS;
      if (silent || now - this.heard > DEAD_MS) this.dial(now);
      else if (now - this.pinged > PING_MS) {
        this.pinged = now;
        this.write(Uint8Array.of(0xc0, 0));
      }
    } else if (this.sock ? now - this.dialed > DIAL_MS : now - this.dialed > this.wait) {
      this.wait = Math.min(15_000, Math.max(1_000, this.wait * 2));
      this.dial(now);
    }
  }

  /**
   * Phones freeze apps in the background and often drop their connections without
   * saying so. Reconnect if the line is down, otherwise make it answer quickly.
   */
  wake(now: number) {
    if (!this.up) return this.dial(now);
    this.probed = this.pinged = now;
    this.write(Uint8Array.of(0xc0, 0));
  }

  subscribe(topic: string) {
    if (this.up) this.write(packet(0x82, this.id(), str(topic), Uint8Array.of(0)));
  }
  unsubscribe(topic: string) {
    if (this.up) this.write(packet(0xa2, this.id(), str(topic)));
  }
  publish(topic: string, text: string) {
    if (this.up) this.write(packet(0x30, str(topic), utf8(text)));
  }

  private id() {
    this.nextId = (this.nextId % 65535) + 1;
    return Uint8Array.of(this.nextId >> 8, this.nextId & 255);
  }

  private write(b: Uint8Array) {
    try {
      this.sock?.send(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    } catch {
      this.lost();
    }
  }

  private read() {
    for (;;) {
      let len = 0;
      let mul = 1;
      let at = 1;
      for (;;) {
        if (at >= this.buf.length) return;
        const d = this.buf[at++];
        len += (d & 127) * mul;
        if (!(d & 128)) break;
        mul *= 128;
        if (at > 5) return this.drop();
      }
      if (this.buf.length < at + len) return;
      const type = this.buf[0] >> 4;
      const qos = (this.buf[0] >> 1) & 3;
      const body = this.buf.slice(at, at + len);
      this.buf = this.buf.slice(at + len);
      this.heard = this.owner.now();
      if (type === 2) {
        if (body[1] !== 0) return this.drop();
        this.up = true;
        this.wait = 0;
        this.pinged = this.heard;
        this.owner.topics().forEach((t) => this.subscribe(t));
        this.owner.changed();
      } else if (type === 3) {
        const n = (body[0] << 8) | body[1];
        const topic = fromUtf8(body.slice(2, 2 + n));
        this.owner.arrived(topic, fromUtf8(body.slice(2 + n + (qos ? 2 : 0))));
      }
    }
  }
}

export class Relay {
  private lines: Line[];
  private subs = new Map<string, Set<(text: string) => void>>();
  private held: { topic: string; text: string; at: number }[] = [];
  private wasOnline = false;
  private running = false;
  onStatus: ((online: boolean) => void) | null = null;

  constructor(
    make: SocketFactory,
    urls: string[] = PUBLIC_RELAYS,
    readonly now: () => number = Date.now
  ) {
    this.lines = urls.map((u) => new Line(u, make, this));
  }

  get online() {
    return this.lines.some((l) => l.up);
  }

  start() {
    this.running = true;
    this.lines.forEach((l) => l.dial(this.now()));
  }

  stop() {
    this.running = false;
    this.lines.forEach((l) => l.drop());
  }

  /** For when the app comes back to the front. */
  wake() {
    if (this.running) this.lines.forEach((l) => l.wake(this.now()));
  }

  tick() {
    if (this.running) this.lines.forEach((l) => l.tick(this.now()));
  }

  topics() {
    return [...this.subs.keys()];
  }

  listen(topic: string, fn: (text: string) => void): () => void {
    let set = this.subs.get(topic);
    if (!set) {
      this.subs.set(topic, (set = new Set()));
      this.lines.forEach((l) => l.subscribe(topic));
    }
    set.add(fn);
    return () => {
      set.delete(fn);
      if (set.size === 0 && this.subs.get(topic) === set) {
        this.subs.delete(topic);
        this.lines.forEach((l) => l.unsubscribe(topic));
      }
    };
  }

  publish(topic: string, text: string) {
    if (this.online) this.lines.forEach((l) => l.publish(topic, text));
    else this.held.push({ topic, text, at: this.now() });
  }

  /** @internal */
  arrived(topic: string, text: string) {
    [...(this.subs.get(topic) ?? [])].forEach((f) => f(text));
  }

  /** @internal */
  changed() {
    const on = this.online;
    if (on) {
      const held = this.held.filter((h) => this.now() - h.at < 20_000);
      this.held = [];
      held.forEach((h) => this.publish(h.topic, h.text));
    }
    if (on !== this.wasOnline) {
      this.wasOnline = on;
      this.onStatus?.(on);
    }
  }
}
