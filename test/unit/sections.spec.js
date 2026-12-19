import { test, expect } from '@playwright/test';
import { renderMarkdown } from '../../src/walk/markdown';
import { readSections } from '../../src/walk/sections';

const read = (...lines) => readSections(`\n${lines.join('\n')}\n`);
const kinds = (owner) => owner.problems.map((problem) => problem.kind);
const code = (file) => file.code.map((item) => ('kind' in item ? item.kind : item.text));

test('разделы, значения и содержимое', () => {
  const walk = read(
    '@@ part 1 из 2. Доставка', '',
    '@@ file src/a.ts', '@@ status renamed', '@@ was src/b.ts', '@@ lang ts', '@@ mark 3', '@@ mark-blue 4-5',
    '@@ note', '', 'Первая строка.', '', 'Вторая.', '',
    '@@ -1,2 +1,3 @@ >> load', ' a', '+b', '',
    '@@ step Название', '@@ about Описание', '  текст', '', 'ещё',
    '@@ at a.ts', ' a', '...', '+b',
    '@@ ref name a.ts', 'b',
    '@@ summary', 'Итог.',
  );
  expect(walk.title).toBe('1 из 2. Доставка');
  expect(walk.summary).toBe('Итог.');
  expect(walk.problems).toEqual([]);
  expect(walk.files).toEqual([{
    path: 'src/a.ts', line: 3, was: 'src/b.ts', status: 'renamed', lang: 'ts', mark: '3', markBlue: '4-5', note: 'Первая строка.\n\nВторая.', problems: [],
    code: [
      { kind: 'diff', oldStart: 1, oldLength: 2, newStart: 1, newLength: 3, label: 'load', line: 15 },
      { text: ' a', line: 16 }, { text: '+b', line: 17 }, { text: '', line: 18 },
    ],
  }]);
  expect(walk.steps).toEqual([{
    title: 'Название', about: 'Описание', text: '  текст\n\nещё', line: 19, problems: [],
    places: [{ path: 'a.ts', line: 24, lines: [' a', '...', '+b'] }],
    refs: [{ name: 'name', path: 'a.ts', line: 28, lines: ['b'] }],
  }]);
});

test('короткий текст в строке раздела и продолжение текста после места', () => {
  const walk = read('@@ file a.ts', '@@ note Одна строка.', '@@ note', 'Другая.', '@@ step Ш', '@@ at a.ts', 'x', '@@ text После места.', '@@ summary Итог.');
  expect(walk.files[0].note).toBe('Одна строка.\n\nДругая.');
  expect(walk.steps[0].text).toBe('После места.');
  expect(walk.steps[0].places[0].lines).toEqual(['x']);
  expect(walk.summary).toBe('Итог.');
});

test('заголовки кода: без длин, без закрывающих @@ и с текстом git', () => {
  const walk = read('@@ file a.ts', '@@ -124 +0,0 @@', '@@ -1,2 +3,4', '@@ -5 +6 @@ function load() {', '@@ 27 @@ >> CartSummary › return', '@@ 30');
  expect(walk.files[0].code).toEqual([
    { kind: 'diff', oldStart: 124, oldLength: undefined, newStart: 0, newLength: 0, label: '', line: 2 },
    { kind: 'diff', oldStart: 1, oldLength: 2, newStart: 3, newLength: 4, label: '', line: 3 },
    { kind: 'diff', oldStart: 5, oldLength: undefined, newStart: 6, newLength: undefined, label: '', line: 4 },
    { kind: 'code', start: 27, label: 'CartSummary › return', line: 5 },
    { kind: 'code', start: 30, label: '', line: 6 },
  ]);
});

test('подпись читается и без закрывающих @@, а текст git вместо неё пропускается', () => {
  const labels = (...headers) => read('@@ file a.ts', ...headers).files[0].code.map(({ oldStart, newStart, start, label }) => [oldStart ?? start, newStart, label]);
  expect(labels('@@ -10,2 +20,3 >> подпись', '@@ -10 +20 @@ >> b', '@@ -10 +20 @@ int f() {', '@@ 30 >> c'))
    .toEqual([[10, 20, 'подпись'], [10, 20, 'b'], [10, 20, ''], [30, undefined, 'c']]);
});

