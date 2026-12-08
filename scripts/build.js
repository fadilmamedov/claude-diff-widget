// Собирает dist/diff.js из src/index.ts вместе с ядром shiki и копирует языки shiki
// в dist/langs. Языковые файлы ссылаются друг на друга по относительным путям и
// ни от чего больше не зависят, поэтому они копируются как есть; меняется только
// расширение .mjs на .js, и в файлах, и в ссылках между ними.
import { build } from 'esbuild';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const LANGS_SRC = path.join(ROOT, 'node_modules/@shikijs/langs/dist');

await rm(DIST, { recursive: true, force: true });
await mkdir(path.join(DIST, 'langs'), { recursive: true });

await build({
  entryPoints: [path.join(ROOT, 'src/index.ts')],
  loader: { '.css': 'text' },
  outfile: path.join(DIST, 'diff.js'),
  bundle: true,
  format: 'iife',
  minify: true,
  legalComments: 'none',
  target: 'es2022',
  logLevel: 'warning',
});

const langs = (await readdir(LANGS_SRC)).filter((f) => f.endsWith('.mjs'));
await Promise.all(langs.map(async (file) => {
  const text = await readFile(path.join(LANGS_SRC, file), 'utf8');
  const out = text.replace(/(from\s+'\.\/[\w.-]+)\.mjs'/g, "$1.js'");
  await writeFile(path.join(DIST, 'langs', file.replace(/\.mjs$/, '.js')), out);
}));

console.log(`dist/diff.js и ${langs.length} языков в dist/langs`);
