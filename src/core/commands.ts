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
export type PhoneKey = (typeof PHONE_KEYS)[number];
export type PcKey = (typeof PC_KEYS)[number];

export type Command =
  | { c: 'g'; s: Stroke[] }
  | { c: 'k'; k: PhoneKey | PcKey }
  | { c: 'txt'; v: string }
  | { c: 'del' }
  | { c: 'enter' }
  | { c: 'point'; x: number; y: number }
  | { c: 'm'; x: number; y: number }
  | { c: 'b'; b: 'l' | 'r'; d: 0 | 1 }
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
      return [...PHONE_KEYS, ...PC_KEYS].includes(r.k as any) ? { c: 'k', k: r.k as PhoneKey | PcKey } : null;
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
    case 'b':
      return (r.b === 'l' || r.b === 'r') && (r.d === 0 || r.d === 1) ? { c: 'b', b: r.b, d: r.d } : null;
    case 'w': {
      const dx = num(r.dx, -2000, 2000);
      const dy = num(r.dy, -2000, 2000);
      return dx === null || dy === null ? null : { c: 'w', dx, dy };
    }
    default:
      return null;
  }
}
