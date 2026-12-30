import type { Command, MouseButton, PcKey } from '../../src/core/commands';
import { CODE_TO_WIN, WinKeySpec } from '../../src/core/keys';

/** Builds the exact bytes of Windows INPUT structures (64-bit layout, 40 bytes each). */
const SIZE = 40;
const MOVE = 0x0001, ABSOLUTE = 0x8000, WHEEL = 0x0800, HWHEEL = 0x1000;
const MOUSEEVENTF_XDOWN = 0x0080, MOUSEEVENTF_XUP = 0x0100;
const XBUTTON1 = 0x0001, XBUTTON2 = 0x0002;
const BUTTON_FLAGS: Record<'l' | 'r' | 'm', readonly [number, number]> = {
  l: [0x0004, 0x0002], // [up, down]
  r: [0x0010, 0x0008],
  m: [0x0040, 0x0020],
};
const KEYUP = 0x0002, UNICODE = 0x0004, EXTENDED = 0x0001;

const VK = {
  back: 0x08, tab: 0x09, enter: 0x0d, shift: 0x10, ctrl: 0x11, alt: 0x12, esc: 0x1b,
  pgup: 0x21, pgdn: 0x22, end: 0x23, home: 0x24,
  left: 0x25, up: 0x26, right: 0x27, down: 0x28, del: 0x2e,
  a: 0x41, c: 0x43, d: 0x44, f: 0x46, s: 0x53, t: 0x54, v: 0x56, w: 0x57, x: 0x58, y: 0x59, z: 0x5a,
  win: 0x5b, f2: 0x71, f4: 0x73, f5: 0x74, f11: 0x7a,
};
const EXT = new Set([VK.pgup, VK.pgdn, VK.end, VK.home, VK.left, VK.up, VK.right, VK.down, VK.del, VK.win]);

const CHORDS: Record<PcKey, number[]> = {
  win: [VK.win], esc: [VK.esc], tab: [VK.tab], shifttab: [VK.shift, VK.tab], alttab: [VK.alt, VK.tab],
  copy: [VK.ctrl, VK.c], paste: [VK.ctrl, VK.v], cut: [VK.ctrl, VK.x], undo: [VK.ctrl, VK.z], redo: [VK.ctrl, VK.y],
  selectall: [VK.ctrl, VK.a], save: [VK.ctrl, VK.s], find: [VK.ctrl, VK.f], newtab: [VK.ctrl, VK.t], closetab: [VK.ctrl, VK.w],
  desktop: [VK.win, VK.d], taskmgr: [VK.ctrl, VK.shift, VK.esc],
  up: [VK.up], down: [VK.down], left: [VK.left], right: [VK.right],
  home: [VK.home], end: [VK.end], pgup: [VK.pgup], pgdn: [VK.pgdn],
  delete: [VK.del], closewin: [VK.alt, VK.f4],
  f2: [VK.f2], f5: [VK.f5], f11: [VK.f11],
};

const mouse = (dx: number, dy: number, data: number, flags: number) => {
  const b = Buffer.alloc(SIZE);
  b.writeUInt32LE(0, 0);
  b.writeInt32LE(dx, 8);
  b.writeInt32LE(dy, 12);
  b.writeInt32LE(data, 16);
  b.writeUInt32LE(flags, 20);
  return b;
};
const keyboard = (vk: number, scan: number, flags: number) => {
  const b = Buffer.alloc(SIZE);
  b.writeUInt32LE(1, 0);
  b.writeUInt16LE(vk, 8);
  b.writeUInt16LE(scan, 10);
  b.writeUInt32LE(flags, 12);
  return b;
};
const ext = (vk: number) => (EXT.has(vk) ? EXTENDED : 0);
const chord = (keys: number[]) => [
  ...keys.map((k) => keyboard(k, 0, ext(k))),
  ...[...keys].reverse().map((k) => keyboard(k, 0, ext(k) | KEYUP)),
];

