import { describe, expect, it } from 'vitest';
import type { Command } from '../src/core/commands';
import { diffTextCommands, LiveTextDiff } from '../src/core/typing';

describe('real-time typing diff engine', () => {
  it('emits characters immediately as they are typed', () => {
    const out: Command[] = [];
    const diff = new LiveTextDiff((c) => out.push(c));
    diff.update('h');
    diff.update('he');
    diff.update('hel');
    diff.update('hell');
    diff.update('hello');
    expect(out).toEqual([
      { c: 'txt', v: 'h' },
      { c: 'txt', v: 'e' },
      { c: 'txt', v: 'l' },
      { c: 'txt', v: 'l' },
      { c: 'txt', v: 'o' },
    ]);
  });

  it('emits backspace deletes and autocorrect replacements cleanly', () => {
    expect(diffTextCommands('hello', 'hell')).toEqual([{ c: 'del' }]);
    expect(diffTextCommands('helo', 'hello')).toEqual([{ c: 'del' }, { c: 'txt', v: 'lo' }]);
    expect(diffTextCommands('teh ', 'the ')).toEqual([
      { c: 'del' }, { c: 'del' }, { c: 'del' },
      { c: 'txt', v: 'he ' },
    ]);
    expect(diffTextCommands('same', 'same')).toEqual([]);
  });

  it('handles emoji surrogate pairs and Indian scripts by Unicode code point', () => {
    expect(diffTextCommands('a👍', 'a')).toEqual([{ c: 'del' }]);
    expect(diffTextCommands('ಅಮ್ಮ', 'ಅಮ್ಮಾ')).toEqual([{ c: 'txt', v: 'ಾ' }]);
    expect(diffTextCommands('a👍b', 'a🎉b')).toEqual([
      { c: 'del' }, { c: 'del' },
      { c: 'txt', v: '🎉b' },
    ]);
  });

  it('chunks large pastes under the 4000-char protocol limit', () => {
    const big = 'x'.repeat(9000);
    const cmds = diffTextCommands('', big);
    expect(cmds.length).toBe(3);
    expect((cmds[0] as any).v.length).toBe(4000);
    expect((cmds[1] as any).v.length).toBe(4000);
    expect((cmds[2] as any).v.length).toBe(1000);
  });

  it('resets local buffer without sending backspaces', () => {
    const out: Command[] = [];
    const diff = new LiveTextDiff((c) => out.push(c));
    diff.update('hi');
    diff.reset('');
    diff.update('yo');
    expect(out).toEqual([
      { c: 'txt', v: 'hi' },
      { c: 'txt', v: 'yo' },
    ]);
  });
});
