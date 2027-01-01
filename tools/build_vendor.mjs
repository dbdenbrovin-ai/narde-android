// Сборка локального ESM-бандла Three.js + загрузчиков + постобработки.
// Готовый файл vendor/three.bundle.js лежит в репозитории, поэтому для запуска
// игры npm и сборщик не нужны (важно для офлайн-PWA и Android WebView).
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const result = await build({
  entryPoints: [path.join(ROOT, 'tools', 'vendor-entry.js')],
  bundle: true,
  format: 'esm',
  target: ['es2020'],
  minify: true,
  legalComments: 'none',
  outfile: path.join(ROOT, 'vendor', 'three.bundle.js'),
  metafile: true,
});
const bytes = Object.values(result.metafile.outputs)[0].bytes;
console.log(`vendor/three.bundle.js — ${(bytes / 1024).toFixed(0)} KB`);
