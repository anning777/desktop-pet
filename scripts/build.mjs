// 用 esbuild 打包主进程、预加载脚本和两个页面到 out/
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('out', { recursive: true, force: true });
const common = { bundle: true, sourcemap: 'inline', logLevel: 'warning', target: 'es2023' };

await Promise.all([
  build({ ...common, entryPoints: ['src/main/main.ts'], outfile: 'out/main/main.js', platform: 'node', format: 'cjs', external: ['electron', 'koffi'] }),
  build({ ...common, entryPoints: ['src/preload/pet.ts', 'src/preload/book.ts', 'src/preload/recorder.ts'], outdir: 'out/preload', platform: 'node', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: ['src/renderer/pet/pet.ts'], outfile: 'out/renderer/pet/pet.js', platform: 'browser', format: 'iife' }),
  build({ ...common, entryPoints: ['src/renderer/book/book.ts'], outfile: 'out/renderer/book/book.js', platform: 'browser', format: 'iife' }),
  build({ ...common, entryPoints: ['src/renderer/recorder/recorder.ts'], outfile: 'out/renderer/recorder/recorder.js', platform: 'browser', format: 'iife' }),
]);

for (const page of ['pet', 'book', 'recorder']) {
  mkdirSync(`out/renderer/${page}`, { recursive: true });
  cpSync(`src/renderer/${page}/${page}.html`, `out/renderer/${page}/${page}.html`);
  cpSync(`src/renderer/${page}/${page}.css`, `out/renderer/${page}/${page}.css`);
}