test('скобки из самого текста видны во всех значениях разделов', () => {
  const walk = read('@@ file src/\\⟦id\\⟧.ts', '@@ was \\⟦old\\⟧.ts', '@@ 1 @@ >> \\⟦f\\⟧', 'x', '@@ step \\⟦Ш\\⟧', '@@ at \\⟦id\\⟧.ts', 'x', '@@ summary Итог \\⟦и\\⟧');
  expect(walk.files[0]).toMatchObject({ path: 'src/⟦id⟧.ts', was: '⟦old⟧.ts' });
  expect(walk.files[0].code[0].label).toBe('⟦f⟧');
  expect(walk.steps[0]).toMatchObject({ title: '⟦Ш⟧', places: [{ path: '⟦id⟧.ts' }] });
  expect(renderMarkdown(walk.summary)).toBe('<p>Итог ⟦и⟧</p>\n');
});

test('непрочитанный заголовок передаётся целиком, чтобы о нём можно было сообщить', () => {
  const [header] = read('@@ file a.ts', '@@ 5-9 @@ >> load', 'x').files[0].code;
  expect(header).toEqual({ kind: 'code', start: 5, label: '', line: 2, bad: '@@ 5-9 @@ >> load' });
});

test('двоеточие, регистр, пропущенный пробел и закрывающие @@ не мешают прочитать слово', () => {
  const walk = read('@@ File: src/a.ts @@', '@@step Название @@');
  expect(walk.files[0].path).toBe('src/a.ts');
  expect(walk.steps[0].title).toBe('Название');
  expect([...walk.problems, ...walk.files[0].problems, ...walk.steps[0].problems]).toEqual([]);
});

test.describe('непонятные строки не пропадают', () => {
  test('опечатка читается как ближайшее слово, и об этом сказано', () => {
    const walk = read('@@ file a.ts', '@@ stpe Шаг', 'текст', '@@ at a.ts', 'x');
    expect(walk.steps[0]).toMatchObject({ title: 'Шаг', text: 'текст', problems: [{ kind: 'typo', line: 2, text: '@@ stpe Шаг', word: 'step' }] });
    expect(walk.steps[0].places).toHaveLength(1);
  });

  test('неизвестное слово забирает строки под собой и не портит соседний раздел', () => {
    const walk = read('@@ step Ш', 'текст', '@@ comment', 'пропажа', '', '@@ at a.ts', 'x');
    expect(walk.steps[0].text).toBe('текст');
    expect(walk.steps[0].problems).toEqual([{ kind: 'unknown-word', line: 3, text: '@@ comment', body: 'пропажа' }]);
  });

  test('слово не на своём месте', () => {
    const walk = read('@@ status added', '@@ step Ш', '@@ note Заметка');
    expect(walk.problems).toEqual([{ kind: 'misplaced-word', line: 1, text: '@@ status added', body: '' }]);
    expect(kinds(walk.steps[0])).toEqual(['misplaced-word']);
  });

  test('строки вне разделов: первая и сколько их', () => {
    const walk = read('Привет', '@@ part Имя', 'раз', '', 'два', '@@ file a.ts');
    expect(walk.problems).toEqual([{ kind: 'stray', line: 1, text: 'Привет', count: 1 }, { kind: 'stray', line: 3, text: 'раз', count: 2 }]);
  });

  test('мусор с @@ без пробела: в диффе это сообщение, в тексте и коде как есть обычная строка', () => {
    const walk = read('@@ file a.ts', '@@ -1,1 +1,1 @@', '-a', '+b', '', '@@file_removed', '@@ file b.rb', '@@ 1 @@', '@@count = 0', '@@file = nil', '@@ step Ш', '@@file_removed');
    expect(walk.files[0].problems).toEqual([{ kind: 'unknown-word', line: 6, text: '@@file_removed', body: '' }]);
    expect(code(walk.files[1])).toEqual(['code', '@@count = 0', '@@file = nil']);
    expect(walk.steps[0].text).toBe('@@file_removed');
  });

  test('повтор и пустое значение', () => {
    const walk = read('@@ part А', '@@ part Б', '@@ file', '@@ status', '@@ status added', '@@ status deleted', '@@ step', '@@ about');
    expect(walk.title).toBe('А');
    expect(walk.problems).toEqual([{ kind: 'repeated-word', line: 2, word: 'part' }]);
    expect(walk.files[0].status).toBe('added');
    expect(walk.files[0].problems).toEqual([
      { kind: 'no-value', line: 3, word: 'file' }, { kind: 'no-value', line: 4, word: 'status' }, { kind: 'repeated-word', line: 6, word: 'status' },
    ]);
    expect(walk.steps[0].problems).toEqual([{ kind: 'no-value', line: 8, word: 'about' }]);
  });

  test('заголовок кода среди текста шага остаётся в тексте', () => {
    const [step] = read('@@ step Ш', 'до', '@@ -1 +1 @@', 'после').steps;
    expect(step.text).toBe('до\n@@ -1 +1 @@\nпосле');
    expect(kinds(step)).toEqual(['header-in-text']);
  });
});

