import { test, expect } from '@playwright/test';
import { findFile, readFiles, showsStatuses } from '../../src/walk/files';

/**
 * Раздел файла в том виде, в каком его отдаёт разбор блока. Код передаётся текстом:
 * заголовки `@@ -a,b +c,d @@` и `@@ N @@` становятся заголовками, остальное строками.
 */
function raw(path, code = '', more = {}) {
  const line = more.line ?? 1;
  return {
    path, line, was: '', status: '', lang: '', mark: '', markBlue: '', note: '', problems: [],
    ...more,
    code: code === '' ? [] : code.split('\n').map((text, i) => header(text, line + 1 + i) ?? { text, line: line + 1 + i }),
  };
}

function header(text, line) {
  const number = (value) => (value === undefined ? undefined : Number(value));
  const diff = text.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?: >> (.*))?$/);
  if (diff) {
    const [, oldStart, oldLength, newStart, newLength, label = ''] = diff;
    return { kind: 'diff', oldStart: +oldStart, newStart: +newStart, oldLength: number(oldLength), newLength: number(newLength), label, line };
  }
  const code = text.match(/^@@ (\d+) @@(?: >> (.*))?$/);
  if (code) return { kind: 'code', start: +code[1], label: code[2] ?? '', line };
  const bad = text.match(/^@@ -?(\d+)/);
  return bad && { kind: 'code', start: +bad[1], label: '', line, bad: text };
}

const read = (...args) => readFiles([raw(...args)])[0];
const kinds = (file) => file.problems.map((problem) => problem.kind);

test.describe('куски и строки', () => {
  test('дифф: подпись, знаки, скобки и цитируемый вид строк', () => {
    const file = read('a.ts', '@@ -4,3 +4,3 @@ >> load\n const a = 1;  \n-const b = 2;\n+const b = ⟦next()⟧;\n');
    expect(file.chunks).toEqual([{
      kind: 'diff', oldStart: 4, newStart: 4, label: 'load',
      lines: [
        { type: ' ', text: 'const a = 1;  ', marks: [] },
        { type: '-', text: 'const b = 2;', marks: [] },
        { type: '+', text: 'const b = next();', marks: [{ from: 10, to: 16 }] },
      ],
    }]);
    expect(file.lines.map(({ raw, chunk }) => [raw, chunk])).toEqual([[' const a = 1;', 0], ['-const b = 2;', 0], ['+const b = next();', 0]]);
  });

  test('код как есть: знаки в начале строк остаются кодом', () => {
    const file = read('a.yml', '@@ 10 @@\n- one\n+ two\n@@ 40 @@ >> end\n  three');
    expect(file.chunks.map(({ kind, start, label }) => [kind, start, label])).toEqual([['code', 10, ''], ['code', 40, 'end']]);
    expect(file.lines.map(({ type, raw, chunk }) => [type, raw, chunk])).toEqual([[' ', '- one', 0], [' ', '+ two', 0], [' ', '  three', 1]]);
    expect(file.problems).toEqual([]);
  });

  test('строка без знака считается контекстом, сообщение git о конце файла пропускается', () => {
    const file = read('a.ts', '@@ -1,2 +1,2 @@\nlost\n-a\n\\ No newline at end of file\n+b\n\\ No newline at end of file');
    expect(file.lines.map(({ raw }) => raw)).toEqual([' lost', '-a', '+b']);
    expect(file.problems).toEqual([]);
  });

  test('пустые строки отрезаются только в конце куска, пустая добавленная остаётся', () => {
    const file = read('a.ts', '@@ 1 @@\na\n\nb\n\n\n@@ -20 +20 @@\n-a\n+\n \n');
    expect(file.lines.map(({ type, text }) => type + text)).toEqual([' a', ' ', ' b', '-a', '+']);
  });

  test('файл без кода', () => {
    const file = read('a.css', '', { status: 'added', lang: 'css', note: 'Стили' });
    expect(file).toMatchObject({ status: 'added', lang: 'css', note: 'Стили', chunks: [], lines: [], problems: [] });
  });

  test('без заголовка код показан с номера 1', () => {
    const file = read('a.ts', '\nconst x = 1;\nconst y = 2;');
    expect(file.chunks).toMatchObject([{ kind: 'code', start: 1 }]);
    expect(file.lines).toHaveLength(2);
    expect(file.problems).toEqual([{ kind: 'no-header', line: 3, text: 'const x = 1;', chunk: 0 }]);
  });

  test('строки git перед заголовком пропускаются', () => {
    const git = 'diff --git a/a.ts b/b.ts\nsimilarity index 90%\nrename from a.ts\nrename to b.ts\nindex 1a2b3c4..5d6e7f8 100644\n--- a/a.ts\n+++ b/b.ts';
    const file = read('b.ts', `${git}\n@@ -1 +1 @@\n-a\n+b`);
    expect(file.lines).toHaveLength(2);
    expect(file.problems).toEqual([]);
  });

  test('испорченный заголовок: номера от первого числа, у диффа знаки читаются', () => {
    const code = read('a.ts', '@@ 5-9 @@\nx');
    expect(code.chunks).toMatchObject([{ kind: 'code', start: 5 }]);
    expect(code.problems).toEqual([{ kind: 'bad-header', line: 2, text: '@@ 5-9 @@', chunk: 0 }]);
    const diff = read('a.ts', '@@ -5 @@\n-x\n+y\n@@ -20,1 +25,1 @@\n-x\n+y');
    expect(diff.chunks[0]).toMatchObject({ kind: 'diff', oldStart: 5, newStart: 5, lines: [{ type: '-' }, { type: '+' }] });
    expect(kinds(diff)).toEqual(['bad-header']);
  });

  test('дифф и код в одном файле', () => {
    const file = read('a.ts', '@@ -1 +1 @@\n-a\n+b\n@@ 40 @@\nx');
    expect(file.chunks.map(({ kind }) => kind)).toEqual(['diff', 'code']);
    expect(kinds(file)).toEqual(['mixed-kinds']);
  });
});

