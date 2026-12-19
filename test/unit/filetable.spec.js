import { test, expect } from '@playwright/test';
import { readFiles } from '../../src/walk/files.ts';
import { fileTable } from '../../src/walk/filetable.ts';

const diff = (oldStart, newStart, label = '') => ({ kind: 'diff', oldStart, newStart, label, line: 1 });
const code = (start, label = '') => ({ kind: 'code', start, label, line: 1 });
const lines = (...texts) => texts.map((text) => ({ text, line: 1 }));

function build(...parts) {
  const [file] = readFiles([{ path: 'a.ts', line: 1, was: '', status: '', lang: '', mark: '', markBlue: '', note: '', problems: [], code: parts.flat() }]);
  const { table, rowOf, chunkRows } = fileTable(file);
  const text = (row) => (row.kind === 'gap' ? ['—', row.label, row.hidden].filter((part) => part !== '').join(' ') : `${row.oldNo}|${row.newNo}|${row.text}`);
  // Подсветка должна попасть в ту же строку, из которой взят её текст.
  for (const { lines: source, map } of table.segments) map.forEach((row, i) => { if (row !== null) expect(table.rows[row].text).toBe(source[i]); });
  expect(rowOf.map((row) => table.rows[row].text)).toEqual(file.lines.map((line) => line.text));
  return { rows: table.rows.map(text), columns: table.columns, chunkRows };
}

test('изменения: разделители и номера строк', () => {
  expect(build(diff(1, 1), lines(' a', '-b', '+c'), diff(10, 10, 'run'), lines(' d'))).toEqual({
    rows: ['1|1|a', '2||b', '|2|c', '— run 7', '10|10|d'], columns: 2, chunkRows: [0, 3],
  });
});

test('изменения и код как есть стоят подряд, между ними разделитель без числа строк', () => {
  expect(build(diff(1, 1), lines('+a'), code(5), lines('b'), code(9, 'end'), lines('c'))).toEqual({
    rows: ['|1|a', '— 0', '|5|b', '— end 3', '|9|c'], columns: 2, chunkRows: [0, 1, 3],
  });
});

test('пустой первый кусок группы не отнимает разделитель у следующего', () => {
  expect(build(code(1), lines('a'), diff(3, 3), diff(20, 20, 'run'), lines('+b'))).toEqual({
    rows: ['|1|a', '— 0', '— run 17', '|20|b'], columns: 2, chunkRows: [0, 1, 2],
  });
});
