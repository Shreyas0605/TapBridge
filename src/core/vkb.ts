import type { Command, KeyCode } from './commands';
import { keyDisplayName, MODIFIER_CODES } from './keys';

export interface VkbKey {
  code: KeyCode;
  /** Primary key label (unshifted). */
  label: string;
  /** Secondary shifted symbol label shown subtly above or when Shift is active. */
  shift?: string;
  /** Relative column width within its row (default 1). */
  w?: number;
  /** Visual styling hint. */
  kind?: 'mod' | 'act' | 'fn' | 'space' | 'key';
}

export interface VkbTouch {
  id: number;
  x: number;
  y: number;
}

export interface VkbRect {
  key: VkbKey;
  x: number;
  y: number;
  w: number;
  h: number;
  row: number;
  col: number;
}

export type VkbLayer = 'main' | 'fn';

const k = (code: KeyCode, label: string, opts: Omit<VkbKey, 'code' | 'label'> = {}): VkbKey => ({
  code,
  label,
  ...opts,
});

/** Standard compact PC keyboard layout (US QWERTY physical positions). */
export const VKB_MAIN_ROWS: VkbKey[][] = [
  [
    k('Escape', 'Esc', { kind: 'act', w: 1.1 }),
    k('Backquote', '`', { shift: '~', w: 0.9 }),
    k('Digit1', '1', { shift: '!' }),
    k('Digit2', '2', { shift: '@' }),
    k('Digit3', '3', { shift: '#' }),
    k('Digit4', '4', { shift: '$' }),
    k('Digit5', '5', { shift: '%' }),
    k('Digit6', '6', { shift: '^' }),
    k('Digit7', '7', { shift: '&' }),
    k('Digit8', '8', { shift: '*' }),
    k('Digit9', '9', { shift: '(' }),
    k('Digit0', '0', { shift: ')' }),
    k('Minus', '-', { shift: '_' }),
    k('Equal', '=', { shift: '+' }),
    k('Backspace', '⌫', { kind: 'act', w: 1.4 }),
  ],
  [
    k('Tab', 'Tab', { kind: 'act', w: 1.35 }),
    k('KeyQ', 'Q'),
    k('KeyW', 'W'),
    k('KeyE', 'E'),
    k('KeyR', 'R'),
    k('KeyT', 'T'),
    k('KeyY', 'Y'),
    k('KeyU', 'U'),
    k('KeyI', 'I'),
    k('KeyO', 'O'),
    k('KeyP', 'P'),
    k('BracketLeft', '[', { shift: '{' }),
    k('BracketRight', ']', { shift: '}' }),
    k('Backslash', '\\', { shift: '|', w: 1.15 }),
  ],
  [
    k('CapsLock', 'Caps', { kind: 'act', w: 1.6 }),
    k('KeyA', 'A'),
    k('KeyS', 'S'),
    k('KeyD', 'D'),
    k('KeyF', 'F'),
    k('KeyG', 'G'),
    k('KeyH', 'H'),
    k('KeyJ', 'J'),
    k('KeyK', 'K'),
    k('KeyL', 'L'),
    k('Semicolon', ';', { shift: ':' }),
    k('Quote', "'", { shift: '"' }),
    k('Enter', 'Enter', { kind: 'act', w: 1.9 }),
  ],
  [
    k('ShiftLeft', 'Shift', { kind: 'mod', w: 2.0 }),
    k('KeyZ', 'Z'),
    k('KeyX', 'X'),
    k('KeyC', 'C'),
    k('KeyV', 'V'),
    k('KeyB', 'B'),
    k('KeyN', 'N'),
    k('KeyM', 'M'),
    k('Comma', ',', { shift: '<' }),
    k('Period', '.', { shift: '>' }),
    k('Slash', '/', { shift: '?' }),
    k('ArrowUp', '↑', { kind: 'act', w: 1.0 }),
    k('Delete', 'Del', { kind: 'act', w: 1.2 }),
  ],
  [
    k('ControlLeft', 'Ctrl', { kind: 'mod', w: 1.35 }),
    k('MetaLeft', 'Win', { kind: 'mod', w: 1.15 }),
    k('AltLeft', 'Alt', { kind: 'mod', w: 1.15 }),
    k('Space', 'Space', { kind: 'space', w: 4.55 }),
    k('AltRight', 'Alt', { kind: 'mod', w: 1.05 }),
    k('ControlRight', 'Ctrl', { kind: 'mod', w: 1.05 }),
    k('ArrowLeft', '←', { kind: 'act', w: 1.0 }),
    k('ArrowDown', '↓', { kind: 'act', w: 1.0 }),
    k('ArrowRight', '→', { kind: 'act', w: 1.0 }),
  ],
];

