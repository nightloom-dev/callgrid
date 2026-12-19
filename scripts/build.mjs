// Браузерные бандлы (esbuild). launcher.js и robot.js добавят свои задачи.
import { build } from 'esbuild';

await build({
  entryPoints: { engine: 'src/engine.ts' },
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2024',
  logLevel: 'warning',
});
