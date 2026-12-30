/** What a helper may ask the controlled device to do. Sent over the direct, encrypted data channel. */
export interface Stroke {
  /** Flat list x0,y0,x1,y1... as fractions of the screen, 0 to 1. */
  p: number[];
  /** Start offset and duration in milliseconds. */
  o: number;
  d: number;
}

export const PHONE_KEYS = ['back', 'home', 'recents', 'notifications', 'quick'] as const;
export const PC_KEYS = [
  'win', 'esc', 'tab', 'shifttab', 'alttab', 'copy', 'paste', 'cut', 'undo', 'redo', 'selectall',
  'save', 'find', 'newtab', 'closetab', 'desktop', 'taskmgr',
  'up', 'down', 'left', 'right', 'home', 'end', 'pgup', 'pgdn', 'delete', 'closewin',
  'f2', 'f5', 'f11',
] as const;
export const MOUSE_BUTTONS = ['l', 'r', 'm', 'x1', 'x2'] as const;
export const KEY_CODES = [
  // Letters
  'KeyA', 'KeyB', 'KeyC', 'KeyD', 'KeyE', 'KeyF', 'KeyG', 'KeyH', 'KeyI', 'KeyJ', 'KeyK', 'KeyL', 'KeyM',
  'KeyN', 'KeyO', 'KeyP', 'KeyQ', 'KeyR', 'KeyS', 'KeyT', 'KeyU', 'KeyV', 'KeyW', 'KeyX', 'KeyY', 'KeyZ',
  // Digits
  'Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9',
  // Punctuation / symbols
  'Backquote', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash',
  'Semicolon', 'Quote', 'Comma', 'Period', 'Slash', 'IntlBackslash',
  // Editing / whitespace
  'Escape', 'Tab', 'CapsLock', 'Space', 'Enter', 'Backspace',
  'Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown',
  // Arrows
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  // Modifiers
  'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
  'MetaLeft', 'MetaRight', 'ContextMenu',
  // Function keys
  'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
  // Locks / system
  'PrintScreen', 'ScrollLock', 'Pause', 'NumLock',
  // Numpad
  'Numpad0', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5', 'Numpad6', 'Numpad7', 'Numpad8', 'Numpad9',
  'NumpadAdd', 'NumpadSubtract', 'NumpadMultiply', 'NumpadDivide', 'NumpadDecimal', 'NumpadEnter',
] as const;

export type PhoneKey = (typeof PHONE_KEYS)[number];
export type PcKey = (typeof PC_KEYS)[number];
export type MouseButton = (typeof MOUSE_BUTTONS)[number];
export type KeyCode = (typeof KEY_CODES)[number];

const KEY_CODE_SET = new Set<string>(KEY_CODES);
const PHONE_PC_KEY_SET = new Set<string>([...PHONE_KEYS, ...PC_KEYS]);
const MOUSE_BUTTON_SET = new Set<string>(MOUSE_BUTTONS);

export type Command =
  | { c: 'g'; s: Stroke[] }
  | { c: 'k'; k: PhoneKey | PcKey }
  | { c: 'key'; k: KeyCode; d: 0 | 1 }
  | { c: 'release' }
  | { c: 'txt'; v: string }
  | { c: 'del' }
  | { c: 'enter' }
  | { c: 'point'; x: number; y: number }
  | { c: 'm'; x: number; y: number }
  | { c: 'mr'; dx: number; dy: number }
  | { c: 'b'; b: MouseButton; d: 0 | 1 }
  | { c: 'w'; dx: number; dy: number };

export type Kind = 'android' | 'windows';

/** What the controlled device tells the helper. */
export interface Info {
  kind: Kind;
  w: number;
  h: number;
  /** False when the screen can be seen but not controlled yet. */
  control: boolean;
}

const num = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null;

/** Checks and clamps everything that arrives, so nothing malformed reaches the device. */
export function parseCommand(raw: unknown): Command | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  switch (r.c) {
    case 'g': {
      if (!Array.isArray(r.s) || r.s.length < 1 || r.s.length > 2) return null;
      const s: Stroke[] = [];
      for (const it of r.s as any[]) {
        const o = num(it?.o, 0, 5_000);
        const d = num(it?.d, 1, 10_000);
        if (o === null || d === null || !Array.isArray(it.p)) return null;
        if (it.p.length < 2 || it.p.length > 600 || it.p.length % 2) return null;
        const p = it.p.map((v: unknown) => num(v, 0, 1));
        if (p.includes(null)) return null;
        s.push({ p, o: Math.round(o), d: Math.round(d) });
      }
      return { c: 'g', s };
    }
    case 'k':
      return PHONE_PC_KEY_SET.has(r.k as string) ? { c: 'k', k: r.k as PhoneKey | PcKey } : null;
    case 'key':
      return typeof r.k === 'string' && KEY_CODE_SET.has(r.k) && (r.d === 0 || r.d === 1)
        ? { c: 'key', k: r.k as KeyCode, d: r.d }
        : null;
    case 'release':
      return { c: 'release' };
    case 'txt':
      return typeof r.v === 'string' && r.v.length > 0 && r.v.length <= 4000 ? { c: 'txt', v: r.v } : null;
    case 'del':
      return { c: 'del' };
    case 'enter':
      return { c: 'enter' };
    case 'point':
    case 'm': {
      const x = num(r.x, 0, 1);
      const y = num(r.y, 0, 1);
      return x === null || y === null ? null : { c: r.c, x, y };
    }
    case 'mr': {
      const dx = num(r.dx, -2000, 2000);
      const dy = num(r.dy, -2000, 2000);
      return dx === null || dy === null ? null : { c: 'mr', dx, dy };
    }
    case 'b':
      return typeof r.b === 'string' && MOUSE_BUTTON_SET.has(r.b) && (r.d === 0 || r.d === 1)
        ? { c: 'b', b: r.b as MouseButton, d: r.d }
        : null;
    case 'w': {
      const dx = num(r.dx, -2000, 2000);
      const dy = num(r.dy, -2000, 2000);
      return dx === null || dy === null ? null : { c: 'w', dx, dy };
    }
    default:
      return null;
  }
}
