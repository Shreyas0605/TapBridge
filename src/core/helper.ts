import { Channel, Note } from './channel';
import type { Command, Info } from './commands';
import { newId } from './crypto';
import type { EndReason } from './home';
import type { Link } from './pairing';
import { GATHER_MS, gathered, IceServer, isUp, Rtc, STUN, Voice } from './peer';
import { Relay } from './relay';

export type HelperState = 'asking' | 'accepted' | 'connecting' | 'live' | 'reconnecting' | 'ended';
export type HelperEnd = EndReason | 'busy' | 'noanswer';

const ASK_EVERY = 4_000;
const ASK_FOR_MS = 10 * 60_000;
const CONNECT_MS = 60_000;

/** Watches which of my people have the app open right now. */
export class Presence {
  private rooms = new Map<string, Channel>();
  private seen = new Map<string, { at: number; control: boolean }>();
  private asked = 0;
  onChange: (() => void) | null = null;

  constructor(private relay: Relay) {}

  setLinks(links: Link[]) {
    const keys = new Set(links.map((l) => l.key));
    for (const [k, ch] of this.rooms) {
      if (!keys.has(k)) {
        ch.close();
        this.rooms.delete(k);
      }
    }
    for (const { key } of links) {
      if (this.rooms.has(key)) continue;
      this.rooms.set(
        key,
        new Channel(this.relay, key, 'helper', (n) => {
          if (n.k !== 'here') return;
          this.seen.set(key, { at: this.relay.now(), control: n.control !== false });
          this.onChange?.();
        })
      );
    }
    this.asked = 0;
  }

  tick() {
    const now = this.relay.now();
    if (now - this.asked < 15_000) return;
    this.asked = now;
    this.rooms.forEach((ch) => ch.send({ k: 'hello' }));
    this.onChange?.();
  }

  isOpen(key: string) {
    const s = this.seen.get(key);
    return !!s && this.relay.now() - s.at < 40_000;
  }
}

/** One help session, from asking to hanging up. */
export class HelperSession {
  state: HelperState = 'asking';
  why: HelperEnd | null = null;
  info: Info | null = null;
  stream: any = null;
  audioTrack: any = null;
  voiceOn = false;
  onChange: (() => void) | null = null;

  private sid = newId();
  private ch: Channel;
  private pc: any = null;
  private dc: any = null;
  private moveDc: any = null;
  private lastMove: { c: 'm'; x: number; y: number } | null = null;
  private moveDirty = false;
  private voice: Voice;
  private round = 0;
  private answer: string | null = null;
  private gatherBy = 0;
  private asked = 0;
  /** Time this app was actually running. Being frozen behind WhatsApp does not count. */
  private awake = 0;
  private ticked: number;
  private since = 0;

  constructor(
    private relay: Relay,
    private rtc: Rtc,
    link: Link,
    private servers: IceServer[] = STUN
  ) {
    this.ticked = relay.now();
    this.voice = new Voice(rtc, () => this.audio()?.sender);
    this.ch = new Channel(relay, link.key, 'helper', (n) => this.note(n));
    this.tick();
  }

  private audio() {
    return this.pc?.getTransceivers().find((t: any) => t.receiver?.track?.kind === 'audio');
  }

  private note(n: Note) {
    if (n.sid !== this.sid || this.state === 'ended') return;
    if (n.k === 'yes' && this.state === 'asking') this.set('accepted');
    else if (n.k === 'end') this.finish((n.why as HelperEnd) ?? 'home', false);
    else if (n.k === 'offer' && typeof n.sdp === 'string') {
      if (n.n === this.round) {
        if (this.answer) this.reply();
      } else if (n.n > this.round) {
        this.round = n.n;
        this.answer = null;
        this.setInfo(n.info);
        this.take(n.sdp, n.n).catch(() => this.round === n.n && this.finish('error'));
      }
    }
  }

  private async take(sdp: string, n: number) {
    let pc = this.pc;
    if (!pc) {
      pc = this.pc = this.rtc.createPeer(this.servers);
      pc.ontrack = (e: any) => {
        if (e.track?.kind === 'video') {
          // Minimize WebRTC jitter buffer / playout delay for snappy remote desktop response.
          try {
            if (e.receiver && 'playoutDelayHint' in e.receiver) e.receiver.playoutDelayHint = 0;
            if (e.receiver && 'jitterBufferTarget' in e.receiver) e.receiver.jitterBufferTarget = 0;
          } catch {}
          this.stream = e.streams?.[0] ?? null;
          this.onChange?.();
        } else if (e.track?.kind === 'audio') {
          try {
            if (e.receiver && 'playoutDelayHint' in e.receiver) e.receiver.playoutDelayHint = 0;
          } catch {}
          this.audioTrack = e.track;
          this.onChange?.();
        }
      };
      pc.ondatachannel = (e: any) => {
        const ch = e.channel;
        if (ch?.label === 'move') {
          this.moveDc = ch;
          ch.onmessage = (m: any) => this.heard(m.data);
          return;
        }
        this.dc = ch;
        ch.onmessage = (m: any) => this.heard(m.data);
      };
      pc.onconnectionstatechange = () => this.link();
      this.set('connecting');
    }
    await pc.setRemoteDescription({ type: 'offer', sdp });
    const a = this.audio();
    if (a) a.direction = 'sendrecv';
    const answer = await pc.createAnswer();
    if (this.round !== n || this.pc !== pc) return;
    await pc.setLocalDescription(answer);
    this.gatherBy = this.relay.now() + GATHER_MS;
    pc.onicegatheringstatechange = () => this.tick();
    this.tick();
  }