/** Function + navigation + numpad-style layer toggled via the Fn button. */
export const VKB_FN_ROWS: VkbKey[][] = [
  [
    k('Escape', 'Esc', { kind: 'act', w: 1.1 }),
    k('F1', 'F1', { kind: 'fn' }),
    k('F2', 'F2', { kind: 'fn' }),
    k('F3', 'F3', { kind: 'fn' }),
    k('F4', 'F4', { kind: 'fn' }),
    k('F5', 'F5', { kind: 'fn' }),
    k('F6', 'F6', { kind: 'fn' }),
    k('F7', 'F7', { kind: 'fn' }),
    k('F8', 'F8', { kind: 'fn' }),
    k('F9', 'F9', { kind: 'fn' }),
    k('F10', 'F10', { kind: 'fn' }),
    k('F11', 'F11', { kind: 'fn' }),
    k('F12', 'F12', { kind: 'fn' }),
    k('Backspace', '⌫', { kind: 'act', w: 1.3 }),
  ],
  [
    k('PrintScreen', 'PrtSc', { kind: 'fn', w: 1.3 }),
    k('ScrollLock', 'ScrLk', { kind: 'fn', w: 1.3 }),
    k('Pause', 'Pause', { kind: 'fn', w: 1.3 }),
    k('Insert', 'Ins', { kind: 'fn', w: 1.2 }),
    k('Home', 'Home', { kind: 'fn', w: 1.35 }),
    k('PageUp', 'PgUp', { kind: 'fn', w: 1.35 }),
    k('Delete', 'Del', { kind: 'act', w: 1.2 }),
    k('End', 'End', { kind: 'fn', w: 1.35 }),
    k('PageDown', 'PgDn', { kind: 'fn', w: 1.35 }),
    k('ContextMenu', 'Menu', { kind: 'fn', w: 1.3 }),
  ],
  [
    k('NumLock', 'Num', { kind: 'fn', w: 1.2 }),
    k('Numpad7', '7'),
    k('Numpad8', '8'),
    k('Numpad9', '9'),
    k('NumpadDivide', '/'),
    k('Numpad4', '4'),
    k('Numpad5', '5'),
    k('Numpad6', '6'),
    k('NumpadMultiply', '*'),
    k('Enter', 'Enter', { kind: 'act', w: 1.5 }),
  ],
  [
    k('ShiftLeft', 'Shift', { kind: 'mod', w: 1.5 }),
    k('Numpad1', '1'),
    k('Numpad2', '2'),
    k('Numpad3', '3'),
    k('NumpadSubtract', '-'),
    k('Numpad0', '0', { w: 1.4 }),
    k('NumpadDecimal', '.'),
    k('NumpadAdd', '+'),
    k('ArrowUp', '↑', { kind: 'act', w: 1.1 }),
    k('ShiftRight', 'Shift', { kind: 'mod', w: 1.5 }),
  ],
  [
    k('ControlLeft', 'Ctrl', { kind: 'mod', w: 1.35 }),
    k('MetaLeft', 'Win', { kind: 'mod', w: 1.15 }),
    k('AltLeft', 'Alt', { kind: 'mod', w: 1.15 }),
    k('Space', 'Space', { kind: 'space', w: 4.55 }),
    k('AltRight', 'Alt', { kind: 'mod', w: 1.05 }),
    k('ControlRight', 'Ctrl', { kind: 'mod', w: 1.05 }),
    k('ArrowLeft', '←', { kind: 'act', w: 1.0 }),
    k('ArrowDown', '↓', { kind: 'act', w: 1.0 }),
    k('ArrowRight', '→', { kind: 'act', w: 1.0 }),
  ],
];

export const VKB_ROWS: Record<VkbLayer, VkbKey[][]> = {
  main: VKB_MAIN_ROWS,
  fn: VKB_FN_ROWS,
};

/** Computes pixel rects for every key in a layer inside a container of width x height. */
export function layoutVkb(rows: VkbKey[][], width: number, height: number, gap = 3): VkbRect[] {
  if (!(width > 0) || !(height > 0) || !rows.length) return [];
  const rowCount = rows.length;
  const rowH = (height - gap * (rowCount - 1)) / rowCount;
  const out: VkbRect[] = [];
  for (let r = 0; r < rowCount; r++) {
    const row = rows[r];
    const totalW = row.reduce((sum, key) => sum + (key.w ?? 1), 0);
    const availW = width - gap * (row.length - 1);
    let x = 0;
    const y = r * (rowH + gap);
    for (let c = 0; c < row.length; c++) {
      const key = row[c];
      const w = (availW * (key.w ?? 1)) / totalW;
      out.push({ key, x, y, w, h: rowH, row: r, col: c });
      x += w + gap;
    }
  }
  return out;
}

