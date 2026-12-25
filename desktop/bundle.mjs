import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('out', { recursive: true });
const common = { bundle: true, sourcemap: false, logLevel: 'info', absWorkingDir: import.meta.dirname, nodePaths: ['../node_modules'] };
const define = { 'process.env.TAPBRIDGE_RELAYS': JSON.stringify(process.env.TAPBRIDGE_RELAYS ?? '') };
await build({ ...common, entryPoints: ['src/main.ts'], outfile: 'out/main.cjs', platform: 'node', format: 'cjs', external: ['electron', 'koffi'] });
await build({ ...common, entryPoints: ['src/preload.ts'], outfile: 'out/preload.cjs', platform: 'node', format: 'cjs', external: ['electron'] });
await build({ ...common, entryPoints: ['src/renderer.ts'], outfile: 'out/renderer.js', platform: 'browser', format: 'iife', define });
await build({ ...common, entryPoints: ['src/banner.ts'], outfile: 'out/banner.js', platform: 'browser', format: 'iife' });
for (const f of ['index.html', 'banner.html', 'style.css']) copyFileSync(`src/${f}`, `out/${f}`);
