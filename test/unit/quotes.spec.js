import { test, expect } from '@playwright/test';
import { readFiles } from '../../src/walk/files';
import { findPieces, findPlace } from '../../src/walk/quotes';
import { readSections } from '../../src/walk/sections';

/** Строки файла и цитата проходят настоящий разбор, чтобы совпадали знаки, скобки и черты. */
const linesOf = (code) => readFiles(readSections(`@@ file a.ts\n${code}`).files)[0].lines;
const quoteOf = (quote) => readSections(`@@ step Ш\n@@ at a.ts\n${quote}`).steps[0].places[0].lines;
const place = (code, quote) => findPlace(linesOf(code), quoteOf(quote));
const pieces = (code, quote) => {
  const result = findPieces(linesOf(code), quoteOf(quote));
  return result.error ?? result.pieces.map(({ lines, part }) => (part ? [lines[0], part.from, part.to] : lines));
};

const DIFF = `@@ -1,5 +1,6 @@
 const a = 1;
-const b = 2;
+const b = ⟦next()⟧;
+const c = 3;

-run(a);
+run(a, b);`;
const CODE = `@@ 10 @@
  run();
  stop();
  run();
  ⟦save⟧(x);
@@ 40 @@
  run();
}`;

test.describe('место', () => {
  const at = (quote, code = DIFF) => place(code, quote).place?.lines;

  test('одна строка, соседние строки и диапазон', () => {
    expect(at('+const c = 3;')).toEqual([3]);
    expect(at('  stop();\n  run();', CODE)).toEqual([1, 2]);
    expect(at('  stop();\n...\n  ⟦save⟧(x);', CODE)).toEqual([1, 2, 3]);
    expect(at('  stop();\n…\n  run();', CODE)).toEqual([1, 2]);
  });

  test('в диффе остаются строки того же знака, что обе границы', () => {
    expect(at('+const b = next();\n...\n+run(a, b);')).toEqual([2, 3, 6]);
    expect(at('-const b = 2;\n...\n-run(a);')).toEqual([1, 5]);
    expect(at('-const b = 2;\n...\n+run(a, b);')).toEqual([1, 2, 3, 4, 5, 6]);
  });

  test('может пересекать пропуск, но подряд идущие строки через него не идут', () => {
    expect(at('  ⟦save⟧(x);\n...\n}', CODE)).toEqual([3, 4, 5]);
    expect(place(CODE, '  save(x);\n  run();')).toMatchObject({ error: 'not-found' });
  });

  test('сравнение строгое: знак и отступ важны', () => {
    expect(place(DIFF, 'const c = 3;')).toEqual({ error: 'not-found', start: 'const c = 3;' });
    expect(place(DIFF, '+ const c = 3;')).toMatchObject({ error: 'not-found' });
    expect(place(CODE, 'stop();')).toMatchObject({ error: 'not-found' });
    expect(place(DIFF, '+const b = ...')).toMatchObject({ error: 'not-found' });
  });

  test('пробелы в конце, пустые строки вокруг и потерянный пробел контекста не мешают', () => {
    expect(at('\n+const c = 3;  \n\n')).toEqual([3]);
    expect(at('const a = 1;')).toEqual([0]);
    expect(at('+const c = 3;\n\n-run(a);')).toEqual([3, 4, 5]);
    expect(at('  stop();\n\n...\n\n  save(x);', CODE)).toEqual([1, 2, 3]);
  });

  test('повтор начала — ошибка, следующая строка его уточняет', () => {
    expect(place(CODE, '  run();')).toMatchObject({ error: 'ambiguous' });
    expect(at('  run();\n  stop();', CODE)).toEqual([0, 1]);
  });

  test('конец — первая подходящая строка не раньше начала', () => {
    expect(at('  stop();\n...\n  run();', CODE)).toEqual([1, 2]);
    expect(at('  stop();\n...\n  save(x);\n...\n  run();', CODE)).toEqual([1, 2, 3, 4]);
    expect(at('+const c = 3;\n...\n+const c = 3;')).toEqual([3]);
  });

  test('без конца известна только первая строка', () => {
    expect(place(DIFF, '+const c = 3;\n...\n+const b = next();')).toEqual({ error: 'no-end', place: { lines: [3] }, start: '+const c = 3;', end: '+const b = next();' });
    expect(place(DIFF, '+const c = 3;\n...')).toMatchObject({ error: 'no-end', place: { lines: [3] }, end: '' });
  });

  test('скобки оставляют часть цитаты, остальное уточняет поиск', () => {
    expect(at('  stop();\n⟦  run();⟧', CODE)).toEqual([2]);
    expect(at('  stop();\n⟦  run();\n...\n}⟧', CODE)).toEqual([2, 3, 4, 5]);
  });

  test('скопированное подчёркивание не сужает место', () => {
    expect(at('+const b = ⟦next()⟧;\n...\n+const c = 3;')).toEqual([2, 3]);
  });

  test('скопированное подчёркивание на несколько строк тоже не сужает место', () => {
    const call = '@@ -0,0 +1 @@\n+const a = 1;\n+return ⟦foo(\n+  bar,\n+  baz)⟧;\n+done();';
    expect(at('+const a = 1;\n+return ⟦foo(\n+  bar,\n+  baz)⟧;\n+done();', call)).toEqual([0, 1, 2, 3, 4]);
    expect(at('return ⟦foo(\n  bar,\n  baz)⟧;\ndone();', call.replace('-0,0 +1', '1').replace(/^\+/gm, ''))).toEqual([1, 2, 3, 4]);
  });

  test('нет цитаты или начала', () => {
    expect(place(DIFF, '\n')).toEqual({ error: 'empty' });
    expect(place(DIFF, '...\n+const c = 3;')).toEqual({ error: 'empty' });
    expect(findPlace([], ['x'])).toEqual({ error: 'not-found', start: 'x' });
  });

  test('многоточие с отступом — это код', () => {
    expect(at('def f():\n    ...\n...\nb = 2', '@@ 1 @@\ndef f():\n    ...\na = 1\nb = 2')).toEqual([0, 1, 2, 3]);
  });
});