test.describe('вывод статуса', () => {
  const cases = [
    ['есть прежний путь', 'renamed', '@@ -0,0 +1,1 @@\n+a', { was: 'old.ts' }],
    ['прежний путь без кода', 'renamed', '', { was: 'old.ts' }],
    ['старая версия пуста', 'added', '@@ -0,0 +1,1 @@\n+a'],
    ['новая версия пуста', 'deleted', '@@ -1,1 +0,0 @@\n-a'],
    ['вставка без контекста в существующий файл', 'modified', '@@ -14,0 +15,1 @@\n+a'],
    ['удаление без контекста', 'modified', '@@ -14,1 +13,0 @@\n-a'],
    ['старая версия пуста не во всех кусках', 'modified', '@@ -0,0 +1,1 @@\n+a\n@@ -5,1 +6,1 @@\n-b\n+c'],
    ['код рядом с диффом не учитывается', 'added', '@@ -0,0 +1,1 @@\n+a\n@@ 40 @@\nx'],
    ['в диффе только контекст', null, '@@ -5,1 +5,1 @@\n a'],
    ['код без диффа', null, '@@ 1 @@\nx'],
    ['нет кода', null, ''],
  ];
  for (const [name, status, code, more] of cases) {
    test(`${name}: ${status}`, () => expect(read('a.ts', code, more).status).toBe(status));
  }

  test('названный статус важнее выведенного', () => {
    expect(read('a.ts', '@@ -0,0 +1,1 @@\n+a', { status: 'modified' })).toMatchObject({ status: 'modified', problems: [] });
  });

  test('неизвестное слово: сообщение, а статус выводится', () => {
    const file = read('a.ts', '@@ -0,0 +1,1 @@\n+a', { status: 'new' });
    expect(file.status).toBe('added');
    expect(file.problems).toEqual([{ kind: 'bad-status', line: 1, text: 'new' }]);
  });
});

