// Браузерные бандлы (esbuild). launcher.js и robot.js добавят свои задачи.
import { build } from 'esbuild';
import { copyFile, readdir } from 'node:fs/promises';

await build({
  entryPoints: { engine: 'src/engine.ts' },
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2024',
  logLevel: 'warning',
});
// Страницы (engine.html, позже launcher.html) — как есть рядом с бандлами.
for (const f of await readdir('src')) if (f.endsWith('.html')) await copyFile(`src/${f}`, `dist/${f}`);
