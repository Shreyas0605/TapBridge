// Runs on Windows in the build: checks that our input really reaches Windows.
import { build } from 'esbuild';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
await build({ entryPoints: ['src/input.ts'], outfile: 'out/input-test.cjs', bundle: true, platform: 'node', format: 'cjs', external: ['koffi'], nodePaths: ['../node_modules'] });
const { perform } = require('./out/input-test.cjs');
const koffi = require('koffi');
const user32 = koffi.load('user32.dll');
const POINT = koffi.struct('POINT', { x: 'long', y: 'long' });
const GetCursorPos = user32.func('bool __stdcall GetCursorPos(_Out_ POINT *p)');
const GetSystemMetrics = user32.func('int __stdcall GetSystemMetrics(int i)');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (m) => { console.error('FAILED:', m); process.exit(1); };

const [w, h] = [GetSystemMetrics(0), GetSystemMetrics(1)];
for (const [x, y] of [[0.25, 0.75], [0.5, 0.5], [0.8, 0.1]]) {
  if (perform({ c: 'm', x, y }) !== 1) fail('Windows refused the mouse move');
  await wait(100);
  const p = {};
  GetCursorPos(p);
  if (Math.abs(p.x - x * w) > 2 || Math.abs(p.y - y * h) > 2) fail(`pointer at ${p.x},${p.y}, wanted ${x * w},${y * h}`);
}
console.log('mouse lands where it should on', w, 'x', h);

// A small window with a text box and a button, driven only by our mouse and keyboard.
const dir = mkdtempSync(path.join(tmpdir(), 'tapbridge-'));
const out = path.join(dir, 'typed.txt');
const script = path.join(dir, 'box.ps1');
writeFileSync(script, `
Add-Type -AssemblyName System.Windows.Forms
$f = New-Object Windows.Forms.Form
$f.FormBorderStyle = 'None'; $f.WindowState = 'Maximized'; $f.TopMost = $true
$t = New-Object Windows.Forms.TextBox
$t.Multiline = $true; $t.AcceptsTab = $true; $t.Dock = 'Fill'
$t.Add_TextChanged({ [IO.File]::WriteAllText('${out}', $t.Text, [Text.Encoding]::UTF8) })
$f.Controls.Add($t)
$f.Add_Shown({ [IO.File]::WriteAllText('${out}', '', [Text.Encoding]::UTF8) })
[void]$f.ShowDialog()
`);
const ps = spawn('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script], { stdio: 'inherit' });
for (let i = 0; i < 100 && !existsSync(out); i++) await wait(200);
await wait(800);
perform({ c: 'm', x: 0.5, y: 0.5 });
perform({ c: 'b', b: 'l', d: 1 });
perform({ c: 'b', b: 'l', d: 0 });
await wait(400);
perform({ c: 'txt', v: 'Hello ಅಮ್ಮ 👍x' });
perform({ c: 'del' });
perform({ c: 'enter' });
perform({ c: 'txt', v: 'line 2' });
await wait(800);
const typed = readFileSync(out, 'utf8').replace(/^\uFEFF/, '').replace(/\r/g, '');
try { execFileSync('taskkill', ['/PID', String(ps.pid), '/T', '/F']); } catch {}
if (typed !== 'Hello ಅಮ್ಮ 👍\nline 2') fail('typed text came out as ' + JSON.stringify(typed));
console.log('click and typing work, in Kannada too');
process.exit(0);
