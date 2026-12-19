// Браузерные бандлы (esbuild): engine.js, robot.js (модератор для e2e-live). launcher.js добавит своя задача.
import { build } from 'esbuild';
import { copyFile, readdir } from 'node:fs/promises';

await build({
  entryPoints: { engine: 'src/engine.ts', robot: 'src/modules/engine/robot.ts' },
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2024',
  logLevel: 'warning',
});
// Страницы (engine.html, позже launcher.html) — как есть рядом с бандлами.
for (const f of await readdir('src')) if (f.endsWith('.html')) await copyFile(`src/${f}`, `dist/${f}`);