/** Finds the key rect at point (x, y), tolerating touches in the small gap between keys. */
export function hitTestVkb(rects: VkbRect[], x: number, y: number): KeyCode | null {
  if (!rects.length) return null;
  for (const r of rects) {
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r.key.code;
  }
  // Nearest key center fallback for touches that land in the 3px gap.
  let best: VkbRect | null = null;
  let bestDist = Infinity;
  for (const r of rects) {
    const cx = Math.min(r.x + r.w, Math.max(r.x, x));
    const cy = Math.min(r.y + r.h, Math.max(r.y, y));
    const d = Math.hypot(x - cx, y - cy);
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  return best && bestDist <= 16 ? best.key.code : null;
}

export type ModMode = 'latched' | 'locked';

/**
 * Multi-touch PC virtual keyboard state machine (N-key rollover).
 *
 * - Supports pressing & holding ANY number of keys simultaneously with multiple fingers.
 * - Supports sliding a finger from one key to another cleanly (releases old, presses new).
 * - Modifiers (Ctrl, Shift, Alt, Win) behave as real held keys when held alongside another
 *   key, AND also support one-handed tapping:
 *     - single tap -> latched ON (auto-releases after next non-modifier key)
 *     - double tap -> locked ON (stays held until tapped again)
 *     - tap while latched/locked -> OFF
 */
export class VirtualKeyboard {
  private fingerKey = new Map<number, KeyCode>();
  private keyFingers = new Map<KeyCode, number>();
  private modModes = new Map<KeyCode, ModMode>();
  private heldSent = new Set<KeyCode>();
  private modDownInfo = new Map<KeyCode, { at: number; usedWithOther: boolean }>();
  private lastModTap = new Map<KeyCode, number>();
  private doubleTapMs = 350;

  constructor(
    private send: (cmd: Command) => void,
    private onChange?: () => void
  ) {}

  /** Replaces the complete set of active touches (from React Native `nativeEvent.touches`). */
  updateTouches(touches: VkbTouch[], hitTest: (x: number, y: number) => KeyCode | null, now = Date.now()) {
    const activeIds = new Set<number>();
    const nextFingerKey = new Map<number, KeyCode>();

    for (const t of touches) {
      activeIds.add(t.id);
      const code = hitTest(t.x, t.y);
      if (code) nextFingerKey.set(t.id, code);
    }

    let changed = false;
    const toRelease: KeyCode[] = [];
    const toPress: KeyCode[] = [];

    // 1. Detect fingers that lifted or moved off their previous key.
    for (const [fid, oldCode] of this.fingerKey) {
      const newCode = nextFingerKey.get(fid);
      if (newCode !== oldCode) {
        this.decFinger(oldCode, toRelease);
        changed = true;
      }
    }

    // 2. Detect fingers that landed or moved onto a new key.
    for (const [fid, newCode] of nextFingerKey) {
      const oldCode = this.fingerKey.get(fid);
      if (oldCode !== newCode) {
        this.incFinger(newCode, toPress);
        changed = true;
      }
    }

    this.fingerKey = nextFingerKey;

    // 3. Process in clean keyboard order:
    //    (a) press new modifiers first (so chords always see modifiers down)
    //    (b) release lifted non-modifiers (so sliding A -> S emits -A before +S)
    //    (c) press new non-modifiers
    //    (d) release lifted modifiers in LIFO order (so Ctrl+Shift releases Shift then Ctrl)
    const pressMods = toPress.filter((c) => MODIFIER_CODES.has(c));
    const pressKeys = toPress.filter((c) => !MODIFIER_CODES.has(c));
    const relKeys = toRelease.filter((c) => !MODIFIER_CODES.has(c)).reverse();
    const relMods = toRelease.filter((c) => MODIFIER_CODES.has(c)).reverse();

    for (const code of pressMods) {
      this.modDownInfo.set(code, { at: now, usedWithOther: this.hasOtherKeyDown(code) });
      if (!this.heldSent.has(code)) {
        this.sendDown(code);
      }
    }

    for (const code of relKeys) {
      this.sendUp(code);
      // Auto-release any latched (not physically held, not locked) modifiers once no non-mod key is held.
      if (!this.hasNonModPhysicallyDown()) {
        for (const [mod, mode] of [...this.modModes]) {
          if (mode === 'latched' && !this.keyFingers.has(mod)) {
            this.modModes.delete(mod);
            this.sendUp(mod);
          }
        }
      }
    }

    for (const code of pressKeys) {
      // Any modifier physically held right now is being used as a real chord, not a solo latch tap.
      for (const [mod, info] of this.modDownInfo) {
        info.usedWithOther = true;
        // Ensure modifier key-down is on the wire before this key.
        if (!this.heldSent.has(mod)) this.sendDown(mod);
      }
      this.sendDown(code);
    }

    for (const code of relMods) {
      const info = this.modDownInfo.get(code);
      this.modDownInfo.delete(code);
      const mode = this.modModes.get(code);
      const wasSoloTap = !!info && !info.usedWithOther && now - info.at < 400;

      if (wasSoloTap) {
        if (mode === 'locked') {
          this.modModes.delete(code);
          this.sendUp(code);
        } else if (mode === 'latched') {
          const last = this.lastModTap.get(code) ?? -Infinity;
          if (now - last <= this.doubleTapMs) {
            this.modModes.set(code, 'locked');
            // Keep modifier held down on remote.
          } else {
            this.modModes.delete(code);
            this.sendUp(code);
          }
        } else {
          this.modModes.set(code, 'latched');
          this.lastModTap.set(code, now);
          // Keep modifier held down on remote until next key or tap.
        }
      } else {
        // Physical chord hold ended -> release modifier immediately (unless locked).
        if (mode !== 'locked') {
          this.modModes.delete(code);
          this.sendUp(code);
        }
      }
    }

    if (changed) this.onChange?.();
  }

  /** Releases every pressed/latched/locked key immediately (safe on unmount/blur/disconnect). */
  releaseAll() {
    const hadAny =
      this.heldSent.size > 0 ||
      this.fingerKey.size > 0 ||
      this.keyFingers.size > 0 ||
      this.modModes.size > 0;
    const keys = [...this.heldSent].reverse();
    this.fingerKey.clear();
    this.keyFingers.clear();
    this.modModes.clear();
    this.modDownInfo.clear();
    this.heldSent.clear();
    for (const k of keys) {
      this.send({ c: 'key', k, d: 0 });
    }
    if (hadAny) this.onChange?.();
  }

  /** Returns true if a key is physically pressed by a finger right now. */
  isPhysicallyDown(code: KeyCode): boolean {
    return (this.keyFingers.get(code) ?? 0) > 0;
  }

  /** Returns modifier latch/lock mode if any. */
  modMode(code: KeyCode): ModMode | null {
    return this.modModes.get(code) ?? null;
  }

  /** Returns true if a key is currently held down on the remote PC (physical OR latched/locked). */
  isActive(code: KeyCode): boolean {
    return this.heldSent.has(code);
  }

  /** True when either Shift key is active (for displaying shifted keycaps). */
  get shifted(): boolean {
    return this.heldSent.has('ShiftLeft') || this.heldSent.has('ShiftRight');
  }

  /** Ordered list of active key codes for the live chord badge (modifiers first). */
  get activeKeys(): KeyCode[] {
    const mods: KeyCode[] = [];
    const rest: KeyCode[] = [];
    for (const code of this.heldSent) {
      if (MODIFIER_CODES.has(code)) mods.push(code);
      else rest.push(code);
    }
    return [...mods, ...rest];
  }

  /** Human-readable active chord string, e.g. "Ctrl + Shift + A". */
  get chordLabel(): string {
    return this.activeKeys.map(keyDisplayName).join(' + ');
  }

  private incFinger(code: KeyCode, out: KeyCode[]) {
    const count = this.keyFingers.get(code) ?? 0;
    this.keyFingers.set(code, count + 1);
    if (count === 0) out.push(code);
  }

  private decFinger(code: KeyCode, out: KeyCode[]) {
    const count = (this.keyFingers.get(code) ?? 0) - 1;
    if (count <= 0) {
      this.keyFingers.delete(code);
      out.push(code);
    } else {
      this.keyFingers.set(code, count);
    }
  }

  private hasOtherKeyDown(except: KeyCode): boolean {
    for (const code of this.keyFingers.keys()) {
      if (code !== except) return true;
    }
    return false;
  }

  private hasNonModPhysicallyDown(): boolean {
    for (const code of this.keyFingers.keys()) {
      if (!MODIFIER_CODES.has(code)) return true;
    }
    return false;
  }

  private sendDown(code: KeyCode) {
    if (this.heldSent.has(code)) return;
    this.heldSent.add(code);
    this.send({ c: 'key', k: code, d: 1 });
  }

  private sendUp(code: KeyCode) {
    if (!this.heldSent.has(code)) return;
    this.heldSent.delete(code);
    this.send({ c: 'key', k: code, d: 0 });
  }
}
