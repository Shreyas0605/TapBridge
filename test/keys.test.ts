import { describe, expect, it } from 'vitest';
import { KEY_CODES, parseCommand } from '../src/core/commands';
import { CODE_TO_WIN, isKeyCode, keyDisplayName, winToCode } from '../src/core/keys';

describe('physical key mappings', () => {
  it('defines a Windows VK and hardware scan code for every KEY_CODE', () => {
    for (const code of KEY_CODES) {
      const spec = CODE_TO_WIN[code];
      expect(spec, code).toBeDefined();
      expect(spec.vk).toBeGreaterThan(0);
      expect(spec.scan).toBeGreaterThan(0);
      expect(isKeyCode(code)).toBe(true);
      expect(parseCommand({ c: 'key', k: code, d: 1 })).toEqual({ c: 'key', k: code, d: 1 });
      expect(parseCommand({ c: 'key', k: code, d: 0 })).toEqual({ c: 'key', k: code, d: 0 });
    }
    expect(isKeyCode('NotAKey')).toBe(false);
    expect(parseCommand({ c: 'key', k: 'NotAKey', d: 1 })).toBeNull();
    expect(parseCommand({ c: 'key', k: 'KeyA', d: 2 })).toBeNull();
  });

  it('round-trips left/right and extended keys from WH_KEYBOARD_LL', () => {
    expect(winToCode(0x41, false)).toBe('KeyA');
    expect(winToCode(0xa0, false)).toBe('ShiftLeft');
    expect(winToCode(0xa1, false)).toBe('ShiftRight');
    expect(winToCode(0xa2, false)).toBe('ControlLeft');
    expect(winToCode(0xa3, true)).toBe('ControlRight');
    expect(winToCode(0xa4, false)).toBe('AltLeft');
    expect(winToCode(0xa5, true)).toBe('AltRight');
    expect(winToCode(0x5b, true)).toBe('MetaLeft');
    expect(winToCode(0x5c, true)).toBe('MetaRight');
    expect(winToCode(0x0d, false)).toBe('Enter');
    expect(winToCode(0x0d, true)).toBe('NumpadEnter');
    expect(winToCode(0x26, true)).toBe('ArrowUp');
    expect(winToCode(0x2e, true)).toBe('Delete');
    // Generic modifier fallback
    expect(winToCode(0x10, false)).toBe('ShiftLeft');
    expect(winToCode(0x11, false)).toBe('ControlLeft');
    expect(winToCode(0x12, false)).toBe('AltLeft');
    expect(winToCode(0xff, false)).toBeNull();
  });

  it('formats friendly key display names', () => {
    expect(keyDisplayName('ControlLeft')).toBe('Ctrl');
    expect(keyDisplayName('MetaLeft')).toBe('Win');
    expect(keyDisplayName('KeyA')).toBe('A');
    expect(keyDisplayName('Digit5')).toBe('5');
    expect(keyDisplayName('Numpad7')).toBe('N7');
  });
});
