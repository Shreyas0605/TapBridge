/**
 * The real iPhone app, in the simulator, controls a stand-in Android phone. Checks
 * that the picture shows up on the iPhone and that its touches arrive correctly.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { Aedes } from 'aedes';
import wrtc from '@roamhq/wrtc';
import { PNG } from 'pngjs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import WebSocket, { createWebSocketStream, WebSocketServer } from 'ws';
import type { Command } from '../src/core/commands';
import { Home } from '../src/core/home';
import { PairAsHome, readCode } from '../src/core/pairing';
import { Relay } from '../src/core/relay';

const { RTCPeerConnection, nonstandard, MediaStream } = wrtc as any;
const APP = 'app.tapbridge.help';
const OUT = 'e2e-output';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => unknown, ms: number, what: string) => {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) throw new Error('timed out: ' + what);
    await sleep(200);
  }
};
/** Runs a few steps on the simulator, by the words on the buttons. */
const maestro = (name: string, steps: string) => {
  const file = `${OUT}/${name}.yaml`;
  writeFileSync(file, `appId: ${APP}\n---\n${steps}`);
  try {
    execFileSync('maestro', ['test', file], { stdio: 'pipe', timeout: 1_000_000 });
  } catch (e: any) {
    let seen = '';
    try {
      seen = execFileSync('maestro', ['hierarchy'], { stdio: 'pipe', timeout: 300_000 }).toString();
    } catch {}
    const words = [...seen.matchAll(/"(?:accessibilityText|text)"\s*:\s*"([^"]+)"/g)].map((m) => m[1]);
    throw new Error(`${name}: ${e.stdout}\n${e.stderr}\nON SCREEN: ${words.join(' | ')}`);
  }
};
const shot = (name: string) => {
  execFileSync('xcrun', ['simctl', 'io', 'booted', 'screenshot', `${OUT}/${name}.png`], { stdio: 'pipe' });
  return PNG.sync.read(readFileSync(`${OUT}/${name}.png`));
};

let server: http.Server;
let relay: Relay;
const loops: any[] = [];
beforeAll(async () => {
  mkdirSync(OUT, { recursive: true });
  const broker = await Aedes.createBroker();
  server = http.createServer();
  new WebSocketServer({ server, handleProtocols: () => 'mqtt' }).on('connection', (ws) => broker.handle(createWebSocketStream(ws) as any, {} as any));
  await new Promise<void>((r) => server.listen(8899, '0.0.0.0', r));
  relay = new Relay((u) => new WebSocket(u, 'mqtt') as any, ['ws://127.0.0.1:8899']);
  loops.push(setInterval(() => relay.tick(), 500));
  relay.start();
});
afterAll(() => {
  loops.forEach(clearInterval);
  relay?.stop();
  server?.close();
});

it('an iPhone sees and controls an Android phone', async () => {
  // A phone whose screen is plain green, with a dark band across the top quarter.
  const src = new nonstandard.RTCVideoSource();
  const [w, h] = [540, 1200];
  const data = new Uint8ClampedArray(w * h * 1.5);
  for (let y = 0; y < h; y++) data.fill(y < h / 4 ? 40 : 145, y * w, (y + 1) * w);
  data.fill(54, w * h, w * h * 1.25);
  data.fill(34, w * h * 1.25);
  loops.push(setInterval(() => src.onFrame({ width: w, height: h, data }), 66));

  const ran: Command[] = [];
  const home = new Home(relay, {
    rtc: { createPeer: (iceServers) => new RTCPeerConnection({ iceServers }), openMic: async () => null },
    capture: async () => {
      const track = src.createTrack();
      return { track, stream: new MediaStream([track]), stop: () => track.stop(), onEnded: () => {} };
    },
    info: () => ({ kind: 'android', w: 1080, h: 2400, control: true }),
    run: (c) => ran.push(c),
    begin: () => {},
    finish: () => {},
    voice: () => {},
  });
  loops.push(setInterval(() => home.tick(), 500));

  // The simulator build carries a fixed code, so this side has to use the same one.
  const again = new PairAsHome(relay, { name: 'Amma', kind: 'android', lang: 'kn' }, readCode(process.env.EXPO_PUBLIC_TEST_CODE!)!.key);
  again.onPaired = (l) => home.setLinks([l]);

  maestro('1-start', `- launchApp
- extendedWaitUntil: { visible: "What is this phone for.*", timeout: 60000 }
- tapOn: "I help others.*"
- tapOn: { id: "name" }
- inputText: "Shreyas"
- assertVisible: { id: "name", text: "Shreyas" }
- tapOn: "Continue"
- extendedWaitUntil: { visible: "No one here yet", timeout: 20000 }
- tapOn: "Add"
- extendedWaitUntil: { visible: "Now press.*", timeout: 30000 }
`);
  await until(() => again.asking, 30_000, 'the question on the other phone');
  expect(again.asking).toBe('Shreyas');
  again.accept();
  maestro('2-connect', `- extendedWaitUntil: { visible: "Amma", timeout: 30000 }
- tapOn: "Done"
- tapOn: "Connect"
- extendedWaitUntil: { visible: "Waiting for Amma.*", timeout: 20000 }
`);
  shot('waiting');
  await until(() => home.state === 'asked', 30_000, 'asked');
  home.accept();
  await until(() => home.state === 'live', 60_000, 'live: ' + home.state);
  await sleep(4000);

  const p = shot('viewer');
  const at = (x: number, y: number) => {
    const i = (Math.round(y * p.height) * p.width + Math.round(x * p.width)) * 4;
    return [p.data[i], p.data[i + 1], p.data[i + 2]];
  };
  const [r, g, b] = at(0.5, 0.55);
  console.log('middle of the iPhone screen shows', r, g, b);
  expect(g).toBeGreaterThan(r + 60);
  expect(g).toBeGreaterThan(b + 60);

  maestro('3-control', `- tapOn: { point: "50%,50%" }
- swipe: { start: "50%,70%", end: "50%,35%", duration: 400 }
- tapOn: "Home"
- tapOn: "Type"
- tapOn: { id: "typing" }
- inputText: "namaste"
- tapOn: "Send"
`);
  await until(() => ran.some((c) => c.c === 'txt'), 20_000, 'typed text: ' + JSON.stringify(ran));
  console.log('arrived', JSON.stringify(ran).slice(0, 700));
  const [tap, swipe] = ran.filter((c) => c.c === 'g') as any[];
  expect(tap.s[0].p.length).toBe(2);
  expect(Math.abs(tap.s[0].p[0] - 0.5)).toBeLessThan(0.05);
  expect(Math.abs(tap.s[0].p[1] - 0.5)).toBeLessThan(0.12);
  expect(swipe.s[0].p[1]).toBeGreaterThan(swipe.s[0].p.at(-1) + 0.2);
  expect(ran).toContainEqual({ c: 'k', k: 'home' });
  expect(ran).toContainEqual({ c: 'txt', v: 'namaste' });
  shot('typing');

  maestro('4-end', `- tapOn: "End"
- extendedWaitUntil: { visible: "People I help", timeout: 20000 }
`);
  await until(() => home.state === 'idle', 20_000, 'ended');
  expect(home.lastEnd).toBe('helper');
});
