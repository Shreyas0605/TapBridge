import { describe, expect, it } from 'vitest';
import { PC_KEYS, parseCommand } from '../src/core/commands';
import { toInputs } from '../desktop/src/input';
import { codeToKeyCommand, keyToAndroidCommand, keyToPcCommand, mouseButtonFromDom, toNorm, videoRect, wheelToPc, wheelToPhone } from '../desktop/src/remote-input';

const kb = (b: Buffer) => ({ type: b.readUInt32LE(0), vk: b.readUInt16LE(8), scan: b.readUInt16LE(10), flags: b.readUInt32LE(12) });
const k = (key: string, mods: Partial<{ ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean; isComposing: boolean }> = {}) => ({
  key,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe('videoRect and toNorm', () => {
  it('fits a portrait phone inside a landscape laptop window', () => {
    expect(videoRect(1000, 800, 1080, 2400)).toEqual({ x: 320, y: 0, w: 360, h: 800 });
  });
  it('fits a landscape PC inside a taller window', () => {
    expect(videoRect(800, 800, 1920, 1080)).toEqual({ x: 0, y: 175, w: 800, h: 450 });
  });
  it('normalizes and clamps pointer positions to the video rect', () => {
    const r = { x: 100, y: 50, w: 400, h: 200 };
    expect(toNorm(300, 150, r)).toEqual({ x: 0.5, y: 0.5 });
    expect(toNorm(0, 999, r)).toEqual({ x: 0, y: 1 });
    expect(toNorm(10, 10, { x: 0, y: 0, w: 0, h: 0 })).toBeNull();
  });
});

describe('wheel conversion', () => {
  it('maps browser wheel deltas to Windows WHEEL/HWHEEL signs', () => {
    expect(wheelToPc(0, 100)).toEqual({ c: 'w', dx: 0, dy: -120 });
    expect(wheelToPc(0, -100)).toEqual({ c: 'w', dx: 0, dy: 120 });
    expect(wheelToPc(100, 0)).toEqual({ c: 'w', dx: -120, dy: 0 });
    expect(wheelToPc(0, 3, 1)).toEqual({ c: 'w', dx: 0, dy: -144 });
    expect(wheelToPc(0, 0)).toBeNull();
  });
  it('maps browser wheel deltas to clamped Android swipe gestures', () => {
    const down = wheelToPhone(0.5, 0.5, 180) as any;
    expect(down.c).toBe('g');
    expect(down.s[0].p[1]).toBeGreaterThan(down.s[0].p[3]);
    expect(parseCommand(down)).not.toBeNull();

    const up = wheelToPhone(0.5, 0.5, -180) as any;
    expect(up.s[0].p[1]).toBeLessThan(up.s[0].p[3]);
    expect(parseCommand(up)).not.toBeNull();

    const edge = wheelToPhone(0.5, 0.1, 500) as any;
    expect(edge.s[0].p[1]).toBeGreaterThanOrEqual(0.08);
    expect(edge.s[0].p[3]).toBeGreaterThanOrEqual(0.08);
    expect(wheelToPhone(0.5, 0.5, 0)).toBeNull();
  });
});

describe('keyboard mapping', () => {
  it('maps PC shortcuts, navigation, and printable text', () => {
    expect(keyToPcCommand(k('Enter'))).toEqual({ c: 'enter' });
    expect(keyToPcCommand(k('Backspace'))).toEqual({ c: 'del' });
    expect(keyToPcCommand(k('Tab', { shiftKey: true }))).toEqual({ c: 'k', k: 'shifttab' });
    expect(keyToPcCommand(k('c', { ctrlKey: true }))).toEqual({ c: 'k', k: 'copy' });
    expect(keyToPcCommand(k('s', { ctrlKey: true }))).toEqual({ c: 'k', k: 'save' });
    expect(keyToPcCommand(k('z', { ctrlKey: true, shiftKey: true }))).toEqual({ c: 'k', k: 'redo' });
    expect(keyToPcCommand(k('Escape', { ctrlKey: true, shiftKey: true }))).toEqual({ c: 'k', k: 'taskmgr' });
    expect(keyToPcCommand(k('Tab', { altKey: true }))).toEqual({ c: 'k', k: 'alttab' });
    expect(keyToPcCommand(k('F4', { altKey: true }))).toEqual({ c: 'k', k: 'closewin' });
    expect(keyToPcCommand(k('d', { metaKey: true }))).toEqual({ c: 'k', k: 'desktop' });
    expect(keyToPcCommand(k('Home'))).toEqual({ c: 'k', k: 'home' });
    expect(keyToPcCommand(k('F5'))).toEqual({ c: 'k', k: 'f5' });
    expect(keyToPcCommand(k('a'))).toEqual({ c: 'txt', v: 'a' });
    expect(keyToPcCommand(k('ಅ'))).toEqual({ c: 'txt', v: 'ಅ' });
    expect(keyToPcCommand(k('👍'))).toEqual({ c: 'txt', v: '👍' });
    expect(keyToPcCommand(k('Shift'))).toBeNull();
    expect(keyToPcCommand(k('AudioVolumeUp'))).toBeNull();
    expect(keyToPcCommand(k('a', { isComposing: true }))).toBeNull();
  });

  it('maps Android keys cleanly and ignores PC-only combos', () => {
    expect(keyToAndroidCommand(k('Enter'))).toEqual({ c: 'enter' });
    expect(keyToAndroidCommand(k('Backspace'))).toEqual({ c: 'del' });
    expect(keyToAndroidCommand(k('Escape'))).toEqual({ c: 'k', k: 'back' });
    expect(keyToAndroidCommand(k('Tab'))).toEqual({ c: 'txt', v: '\t' });
    expect(keyToAndroidCommand(k('x'))).toEqual({ c: 'txt', v: 'x' });
    expect(keyToAndroidCommand(k('v', { ctrlKey: true }))).toBeNull();
    expect(keyToAndroidCommand(k('ArrowDown'))).toBeNull();
  });

  it('emits valid Windows INPUT buffers for every declared PC_KEY', () => {
    for (const key of PC_KEYS) {
      const cmd = parseCommand({ c: 'k', k: key });
      expect(cmd).toEqual({ c: 'k', k: key });
      const inputs = toInputs(cmd!);
      expect(inputs.length).toBeGreaterThanOrEqual(2);
      expect(inputs.length % 2).toBe(0);
    }
    expect(toInputs({ c: 'k', k: 'shifttab' }).map(kb).map((x) => [x.vk, x.flags & 2])).toEqual([
      [0x10, 0],
      [0x09, 0],
      [0x09, 2],
      [0x10, 2],
    ]);
  });

  it('maps physical key codes and all DOM mouse buttons', () => {
    expect(codeToKeyCommand('KeyW', true)).toEqual({ c: 'key', k: 'KeyW', d: 1 });
    expect(codeToKeyCommand('ShiftRight', false)).toEqual({ c: 'key', k: 'ShiftRight', d: 0 });
    expect(codeToKeyCommand('', true)).toBeNull();
    expect(codeToKeyCommand('UnknownKey', true)).toBeNull();
    expect(mouseButtonFromDom(0)).toBe('l');
    expect(mouseButtonFromDom(1)).toBe('m');
    expect(mouseButtonFromDom(2)).toBe('r');
    expect(mouseButtonFromDom(3)).toBe('x1');
    expect(mouseButtonFromDom(4)).toBe('x2');
    expect(mouseButtonFromDom(9)).toBeNull();
  });
});
