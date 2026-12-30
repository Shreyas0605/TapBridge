import type { Command, KeyCode, MouseButton, PcKey } from '../../src/core/commands';
import { isKeyCode } from '../../src/core/keys';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  isComposing?: boolean;
}

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Fitted rectangle of an `object-fit: contain` video inside a box of size boxW x boxH. */
export function videoRect(boxW: number, boxH: number, vidW: number, vidH: number): Rect {
  if (!(boxW > 0) || !(boxH > 0) || !(vidW > 0) || !(vidH > 0)) return { x: 0, y: 0, w: 0, h: 0 };
  const k = Math.min(boxW / vidW, boxH / vidH);
  const w = vidW * k;
  const h = vidH * k;
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
}

/** Converts a pointer position relative to the container into normalized 0..1 coordinates on the video. */
export function toNorm(localX: number, localY: number, rect: Rect): { x: number; y: number } | null {
  if (!(rect.w > 0) || !(rect.h > 0)) return null;
  return {
    x: r4(clamp((localX - rect.x) / rect.w, 0, 1)),
    y: r4(clamp((localY - rect.y) / rect.h, 0, 1)),
  };
}

/** Maps a DOM MouseEvent/PointerEvent `button` index into a remote MouseButton. */
export function mouseButtonFromDom(button: number): MouseButton | null {
  switch (button) {
    case 0: return 'l';
    case 1: return 'm';
    case 2: return 'r';
    case 3: return 'x1';
    case 4: return 'x2';
    default: return null;
  }
}

/** Maps a DOM KeyboardEvent.code (physical key) directly into a raw key down/up command. */
export function codeToKeyCommand(code: string, down: boolean): Command | null {
  if (!code || !isKeyCode(code)) return null;
  return { c: 'key', k: code as KeyCode, d: down ? 1 : 0 };
}

/** Scales WheelEvent deltas into pixel-like units. */
function deltaPx(delta: number, mode: number): number {
  if (mode === 1) return delta * 40; // DOM_DELTA_LINE
  if (mode === 2) return delta * 400; // DOM_DELTA_PAGE
  return delta;
}

/**
 * Converts a browser WheelEvent to a Windows scroll command.
 * Win32 WHEEL uses positive for scroll up, negative for scroll down.
 * Win32 HWHEEL uses positive for scroll right; desktop/src/input.ts negates dx before sending HWHEEL.
 */
export function wheelToPc(deltaX: number, deltaY: number, deltaMode = 0): Command | null {
  const dy = Math.round(clamp(-deltaPx(deltaY, deltaMode) * 1.2, -2000, 2000)) || 0;
  const dx = Math.round(clamp(-deltaPx(deltaX, deltaMode) * 1.2, -2000, 2000)) || 0;
  if (!dx && !dy) return null;
  return { c: 'w', dx, dy };
}

/**
 * Converts a browser WheelEvent into a swipe gesture on an Android phone.
 * Scrolling down (deltaY > 0) swipes the finger upward so lower content appears.
 */
export function wheelToPhone(x: number, y: number, deltaY: number, deltaMode = 0): Command | null {
  const raw = deltaPx(deltaY, deltaMode);
  if (Math.abs(raw) < 1) return null;
  const dist = clamp(Math.abs(raw) / 600, 0.08, 0.35);
  const dir = raw > 0 ? -1 : 1; // down -> finger moves up (negative y)
  const sx = r4(clamp(x, 0.05, 0.95));
  let y0 = clamp(y, 0.15, 0.85);
  let y1 = y0 + dir * dist;
  if (y1 < 0.08) {
    y0 = clamp(0.08 + dist, 0.2, 0.9);
    y1 = 0.08;
  } else if (y1 > 0.92) {
    y0 = clamp(0.92 - dist, 0.1, 0.8);
    y1 = 0.92;
  }
  const d = Math.round(clamp(120 + dist * 280, 120, 260));
  return { c: 'g', s: [{ p: [sx, r4(y0), sx, r4(y1)], o: 0, d }] };
}

const SPECIAL_PC_KEY: Record<string, PcKey> = {
  Escape: 'esc',
  Tab: 'tab',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Home: 'home',
  End: 'end',
  PageUp: 'pgup',
  PageDown: 'pgdn',
  Delete: 'delete',
  F2: 'f2',
  F5: 'f5',
  F11: 'f11',
};

const CTRL_PC_KEY: Record<string, PcKey> = {
  c: 'copy',
  v: 'paste',
  x: 'cut',
  z: 'undo',
  y: 'redo',
  a: 'selectall',
  s: 'save',
  f: 'find',
  t: 'newtab',
  w: 'closetab',
};

const isPrintable = (k: string) => {
  const chars = Array.from(k);
  if (chars.length !== 1) return false;
  const code = chars[0].codePointAt(0) ?? 0;
  return code >= 0x20 && code !== 0x7f;
};

/** Maps a keyboard event on the laptop viewer to a Windows remote command (fallback/shortcut helper). */
export function keyToPcCommand(e: KeyLike): Command | null {
  if (e.isComposing) return null;
  const k = e.key;
  if (e.ctrlKey && !e.altKey && !e.metaKey) {
    const low = k.toLowerCase();
    if (e.shiftKey && low === 'z') return { c: 'k', k: 'redo' };
    if (k === 'Escape' && e.shiftKey) return { c: 'k', k: 'taskmgr' };
    if (low in CTRL_PC_KEY) return { c: 'k', k: CTRL_PC_KEY[low] };
    return null;
  }
  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    if (k === 'Tab') return { c: 'k', k: 'alttab' };
    if (k === 'F4') return { c: 'k', k: 'closewin' };
    return null;
  }
  if (e.metaKey && !e.ctrlKey && !e.altKey) {
    if (k.toLowerCase() === 'd') return { c: 'k', k: 'desktop' };
    if (k === 'Meta') return { c: 'k', k: 'win' };
    return null;
  }
  if (k === 'Enter') return { c: 'enter' };
  if (k === 'Backspace') return { c: 'del' };
  if (k === 'Tab' && e.shiftKey) return { c: 'k', k: 'shifttab' };
  if (k in SPECIAL_PC_KEY) return { c: 'k', k: SPECIAL_PC_KEY[k] };
  // Printable characters (including Unicode) go through UNICODE SendInput.
  if (isPrintable(k)) return { c: 'txt', v: k };
  return null;
}

/** Maps a keyboard event on the laptop viewer to an Android remote command. */
export function keyToAndroidCommand(e: KeyLike): Command | null {
  if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return null;
  const k = e.key;
  if (k === 'Enter') return { c: 'enter' };
  if (k === 'Backspace') return { c: 'del' };
  if (k === 'Escape') return { c: 'k', k: 'back' };
  if (k === 'Tab') return { c: 'txt', v: '\t' };
  if (isPrintable(k)) return { c: 'txt', v: k };
  return null;
}
