import type { KeyCode } from '../../src/core/commands';
import { winToCode } from '../../src/core/keys';

const WH_KEYBOARD_LL = 13;
const WM_KEYDOWN = 0x0100;
const WM_KEYUP = 0x0101;
const WM_SYSKEYDOWN = 0x0104;
const WM_SYSKEYUP = 0x0105;
const LLKHF_EXTENDED = 0x01;
const LLKHF_INJECTED = 0x10;
const VK_END = 0x23;
const VK_CONTROL = 0x11;
const VK_MENU = 0x12;

export interface HookHandlers {
  onKey(code: KeyCode, down: boolean): void;
  onEscape(): void;
}

/**
 * Low-level Windows keyboard hook (WH_KEYBOARD_LL) for true PC-to-PC takeover.
 *
 * When active and the TapBridge viewer window is focused, it intercepts system-level
 * keys that Chromium cannot capture (Alt+Tab, Win, Win+D/E/R/S, Alt+F4, Ctrl+Shift+Esc)
 * and forwards every keydown/keyup straight to the remote PC.
 *
 * Safety:
 * - Uninstalled immediately when inactive, blurred, minimized, or quitting.
 * - Ignores injected events (LLKHF_INJECTED) to prevent feedback loops.
 * - Built-in escape hatch: Ctrl+Alt+End always releases capture immediately (RDP convention).
 * - Tracks intercepted keydowns so matching keyups are routed cleanly and never leak.
 */
export class KeyboardHook {
  private installed = false;
  private handle: unknown = null;
  private callbackRef: unknown = null;
  private captured = new Set<KeyCode>();
  private api: {
    koffi: any;
    struct: any;
    setHook: (id: number, cb: unknown, mod: unknown, thread: number) => unknown;
    unhook: (h: unknown) => number;
    callNext: (h: unknown, code: number, wParam: bigint | number, lParam: unknown) => number;
    asyncKeyState: (vk: number) => number;
  } | null = null;

  constructor(private handlers: HookHandlers) {}

  get active(): boolean {
    return this.installed;
  }

  private ensureApi(): boolean {
    if (process.platform !== 'win32') return false;
    if (this.api) return true;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const koffi = require('koffi');
      const user32 = koffi.load('user32.dll');
      const struct = koffi.struct('TB_KBDLLHOOKSTRUCT', {
        vkCode: 'uint32',
        scanCode: 'uint32',
        flags: 'uint32',
        time: 'uint32',
        dwExtraInfo: 'uintptr_t',
      });
      const procProto = koffi.proto('intptr_t __stdcall TB_LowLevelKeyboardProc(int nCode, uintptr_t wParam, void *lParam)');
      const setHook = user32.func('void * __stdcall SetWindowsHookExW(int idHook, TB_LowLevelKeyboardProc *lpfn, void *hMod, unsigned int dwThreadId)');
      const unhook = user32.func('int __stdcall UnhookWindowsHookEx(void *hhk)');
      const callNext = user32.func('intptr_t __stdcall CallNextHookEx(void *hhk, int nCode, uintptr_t wParam, void *lParam)');
      const asyncKeyState = user32.func('short __stdcall GetAsyncKeyState(int vKey)');
      this.api = { koffi, struct, setHook, unhook, callNext, asyncKeyState };
      this.callbackRef = koffi.register(
        (nCode: number, wParam: number | bigint, lParam: unknown) => this.handleEvent(nCode, Number(wParam), lParam),
        koffi.pointer(procProto)
      );
      return true;
    } catch {
      this.api = null;
      return false;
    }
  }

  start(): boolean {
    if (this.installed) return true;
    if (!this.ensureApi() || !this.api || !this.callbackRef) return false;
    this.captured.clear();
    const h = this.api.setHook(WH_KEYBOARD_LL, this.callbackRef, null, 0);
    if (!h) return false;
    this.handle = h;
    this.installed = true;
    return true;
  }

  stop(): KeyCode[] {
    if (!this.installed) return [];
    this.installed = false;
    const h = this.handle;
    this.handle = null;
    if (h && this.api) {
      try {
        this.api.unhook(h);
      } catch {}
    }
    const released = [...this.captured].reverse();
    this.captured.clear();
    return released;
  }

  private isDown(vk: number): boolean {
    if (!this.api) return false;
    return (this.api.asyncKeyState(vk) & 0x8000) !== 0;
  }

  private handleEvent(nCode: number, msg: number, lParam: unknown): number {
    const api = this.api;
    if (!api || !this.installed || nCode < 0) {
      return api ? api.callNext(this.handle, nCode, msg, lParam) : 0;
    }
    const isKeyDown = msg === WM_KEYDOWN || msg === WM_SYSKEYDOWN;
    const isKeyUp = msg === WM_KEYUP || msg === WM_SYSKEYUP;
    if (!isKeyDown && !isKeyUp) {
      return api.callNext(this.handle, nCode, msg, lParam);
    }

    let info: { vkCode: number; flags: number };
    try {
      info = api.koffi.decode(lParam, api.struct);
    } catch {
      return api.callNext(this.handle, nCode, msg, lParam);
    }

    // Never intercept synthetic/injected events.
    if (info.flags & LLKHF_INJECTED) {
      return api.callNext(this.handle, nCode, msg, lParam);
    }

    // Built-in escape hatch: Ctrl+Alt+End releases takeover immediately.
    // Defer unhooking off the synchronous LL hook stack frame for maximum Windows stability.
    if (isKeyDown && info.vkCode === VK_END && this.isDown(VK_CONTROL) && this.isDown(VK_MENU)) {
      setImmediate(() => this.handlers.onEscape());
      return 1;
    }

    const ext = (info.flags & LLKHF_EXTENDED) !== 0;
    const code = winToCode(info.vkCode, ext);
    if (!code) {
      return api.callNext(this.handle, nCode, msg, lParam);
    }

    if (isKeyDown) {
      this.captured.add(code);
      this.handlers.onKey(code, true);
      return 1;
    }

    // KeyUp: forward and swallow if we intercepted the keydown (or while actively capturing).
    if (this.captured.delete(code)) {
      this.handlers.onKey(code, false);
      return 1;
    }
    return api.callNext(this.handle, nCode, msg, lParam);
  }
}
