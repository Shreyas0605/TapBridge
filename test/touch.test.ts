import { describe, expect, it } from 'vitest';
import type { Command } from '../src/core/commands';
import { parseCommand } from '../src/core/commands';
import { fit, follow, PhoneTouch, Trackpad } from '../src/core/touch';

const size = () => ({ w: 400, h: 800 });
const f = (x: number, y: number, id = 0) => ({ id, x, y });

describe('touching a phone', () => {
  const make = () => {
    const out: Command[] = [];
    return { out, t: new PhoneTouch(size, (c) => out.push(c)) };
  };
  it('tap, even with a shaky finger, lands where it began', () => {
    const { out, t } = make();
    t.start([f(200, 400)], 0);
    t.move([f(204, 403)], 40);
    t.end(90);
    expect(out).toEqual([{ c: 'g', s: [{ p: [0.5, 0.5], o: 0, d: 60 }] }]);
  });
  it('swipe keeps its path and speed', () => {
    const { out, t } = make();
    t.start([f(200, 600)], 0);
    for (let i = 1; i <= 10; i++) t.move([f(200, 600 - i * 40)], i * 20);
    t.end(205);
    const s = (out[0] as any).s[0];
    expect(s.d).toBe(205);
    expect(s.p.slice(0, 2)).toEqual([0.5, 0.75]);
    expect(s.p.slice(-2)).toEqual([0.5, 0.25]);
  });
  it('long press goes out while the finger is still down, once', () => {
    const { out, t } = make();
    t.start([f(100, 100)], 0);
    t.tick(400);
    expect(out.length).toBe(0);
    t.tick(520);
    t.tick(600);
    t.end(900);
    expect(out).toEqual([{ c: 'g', s: [{ p: [0.25, 0.125], o: 0, d: 700 }] }]);
  });
  it('pinch sends two fingers and a very long drawing stays within limits', () => {
    const { out, t } = make();
    t.start([f(180, 400, 1)], 0);
    t.move([f(180, 400, 1), f(220, 400, 2)], 20);
    for (let i = 1; i < 2000; i++) t.move([f(180 - (i % 150), 400, 1), f(220 + (i % 150), 400, 2)], 20 + i * 5);
    t.end(12_000);
    expect((out[0] as any).s.length).toBe(2);
    expect(parseCommand(JSON.parse(JSON.stringify(out[0])))).not.toBeNull();
  });
});

describe('controlling a PC', () => {
  const make = () => {
    const out: Command[] = [];
    return { out, t: new Trackpad(size, (c) => out.push(c), () => {}) };
  };
  const names = (o: Command[]) => o.map((c) => (c.c === 'b' ? c.b + c.d : c.c)).join(' ');
  it('tap clicks at the pointer, not at the finger', () => {
    const { out, t } = make();
    t.start([f(10, 10)], 1000);
    t.end(1080);
    expect(out).toEqual([{ c: 'm', x: 0.5, y: 0.5 }, { c: 'b', b: 'l', d: 1 }, { c: 'b', b: 'l', d: 0 }]);
  });
  it('double tap is a double click', () => {
    const { out, t } = make();
    t.start([f(10, 10)], 1000);
    t.end(1080);
    t.start([f(10, 10)], 1200);
    t.end(1280);
    expect(names(out)).toBe('m l1 l0 m l1 l0');
  });
  it('tap then drag holds the button and lets go', () => {
    const { out, t } = make();
    t.start([f(10, 10)], 1000);
    t.end(1080);
    t.start([f(10, 10)], 1200);
    t.move([f(60, 10)], 1240);
    t.end(1800);
    expect(names(out)).toBe('m l1 l0 l1 m l0');
  });
  it('long press and two-finger tap right-click, two fingers scroll, pinch zooms', () => {
    let { out, t } = make();
    t.start([f(10, 10)], 0);
    t.tick(520);
    t.end(700);
    expect(names(out)).toBe('m r1 r0');
    ({ out, t } = make());
    t.start([f(10, 10, 1), f(80, 10, 2)], 0);
    t.end(100);
    expect(names(out)).toBe('m r1 r0');
    ({ out, t } = make());
    t.start([f(10, 10, 1), f(80, 10, 2)], 0);
    t.move([f(10, 40, 1), f(80, 40, 2)], 20);
    t.move([f(10, 60, 1), f(80, 60, 2)], 40);
    t.end(400);
    expect(names(out)).toBe('w w');
    ({ out, t } = make());
    t.start([f(100, 10, 1), f(200, 10, 2)], 0);
    t.move([f(50, 10, 1), f(250, 10, 2)], 20);
    t.move([f(0, 10, 1), f(300, 10, 2)], 40);
    t.end(400);
    expect(names(out)).toBe('');
    expect(t.zoom).toBeGreaterThan(2);
  });
  it('keeps the pointer on screen when zoomed', () => {
    expect(follow({ w: 400, h: 800 }, { w: 1600, h: 900 }, 0, 0)).toEqual({ left: 0, top: 0 });
    expect(follow({ w: 400, h: 800 }, { w: 1600, h: 900 }, 1, 1)).toEqual({ left: -1200, top: -100 });
    expect(follow({ w: 400, h: 800 }, { w: 400, h: 225 }, 1, 1)).toEqual({ left: 0, top: 287.5 });
    expect(fit({ w: 400, h: 800 }, 1920, 1080)).toEqual({ w: 400, h: 225 });
  });
});
