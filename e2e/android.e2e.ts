/**
 * Drives the real APK on an Android emulator: sets it up by hand like an owner
 * would, scans the QR code off its screen, then helps it over a real connection.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { Aedes } from 'aedes';
import wrtc from '@roamhq/wrtc';
import jsqrModule from 'jsqr';
import { PNG } from 'pngjs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import WebSocket, { createWebSocketStream, WebSocketServer } from 'ws';
import { HelperSession } from '../src/core/helper';
import { Link, PairAsHelper, readCode } from '../src/core/pairing';
import { Relay } from '../src/core/relay';

const jsqr = ((jsqrModule as any).default ?? jsqrModule) as (d: Uint8ClampedArray, w: number, h: number) => { data: string } | null;
const { RTCPeerConnection, nonstandard } = wrtc as any;
const APP = 'app.tapbridge.help';
const OUT = 'e2e-output';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const adb = (...a: string[]) => execFileSync('adb', a, { maxBuffer: 64e6 });
const sh = (cmd: string) => adb('shell', cmd).toString();
let shots = 0;
const shot = (name: string) => {
  const b = adb('exec-out', 'screencap', '-p');
  writeFileSync(`${OUT}/${String(++shots).padStart(2, '0')}-${name}.png`, b);
  return PNG.sync.read(b);
};
const until = async <T>(f: () => T | Promise<T>, ms: number, what: string): Promise<NonNullable<T>> => {
  const end = Date.now() + ms;
  for (;;) {
    let v: any;
    try {
      v = await f();
    } catch {}
    if (v) return v;
    if (Date.now() > end) {
      shot('stuck');
      describe();
      throw new Error('timed out: ' + what);
    }
    await sleep(400);
  }
};

/** Prints what is on the screen, for reading in the build log. */
const describe = () => {
  try {
    console.log('ON SCREEN\n' + nodes().filter((n) => n.text || n.desc).map((n) => `  ${n.text || n.desc}  @${n.x},${n.y}`).join('\n'));
    console.log('IN FRONT ' + sh('dumpsys window | grep -E "mCurrentFocus|imeInputTarget|mImeShowing"'));
    console.log('LOG\n' + sh('logcat -d -v brief *:E ReactNativeJS:V | tail -60'));
  } catch (e) {
    console.log(String(e));
  }
};
const nodes = () => {
  sh('uiautomator dump /sdcard/ui.xml >/dev/null 2>&1');
  const xml = sh('cat /sdcard/ui.xml');
  return [...xml.matchAll(/<node [^>]*>/g)].map(([n]) => {
    const g = (k: string) => new RegExp(` ${k}="([^"]*)"`).exec(n)?.[1] ?? '';
    const [l, t, r, b] = (g('bounds').match(/\d+/g) ?? []).map(Number);
    return { text: g('text'), desc: g('content-desc'), cls: g('class'), x: (l + r) / 2, y: (t + b) / 2 };
  });
};
const find = (words: RegExp, ms = 30_000) =>
  until(() => nodes().find((n) => words.test(n.text) || words.test(n.desc)), ms, String(words));
const press = async (words: RegExp, ms?: number) => {
  const n = await find(words, ms);
  sh(`input tap ${Math.round(n.x)} ${Math.round(n.y)}`);
  await sleep(700);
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
  try {
    writeFileSync(`${OUT}/logcat.txt`, adb('logcat', '-d', '-t', '6000'));
  } catch {}
});

