import type { KeyCode } from './commands';

export interface WinKeySpec {
  vk: number;
  scan: number;
  ext?: boolean;
}

/**
 * Bidirectional mapping between W3C KeyboardEvent.code (physical key position)
 * and Windows virtual-key + PS/2 Set 1 hardware scan code + extended flag.
 *
 * Pure data module with zero native dependencies so it runs in React Native,
 * Electron, and Vitest identically.
 */
export const CODE_TO_WIN: Record<KeyCode, WinKeySpec> = {
  // Letters
  KeyA: { vk: 0x41, scan: 0x1e },
  KeyB: { vk: 0x42, scan: 0x30 },
  KeyC: { vk: 0x43, scan: 0x2e },
  KeyD: { vk: 0x44, scan: 0x20 },
  KeyE: { vk: 0x45, scan: 0x12 },
  KeyF: { vk: 0x46, scan: 0x21 },
  KeyG: { vk: 0x47, scan: 0x22 },
  KeyH: { vk: 0x48, scan: 0x23 },
  KeyI: { vk: 0x49, scan: 0x17 },
  KeyJ: { vk: 0x4a, scan: 0x24 },
  KeyK: { vk: 0x4b, scan: 0x25 },
  KeyL: { vk: 0x4c, scan: 0x26 },
  KeyM: { vk: 0x4d, scan: 0x32 },
  KeyN: { vk: 0x4e, scan: 0x31 },
  KeyO: { vk: 0x4f, scan: 0x18 },
  KeyP: { vk: 0x50, scan: 0x19 },
  KeyQ: { vk: 0x51, scan: 0x10 },
  KeyR: { vk: 0x52, scan: 0x13 },
  KeyS: { vk: 0x53, scan: 0x1f },
  KeyT: { vk: 0x54, scan: 0x14 },
  KeyU: { vk: 0x55, scan: 0x16 },
  KeyV: { vk: 0x56, scan: 0x2f },
  KeyW: { vk: 0x57, scan: 0x11 },
  KeyX: { vk: 0x58, scan: 0x2d },
  KeyY: { vk: 0x59, scan: 0x15 },
  KeyZ: { vk: 0x5a, scan: 0x2c },

  // Digits
  Digit1: { vk: 0x31, scan: 0x02 },
  Digit2: { vk: 0x32, scan: 0x03 },
  Digit3: { vk: 0x33, scan: 0x04 },
  Digit4: { vk: 0x34, scan: 0x05 },
  Digit5: { vk: 0x35, scan: 0x06 },
  Digit6: { vk: 0x36, scan: 0x07 },
  Digit7: { vk: 0x37, scan: 0x08 },
  Digit8: { vk: 0x38, scan: 0x09 },
  Digit9: { vk: 0x39, scan: 0x0a },
  Digit0: { vk: 0x30, scan: 0x0b },

  // Punctuation / symbols
  Backquote: { vk: 0xc0, scan: 0x29 },
  Minus: { vk: 0xbd, scan: 0x0c },
  Equal: { vk: 0xbb, scan: 0x0d },
  BracketLeft: { vk: 0xdb, scan: 0x1a },
  BracketRight: { vk: 0xdd, scan: 0x1b },
  Backslash: { vk: 0xdc, scan: 0x2b },
  Semicolon: { vk: 0xba, scan: 0x27 },
  Quote: { vk: 0xde, scan: 0x28 },
  Comma: { vk: 0xbc, scan: 0x33 },
  Period: { vk: 0xbe, scan: 0x34 },
  Slash: { vk: 0xbf, scan: 0x35 },
  IntlBackslash: { vk: 0xe2, scan: 0x56 },

  // Editing / whitespace
  Escape: { vk: 0x1b, scan: 0x01 },
  Tab: { vk: 0x09, scan: 0x0f },
  CapsLock: { vk: 0x14, scan: 0x3a },
  Space: { vk: 0x20, scan: 0x39 },
  Enter: { vk: 0x0d, scan: 0x1c },
  Backspace: { vk: 0x08, scan: 0x0e },
  Insert: { vk: 0x2d, scan: 0x52, ext: true },
  Delete: { vk: 0x2e, scan: 0x53, ext: true },
  Home: { vk: 0x24, scan: 0x47, ext: true },
  End: { vk: 0x23, scan: 0x4f, ext: true },
  PageUp: { vk: 0x21, scan: 0x49, ext: true },
  PageDown: { vk: 0x22, scan: 0x51, ext: true },

  // Arrows
  ArrowUp: { vk: 0x26, scan: 0x48, ext: true },
  ArrowDown: { vk: 0x28, scan: 0x50, ext: true },
  ArrowLeft: { vk: 0x25, scan: 0x4b, ext: true },
  ArrowRight: { vk: 0x27, scan: 0x4d, ext: true },

  // Modifiers
  ShiftLeft: { vk: 0xa0, scan: 0x2a },
  ShiftRight: { vk: 0xa1, scan: 0x36 },
  ControlLeft: { vk: 0xa2, scan: 0x1d },
  ControlRight: { vk: 0xa3, scan: 0x1d, ext: true },
  AltLeft: { vk: 0xa4, scan: 0x38 },
  AltRight: { vk: 0xa5, scan: 0x38, ext: true },
  MetaLeft: { vk: 0x5b, scan: 0x5b, ext: true },
  MetaRight: { vk: 0x5c, scan: 0x5c, ext: true },
  ContextMenu: { vk: 0x5d, scan: 0x5d, ext: true },

  // Function keys
  F1: { vk: 0x70, scan: 0x3b },
  F2: { vk: 0x71, scan: 0x3c },
  F3: { vk: 0x72, scan: 0x3d },
  F4: { vk: 0x73, scan: 0x3e },
  F5: { vk: 0x74, scan: 0x3f },
  F6: { vk: 0x75, scan: 0x40 },
  F7: { vk: 0x76, scan: 0x41 },
  F8: { vk: 0x77, scan: 0x42 },
  F9: { vk: 0x78, scan: 0x43 },
  F10: { vk: 0x79, scan: 0x44 },
  F11: { vk: 0x7a, scan: 0x57 },
  F12: { vk: 0x7b, scan: 0x58 },

  // Locks / system
  PrintScreen: { vk: 0x2c, scan: 0x37, ext: true },
  ScrollLock: { vk: 0x91, scan: 0x46 },
  Pause: { vk: 0x13, scan: 0x45 },
  NumLock: { vk: 0x90, scan: 0x45, ext: true },

  // Numpad
  Numpad0: { vk: 0x60, scan: 0x52 },
  Numpad1: { vk: 0x61, scan: 0x4f },
  Numpad2: { vk: 0x62, scan: 0x50 },
  Numpad3: { vk: 0x63, scan: 0x51 },
  Numpad4: { vk: 0x64, scan: 0x4b },
  Numpad5: { vk: 0x65, scan: 0x4c },
  Numpad6: { vk: 0x66, scan: 0x4d },
  Numpad7: { vk: 0x67, scan: 0x47 },
  Numpad8: { vk: 0x68, scan: 0x48 },
  Numpad9: { vk: 0x69, scan: 0x49 },
  NumpadAdd: { vk: 0x6b, scan: 0x4e },
  NumpadSubtract: { vk: 0x6d, scan: 0x4a },
  NumpadMultiply: { vk: 0x6a, scan: 0x37 },
  NumpadDivide: { vk: 0x6f, scan: 0x35, ext: true },
  NumpadDecimal: { vk: 0x6e, scan: 0x53 },
  NumpadEnter: { vk: 0x0d, scan: 0x1c, ext: true },
};

