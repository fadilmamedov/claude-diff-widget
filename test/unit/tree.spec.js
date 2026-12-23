import { test, expect } from '@playwright/test';
import { treeRows } from '../../src/walk/tree';

/** Дерево текстом: отступ показывает глубину, у папок в конце косая черта, у свёрнутых перед именем плюс. */
function draw(paths, { closed = [], marked = [] } = {}) {
  return treeRows(paths, new Set(closed), new Set(marked)).map((row) => {
    const name = row.kind === 'folder' ? `${row.closed ? '+' : ''}${row.folders.join('/')}/` : paths[row.index].split('/').pop();
    return '  '.repeat(row.branches.length) + name;
  });
}

test('начинается с общей папки, сначала папки, потом файлы', () => {
  expect(draw(['src/b.ts', 'src/ui/z.ts', 'src/a.ts', 'src/api/x.ts'])).toEqual(['api/', '  x.ts', 'ui/', '  z.ts', 'a.ts', 'b.ts']);
});

test('порядок учитывает числа в именах папок и файлов', () => {
  expect(draw(['v10/a.ts', 'v2/a.ts', 'step10.ts', 'step9.ts', 'step1.ts'])).toEqual(['v2/', '  a.ts', 'v10/', '  a.ts', 'step1.ts', 'step9.ts', 'step10.ts']);
});

test('цепочка папок без развилок занимает одну строку', () => {
  expect(draw(['a/b/c/one.ts', 'a/b/c/d/e/two.ts', 'x.ts'])).toEqual(['a/b/c/', '  d/e/', '    two.ts', '  one.ts', 'x.ts']);
  expect(draw(['a/b/one.ts', 'a/c/two.ts', 'x.ts'])).toEqual(['a/', '  b/', '    one.ts', '  c/', '    two.ts', 'x.ts']);
});

test('ключ папки — полный путь', () => {
  const keys = treeRows(['src/a/b/one.ts', 'src/a/b/c/two.ts', 'src/x.ts'], new Set(), new Set()).filter((row) => row.kind === 'folder').map((row) => row.key);
  expect(keys).toEqual(['src/a/b', 'src/a/b/c']);
});

test.describe('свёрнутая папка', () => {
  const paths = ['ui/list/row.ts', 'ui/form.ts', 'ui/list/cell.ts', 'x.ts'];

  test('скрывает всё внутри', () => {
    expect(draw(paths, { closed: ['ui'] })).toEqual(['+ui/', 'x.ts']);
    expect(draw(paths, { closed: ['ui/list'] })).toEqual(['ui/', '  +list/', '  form.ts', 'x.ts']);
  });

  test('отмеченные файлы видны сразу под ней, в порядке дерева', () => {
    expect(draw(paths, { closed: ['ui'], marked: [0, 1, 2, 3] })).toEqual(['+ui/', '  cell.ts', '  row.ts', '  form.ts', 'x.ts']);
    expect(draw(paths, { closed: ['ui', 'ui/list'], marked: [0] })).toEqual(['+ui/', '  row.ts', 'x.ts']);
  });
});

test('ветки: из какой папки идёт каждая и где кончается', () => {
  const branches = (paths, closed = [], marked = []) => treeRows(paths, new Set(closed), new Set(marked))
    .map((row) => row.branches.map(({ key, last }) => key + (last ? ' конец' : '')));
  const paths = ['src/ui/a.ts', 'src/ui/b.ts', 'src/x.ts', 'z.ts'];
  expect(branches(paths)).toEqual([[], ['src'], ['src', 'src/ui'], ['src', 'src/ui конец'], ['src конец'], []]);
  expect(branches(['src/api/a.ts', 'src/ui/b.ts', 'z.ts']), 'последней в папке стоит папка')
    .toEqual([[], ['src'], ['src', 'src/api конец'], ['src конец'], ['src конец', 'src/ui конец'], []]);
  expect(branches(paths, ['src'], [0, 2]), 'отмеченные файлы свёрнутой папки').toEqual([[], ['src'], ['src конец'], []]);
});

test('папка знает, сколько в ней файлов на всех уровнях', () => {
  const counts = treeRows(['a/b/one.ts', 'a/two.ts', 'a/b/three.ts', 'x.ts'], new Set(['a/b']), new Set()).flatMap((row) => (row.kind === 'folder' ? row.count : []));
  expect(counts).toEqual([3, 2]);
});

test('файлы в корне, абсолютные пути и пустой список', () => {
  expect(draw(['b.ts', 'a.ts'])).toEqual(['a.ts', 'b.ts']);
  expect(draw(['/a/one.ts', '/b/two.ts'])).toEqual(['/a/', '  one.ts', '/b/', '  two.ts']);
  expect(draw([])).toEqual([]);
});
