import type { Command } from './commands';

/**
 * Computes minimal real-time delete + text-insert commands between two strings,
 * splitting by Unicode code points so surrogate pairs (emoji) and Indian scripts
 * diff cleanly without sending broken half-characters.
 */
export function diffTextCommands(prev: string, next: string): Command[] {
  if (prev === next) return [];
  const a = Array.from(prev);
  const b = Array.from(next);
  let prefix = 0;
  const minLen = Math.min(a.length, b.length);
  while (prefix < minLen && a[prefix] === b[prefix]) prefix++;

  const out: Command[] = [];
  const deletes = a.length - prefix;
  for (let i = 0; i < deletes; i++) {
    out.push({ c: 'del' });
  }
  const added = b.slice(prefix).join('');
  if (added.length > 0) {
    // Chunk very large pastes to obey the 4000-char protocol limit per command.
    for (let i = 0; i < added.length; i += 4000) {
      out.push({ c: 'txt', v: added.slice(i, i + 4000) });
    }
  }
  return out;
}

/**
 * Tracks a local input box's previous text and immediately emits remote commands
 * for every keystroke, backspace, swipe word, or autocorrect change.
 */
export class LiveTextDiff {
  private prev = '';

  constructor(private send: (c: Command) => void) {}

  get value(): string {
    return this.prev;
  }

  /** Updates from the local input box and sends minimal diff commands right away. */
  update(next: string) {
    const cmds = diffTextCommands(this.prev, next);
    this.prev = next;
    for (const c of cmds) this.send(c);
  }

  /** Resets the local buffer WITHOUT sending backspaces (e.g. after Enter or Clear). */
  reset(next = '') {
    this.prev = next;
  }
}
