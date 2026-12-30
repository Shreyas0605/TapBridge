import { Channel, Note } from './channel';
import { Command, Info, parseCommand } from './commands';
import type { Link } from './pairing';
import { GATHER_MS, gathered, IceServer, isUp, Rtc, STUN, Voice } from './peer';
import { Relay } from './relay';

export type HomeState = 'idle' | 'asked' | 'starting' | 'connecting' | 'live' | 'reconnecting';
export type EndReason = 'home' | 'helper' | 'refused' | 'lost' | 'noroute' | 'nocapture' | 'error';

export interface Capture {
  track: any;
  stream: any;
  stop(): void;
  onEnded(fn: () => void): void;
}

export interface HomeDeps {
  rtc: Rtc;
  /** Asks the system for the screen. Rejects when the owner says no. */
  capture(): Promise<Capture>;
  info(): Info;
  run(cmd: Command): void;
  /** Called when control starts and ends, to show and hide the banner. */
  begin(link: Link): void;
  finish(): void;
  voice(on: boolean): void;
}

const OFFER_EVERY = 3_000;
/** The helper may still be in WhatsApp when Allow is pressed, so wait for them to come back. */
const ANSWER_MS = 150_000;
const CONNECT_MS = 45_000;
const LOST_MS = 45_000;
const ASK_MS = 90_000;
/** How long each attempt to reconnect gets before the next one. */
const RETRY_MS = 9_000;

/**
 * The controlled device. Nothing happens here until its owner accepts, and only
 * the paired device that asked can take part.
 */
export class Home {
  state: HomeState = 'idle';
  who: Link | null = null;
  lastEnd: EndReason | null = null;
  voiceOn = false;
  onChange: (() => void) | null = null;

  private rooms = new Map<string, Channel>();
  private links: Link[] = [];
  private sid = '';
  private done: string[] = [];
  private pc: any = null;
  private dc: any = null;
  private moveDc: any = null;
  private cap: Capture | null = null;
  private voice: Voice | null = null;
  private round = 0;
  private offer: string | null = null;
  private gatherBy = 0;
  private offeredAt = 0;
  private answered = 0;
  private answeredAt = 0;
  private since = 0;
  private heardAsk = 0;
  private restartedAt = 0;
  private run = 0;
  private closing: { pc: any; at: number }[] = [];

  constructor(
    private relay: Relay,
    private deps: HomeDeps
  ) {}

  setLinks(links: Link[]) {
    this.links = links;
    const keys = new Set(links.map((l) => l.key));
    for (const [k, ch] of this.rooms) {
      if (!keys.has(k)) {
        ch.close();
        this.rooms.delete(k);
        if (this.who?.key === k) this.end('home');
      }
    }
    for (const l of links) {
      if (!this.rooms.has(l.key)) {
        this.rooms.set(l.key, new Channel(this.relay, l.key, 'home', (n) => this.note(l.key, n)));
      }
    }
    this.announce();
  }

  /** Tells helpers that this device is open and ready. */
  announce() {
    for (const ch of this.rooms.values()) ch.send(this.here());
  }

  private here(): Note {
    const i = this.deps.info();
    return { k: 'here', kind: i.kind, control: i.control, busy: this.state !== 'idle' && this.state !== 'asked' };
  }

  private room() {
    return this.who ? this.rooms.get(this.who.key) : undefined;
  }

