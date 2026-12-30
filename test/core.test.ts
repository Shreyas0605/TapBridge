import http from 'node:http';
import { Aedes } from 'aedes';
import wrtc from '@roamhq/wrtc';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket, { createWebSocketStream, WebSocketServer } from 'ws';
import { fromB64, fromUtf8, toB64, utf8 } from '../src/core/bytes';
import { Command, parseCommand } from '../src/core/commands';
import { newKey, open, seal, topicFor } from '../src/core/crypto';
import { HelperSession, Presence } from '../src/core/helper';
import { Home, HomeDeps } from '../src/core/home';
import { Link, PairAsHelper, PairAsHome, readCode } from '../src/core/pairing';
import type { Rtc } from '../src/core/peer';
import { Relay } from '../src/core/relay';
import { LiveTextDiff } from '../src/core/typing';

const { RTCPeerConnection, nonstandard, MediaStream } = wrtc as any;
const until = async (ok: () => unknown, ms = 15_000, what = 'condition') => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error('timed out waiting for ' + what);
    await new Promise((r) => setTimeout(r, 20));
  }
};

let broker: Aedes;
let server: http.Server;
let url = '';
const wire: string[] = [];
const relays: Relay[] = [];
const loops: ReturnType<typeof setInterval>[] = [];