test.describe('противоречия статуса', () => {
  const changed = '@@ -1 +1 @@\n-a\n+b';
  const context = '@@ -1 +1 @@\n a';
  const added = '@@ -0,0 +1,1 @@\n+a';
  const deleted = '@@ -1,1 +0,0 @@\n-a';
  const conflicts = [
    ['added', 'удалённые строки', deleted],
    ['added', 'контекст', context],
    ['deleted', 'добавленные строки', added],
    ['deleted', 'контекст', context],
    ['unchanged', 'добавленные строки', added],
    ['unchanged', 'удалённые строки', deleted],
    ['renamed', 'нет прежнего пути', changed],
  ];
  for (const [status, name, code] of conflicts) {
    test(`${status}: ${name}`, () => {
      expect(read('a.ts', code, { status })).toMatchObject({ status, problems: [{ kind: 'status-conflict', line: 1, status }] });
    });
  }

  const fine = [
    ['added', 'только добавленные', added],
    ['added', 'код как есть', '@@ 1 @@\nx'],
    ['added', 'перенос строки в конце — не контекст', added + '\n'],
    ['deleted', 'только удалённые', deleted],
    ['deleted', 'пустой контекст в конце отрезан', '@@ -1 +0 @@\n-a\n '],
    ['unchanged', 'только контекст', context],
    ['modified', 'только добавленные', added],
    ['renamed', 'есть прежний путь', changed, { was: 'old.ts' }],
  ];
  for (const [status, name, code, more] of fine) {
    test(`${status} не противоречит: ${name}`, () => expect(read('a.ts', code, { status, ...more })).toMatchObject({ status, problems: [] }));
  }
});

test.describe('длина куска', () => {
  const length = (code) => read('a.ts', code).problems.filter(({ kind }) => kind === 'hunk-length');

  test('строка потеряна', () => {
    expect(length('@@ -1,3 +1,3 @@\n a\n-b\n+c')).toEqual([{ kind: 'hunk-length', line: 2, chunk: 0, declared: [3, 3], actual: [2, 2] }]);
  });
  test('строка лишняя', () => {
    expect(length('@@ -1,1 +1,1 @@\n-b\n+c\n+d')).toMatchObject([{ declared: [1, 1], actual: [1, 2] }]);
  });
  test('в сообщении номер именно того куска', () => {
    expect(length('@@ -1,1 +1,1 @@\n-a\n+b\n@@ -9,2 +9,2 @@\n-a\n+b')).toMatchObject([{ chunk: 1, line: 5 }]);
  });
  test('пустой контекст в конце засчитан, хотя из кода он отрезан', () => {
    const file = read('a.ts', '@@ -1,3 +1,3 @@\n-b\n+c\n \n ');
    expect(file.lines).toHaveLength(2);
    expect(file.problems).toEqual([]);
  });
  test('из строк без единого символа засчитано столько, сколько не хватает', () => {
    expect(length('@@ -1,2 +1,2 @@\n-b\n+c\n\n')).toEqual([]);
    expect(length('@@ -1,1 +1,1 @@\n-b\n+c\n\n')).toEqual([]);
    expect(length('@@ -1,4 +1,4 @@\n-b\n+c\n\n')).toHaveLength(1);
  });
  test('пустая строка не восполняет потерянную изменённую', () => {
    expect(length('@@ -1,1 +1,2 @@\n-b\n+c\n')).toHaveLength(1);
  });
  test('опущенная длина не проверяется, а указанная проверяется и одна', () => {
    expect(length('@@ -1 +1 @@\n-b\n+c\n+d')).toEqual([]);
    expect(length('@@ -1 +1,2 @@\n-b\n+c\n+d')).toEqual([]);
    expect(length('@@ -1 +1,2 @@\n-b\n-b\n+c\n+d')).toEqual([]);
    expect(length('@@ -1 +1,3 @@\n-b\n+c\n+d')).toHaveLength(1);
  });

  test('часть удалённого или нового файла: длина одной стороны нулевая, другая не указана', () => {
    const gone = read('a.ts', '@@ -5 +0,0 @@\n-b\n-c\n\n@@ -20 +0,0 @@\n-d\n', { note: 'Показаны две части.' });
    expect(gone.problems).toEqual([]);
    expect(gone.status).toBe('deleted');
    const fresh = read('a.ts', '@@ -0,0 +36 @@\n+b\n+c\n', { note: 'Показан конец.' });
    expect(fresh.problems).toEqual([]);
    expect(fresh.status).toBe('added');
    expect(kinds(read('a.ts', '@@ -0,0 +1 @@\n+b\nc\n'))).toContain('hunk-length');
  });

  test('если длин нет, о потерянном знаке говорит сама строка', () => {
    const file = read('a.ts', '@@ -8 +8 @@\n a\nмусор\n-b\n+c\n');
    expect(file.problems).toEqual([{ kind: 'no-sign', line: 4, chunk: 0, text: 'мусор' }]);
    expect(kinds(read('a.ts', '@@ -1,2 +1,2 @@\na\n-b\n+c\n'))).toEqual([]);
  });
});