it('sets up, pairs, shares the screen, obeys, and stops', async () => {
  sh('settings put global window_animation_scale 0; settings put global transition_animation_scale 0');
  sh(`pm grant ${APP} android.permission.RECORD_AUDIO`);
  sh(`pm grant ${APP} android.permission.POST_NOTIFICATIONS || true`);
  sh(`settings put secure enabled_accessibility_services ${APP}/app.tapbridge.control.ControlService`);
  sh('settings put secure accessibility_enabled 1');
  // The link that the WhatsApp page opens.
  sh(`am start -a android.intent.action.VIEW -d tapbridge://open ${APP}`);
  await find(/What is this phone for/, 90_000);
  shot('start');
  await press(/I need help/);
  await until(() => nodes().some((n) => /EditText/.test(n.cls)), 20_000, 'name box');
  sh('input text Amma');
  await press(/^Continue$/);
  await find(/Get this phone ready/);
  shot('setup');
  await press(/Show code/);

  const raw = await until(() => {
    const p = shot('code');
    return jsqr(new Uint8ClampedArray(p.data), p.width, p.height)?.data;
  }, 40_000, 'QR code on the screen');
  const code = readCode(raw)!;
  expect(code.name).toBe('Amma');

  let link: Link | null = null;
  const pair = new PairAsHelper(relay, code, 'Shreyas');
  pair.onPaired = (l) => (link = l);
  loops.push(setInterval(() => pair.tick(), 500));
  await press(/Yes, add/, 60_000);
  await until(() => link, 20_000, 'pairing');
  await press(/^Done$/);
  await press(/^Done$/);
  await find(/^Ready$/);
  shot('ready');

  const s = new HelperSession(
    relay,
    { createPeer: (iceServers) => new RTCPeerConnection({ iceServers }), openMic: async () => null },
    link!
  );
  loops.push(setInterval(() => s.tick(), 500));
  await find(/Shreyas wants to help you/, 40_000);
  shot('question');
  await press(/^Allow$/);
  await press(/^(Start|Start now|Share screen|Next)$/i, 40_000);
  await until(() => s.state === 'live' && s.stream, 90_000, 'live: ' + s.state + ' ' + s.why);
  expect(s.info?.kind).toBe('android');
  await until(() => s.info?.control, 20_000, 'control switched on');

  let frame: any = null;
  const sink = new nonstandard.RTCVideoSink(s.stream.getVideoTracks()[0]);
  sink.onframe = (e: any) => (frame = e.frame);
  await until(() => frame, 20_000, 'a picture of the screen');
  expect(frame.height).toBeGreaterThan(frame.width);
  console.log('receiving', frame.width, 'x', frame.height);
  await sleep(1500);
  shot('live');

  // Home button, from far away. The app is now in the background and must keep working.
  const front = () => sh('dumpsys activity activities | grep -E "ResumedActivity|topResumedActivity" | head -2');
  s.send({ c: 'k', k: 'home' });
  await until(() => !front().includes(APP), 15_000, 'Home');
  await sleep(1500);
  shot('home');

  // Open Settings' search with a remote tap and type into it with the remote keyboard.
  sh('am start -a android.settings.SETTINGS');
  await sleep(4000);
  const { w, h } = s.info!;
  const box = nodes().find((n) => /Search/i.test(n.text));
  expect(box, 'search box in Settings').toBeTruthy();
  await until(() => sh('dumpsys accessibility').includes('ControlService'), 20_000, 'service back');
  await sleep(3000);
  s.send({ c: 'g', s: [{ p: [box!.x / w, box!.y / h], o: 0, d: 60 }] });
  await sleep(4000);
  shot('tapped');
  s.send({ c: 'txt', v: 'batteryy' });
  await sleep(1200);
  s.send({ c: 'del' });
  await sleep(2500);
  shot('typed');
  const typed = nodes().find((n) => /EditText/.test(n.cls))?.text;
  expect(typed).toBe('battery');

  // A remote swipe has to move something: pull down the notification shade.
  await sleep(3000);
  s.send({ c: 'k', k: 'home' });
  await sleep(1500);
  s.send({ c: 'g', s: [{ p: [0.5, 0.002, 0.5, 0.2, 0.5, 0.6], o: 0, d: 250 }] });
  await sleep(1500);
  const shade = shot('swiped');
  expect(sh('dumpsys statusbar | grep -iE "expanded|mExpanded" || true') + sh('dumpsys window | grep -i mCurrentFocus')).toMatch(/NotificationShade|xpanded.*true/);
  void shade;
  s.send({ c: 'k', k: 'back' });
  await sleep(1500);

  // The red Stop button on the banner has to end everything.
  const p = shot('banner');
  let sx = 0, sy = 0, n = 0;
  for (let y = 0; y < p.height / 3; y += 2) {
    for (let x = 0; x < p.width; x += 2) {
      const i = (y * p.width + x) * 4;
      if (Math.abs(p.data[i] - 0xd9) < 12 && Math.abs(p.data[i + 1] - 0x2d) < 12 && Math.abs(p.data[i + 2] - 0x3a) < 12) {
        sx += x; sy += y; n++;
      }
    }
  }
  expect(n, 'red Stop button on the screen').toBeGreaterThan(200);
  sh(`input tap ${Math.round(sx / n)} ${Math.round(sy / n)}`);
  await until(() => s.state === 'ended', 15_000, 'stopped');
  expect(s.why).toBe('home');
  await sleep(2000);
  shot('stopped');
  expect(sh('dumpsys media_projection')).not.toContain(APP);
  expect(sh(`dumpsys activity services ${APP}`)).not.toContain('SessionService');
  sink.stop();
});