beforeAll(async () => {
  broker = await Aedes.createBroker();
  broker.on('publish', (p) => void (p.topic.startsWith('tb1/') && wire.push(p.topic + ' ' + p.payload.toString())));
  server = http.createServer();
  new WebSocketServer({ server, handleProtocols: () => 'mqtt' }).on('connection', (ws) =>
    broker.handle(createWebSocketStream(ws) as any, {} as any)
  );
  await new Promise<void>((r) => server.listen(0, r));
  url = `ws://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(() => {
  loops.forEach(clearInterval);
  relays.forEach((r) => r.stop());
  broker.close();
  server.close();
});

const relay = async (urls = [url]) => {
  const r = new Relay((u) => new WebSocket(u, 'mqtt') as any, urls);
  relays.push(r);
  loops.push(setInterval(() => r.tick(), 100));
  r.start();
  await until(() => r.online, 5000, 'relay');
  return r;
};
const every = (f: () => void) => loops.push(setInterval(f, 50));

const rtc = (): Rtc & { mics: number; peers: any[] } => {
  const me = {
    mics: 0,
    peers: [] as any[],
    createPeer() {
      const pc = new RTCPeerConnection({ iceServers: [] });
      me.peers.push(pc);
      return pc;
    },
    async openMic() {
      me.mics++;
      const track = new nonstandard.RTCAudioSource().createTrack();
      return { track, stop: () => (me.mics--, track.stop()) };
    },
  };
  return me;
};

function screen() {
  const src = new nonstandard.RTCVideoSource();
  const track = src.createTrack();
  let ended = () => {};
  const data = new Uint8ClampedArray(320 * 640 * 1.5).fill(120);
  const loop = setInterval(() => src.onFrame({ width: 320, height: 640, data }), 50);
  let live = true;
  return {
    get live() {
      return live;
    },
    userStops: () => ended(),
    cap: {
      track,
      stream: new MediaStream([track]),
      stop: () => ((live = false), clearInterval(loop), track.stop()),
      onEnded: (f: () => void) => (ended = f),
    },
  };
}

function homeDevice(r: Relay, over: Partial<HomeDeps> = {}) {
  const log: string[] = [];
  const ran: Command[] = [];
  const s = screen();
  const io = rtc();
  const home = new Home(r, {
    rtc: io,
    capture: async () => s.cap,
    info: () => ({ kind: 'android', w: 1080, h: 2400, control: true }),
    run: (c) => ran.push(c),
    begin: (l) => log.push('begin ' + l.name),
    finish: () => log.push('finish'),
    voice: (on) => log.push('voice ' + on),
    ...over,
  });
  every(() => home.tick());
  return { home, log, ran, s, io };
}

const link = (name: string, key = newKey()): Link => ({ key, name, addedAt: 0 });

describe('bytes and crypto', () => {
  it('round-trips every length and Indian scripts', () => {
    for (let n = 0; n < 70; n++) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 255);
      expect([...fromB64(toB64(b))]).toEqual([...b]);
    }
    const s = 'ಅಮ್ಮ అమ్మ माँ 👍 a';
    expect(fromUtf8(utf8(s))).toBe(s);
    expect([...utf8(s)]).toEqual([...new TextEncoder().encode(s)]);
  });
  it('opens only with the right key and rejects tampering', () => {
    const k = newKey();
    const box = seal(k, { hi: 'ಅಮ್ಮ' });
    expect(open(k, box)).toEqual({ hi: 'ಅಮ್ಮ' });
    expect(open(newKey(), box)).toBeNull();
    const bad = box.slice(0, 50) + (box[50] === 'A' ? 'B' : 'A') + box.slice(51);
    expect(open(k, bad)).toBeNull();
    expect(open(k, '!!')).toBeNull();
    expect(topicFor(k)).not.toContain(k);
  });
});

describe('commands', () => {
  it('drops malformed input and clamps the rest', () => {
    for (const bad of [null, 5, {}, { c: 'x' }, { c: 'g', s: [] }, { c: 'g', s: [{ p: [0.1], o: 0, d: 5 }] },
      { c: 'g', s: [{ p: [NaN, 1], o: 0, d: 5 }] }, { c: 'k', k: 'rm' }, { c: 'txt', v: '' }, { c: 'b', b: 'l', d: 2 }]) {
      expect(parseCommand(bad)).toBeNull();
    }
    expect(parseCommand({ c: 'g', s: [{ p: [-1, 2], o: 0, d: 1e9 }] })).toEqual({ c: 'g', s: [{ p: [0, 1], o: 0, d: 10000 }] });
    expect(parseCommand({ c: 'k', k: 'back', extra: 1 })).toEqual({ c: 'k', k: 'back' });
  });
});

describe('relay', () => {
  it('survives one dead server and delivers what was sent while offline', async () => {
    const a = await relay(['ws://127.0.0.1:1', url]);
    const b = new Relay((u) => new WebSocket(u, 'mqtt') as any, [url]);
    relays.push(b);
    const got: string[] = [];
    a.listen('tb1/x', (t) => got.push(t));
    b.publish('tb1/x', 'early');
    b.start();
    await until(() => got.length, 4000, 'message');
    expect(got).toEqual(['early']);
  });
  it('reconnects and resubscribes after the line drops', async () => {
    const a = await relay();
    const b = await relay();
    const got: string[] = [];
    a.listen('tb1/y', (t) => got.push(t));
    (a as any).lines[0].sock.close();
    await until(() => !a.online, 3000, 'drop');
    await until(() => a.online, 6000, 'reconnect');
    b.publish('tb1/y', 'x'.repeat(30_000));
    await until(() => got.length, 3000, 'message');
    expect(got[0].length).toBe(30_000);
  });
});

describe('coming back from the background', () => {
  it('replaces a line that died silently within seconds, and keeps one that works', async () => {
    const socks: any[] = [];
    let mute = false;
    const r = new Relay((u) => {
      const real = new WebSocket(u, 'mqtt') as any;
      const n = socks.push(real);
      // The first socket can go dead the way a phone's does: open, but nothing gets through.
      const face: any = {
        set binaryType(v: string) { real.binaryType = v; },
        send: (d: any) => (n === 1 && mute ? undefined : real.send(d)),
        close: () => real.close(),
      };
      for (const k of ['onopen', 'onmessage', 'onclose', 'onerror']) {
        Object.defineProperty(face, k, { set: (f) => (real[k] = (e: any) => (n === 1 && mute ? undefined : f?.(e))) });
      }
      return face;
    }, [url]);
    relays.push(r);
    loops.push(setInterval(() => r.tick(), 100));
    r.start();
    await until(() => r.online, 5000, 'online');
    r.wake();
    await new Promise((x) => setTimeout(x, 3500));
    expect(socks.length).toBe(1);
    const got: string[] = [];
    r.listen('tb1/w', (t) => got.push(t));
    mute = true;
    r.wake();
    await until(() => socks.length === 2 && r.online, 6000, 'a new line');
    (await relay()).publish('tb1/w', 'hello');
    await until(() => got.length, 3000, 'message on the new line');
  });
  it('does not give up on pairing because the app was frozen', async () => {
    let skip = 0;
    const r = new Relay((u) => new WebSocket(u, 'mqtt') as any, [url], () => Date.now() + skip);
    const p = new PairAsHelper(r, { key: newKey(), name: 'x' }, 'me');
    p.tick();
    skip = 10 * 60_000;
    p.tick();
    expect(p.state).toBe('asking');
    for (let i = 0; i < 60; i++) {
      skip += 2_500;
      p.tick();
    }
    expect(p.state).toBe('timeout');
  });
});

describe('pairing', () => {
  it('gives both sides the same lasting key, only after the owner accepts', async () => {
    const [ra, rb] = [await relay(), await relay()];
    const home = new PairAsHome(ra, { name: 'ಅಮ್ಮ', kind: 'android', lang: 'kn' });
    const code = readCode(home.code)!;
    expect(code.name).toBe('ಅಮ್ಮ');
    const helper = new PairAsHelper(rb, code, 'Shreyas');
    every(() => helper.tick());
    let h: Link | null = null;
    let a: Link | null = null;
    helper.onPaired = (l) => (h = l);
    home.onPaired = (l) => (a = l);
    await until(() => home.asking, 5000, 'question');
    expect(home.asking).toBe('Shreyas');
    await new Promise((r) => setTimeout(r, 200));
    expect(h).toBeNull();
    home.accept();
    await until(() => h, 5000, 'paired');
    expect(h!.key).toBe(a!.key);
    expect(h!.key).not.toBe(code.key);
    expect(h!.name).toBe('ಅಮ್ಮ');
    expect(h!.lang).toBe('kn');
  });
  it('rejects other QR codes', () => {
    expect(readCode('https://example.com')).toBeNull();
    expect(readCode('upi://pay?pa=x')).toBeNull();
  });
});

describe('session', () => {
  const start = async (over: Partial<HomeDeps> = {}, l = link('Shreyas')) => {
    const [ra, rb] = [await relay(), await relay()];
    const dev = homeDevice(ra, over);
    dev.home.setLinks([l]);
    const io = rtc();
    const helper = new HelperSession(rb, io, l, []);
    dev.home.servers = [];
    every(() => helper.tick());
    return { ...dev, helper, hio: io, rb, l };
  };

  it('does nothing until accepted, then shows the screen, runs commands and hangs up cleanly', async () => {
    const t = await start();
    await until(() => t.home.state === 'asked', 5000, 'asked');
    await new Promise((r) => setTimeout(r, 300));
    expect(t.io.peers.length).toBe(0);
    expect(t.log).toEqual([]);
    expect(t.home.who?.name).toBe('Shreyas');

    t.home.accept();
    await until(() => t.helper.state === 'live' && t.home.state === 'live', 15000, 'live');
    await until(() => t.helper.stream, 3000, 'stream');
    expect(t.helper.info).toEqual({ kind: 'android', w: 1080, h: 2400, control: true });
    expect(t.log).toEqual(['begin Shreyas']);

    const frames = await new Promise<number>((res) => {
      let n = 0;
      const sink = new nonstandard.RTCVideoSink(t.helper.stream.getVideoTracks()[0]);
      sink.onframe = () => ++n === 3 && (sink.stop(), res(n));
    });
    expect(frames).toBe(3);

    await until(() => (t.helper.send({ c: 'k', k: 'home' }), t.ran.length), 3000, 'command');
    t.helper.send({ c: 'evil' } as any);
    t.helper.send({ c: 'g', s: [{ p: [0.5, 0.5], o: 0, d: 60 }] });
    await until(() => t.ran.some((c) => c.c === 'g'), 3000, 'gesture');
    expect(t.ran.every((c) => c.c === 'k' || c.c === 'g')).toBe(true);

    await t.helper.setVoice(true);
    await until(() => t.io.mics === 1 && t.hio.mics === 1, 3000, 'mics');
    expect(t.home.voiceOn).toBe(true);
    await t.helper.setVoice(false);
    await until(() => t.io.mics === 0 && t.hio.mics === 0, 3000, 'mics off');

    t.helper.end();
    await until(() => t.home.state === 'idle', 3000, 'end');
    expect(t.log).toEqual(['begin Shreyas', 'voice true', 'voice false', 'finish']);
    expect(t.s.live).toBe(false);
  });

  it('Stop on the controlled phone ends it at once, mic included', async () => {
    const t = await start();
    await until(() => t.home.state === 'asked', 5000, 'asked');
    t.home.accept();
    await until(() => t.helper.state === 'live', 15000, 'live');
    await until(() => t.helper.info, 3000, 'info');
    await t.helper.setVoice(true);
    await until(() => t.io.mics === 1, 3000, 'mic');
    const before = t.ran.length;
    t.home.end('home');
    expect(t.s.live).toBe(false);
    expect(t.io.mics).toBe(0);
    t.helper.send({ c: 'k', k: 'home' });
    await until(() => t.helper.state === 'ended', 3000, 'helper end');
    expect(t.helper.why).toBe('home');
    expect(t.ran.length).toBe(before);
    await until(() => t.io.peers[0].connectionState === 'closed', 2000, 'closed');
  });

  it('reports a refusal, and a refused question does not come back', async () => {
    const t = await start();
    await until(() => t.home.state === 'asked', 5000, 'asked');
    t.home.refuse();
    await until(() => t.helper.state === 'ended', 3000, 'refused');
    expect(t.helper.why).toBe('refused');
    await new Promise((r) => setTimeout(r, 300));
    expect(t.home.state).toBe('idle');
  });

  it('ends when the system screen prompt is declined, or sharing is stopped from the status bar', async () => {
    const no = await start({ capture: async () => Promise.reject(new Error('NotAllowed')) });
    await until(() => no.home.state === 'asked', 5000, 'asked');
    no.home.accept();
    await until(() => no.helper.state === 'ended', 3000, 'declined');
    expect(no.helper.why).toBe('nocapture');
    expect(no.log).toEqual([]);

    const t = await start();
    await until(() => t.home.state === 'asked', 5000, 'asked');
    t.home.accept();
    await until(() => t.helper.state === 'live', 15000, 'live');
    t.s.userStops();
    await until(() => t.helper.state === 'ended', 3000, 'ended');
    expect(t.log).toEqual(['begin Shreyas', 'finish']);
  });

  it('ignores strangers, and removing a helper ends their session', async () => {
    const mine = link('Shreyas');
    const t = await start({}, mine);
    const stranger = new HelperSession(t.rb, rtc(), link('Stranger'), []);
    every(() => stranger.tick());
    await until(() => t.home.state === 'asked', 5000, 'asked');
    expect(t.home.who?.name).toBe('Shreyas');
    t.home.accept();
    await until(() => t.helper.state === 'live', 15000, 'live');
    expect(stranger.state).toBe('asking');
    t.home.setLinks([]);
    expect(t.home.state).toBe('idle');
    await until(() => t.helper.state === 'ended', 3000, 'ended');
    stranger.end();
  });

  it('comes back after the network drops', async () => {
    const t = await start();
    await until(() => t.home.state === 'asked', 5000, 'asked');
    t.home.accept();
    await until(() => t.home.state === 'live' && t.helper.state === 'live', 15000, 'live');
    // Pretend both ends noticed a drop; the engine must renegotiate and recover.
    (t.home as any).set('reconnecting');
    (t.helper as any).set('reconnecting');
    const pc = t.io.peers[0];
    let down = true;
    (t.home as any).pc = new Proxy(pc, {
      get: (o, k) => (k === 'connectionState' && down ? 'disconnected' : typeof o[k] === 'function' ? o[k].bind(o) : o[k]),
      set: (o, k, v) => ((o[k] = v), true),
    });
    const h = t.home as any;
    const g = t.helper as any;
    await until(() => h.round === 2 && h.answered === 2, 15000, 'new offer answered').catch((e) => {
      throw new Error(`${e.message}: home ${h.state} ${h.lastEnd} round ${h.round}/${h.answered} gather ${h.gatherBy} ${pc.iceGatheringState}, helper ${g.state} ${g.why} round ${g.round} answer ${!!g.answer} ${g.pc?.signalingState}`);
    });
    // Each attempt needs time to work, so there must not be a flood of them.
    await new Promise((r) => setTimeout(r, 1500));
    expect(h.round).toBe(2);
    expect(h.offer).toMatch(/a=candidate:/);
    expect(g.answer).toMatch(/a=candidate:/);
    down = false;
    await until(() => t.home.state === 'live', 5000, 'live again');
    t.helper.end();
  });

  it('shows who has the app open', async () => {
    const l = link('Shreyas');
    const [ra, rb] = [await relay(), await relay()];
    const seen = new Presence(rb);
    seen.setLinks([l]);
    seen.tick();
    expect(seen.isOpen(l.key)).toBe(false);
    homeDevice(ra).home.setLinks([l]);
    await until(() => seen.isOpen(l.key), 4000, 'presence');
  });

  it('never puts names, keys or addresses on the public servers in the clear', () => {
    expect(wire.length).toBeGreaterThan(20);
    const all = wire.join('\n');
    expect(all).not.toMatch(/Shreyas|candidate:|"k"|"sdp"/);
  });

  it('uses low-latency dual data channels and forwards raw keys, mouse buttons, relative moves, release, and live typing', async () => {
    const t = await start({ info: () => ({ kind: 'windows', w: 1920, h: 1080, control: true }) });
    await until(() => t.home.state === 'asked', 5000, 'asked');
    t.home.accept();
    await until(() => t.helper.state === 'live' && t.home.state === 'live', 15000, 'live');
    await until(() => (t.helper as any).moveDc?.readyState === 'open' && (t.helper as any).dc?.readyState === 'open', 5000, 'dual channels');

    // High-frequency move over unreliable 'move' channel + click flush on ordered 'control' channel
    t.helper.send({ c: 'm', x: 0.25, y: 0.75 });
    t.helper.send({ c: 'b', b: 'm', d: 1 });
    t.helper.send({ c: 'b', b: 'm', d: 0 });
    t.helper.send({ c: 'b', b: 'x1', d: 1 });
    t.helper.send({ c: 'b', b: 'x1', d: 0 });
    t.helper.send({ c: 'mr', dx: 15, dy: -10 });

    // Multi-key simultaneous chord + release safety
    t.helper.send({ c: 'key', k: 'ControlLeft', d: 1 });
    t.helper.send({ c: 'key', k: 'ShiftLeft', d: 1 });
    t.helper.send({ c: 'key', k: 'KeyA', d: 1 });
    t.helper.send({ c: 'key', k: 'KeyA', d: 0 });
    t.helper.send({ c: 'release' });

    // Real-time typing diff over WebRTC
    const diff = new LiveTextDiff((c) => t.helper.send(c));
    diff.update('h');
    diff.update('helo');
    diff.update('hello');

    await until(() => t.ran.some((c) => c.c === 'txt' && c.v === 'lo'), 5000, 'live typing');

    expect(t.ran.some((c) => c.c === 'm' && c.x === 0.25 && c.y === 0.75)).toBe(true);
    expect(t.ran.some((c) => c.c === 'b' && c.b === 'm' && c.d === 1)).toBe(true);
    expect(t.ran.some((c) => c.c === 'b' && c.b === 'x1' && c.d === 1)).toBe(true);
    expect(t.ran.some((c) => c.c === 'mr' && c.dx === 15 && c.dy === -10)).toBe(true);
    expect(t.ran.some((c) => c.c === 'key' && c.k === 'ControlLeft' && c.d === 1)).toBe(true);
    expect(t.ran.some((c) => c.c === 'key' && c.k === 'ShiftLeft' && c.d === 1)).toBe(true);
    expect(t.ran.some((c) => c.c === 'key' && c.k === 'KeyA' && c.d === 1)).toBe(true);
    expect(t.ran.some((c) => c.c === 'release')).toBe(true);
    expect(t.ran.some((c) => c.c === 'txt' && c.v === 'h')).toBe(true);
    expect(t.ran.some((c) => c.c === 'del')).toBe(true);
    expect(t.ran.some((c) => c.c === 'txt' && c.v === 'lo')).toBe(true);

    t.helper.end();
    await until(() => t.home.state === 'idle', 3000, 'end');
  });
});
