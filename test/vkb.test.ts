import { describe, expect, it } from 'vitest';
import type { Command, KeyCode } from '../src/core/commands';
import { hitTestVkb, layoutVkb, VirtualKeyboard, VKB_ROWS } from '../src/core/vkb';

function makeVkb() {
  const out: Command[] = [];
  const vkb = new VirtualKeyboard((c) => out.push(c));
  const rects = layoutVkb(VKB_ROWS.main, 400, 240, 3);
  const centerOf = (code: KeyCode) => {
    const r = rects.find((x) => x.key.code === code);
    if (!r) throw new Error('missing key ' + code);
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  };
  const hit = (x: number, y: number) => hitTestVkb(rects, x, y);
  return { out, vkb, rects, centerOf, hit };
}

const fmt = (cmds: Command[]) =>
  cmds.map((c) => (c.c === 'key' ? `${c.d ? '+' : '-'}${c.k}` : c.c)).join(' ');

describe('VirtualKeyboard multi-touch engine', () => {
  it('supports simultaneous N-key rollover (e.g. Ctrl+Shift+Escape and W+D+Space)', () => {
    const { out, vkb, centerOf, hit } = makeVkb();
    const ctrl = centerOf('ControlLeft');
    const shift = centerOf('ShiftLeft');
    const esc = centerOf('Escape');

    vkb.updateTouches([{ id: 1, ...ctrl }], hit, 100);
    vkb.updateTouches([{ id: 1, ...ctrl }, { id: 2, ...shift }], hit, 120);
    vkb.updateTouches([{ id: 1, ...ctrl }, { id: 2, ...shift }, { id: 3, ...esc }], hit, 140);
    expect(vkb.chordLabel).toBe('Ctrl + Shift + Esc');

    vkb.updateTouches([{ id: 1, ...ctrl }, { id: 2, ...shift }], hit, 200);
    vkb.updateTouches([], hit, 240);
    expect(fmt(out)).toBe('+ControlLeft +ShiftLeft +Escape -Escape -ShiftLeft -ControlLeft');
    expect(vkb.activeKeys).toEqual([]);
  });

  it('supports holding multiple non-modifier keys simultaneously (gaming WASD + Space)', () => {
    const { out, vkb, centerOf, hit } = makeVkb();
    const w = centerOf('KeyW');
    const d = centerOf('KeyD');
    const space = centerOf('Space');

    vkb.updateTouches([
      { id: 1, ...w },
      { id: 2, ...d },
      { id: 3, ...space },
    ], hit, 100);
    expect(vkb.activeKeys).toEqual(['KeyW', 'KeyD', 'Space']);

    // Lift D while W and Space remain held
    vkb.updateTouches([{ id: 1, ...w }, { id: 3, ...space }], hit, 300);
    expect(vkb.activeKeys).toEqual(['KeyW', 'Space']);

    vkb.updateTouches([], hit, 500);
    expect(fmt(out)).toBe('+KeyW +KeyD +Space -KeyD -Space -KeyW');
  });

  it('slides cleanly from one key to another releasing old and pressing new', () => {
    const { out, vkb, centerOf, hit } = makeVkb();
    const a = centerOf('KeyA');
    const s = centerOf('KeyS');

    vkb.updateTouches([{ id: 1, ...a }], hit, 100);
    vkb.updateTouches([{ id: 1, ...s }], hit, 150);
    vkb.updateTouches([], hit, 200);
    expect(fmt(out)).toBe('+KeyA -KeyA +KeyS -KeyS');
  });

  it('latches modifier on solo tap and auto-releases after next key', () => {
    const { out, vkb, centerOf, hit } = makeVkb();
    const ctrl = centerOf('ControlLeft');
    const c = centerOf('KeyC');

    // Solo tap Ctrl -> latched
    vkb.updateTouches([{ id: 1, ...ctrl }], hit, 100);
    vkb.updateTouches([], hit, 160);
    expect(vkb.modMode('ControlLeft')).toBe('latched');
    expect(vkb.isActive('ControlLeft')).toBe(true);

    // Tap C -> Ctrl+C then Ctrl auto-releases
    vkb.updateTouches([{ id: 2, ...c }], hit, 300);
    vkb.updateTouches([], hit, 360);
    expect(vkb.modMode('ControlLeft')).toBeNull();
    expect(vkb.isActive('ControlLeft')).toBe(false);
    expect(fmt(out)).toBe('+ControlLeft +KeyC -KeyC -ControlLeft');
  });

  it('locks modifier on double tap until tapped again', () => {
    const { out, vkb, centerOf, hit } = makeVkb();
    const shift = centerOf('ShiftLeft');
    const a = centerOf('KeyA');
    const b = centerOf('KeyB');

    // Double tap Shift -> locked
    vkb.updateTouches([{ id: 1, ...shift }], hit, 100);
    vkb.updateTouches([], hit, 140);
    vkb.updateTouches([{ id: 1, ...shift }], hit, 220);
    vkb.updateTouches([], hit, 260);
    expect(vkb.modMode('ShiftLeft')).toBe('locked');
    expect(vkb.shifted).toBe(true);

    // Press A and B -> Shift stays locked
    vkb.updateTouches([{ id: 2, ...a }], hit, 400);
    vkb.updateTouches([], hit, 450);
    vkb.updateTouches([{ id: 3, ...b }], hit, 500);
    vkb.updateTouches([], hit, 550);
    expect(vkb.isActive('ShiftLeft')).toBe(true);

    // Tap Shift again -> unlocks and releases
    vkb.updateTouches([{ id: 4, ...shift }], hit, 700);
    vkb.updateTouches([], hit, 750);
    expect(vkb.isActive('ShiftLeft')).toBe(false);
    expect(fmt(out)).toBe('+ShiftLeft +KeyA -KeyA +KeyB -KeyB -ShiftLeft');
  });

  it('releases all held/locked keys on releaseAll()', () => {
    const { out, vkb, centerOf, hit } = makeVkb();
    vkb.updateTouches([{ id: 1, ...centerOf('ControlLeft') }, { id: 2, ...centerOf('KeyA') }], hit, 100);
    vkb.releaseAll();
    expect(vkb.activeKeys).toEqual([]);
    expect(fmt(out)).toBe('+ControlLeft +KeyA -KeyA -ControlLeft');
  });

  it('computes non-overlapping rects for both main and fn layers', () => {
    for (const layer of ['main', 'fn'] as const) {
      const rects = layoutVkb(VKB_ROWS[layer], 380, 220, 3);
      expect(rects.length).toBeGreaterThan(40);
      for (const r of rects) {
        expect(r.w).toBeGreaterThan(0);
        expect(r.h).toBeGreaterThan(0);
        expect(hitTestVkb(rects, r.x + r.w / 2, r.y + r.h / 2)).toBe(r.key.code);
      }
    }
  });
});
