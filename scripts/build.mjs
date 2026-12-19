// Browser bundles (esbuild): engine.js and robot.js (moderator for e2e-live).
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
// HTML pages (engine.html, robot.html) are copied as is next to the bundles.
for (const f of await readdir('src')) if (f.endsWith('.html')) await copyFile(`src/${f}`, `dist/${f}`);