test.describe('пропуск изменений', () => {
  const skipped = (code, more) => read('a.ts', code, more).problems.filter(({ kind }) => kind === 'changes-skipped');

  test('в версиях пропущено разное число строк', () => {
    expect(skipped('@@ -1,1 +1,1 @@\n-b\n+c\n@@ -10,1 +15,1 @@\n-x\n+y')).toEqual([{ kind: 'changes-skipped', line: 5, chunk: 1 }]);
  });
  test('сдвиг от предыдущего куска пропуском не считается', () => {
    expect(skipped('@@ -1,1 +1,3 @@\n-b\n+c\n+d\n+e\n@@ -10,1 +12,1 @@\n-x\n+y')).toEqual([]);
  });
  test('над первым куском', () => {
    expect(skipped('@@ -10,1 +15,1 @@\n-x\n+y')).toMatchObject([{ chunk: 0 }]);
    expect(skipped('@@ -10,1 +10,1 @@\n-x\n+y')).toEqual([]);
  });
  test('куски, пустые в одной из версий', () => {
    expect(skipped('@@ -14,0 +15,2 @@\n+a\n+b\n@@ -20,1 +21,0 @@\n-c')).toEqual([]);
    expect(skipped('@@ -0,0 +1,2 @@\n+a\n+b\n@@ -0,0 +60,1 @@\n+c')).toMatchObject([{ chunk: 1 }]);
  });
  test('заметка к файлу объясняет пропуск', () => {
    expect(skipped('@@ -10,1 +15,1 @@\n-x\n+y', { note: 'Показано не всё' })).toEqual([]);
  });
  test('без длин в заголовке считаются переданные строки', () => {
    expect(skipped('@@ -1 +1 @@\n-b\n+c\n+d\n@@ -10 +11 @@\n-x\n+y')).toEqual([]);
  });
  test('потерянная строка не выглядит ещё и пропуском', () => {
    expect(kinds(read('a.ts', '@@ -1,1 +1,3 @@\n-b\n+c\n@@ -10,1 +12,1 @@\n-x\n+y'))).toEqual(['hunk-length']);
  });
  test('куски не по порядку и повтор куска', () => {
    const one = '@@ -1,1 +1,3 @@\n-b\n+c\n+d\n+e\n';
    const two = '@@ -10,1 +12,1 @@\n-x\n+y\n';
    expect(skipped(two + one)).toEqual([]);
    expect(skipped(one + one + two)).toEqual([]);
  });
});

test('скобки из самого кода без черты заметны, а подчёркивание нет', () => {
  const brackets = (code) => read('a.ts', `@@ 1 @@\n${code}`).problems;
  expect(brackets('ok();\nconst re = /⟦([^⟦⟧]*)⟧/g;\n⟦')).toEqual([{ kind: 'code-brackets', line: 4, text: 'const re = /⟦([^⟦⟧]*)⟧/g;' }]);
  expect(brackets('// метки ⟦…⟧')).toHaveLength(1);
  expect(brackets('// одна ⟦ скобка')).toHaveLength(1);
  expect(brackets('⟦Math.max(⟧a⟦, 0)⟧;\nf(⟦{\n  ...b,\n}⟧);\n\uFDD0…\uFDD1')).toEqual([]);
});

test.describe('цветной фон', () => {
  test('отмечаются только показанные строки', () => {
    const file = read('a.ts', '@@ 10 @@\na\nb\nc\n@@ 40 @@\nd', { mark: '11-12, 40', markBlue: '12-40' });
    expect([...file.mark]).toEqual([11, 12, 40]);
    expect([...file.markBlue]).toEqual([12, 40]);
    expect(file.problems).toEqual([]);
  });
  test('номера, которых здесь нет, и нечитаемые', () => {
    const file = read('a.ts', '@@ 10 @@\na\nb', { mark: '10,11-99999999999,50,x,11-10', markBlue: '9' });
    expect([...file.mark]).toEqual([10, 11]);
    expect(file.problems).toEqual([
      { kind: 'bad-mark', line: 1, word: 'mark', text: '11-99999999999, 50, x, 11-10' },
      { kind: 'bad-mark', line: 1, word: 'mark-blue', text: '9' },
    ]);
  });
  test('к строкам диффа не относится', () => {
    const file = read('a.ts', '@@ -1 +1 @@\n-a\n+b', { mark: '1' });
    expect(file.mark.size).toBe(0);
    expect(kinds(file)).toEqual(['bad-mark']);
  });
});