  private reply() {
    this.ch.send({ k: 'answer', sid: this.sid, n: this.round, sdp: this.answer });
  }

  private link() {
    if (this.state === 'ended') return;
    if (isUp(this.pc)) this.set('live');
    else if (['disconnected', 'failed'].includes(this.pc?.connectionState) && this.state === 'live') {
      this.set('reconnecting');
    }
  }

  tick() {
    if (this.state === 'ended') return;
    const now = this.relay.now();
    this.awake += Math.min(Math.max(0, now - this.ticked), 3_000);
    this.ticked = now;
    const spent = this.awake - this.since;
    if (this.state === 'asking') {
      if (spent > ASK_FOR_MS) return this.finish('noanswer');
      if (now - this.asked >= ASK_EVERY) {
        this.asked = now;
        this.ch.send({ k: 'ask', sid: this.sid });
      }
    }
    if (this.gatherBy && (now >= this.gatherBy || gathered(this.pc))) {
      this.gatherBy = 0;
      this.answer = this.pc?.localDescription?.sdp ?? null;
      if (this.answer) this.reply();
    }
    if (this.state === 'connecting' && spent > CONNECT_MS) this.finish('noroute');
    if (this.state === 'accepted' && spent > 120_000) this.finish('nocapture');
    if (this.state === 'reconnecting' && spent > CONNECT_MS) this.finish('lost');
  }

  send(cmd: Command) {
    if (cmd.c === 'm') {
      this.lastMove = cmd;
      this.moveDirty = true;
      const fast = this.moveDc;
      if (fast?.readyState === 'open') {
        // Drop stale cursor frames instead of queuing behind a transient Wi-Fi spike.
        if (typeof fast.bufferedAmount === 'number' && fast.bufferedAmount > 8192) return;
        try {
          fast.send(JSON.stringify(cmd));
          return;
        } catch {}
      }
      this.moveDirty = false;
      this.tell(cmd);
      return;
    }
    if (cmd.c === 'point') {
      const fast = this.moveDc;
      if (fast?.readyState === 'open') {
        if (typeof fast.bufferedAmount === 'number' && fast.bufferedAmount > 8192) return;
        try {
          fast.send(JSON.stringify(cmd));
          return;
        } catch {}
      }
      this.tell(cmd);
      return;
    }
    // Before a button click/release or wheel event, guarantee the remote cursor is at the
    // exact latest coordinate on the ordered control channel.
    if ((cmd.c === 'b' || cmd.c === 'w') && this.moveDirty && this.lastMove) {
      this.moveDirty = false;
      this.tell(this.lastMove);
    }
    this.tell(cmd);
  }

  async setVoice(on: boolean) {
    this.tell({ c: 'voice', on });
    await this.voice.set(on);
    if (this.state === 'ended') return this.voice.off();
    this.voiceOn = on && this.voice.on;
    this.onChange?.();
  }

  end() {
    this.tell({ c: 'bye' });
    this.finish('helper');
  }

  private finish(why: HelperEnd, tell = true) {
    if (this.state === 'ended') return;
    if (tell) this.ch.send({ k: 'end', sid: this.sid, why });
    this.voice.off();
    this.voiceOn = false;
    const pc = this.pc;
    this.pc = this.dc = this.moveDc = this.stream = this.audioTrack = null;
    this.lastMove = null;
    this.moveDirty = false;
    this.gatherBy = 0;
    if (pc) setTimeout(() => pc.close(), 300);
    this.ch.close();
    this.why = why;
    this.set('ended');
  }

  private tell(o: object) {
    try {
      if (this.dc?.readyState === 'open') this.dc.send(JSON.stringify(o));
    } catch {}
  }

  private heard(data: unknown) {
    let m: any;
    try {
      m = JSON.parse(String(data));
    } catch {
      return;
    }
    if (m.e === 'info') this.setInfo(m);
    else if (m.e === 'end') this.finish((m.why as HelperEnd) ?? 'home', false);
  }

  private setInfo(i: any) {
    if (!(i?.w > 0) || !(i?.h > 0)) return;
    this.info = { kind: i.kind === 'windows' ? 'windows' : 'android', w: i.w, h: i.h, control: i.control !== false };
    this.onChange?.();
  }

  private set(s: HelperState) {
    if (this.state !== s) this.since = this.awake;
    this.state = s;
    this.onChange?.();
  }
}