function mouseButtonInput(b: MouseButton, d: 0 | 1): Buffer {
  if (b === 'x1') return mouse(0, 0, XBUTTON1, d ? MOUSEEVENTF_XDOWN : MOUSEEVENTF_XUP);
  if (b === 'x2') return mouse(0, 0, XBUTTON2, d ? MOUSEEVENTF_XDOWN : MOUSEEVENTF_XUP);
  return mouse(0, 0, 0, BUTTON_FLAGS[b][d]);
}

function keySpecInput(spec: WinKeySpec, d: 0 | 1): Buffer {
  const flags = (spec.ext ? EXTENDED : 0) | (d ? 0 : KEYUP);
  return keyboard(spec.vk, spec.scan, flags);
}

export function toInputs(c: Command): Buffer[] {
  switch (c.c) {
    case 'm':
      return [mouse(Math.round(c.x * 65535), Math.round(c.y * 65535), 0, MOVE | ABSOLUTE)];
    case 'mr':
      return c.dx || c.dy ? [mouse(Math.round(c.dx), Math.round(c.dy), 0, MOVE)] : [];
    case 'b':
      return [mouseButtonInput(c.b, c.d)];
    case 'w':
      return [
        ...(c.dy ? [mouse(0, 0, Math.round(c.dy), WHEEL)] : []),
        ...(c.dx ? [mouse(0, 0, Math.round(-c.dx), HWHEEL)] : []),
      ];
    case 'key': {
      const spec = CODE_TO_WIN[c.k];
      return spec ? [keySpecInput(spec, c.d)] : [];
    }
    case 'k':
      return c.k in CHORDS ? chord(CHORDS[c.k as PcKey]) : [];
    case 'enter':
      return chord([VK.enter]);
    case 'del':
      return chord([VK.back]);
    case 'txt':
      return [...c.v.replace(/\r\n?/g, '\n')].flatMap((ch) => {
        if (ch === '\n') return chord([VK.enter]);
        if (ch === '\t') return chord([VK.tab]);
        // Characters outside the basic plane, such as emoji, go as two halves.
        const units = ch.split('').map((u) => u.charCodeAt(0));
        return [...units.map((u) => keyboard(0, u, UNICODE)), ...units.map((u) => keyboard(0, u, UNICODE | KEYUP))];
      });
    default:
      return [];
  }
}

let sendInput: ((n: number, p: Buffer, size: number) => number) | null = null;
const heldKeys = new Map<string, WinKeySpec>();
const heldButtons = new Set<MouseButton>();

function sendRaw(list: Buffer[]): number {
  if (process.platform !== 'win32' || !list.length) return 0;
  if (!sendInput) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi');
    sendInput = koffi.load('user32.dll').func('unsigned int __stdcall SendInput(unsigned int n, void *inputs, int size)');
  }
  return sendInput!(list.length, Buffer.concat(list), SIZE);
}

/** Returns how many events Windows accepted. */
export function perform(c: Command): number {
  if (c.c === 'release') return releaseAll();
  if (c.c === 'key') {
    const spec = CODE_TO_WIN[c.k];
    if (spec) {
      if (c.d) heldKeys.set(c.k, spec);
      else heldKeys.delete(c.k);
    }
  } else if (c.c === 'b') {
    if (c.d) heldButtons.add(c.b);
    else heldButtons.delete(c.b);
  }
  return sendRaw(toInputs(c));
}

/** Releases all held mouse buttons and keyboard keys so nothing ever gets stuck down. */
export function releaseAll(): number {
  const list: Buffer[] = [];
  for (const spec of [...heldKeys.values()].reverse()) {
    list.push(keySpecInput(spec, 0));
  }
  heldKeys.clear();

  // Always guarantee primary mouse buttons release even if state wasn't tracked locally.
  const buttons = new Set<MouseButton>(['l', 'r', ...heldButtons]);
  for (const b of buttons) {
    list.push(mouseButtonInput(b, 0));
  }
  heldButtons.clear();

  return sendRaw(list);
}