test.describe('повторённый путь', () => {
  test('один файл на месте первого, код подряд, свойства из первого упоминания, где они есть', () => {
    const files = readFiles([
      raw('src/one.ts', '@@ -1,1 +1,1 @@\n-a\n+b', { line: 1, status: 'modified', problems: [{ kind: 'no-value', line: 1, word: 'was' }] }),
      raw('src/two.ts', '@@ 1 @@\nx', { line: 10 }),
      raw('src/one.ts', '@@ -20,1 +20,1 @@\n-c\n+d', { line: 20, status: 'added', lang: 'tsx', was: 'old.ts', note: 'Заметка', problems: [{ kind: 'no-value', line: 20, word: 'mark' }] }),
    ]);
    expect(files.map(({ path }) => path)).toEqual(['src/one.ts', 'src/two.ts']);
    expect(files[0]).toMatchObject({ status: 'modified', lang: 'tsx', was: 'old.ts', note: 'Заметка' });
    expect(files[0].lines.map(({ raw, chunk }) => [raw, chunk])).toEqual([['-a', 0], ['+b', 0], ['-c', 1], ['+d', 1]]);
    expect(files[0].problems.map(({ kind, line }) => [kind, line])).toEqual([['no-value', 1], ['no-value', 20], ['file-twice', 20]]);
  });

  test('код без заголовка не продолжает кусок первого упоминания', () => {
    const [file] = readFiles([raw('a.ts', '@@ 5 @@\nx'), raw('a.ts', 'y', { line: 10 })]);
    expect(file.chunks.map(({ start }) => start)).toEqual([5, 1]);
    expect(file.problems).toMatchObject([{ kind: 'file-twice' }, { kind: 'no-header', chunk: 1 }]);
  });

  test('фон складывается, потому что относится к коду своего упоминания', () => {
    const [file] = readFiles([raw('a.ts', '@@ 5 @@\nx', { mark: '5' }), raw('a.ts', '@@ 9 @@\ny', { line: 10, mark: '9' })]);
    expect([...file.mark]).toEqual([5, 9]);
    expect(kinds(file)).toEqual(['file-twice']);
  });

  test('./ в начале не делает путь другим, а файлы без пути не склеиваются', () => {
    expect(readFiles([raw('src/a.ts'), raw('./src/a.ts')])).toHaveLength(1);
    expect(readFiles([raw(''), raw('')])).toHaveLength(2);
  });
});

test.describe('findFile', () => {
  const files = readFiles(['one.ts', 'src/a/one.ts', 'lib/a/one.ts', 'src/someone.ts', './web/two.ts'].map((path) => raw(path)));
  const found = (path) => findFile(files, path).map((file) => file.path);

  test('полное совпадение важнее окончания', () => {
    expect(found('one.ts')).toEqual(['one.ts']);
    expect(found('./one.ts')).toEqual(['one.ts']);
  });
  test('окончание из целых имён', () => {
    expect(found('src/a/one.ts')).toEqual(['src/a/one.ts']);
    expect(found('someone.ts')).toEqual(['src/someone.ts']);
    expect(found('meone.ts')).toEqual([]);
    expect(found('c/a/one.ts')).toEqual([]);
    expect(found('two.ts')).toEqual(['./web/two.ts']);
  });
  test('подходит несколько', () => expect(found('a/one.ts')).toEqual(['src/a/one.ts', 'lib/a/one.ts']));
  test('нет такого или путь пуст', () => {
    expect(found('three.ts')).toEqual([]);
    expect(found('')).toEqual([]);
    expect(found('./')).toEqual([]);
  });
});

test.describe('showsStatuses', () => {
  const shows = (...files) => showsStatuses(readFiles(files));
  const code = '@@ 1 @@\nx';

  test('готовый код без статусов или с «не изменён»', () => {
    expect(shows()).toBe(false);
    expect(shows(raw('a.ts', code), raw('b.ts', code, { status: 'unchanged' }))).toBe(false);
  });
  test('хватает одного диффа, прежнего пути или другого статуса', () => {
    expect(shows(raw('a.ts', code), raw('b.ts', '@@ -1 +1 @@\n a'))).toBe(true);
    expect(shows(raw('a.ts', code, { status: 'unchanged', was: 'old.ts' }))).toBe(true);
    expect(shows(raw('a.ts', code, { status: 'added' }))).toBe(true);
  });
});