  private note(key: string, n: Note) {
    const ch = this.rooms.get(key)!;
    if (n.k === 'hello') return ch.send(this.here());
    const mine = this.who?.key === key && n.sid === this.sid;
    if (n.k === 'ask' && typeof n.sid === 'string') {
      if (mine && this.state === 'asked') {
        this.heardAsk = this.relay.now();
        return;
      }
      if (mine || this.done.includes(n.sid)) return;
      const same = this.who?.key === key;
      if (this.state === 'asked' && !same) return;
      if (this.state !== 'idle' && this.state !== 'asked') {
        // The same helper restarted their app: let go of the old session and ask again.
        if (!same) return ch.send({ k: 'end', sid: n.sid, why: 'busy' });
        this.end('lost');
      }
      this.sid = n.sid;
      this.who = this.links.find((l) => l.key === key) ?? null;
      if (!this.who) return;
      this.heardAsk = this.relay.now();
      this.lastEnd = null;
      this.set('asked');
      if (this.who.always) this.accept();
    } else if (n.k === 'answer' && mine && this.pc && n.n === this.round && this.answered !== n.n) {
      this.answered = n.n;
      this.answeredAt = this.relay.now();
      const pc = this.pc;
      Promise.resolve(pc.setRemoteDescription({ type: 'answer', sdp: String(n.sdp) }))
        .then(() => this.tune(pc))
        .catch(() => this.pc === pc && this.end('error'));
    } else if (n.k === 'end' && mine) {
      this.end('helper', false);
    }
  }

  refuse() {
    if (this.state === 'asked') this.end('refused');
  }

  async accept() {
    if (this.state !== 'asked' || !this.who) return;
    const run = ++this.run;
    const sid = this.sid;
    this.set('starting');
    this.room()?.send({ k: 'yes', sid });
    let cap: Capture;
    try {
      cap = await this.deps.capture();
    } catch {
      if (this.run === run) this.end('nocapture');
      return;
    }
    if (this.run !== run) return cap.stop();
    this.cap = cap;
    cap.onEnded(() => this.run === run && this.end('home'));
    try {
      this.deps.begin(this.who);
      this.set('connecting');
      const pc = (this.pc = this.deps.rtc.createPeer(this.servers));
      this.voice = new Voice(this.deps.rtc, () => audio?.sender);
      pc.addTrack(cap.track, cap.stream);
      const audio: any = pc.addTransceiver('audio', { direction: 'sendrecv' });
      const dc = (this.dc = pc.createDataChannel('control', { ordered: true }));
      dc.onmessage = (e: any) => this.run === run && this.command(e.data);
      dc.onopen = () => this.run === run && this.sendInfo();
      // Unordered, unreliable channel for high-frequency mouse moves/pointers so one dropped
      // packet never stalls clicks, keys, or subsequent cursor frames (zero HOL blocking).
      const moveDc = (this.moveDc = pc.createDataChannel('move', { ordered: false, maxRetransmits: 0 }));
      moveDc.onmessage = (e: any) => this.run === run && this.command(e.data);
      pc.onconnectionstatechange = () => this.run === run && this.link();
      await this.makeOffer(run, false);
    } catch {
      if (this.run === run) this.end('error');
    }
  }

  servers: IceServer[] = STUN;

  private async makeOffer(run: number, restart: boolean) {
    const pc = this.pc;
    this.round++;
    this.offer = null;
    const o = await pc.createOffer(restart ? { iceRestart: true } : {});
    if (this.run !== run) return;
    await pc.setLocalDescription(o);
    if (this.run !== run) return;
    // Wait briefly for network routes to be found, then send everything as one note.
    this.gatherBy = this.relay.now() + GATHER_MS;
    pc.onicegatheringstatechange = () => this.run === run && this.tick();
    this.tick();
  }

  private sendOffer() {
    this.offeredAt = this.relay.now();
    this.room()?.send({ k: 'offer', sid: this.sid, n: this.round, sdp: this.offer, info: this.deps.info() });
  }

  private link() {
    if (isUp(this.pc)) {
      this.set('live');
      this.sendInfo();
    } else if (['disconnected', 'failed'].includes(this.pc?.connectionState) && this.state === 'live') {
      this.set('reconnecting');
    }
  }