const WIN_TO_CODE = new Map<string, KeyCode>();
const VK_ONLY_TO_CODE = new Map<number, KeyCode>();
for (const [code, spec] of Object.entries(CODE_TO_WIN) as [KeyCode, WinKeySpec][]) {
  WIN_TO_CODE.set(`${spec.vk}:${spec.ext ? 1 : 0}`, code);
  if (!VK_ONLY_TO_CODE.has(spec.vk)) VK_ONLY_TO_CODE.set(spec.vk, code);
}
// Generic modifier fallbacks (in case a hook or synthetic event sends VK_SHIFT/CONTROL/MENU).
VK_ONLY_TO_CODE.set(0x10, 'ShiftLeft');
VK_ONLY_TO_CODE.set(0x11, 'ControlLeft');
VK_ONLY_TO_CODE.set(0x12, 'AltLeft');

export function isKeyCode(code: string): code is KeyCode {
  return Object.prototype.hasOwnProperty.call(CODE_TO_WIN, code);
}

/** Converts a Windows virtual-key code + extended flag (from WH_KEYBOARD_LL) into a W3C KeyCode. */
export function winToCode(vk: number, ext: boolean): KeyCode | null {
  return WIN_TO_CODE.get(`${vk}:${ext ? 1 : 0}`) ?? VK_ONLY_TO_CODE.get(vk) ?? null;
}

export const MODIFIER_CODES = new Set<KeyCode>([
  'ShiftLeft', 'ShiftRight',
  'ControlLeft', 'ControlRight',
  'AltLeft', 'AltRight',
  'MetaLeft', 'MetaRight',
]);

export const KEY_LABELS: Partial<Record<KeyCode, string>> = {
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'Ctrl',
  AltLeft: 'Alt',
  AltRight: 'Alt',
  MetaLeft: 'Win',
  MetaRight: 'Win',
  Escape: 'Esc',
  Tab: 'Tab',
  CapsLock: 'Caps',
  Space: 'Space',
  Enter: 'Enter',
  Backspace: 'Bksp',
  Delete: 'Del',
  Insert: 'Ins',
  Home: 'Home',
  End: 'End',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  PrintScreen: 'PrtSc',
  ScrollLock: 'ScrLk',
  Pause: 'Pause',
  NumLock: 'NumLk',
  ContextMenu: 'Menu',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
};

/** Friendly short display name for an active key badge (e.g. "Ctrl + Shift + A"). */
export function keyDisplayName(code: KeyCode): string {
  if (KEY_LABELS[code]) return KEY_LABELS[code]!;
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'N' + code.slice(6);
  return code;
}
