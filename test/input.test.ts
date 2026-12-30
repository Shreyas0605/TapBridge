import { describe, expect, it } from 'vitest';
import { toInputs } from '../desktop/src/input';

const kb = (b: Buffer) => ({ type: b.readUInt32LE(0), vk: b.readUInt16LE(8), scan: b.readUInt16LE(10), flags: b.readUInt32LE(12) });
const ms = (b: Buffer) => ({ type: b.readUInt32LE(0), dx: b.readInt32LE(8), dy: b.readInt32LE(12), data: b.readInt32LE(16), flags: b.readUInt32LE(20) });

describe('Windows input', () => {
  it('moves to an absolute place and clicks', () => {
    expect(ms(toInputs({ c: 'm', x: 1, y: 0.5 })[0])).toEqual({ type: 0, dx: 65535, dy: 32768, data: 0, flags: 0x8001 });
    expect(ms(toInputs({ c: 'b', b: 'l', d: 1 })[0]).flags).toBe(2);
    expect(ms(toInputs({ c: 'b', b: 'l', d: 0 })[0]).flags).toBe(4);
    expect(ms(toInputs({ c: 'b', b: 'r', d: 1 })[0]).flags).toBe(8);
    expect(ms(toInputs({ c: 'w', dx: 0, dy: -120 })[0])).toMatchObject({ data: -120, flags: 0x800 });
  });
  it('types any language, with emoji as two halves and Enter for new lines', () => {
    const t = toInputs({ c: 'txt', v: 'ಅ\n👍' }).map(kb);
    expect(t.slice(0, 2)).toEqual([{ type: 1, vk: 0, scan: 0x0c85, flags: 4 }, { type: 1, vk: 0, scan: 0x0c85, flags: 6 }]);
    expect(t.slice(2, 4).map((x) => x.vk)).toEqual([0x0d, 0x0d]);
    expect(t.slice(4).map((x) => [x.scan, x.flags])).toEqual([[0xd83d, 4], [0xdc4d, 4], [0xd83d, 6], [0xdc4d, 6]]);
  });
  it('presses chords in order and lets go in reverse', () => {
    expect(toInputs({ c: 'k', k: 'copy' }).map(kb).map((x) => [x.vk, x.flags])).toEqual([[0x11, 0], [0x43, 0], [0x43, 2], [0x11, 2]]);
    expect(toInputs({ c: 'k', k: 'recents' })).toEqual([]);
  });
  it('supports raw key down/up with scan codes and extended flags', () => {
    expect(toInputs({ c: 'key', k: 'KeyA', d: 1 }).map(kb)).toEqual([{ type: 1, vk: 0x41, scan: 0x1e, flags: 0 }]);
    expect(toInputs({ c: 'key', k: 'KeyA', d: 0 }).map(kb)).toEqual([{ type: 1, vk: 0x41, scan: 0x1e, flags: 2 }]);
    expect(toInputs({ c: 'key', k: 'ArrowUp', d: 1 }).map(kb)).toEqual([{ type: 1, vk: 0x26, scan: 0x48, flags: 1 }]);
    expect(toInputs({ c: 'key', k: 'MetaLeft', d: 0 }).map(kb)).toEqual([{ type: 1, vk: 0x5b, scan: 0x5b, flags: 3 }]);
  });
  it('supports relative mouse move and middle/side mouse buttons', () => {
    expect(ms(toInputs({ c: 'mr', dx: 12, dy: -7 })[0])).toEqual({ type: 0, dx: 12, dy: -7, data: 0, flags: 1 });
    expect(toInputs({ c: 'mr', dx: 0, dy: 0 })).toEqual([]);
    expect(ms(toInputs({ c: 'b', b: 'm', d: 1 })[0]).flags).toBe(0x0020);
    expect(ms(toInputs({ c: 'b', b: 'm', d: 0 })[0]).flags).toBe(0x0040);
    expect(ms(toInputs({ c: 'b', b: 'x1', d: 1 })[0])).toMatchObject({ data: 1, flags: 0x0080 });
    expect(ms(toInputs({ c: 'b', b: 'x2', d: 0 })[0])).toMatchObject({ data: 2, flags: 0x0100 });
  });
});