test.describe('вся часть', () => {
  test('шаги не прочитаны', () => {
    expect(kinds(read('@@ file a.ts', '@@ chapter Раз', 'текст', '@@ at a.ts', 'x'))).toEqual(['steps-unreadable']);
  });

  test('итог без шагов', () => {
    expect(read('@@ file a.ts', '@@ summary', 'Итог.').problems).toEqual([{ kind: 'summary-without-steps', line: 2 }]);
  });

  test('нет ни шагов, ни файлов', () => {
    expect(read('@@ part Имя').problems).toEqual([{ kind: 'empty-part', line: 1, summary: false }]);
    expect(read('@@ summary', 'Итог.').problems).toEqual([{ kind: 'empty-part', line: 1, summary: true }]);
    expect(kinds(readSections(''))).toEqual(['empty-part']);
  });
});

test.describe('блоки кода Markdown', () => {
  test('заголовки диффа и неизвестные слова внутри них — текст', () => {
    const [file] = read('@@ file a.ts', '@@ note', 'Было:', '  ~~~diff', '@@ -1 +1 @@', '@@ foo', '  ~~~', 'конец', '@@ 1 @@', 'x').files;
    expect(file.note).toBe('Было:\n  ~~~diff\n@@ -1 +1 @@\n@@ foo\n  ~~~\nконец');
    expect(code(file)).toEqual(['code', 'x']);
    expect(file.problems).toEqual([]);
  });

  test('пример обычного блока виджета в тексте шага', () => {
    const [step] = read('@@ step Ш', '@@ text', '```html', '<script type="text/x-code" data-file="src/a.ts">', '@@ 1 @@', 'const a = 1;', '<\\/script>', '```', 'дальше').steps;
    expect(step.text).toBe('```html\n<script type="text/x-code" data-file="src/a.ts">\n@@ 1 @@\nconst a = 1;\n</script>\n```\nдальше');
    expect(step.problems).toEqual([]);
  });

  test('незакрытый блок не съедает следующие шаги', () => {
    const walk = read('@@ step 1', '```ts', 'x', '@@ step 2', 'y', '```', 'z', '```');
    expect(walk.steps.map(({ title, text }) => [title, text])).toEqual([['1', '```ts\nx'], ['2', 'y\n```\nz\n```']]);
  });

  test('слово формата внутри блока пишется с чертой', () => {
    const [step] = read('@@ step 1', '````', '```', '\\@@ step Пример', '```', '````').steps;
    expect(step.text).toContain('\n@@ step Пример\n');
  });
});

test.describe('экранирование', () => {
  const lines = (...source) => code(read('@@ file a.txt', '@@ 1 @@', ...source).files[0]).slice(1);

  test('перед \\u, /script и @@ убирается одна черта', () => {
    expect(lines(String.raw`'\\u00a0'`, String.raw`/\\\\\u/g`, String.raw`<\/script>`, String.raw`"<\\/SCRIPT>"`, String.raw`\@@ step x`, String.raw`\\@@ y`))
      .toEqual([String.raw`'\u00a0'`, String.raw`/\\\\u/g`, '</script>', String.raw`"<\/SCRIPT>"`, '@@ step x', String.raw`\@@ y`]);
  });

  test('любое число черт можно записать: прибавить одну и прочитать обратно', () => {
    for (let n = 1; n < 7; n++) {
      const slashes = '\\'.repeat(n);
      expect(lines(`a${slashes}\\u0041`)).toEqual([`a${slashes}u0041`]);
    }
  });

  test('остальные черты не трогаются', () => {
    const text = String.raw`a\n \\d C:\\temp \[x]`;
    expect(lines(text)).toEqual([text]);
  });

  test('CRLF, переносы у тегов и пустые строки', () => {
    const walk = readSections('\r\n@@ file a.txt\r\n@@ 1 @@\r\na\r\n\r\nb\r\n');
    expect(code(walk.files[0])).toEqual(['code', 'a', '', 'b']);
  });

  test('служебная строка с отступом не узнаётся и остаётся в содержимом', () => {
    expect(read('@@ step Ш', ' @@ at a.ts').steps[0]).toMatchObject({ text: ' @@ at a.ts', places: [] });
  });
});