  /** Must be called about once a second. */
  tick() {
    const now = this.relay.now();
    this.closing = this.closing.filter((c) => now < c.at || (c.pc.close(), false));
    if (this.state === 'asked' && now - this.heardAsk > ASK_MS) return this.end('lost', false);
    if (!this.pc) return;
    if (this.gatherBy && (now >= this.gatherBy || gathered(this.pc))) {
      this.gatherBy = 0;
      this.offer = this.pc.localDescription?.sdp ?? null;
      this.sendOffer();
    } else if (this.offer && this.answered !== this.round && now - this.offeredAt >= OFFER_EVERY) {
      this.sendOffer();
    }
    if (this.state === 'connecting') {
      const late = this.answered === this.round ? now - this.answeredAt > CONNECT_MS : now - this.since > ANSWER_MS;
      if (late) return this.end('noroute');
    }
    if (this.state === 'reconnecting') {
      if (isUp(this.pc)) return this.link();
      const down = now - this.since;
      if (down > LOST_MS) return this.end('lost');
      if (down > 3_000 && this.answered === this.round && now - this.restartedAt > RETRY_MS) {
        this.restartedAt = now;
        const run = this.run;
        this.makeOffer(run, true).catch(() => this.run === run && this.end('lost'));
      }
    }
  }

  /** Call when the screen turns or control is switched on. */
  sendInfo() {
    this.tell({ e: 'info', ...this.deps.info(), voice: this.voiceOn });
  }

  end(why: EndReason, tell = true) {
    if (this.state === 'idle') return;
    this.run++;
    if (tell) {
      this.tell({ e: 'end', why });
      this.room()?.send({ k: 'end', sid: this.sid, why });
    }
    this.done = [...this.done.slice(-20), this.sid];
    const began = this.cap !== null;
    const { pc, cap } = this;
    this.voice?.off();
    if (this.voiceOn) this.deps.voice(false);
    this.voiceOn = false;
    this.voice = this.pc = this.dc = this.moveDc = this.cap = this.offer = null;
    this.gatherBy = 0;
    cap?.stop();
    // Give the goodbye a moment to leave before closing the line. Done from tick()
    // because Android pauses JavaScript timers while another app is in front.
    if (pc) this.closing.push({ pc, at: this.relay.now() + 400 });
    if (began) this.deps.finish();
    this.lastEnd = why;
    this.who = null;
    this.sid = '';
    this.set('idle');
    this.announce();
  }

  private tell(o: object) {
    try {
      if (this.dc?.readyState === 'open') this.dc.send(JSON.stringify(o));
    } catch {}
  }

  private command(data: unknown) {
    if (typeof data !== 'string' || data.length > 40_000) return;
    let raw: any;
    try {
      raw = JSON.parse(data);
    } catch {
      return;
    }
    if (raw?.c === 'bye') return this.end('helper', false);
    if (raw?.c === 'voice') return void this.setVoice(raw.on === true);
    const cmd = parseCommand(raw);
    if (cmd) this.deps.run(cmd);
  }

  private async setVoice(on: boolean) {
    const run = this.run;
    if (on) this.deps.voice(true);
    const now = await this.voice?.set(on);
    if (this.run !== run) return;
    this.voiceOn = on;
    if (!on) this.deps.voice(false);
    this.tell({ e: 'voice', on, mic: now === true });
    this.onChange?.();
  }

  /** Keep text sharp while maximizing framerate & bitrate headroom for low latency. */
  private async tune(pc: any) {
    try {
      const s = pc.getSenders().find((x: any) => x.track?.kind === 'video');
      if (!s) return;
      const p = s.getParameters();
      const isPc = this.deps.info().kind === 'windows';
      p.degradationPreference = 'maintain-resolution';
      if (p.encodings?.[0]) {
        p.encodings[0].maxBitrate = isPc ? 6_000_000 : 3_500_000;
        p.encodings[0].maxFramerate = isPc ? 60 : 30;
        p.encodings[0].priority = 'high';
        p.encodings[0].networkPriority = 'high';
      }
      await s.setParameters(p);
    } catch {}
  }

  private set(s: HomeState) {
    if (this.state !== s) this.since = this.relay.now();
    this.state = s;
    this.onChange?.();
  }
}
