// Проверяет блоки text/x-walk в HTML, который агент передаёт в show_widget: печатает всё,
// что виджет не смог прочитать или найти, в том числе куски для фраз, о которых сам он молчит.
// С ключом -v печатает ещё и найденные места и куски, чтобы сверить их глазами.
//
//   node scripts/check-walk.js часть.html [-v]
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const verbose = args.includes('-v');
const file = args.find((arg) => arg !== '-v');
if (!file) {
  console.error('Укажите файл: node scripts/check-walk.js часть.html [-v]');
  process.exit(2);
}

const bundle = await build({
  stdin: {
    contents: "export { readWalk } from './src/walk/model'; export { isQuiet, problemMessage } from './src/walk/problems';",
    resolveDir: ROOT,
  },
  bundle: true,
  format: 'esm',
  write: false,
  logLevel: 'warning',
});
const { readWalk, isQuiet, problemMessage } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`);

const html = await readFile(file, 'utf8');
// Браузер заканчивает блок на первом </script, поэтому и здесь так же.
const blocks = [...html.matchAll(/<script\b[^>]*\btype=["']?text\/x-walk[^>]*>([\s\S]*?)<\/script\b[^>]*>/gi)];
if (!blocks.length) {
  console.error('Блоков text/x-walk в файле нет');
  process.exit(2);
}

let total = 0;
for (const [i, block] of blocks.entries()) {
  const after = html.slice(block.index + block[0].length, blocks[i + 1]?.index);
  const { part, problems } = readWalk(block[1], after);
  total += problems.length;
  const codeLines = part.files.reduce((sum, { lines }) => sum + lines.length, 0);
  console.log(`«${part.title}»: файлов ${part.files.length}, строк кода ${codeLines}, шагов ${part.steps.length}`);
  if (verbose) printFound(part);

  // Номера строк внутри блока переводятся в номера строк файла. Перенос после тега блоку не принадлежит.
  const offset = html.slice(0, block.index + block[0].indexOf('>') + 1).split(/\r\n?|\n/).length - (/^\r?\n/.test(block[1]) ? 0 : 1);
  console.log(problems.length ? `Проблем: ${problems.length}` : 'Проблем нет');
  for (const problem of problems) {
    const { text, code } = problemMessage(problem);
    console.log(`  строка ${problem.line + offset}, ${problem.kind}${isQuiet(problem) ? ' (виджет промолчит)' : ''}: ${text}`);
    if (problem.kind === 'hunk-length') console.log(`      | в заголовке -${problem.declared.join(' +')}, на деле -${problem.actual.join(' +')}`);
    if (code) console.log(code.split('\n').map((line) => `      | ${line}`).join('\n'));
  }
}
process.exitCode = total ? 1 : 0;

function printFound(part) {
  for (const { path: name, status, was, lines, note } of part.files) {
    console.log(`  ${status ?? '?'} ${name}${was ? ` ← ${was}` : ''}${lines.length ? '' : ' [без кода]'}${note ? ' [заметка]' : ''}`);
  }
  part.steps.forEach((step, i) => {
    console.log(`\n  ${i + 1}. ${step.title || 'Без названия'}${step.slide ? ' [слайд]' : ''}`);
    for (const { file: source, places } of step.files) for (const { lines } of places) console.log(`    место ${describe({ file: source, lines })}`);
    for (const [name, pieces] of step.pieces) for (const piece of pieces) console.log(`    ${name} → ${describe(piece)}`);
  });
  console.log('');
}

/** Кусок или место одной строкой: имя файла, сколько строк и первая с последней либо часть строки. */
function describe({ file: source, lines, part }) {
  const name = source.path.split('/').pop();
  const first = source.lines[lines[0]];
  const last = source.lines[lines[lines.length - 1]];
  const sign = ({ type }) => (type === ' ' ? '' : type);
  if (part && lines.length > 1) {
    return `${name}, строк ${lines.length}: ${sign(first)}⟦${first.text.slice(part.from)} … ${sign(last)}${last.text.slice(0, part.to)}⟧`;
  }
  if (part) return `${name}: ${sign(first)}⟦${first.text.slice(part.from, part.to)}⟧`;
  return `${name}, строк ${lines.length}: ${first.raw}${lines.length > 1 ? ` … ${last.raw}` : ''}`;
}