test.describe('кусок', () => {
  test('имя или выражение, которое в файле одно', () => {
    expect(pieces(CODE, 'stop')).toEqual([[1, 2, 6]]);
    expect(pieces(DIFF, 'a, b')).toEqual([[6, 4, 8]]);
    expect(pieces(CODE, '  stop()')).toEqual([[1, 2, 8]]);
  });

  test('имя не ищется внутри другого имени', () => {
    const code = '@@ 1 @@\nuploadFiles(uploadFile);\nсчётФайлов + $id';
    expect(pieces(code, 'uploadFile')).toEqual([[0, 12, 22]]);
    expect(pieces(code, 'счёт')).toBe('not-found');
    expect(pieces(code, 'id')).toBe('not-found');
  });

  test('повтор, в том числе в одной строке', () => {
    expect(pieces(DIFF, 'const b')).toBe('ambiguous');
    expect(pieces('@@ 1 @@\na + a', 'a')).toBe('ambiguous');
  });

  test('целая строка со знаком и её часть в скобках', () => {
    expect(pieces(DIFF, '-const b = 2;')).toEqual([[1]]);
    expect(pieces(DIFF, '-const ⟦b⟧ = 2;')).toEqual([[1, 6, 7]]);
    expect(pieces(DIFF, '-⟦const b = 2;⟧')).toEqual([[1]]);
    expect(pieces(DIFF, '+⟦run⟧(a, ⟦b⟧);')).toEqual([[6, 0, 3], [6, 7, 8]]);
  });

  test('кусок может сам начинаться со знака', () => {
    const css = '@@ -1,1 +1,2 @@\n .btn {\n+  -webkit-font-smoothing: antialiased;';
    expect(pieces(css, '-webkit-font-smoothing')).toEqual([[1, 2, 24]]);
    expect(pieces(css, '+  -webkit-font-smoothing: antialiased;')).toEqual([[1]]);
  });

  test('повтор строки уточняет соседняя, выше или ниже', () => {
    expect(pieces(CODE, '  stop();\n  ⟦run()⟧;')).toEqual([[2, 2, 7]]);
    expect(pieces(CODE, '  ⟦run()⟧;\n  stop();')).toEqual([[0, 2, 7]]);
    expect(pieces(CODE, '  stop();\n⟦  run();⟧')).toEqual([[2]]);
  });

  test('несколько строк', () => {
    expect(pieces(DIFF, '+const b = next();\n...\n+run(a, b);')).toEqual([[2, 3, 6]]);
    expect(pieces(CODE, '  stop();\n...\n  stop(1);')).toBe('not-found');
    expect(pieces(CODE, '  run();\n...\n}')).toBe('ambiguous');
  });

  test('несколько строк с середины первой до середины последней', () => {
    expect(pieces(DIFF, '+const b = ⟦next();\n...\n+run(a, b)⟧;')).toEqual([[2, 10, 9]]);
    expect(findPieces(linesOf(DIFF), quoteOf('+const b = ⟦next();\n...\n+run(a, b)⟧;')).pieces).toEqual([{ lines: [2, 3, 6], part: { from: 10, to: 9 } }]);
    expect(pieces(CODE, '  stop⟦();\n  run()⟧;')).toEqual([[1, 6, 7]]);
    // Ровный край с одной стороны не мешает неровному с другой.
    expect(pieces(CODE, '⟦  stop();\n  run()⟧;')).toEqual([[1, 0, 7]]);
    expect(pieces(CODE, '  stop⟦();\n  run();⟧')).toEqual([[1, 6, 8]]);
    // Отступ перед скобкой не делает кусок частью строки.
    expect(pieces(CODE, '  ⟦stop();\n  run();⟧')).toEqual([[1, 2]]);
  });

  test('скопированное подчёркивание не считается отметкой', () => {
    expect(pieces(CODE, '  ⟦save⟧(x);')).toEqual([[3]]);
    expect(pieces(CODE, '  save(⟦x⟧);')).toEqual([[3, 7, 8]]);
  });

  test('скобки из самого кода пишутся с чертой в коде и в цитате', () => {
    const code = '@@ 1 @@\nconst re = /\\⟦([^\\⟦\\⟧]*)\\⟧/g;\nrun();';
    expect(linesOf(code)[0]).toMatchObject({ text: 'const re = /⟦([^⟦⟧]*)⟧/g;', marks: [] });
    expect(pieces(code, '/\\⟦([^\\⟦\\⟧]*)\\⟧/g')).toEqual([[0, 11, 24]]);
    expect(pieces(code, 'const re = ⟦/\\⟦([^\\⟦\\⟧]*)\\⟧/⟧g;')).toEqual([[0, 11, 23]]);
  });

  test('нет цитаты', () => {
    expect(pieces(CODE, '')).toBe('empty');
    expect(pieces(CODE, '⟦⟧')).toBe('empty');
  });
});
