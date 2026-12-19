import { test, expect } from '@playwright/test';
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { readWalk } from '../../src/walk/model';
import { isQuiet, problemMessage } from '../../src/walk/problems';

const ONE = `@@ file src/a/one.ts
@@ status modified
@@ -1,4 +1,5 @@ >> load
 const a = 1;
-const b = 2;
+const b = ⟦next()⟧;
+const c = 3;
   run();
   run();
`;
const TWO = `@@ file src/b/two.ts
@@ 10 @@
  run();
  stop();
@@ 40 @@ >> end
  run();
}
`;
const read = (text) => readWalk(`\n${text}\n`);
const kinds = (text) => read(text).problems.map(({ kind }) => kind);
const noText = (quote) => at(quote).replace('\nтекст\n', '\n');
/** Шаг с одним местом и шаг с фразой x и её куском на двух файлах. */
const at = (quote, file = 'one.ts') => `${ONE}${TWO}@@ step Шаг\nтекст\n@@ at ${file}\n${quote}`;
const ref = (quote, file = 'two.ts', text = '⟦фраза⟧(x)') => `${ONE}${TWO}@@ step Шаг\n${text}\n@@ at one.ts\n const a = 1;\n@@ at two.ts\n  stop();\n@@ ref x ${file}\n${quote}`;

test('часть целиком: места, куски, итог и файлы без шагов', () => {
  const { part, problems } = read(`@@ part 1 из 2. Имя\n${ONE}${TWO}@@ file c.css\n@@ status added\n@@ note Стили\n`
    + '@@ step Слайд\nтекст\n@@ step Шаг\n@@ about Описание\n⟦Замена⟧(b) и ⟦вызов⟧(stop)\n@@ at one.ts\n-const b = 2;\n...\n+const c = 3;\n@@ at two.ts\n  stop();\n'
    + '@@ at one.ts\n const a = 1;\n@@ ref b one.ts\n-const ⟦b⟧ = 2;\n@@ ref b one.ts\n+const b = next();\n@@ ref stop\nstop()\n@@ summary\nИтог');
  expect(problems).toEqual([]);
  expect(part).toMatchObject({ title: '1 из 2. Имя', summary: 'Итог', hasSummary: true, showStatuses: true });
  expect(part.rest.map(({ path }) => path)).toEqual(['c.css']);
  expect(part.steps.map(({ slide }) => slide)).toEqual([true, false]);
  const [, step] = part.steps;
  expect(step.files.map(({ path, places }) => [path, places.map(({ lines }) => lines)])).toEqual([['src/a/one.ts', [[1, 2, 3], [0]]], ['src/b/two.ts', [[1]]]]);
  expect([...step.pieces].map(([name, pieces]) => [name, pieces.map(({ file, lines, part }) => [file.path, lines, part])])).toEqual([
    ['b', [['src/a/one.ts', [1], { from: 6, to: 7 }], ['src/a/one.ts', [2], undefined]]],
    ['stop', [['src/b/two.ts', [1], { from: 2, to: 8 }]]],
  ]);
});

test('итога нет, если нет ни текста, ни файлов без шагов', () => {
  expect(read(`${ONE}@@ step Ш\nт\n@@ at one.ts\n const a = 1;`).part.hasSummary).toBe(false);
  expect(read(ONE).part.hasSummary).toBe(false);
});

// Каждый случай — данные и все проблемы, которые в них должны найтись.
const CASES = {
  'файла нет': [at('x', 'three.ts'), ['file-missing']],
  'путь подходит нескольким файлам': [`${ONE}@@ file lib/a/one.ts\n@@ 1 @@\nx\n@@ step Ш\nт\n@@ at a/one.ts\nx`, ['file-ambiguous']],
  'полное совпадение пути важнее': [`${ONE}@@ file one.ts\n@@ 1 @@\nx\n@@ step Ш\nт\n@@ at one.ts\nx`, []],
  'место в файле без кода': ['@@ file a.css\n@@ status added\n@@ note Стили\n@@ step Ш\nт\n@@ at a.css\n.x {', ['no-code']],
  'заголовок есть, а строк под ним нет': ['@@ file a.ts\n@@ 1 @@\n\n@@ step Ш\nт\n@@ at a.ts\nx', ['no-code']],
  'начало не найдено': [at('+const b = next(1);'), ['place-not-found']],
  'начало встречается несколько раз': [at('   run();'), ['place-ambiguous']],
  'конца после начала нет': [at('-const b = 2;\n...\n-const z = 2;'), ['place-no-end']],
  'место через пропуск': [at('  stop();\n...\n}', 'two.ts'), []],
  'место без цитаты': [at(''), ['place-empty']],
  'дифф и код в одном файле': [`${ONE}@@ 100 @@\nconst z = 1;`, ['mixed-kinds']],
  'статус не назван и не выводится': ['@@ file a.ts\n@@ 1 @@\nx', []],
  'статус противоречит коду': ['@@ file a.ts\n@@ status added\n@@ -1,1 +1,1 @@\n-a\n+b', ['status-conflict']],
  'переименован без прежнего пути': ['@@ file a.ts\n@@ status renamed\n@@ 1 @@\nx', ['status-conflict']],
  'выдуманный статус': ['@@ file a.ts\n@@ status new\n@@ -0,0 +1,1 @@\n+a', ['bad-status']],
  'потеряна строка': ['@@ file a.ts\n@@ -1,3 +1,3 @@\n a\n-b\n+c', ['hunk-length']],
  'пропуск изменений без заметки': ['@@ file a.ts\n@@ -1,1 +1,1 @@\n-b\n+c\n@@ -10,1 +15,1 @@\n-x\n+y', ['changes-skipped']],
  'пропуск изменений с заметкой': ['@@ file a.ts\n@@ note Не всё\n@@ -1,1 +1,1 @@\n-b\n+c\n@@ -10,1 +15,1 @@\n-x\n+y', []],
  'части удалённого файла без длин': ['@@ file a.ts\n@@ status deleted\n@@ note Не всё\n@@ -24 +0,0 @@\n-b\n-c\n@@ -90 +0,0 @@\n-x', []],
  'файл назван дважды': [`${ONE}${ONE.replace('-1,4 +1,5', '-20,4 +21,5')}`, ['file-twice']],
  'нет заголовка кода': ['@@ file a.ts\nconst x = 1;', ['no-header']],
  'диапазон вместо номера': ['@@ file a.ts\n@@ 5-9 @@\nx', ['bad-header']],
  'скобки из кода без черты': ['@@ file a.ts\n@@ 1 @@\nx(/[⟦⟧]/)', ['code-brackets']],
  'скобки из кода с чертой': ['@@ file a.ts\n@@ 1 @@\nx(/[\\⟦\\⟧]/)', []],
  'фон мимо показанных строк': [`@@ file a.ts\n@@ mark 2,99\n@@ 1 @@\nx\ny`, ['bad-mark']],
  'шаги не прочитаны': [`${ONE}@@ chapter Первый\nтекст\n@@ at one.ts\n const a = 1;`, ['unknown-word', 'misplaced-word', 'steps-unreadable']],
  'итог без шагов': [`${ONE}@@ summary\nитог`, ['summary-without-steps']],
  'нет ни шагов, ни файлов': ['@@ part Имя', ['empty-part']],
  'у шага и части нет названия': [`${ONE}@@ step\nтекст`, []],
  'текст шага стоит после места': [noText('+const c = 3;\n\nЗдесь появляется третья константа.'), ['text-after-quote']],
  'свой текст есть, под местом ещё один': [at('+const c = 3;\n\nЗдесь появляется третья константа.'), ['place-not-found']],
  'свой текст есть, под куском ещё один': [ref('stop\nЗдесь о нём.'), ['ref-not-found', 'text-in-quote']],
  'свой текст есть, под куском ещё один с его фразой': [ref('stop\nЗдесь ⟦о нём⟧(x).'), ['text-after-quote']],
  'свой текст есть, под куском что-то непонятное': [ref('stop\n\nSee below'), ['ref-not-found', 'text-in-quote']],
  'текст вместо цитаты': [noText('Здесь всё сказано одним длинным предложением.'), ['place-empty', 'text-after-quote']],
  'у шага нет текста, а цитата не нашлась': [`${ONE}@@ step Ш\n@@ at one.ts\n const a = 1;\n@@ ref x\n+const c = 3;\nSee below`, ['ref-not-found', 'ref-without-phrase', 'text-missing']],
  'имя фразы в другом регистре': [ref('stop', 'two.ts', '⟦фраза⟧(X)'), []],
  'имя в другом регистре подходит двум кускам': [`${ref('stop', 'two.ts', '⟦фраза⟧(Xy) ⟦а⟧(x)')}\n@@ ref xy\nstop\n@@ ref xY\nsave`.replace('save', 'end'), ['phrase-without-ref', 'ref-not-found', 'ref-without-phrase', 'ref-without-phrase']],

  'кусок не найден': [ref('sto'), ['ref-not-found']],
  'кусок повторяется': [ref('run()'), ['ref-ambiguous']],
  'кусок без файла, нашёлся в одном': [ref('stop', ''), []],
  'кусок без файла, есть в двух': [ref('run', ''), ['ref-ambiguous']],
  'кусок без цитаты': [ref(''), ['ref-empty']],
  'файла для куска нет': [ref('x', 'c.ts'), ['ref-file-missing']],
  'файл для куска не на этом шаге': [`${ONE}${TWO}@@ step Ш\n⟦ф⟧(x)\n@@ at one.ts\n const a = 1;\n@@ ref x two.ts\nstop`, ['ref-file-not-on-step']],
  'у куска нет имени': [`${ONE}@@ step Ш\nт\n@@ at one.ts\n const a = 1;\n@@ ref\nnext`, ['ref-name']],
  'фраза без куска': [`${ONE}@@ step Ш\n⟦ф⟧(y)\n@@ at one.ts\n const a = 1;`, ['phrase-without-ref']],
  'кусок без фразы': [ref('stop', 'two.ts', 'нет'), ['ref-without-phrase']],
  'фраза без имени': [ref('stop', 'two.ts', '⟦а⟧ и ⟦б⟧(x)'), ['phrase-without-name']],
  'фраза внутри обратных кавычек': [ref('stop', 'two.ts', '`⟦а⟧(x)`'), ['ref-without-phrase']],
  'одинаковые фразы': [ref('stop', 'two.ts', '⟦тут⟧(x) и ⟦тут⟧(x)'), []],
  'фразы там, где кода нет': [`@@ file a.ts\n@@ note ⟦ф⟧(x)\n@@ step Ш\n⟦ф⟧(x)\n@@ ref x\nа\n@@ summary ⟦ф⟧(x)`, ['phrase-outside-step', 'phrase-outside-step', 'phrase-outside-step', 'ref-on-slide']],
};

for (const [name, [text, expected]] of Object.entries(CASES)) {
  test(name, () => expect(kinds(text).sort()).toEqual([...expected].sort()));
}

test.describe('блок оборвался на </script> из своего содержимого', () => {
  const half = `${ONE}@@ step Ш\nтекст\n| В файле | В блоке |\n| `;
  const cut = (after) => readWalk(`\n${half}`, after).problems;

  test('об этом говорит то, что осталось после него', () => {
    const problem = { kind: 'cut-block', line: 13, text: '| В файле | В блоке |\n|' };
    expect(cut('\nдальше\n@@ at one.ts\n const a = 1;\n')).toEqual([problem]);
    expect(cut('` | `&lt;\\/script&gt;` |\n\nПоследний абзац.\n')).toEqual([problem]);
    expect(cut('\nПоследний абзац.\n</script>\n<script src="diff.js"></script>')).toEqual([problem]);
  });

  test('сообщение видно во всей части', () => {
    const { part } = readWalk(`\n${half}`, '\n@@ summary\nИтог');
    expect(part.problems.map(({ kind }) => kind)).toEqual(['cut-block']);
    expect(isQuiet(part.problems[0])).toBe(false);
  });

  test('пример в потерянной половине не скрывает остальное, даже если браузер счёл его блоком', () => {
    expect(cut('\n<script type="text/x-code">\nx\n<\\/script>\n@@ summary\nИтог\n</script>')).toHaveLength(1);
  });

  test('обычное продолжение страницы обрывом не считается', () => {
    for (const after of [
      '', '\n', '\n<script src="diff.js"></script>\n', '<script src="diff.js"></script></div></body>', '<p>Текст</p>', '\nТекст под виджетом, например про @@ step.',
      '\n<script type="text/x-diff" data-file="a.ts">\n@@ -1 +1 @@ >> step\n-a\n+b\n</script>\n<script type="text/x-code">\n@@ 27 @@\n@@count = 0\n</script>',
      '\n<script type="text/x-code" data-file="README.md">\n@@ 1 @@\nПример блока:\n@@ step Название\nтекст\n</script>',
    ]) expect(cut(after), after).toEqual([]);
  });
});

test('шаг с ошибкой слайдом не становится', () => {
  const slide = (text) => read(`${ONE}@@ step Ш\nтекст\n${text}`).part.steps[0].slide;
  expect(slide('')).toBe(true);
  expect(slide('@@ at three.ts\nx')).toBe(false);
  expect(slide('@@ at one.ts')).toBe(false);
  expect(slide('@@ place one.ts\n const a = 1;')).toBe(false);
});

test('ошибка места лежит у своего файла и не мешает остальным местам', () => {
  const [step] = read(`${at('+const b = ⟦next()⟧;\n...\n-нет')}\n@@ at one.ts\n+ нет\n...\n+const c = 3;\n@@ at two.ts\n  stop();`).part.steps;
  expect(step.files.map(({ places }) => places.map(({ lines }) => lines))).toEqual([[[2]], [[1]]]);
  expect(step.files[0].problems).toEqual([
    { kind: 'place-no-end', line: 19, path: 'src/a/one.ts', start: '+const b = ⟦next()⟧;', text: '-нет' },
    { kind: 'place-not-found', line: 23, path: 'src/a/one.ts', text: '+ нет' },
  ]);
});

test('файл с ошибкой места считается названным на шаге', () => {
  expect(read(at('+нет')).part.rest.map(({ path }) => path)).toEqual(['src/b/two.ts']);
});

test.describe('текст шага под цитатой', () => {
  const step = (text) => read(text).part.steps[0];

  test('встаёт в конец текста шага по порядку, а цитаты остаются прежними', () => {
    const { text, files, pieces } = step(`${ONE}${TWO}@@ step Ш\n@@ at two.ts\n  stop();\nСередина, и ⟦фраза⟧(x).\n@@ at one.ts\n-const b = 2;\n...\n+const c = 3;\n\n| а | б |\n| --- | --- |\n@@ ref x two.ts\n  stop();\n\nКонец.\n\n- список`);
    expect(text).toBe('Середина, и ⟦фраза⟧(x).\n\n| а | б |\n| --- | --- |\n\nКонец.\n\n- список');
    expect(files.map(({ places }) => places.map(({ lines }) => lines))).toEqual([[[1]], [[1, 2, 3]]]);
    expect(pieces.get('x')).toMatchObject([{ lines: [1] }]);
  });

  test('узнаётся и без пустой строки', () => {
    for (const line of ['Текст.', '`stop` больше не нужен', '⟦Вызов⟧(x) ниже', '## Итог', '```ts', '| а | б |', '1. Раз', 'This call is not needed any more.']) {
      expect(step(ref(`  stop();\n${line}`, 'two.ts', '')).text, line).toBe(line);
    }
  });

  // У шага есть свой текст, а цитата не находится из-за файла или из-за кода в ней.
  const TRACES = {
    'файла для места нет': ['@@ at нет.css\nQ', 'file-missing'],
    'файл без кода': ['@@ at c.css\nQ', 'no-code'],
    'путь подходит двум файлам': ['@@ at x.ts\nQ', 'file-ambiguous'],
    'начало места не найдено, а текст стоит после многоточия': ['@@ at one.ts\n+нет\n...\n+const c = 3;\nQ', 'place-not-found'],
    'файла для куска нет': ['@@ at one.ts\n const a = 1;\n@@ ref x нет.css\nQ', 'ref-file-missing'],
    'файл для куска не на этом шаге': ['@@ at one.ts\n const a = 1;\n@@ ref x two.ts\nQ', 'ref-file-not-on-step'],
    'кусок в файле без кода': ['@@ at c.css\n@@ ref x c.css\nQ', 'ref-not-found'],
    'путь куска подходит двум файлам': ['@@ at p/x.ts\nx\n@@ at q/x.ts\ny\n@@ ref x x.ts\nQ', 'ref-ambiguous'],
  };
  for (const [name, [quote, kind]] of Object.entries(TRACES)) {
    test(`оставляет след: ${name}`, () => {
      const files = `${ONE}${TWO}@@ file c.css\n@@ status modified\n@@ file p/x.ts\n@@ 1 @@\nx\n@@ file q/x.ts\n@@ 1 @@\ny\n`;
      for (const line of ['Здесь поменялись только отступы карточки.', 'Только отступы', 'Only margins changed', '.card {\n  margin: 0;\n\nТолько отступы']) {
        const { part, problems } = read(`${files}@@ step Ш\nтекст ⟦ф⟧(x)\n${quote.replace('Q', line)}`);
        expect(problems.map((problem) => problem.kind), line).toContain(kind);
        const shown = [...part.steps[0].problems, ...part.steps[0].files.flatMap((file) => file.problems)].filter((problem) => !isQuiet(problem));
        expect(shown.map((problem) => problemMessage(problem).code ?? '').join('\n'), line).toContain(line.split('\n').pop());
      }
      const { part } = read(`${files}@@ step Ш\nтекст ⟦ф⟧(x)\n${quote.replace('Q', 'Здесь ⟦отступы⟧(x) карточки')}\n@@ ref x\n const a = 1;`);
      expect(part.steps[0].text).toBe('текст ⟦ф⟧(x)\n\nЗдесь ⟦отступы⟧(x) карточки');
    });
  }

  test('обычная цитата для файла без кода лишнего сообщения не даёт', () => {
    for (const quote of ['.card {', '+import a from "b";\n+\n+run();', 'import os\nimport sys', '  margin: 0;\n...\n}']) {
      expect(read(`@@ file c.css\n@@ status modified\n@@ step Ш\nтекст\n@@ at c.css\n${quote}`).part.steps[0].problems, quote).toEqual([]);
    }
  });

  test('на слайде текст под куском возвращается, а верная цитата слайд не портит', () => {
    const slide = (quote) => read(`@@ step Ш\nтекст\n@@ ref x\n${quote}`).part.steps[0];
    expect(slide('Отправить')).toMatchObject({ slide: true, text: 'текст', problems: [] });
    expect(slide('save()\nЗдесь о сохранении.')).toMatchObject({ slide: true, text: 'текст\n\nЗдесь о сохранении.' });
    expect(slide('save()\n\nSee below')).toMatchObject({ slide: false, problems: [{ kind: 'text-in-quote' }] });
  });

  test('если у шага есть свой текст, нужна фраза с именем куска, зато берётся весь хвост', () => {
    expect(step(ref('  stop();\nЗдесь о нём.')).text).toBe('⟦фраза⟧(x)');
    expect(step(ref('  stop();\nЗдесь о нём.\n\nИ о ⟦вызове⟧(X) тоже')).text).toBe('⟦фраза⟧(x)\n\nЗдесь о нём.\n\nИ о ⟦вызове⟧(X) тоже');
    expect(step(ref('  stop();\nЗдесь о ⟦другом⟧(y).')).text).toBe('⟦фраза⟧(x)');
  });

  test('цитата с пустой строкой внутри остаётся цитатой', () => {
    const code = '@@ file a.md\n@@ 1 @@\nПервый абзац.\n\nВторой абзац.\n';
    const { text, files } = step(`${code}@@ step Ш\nтекст\n@@ at a.md\nПервый абзац.\n\nВторой абзац.`);
    expect(text).toBe('текст');
    expect(files[0].places).toEqual([{ lines: [0, 1, 2] }]);
  });

  test('опечатка в коде без точек с запятой не сужает место', () => {
    const codes = { yml: ['name: ci', '', 'on: push', 'jobs:'], py: ['import os', '', '# Складывает числа', 'def add(a, b):'], html: ['<ul>', '<!-- Список -->', '</ul>'], md: ['# Корзина', '', 'Здесь считается сумма заказа.'] };
    for (const [name, code] of Object.entries(codes)) {
      for (const own of ['Текст.', '']) {
        const quote = code.map((line, i) => (i === code.length - 2 || (name === 'md' && i === 2) ? line.replace(/(\p{L})(?=\p{L}{2})/u, '') : line));
        const { part, problems } = read(`@@ file a.${name}\n@@ 1 @@\n${code.join('\n')}\n@@ step Ш\n@@ text\n${own}\n@@ at a.${name}\n${quote.join('\n')}`);
        expect(problems.map(({ kind }) => kind).filter((kind) => kind !== 'text-missing'), `${name} ${own}`).toEqual(['place-not-found']);
        expect(part.steps[0].text).toBe(own);
      }
    }
  });

  test('без кода файла строка со знаком текстом не считается', () => {
    const { part } = read('@@ step Ш\n@@ at нет.ts\n+// Считаем сумму\n+let a = 1;\n+Итого по заказу считается здесь.');
    expect(part.steps[0].text).toBe('');
    expect(part.steps[0].files[0].problems).toMatchObject([{ kind: 'file-missing' }]);
  });

  test('опечатка в коде текстом не становится', () => {
    for (const quote of ['  stop();\n  rum();', '  stop();\n\n  rum();', '  stop();\n...\n}}', '⟦stop⟧(x);\n⟦rum⟧(y);', '  stop();\n// Комментарий с опечаткой']) {
      const { part, problems } = read(ref(quote));
      expect(part.steps[0].text, quote).toBe('⟦фраза⟧(x)');
      expect(problems.map(({ kind }) => kind), quote).toEqual(['ref-not-found']);
    }
  });
});

test('фраза в другом регистре ведёт к кускам под своим именем', () => {
  expect(read(ref('stop', 'two.ts', '⟦фраза⟧(X)')).part.steps[0].pieces.get('X')).toHaveLength(1);
});

test('у каждой проблемы есть текст, а молчит виджет только о фразах, их кусках и прочитанном тексте', () => {
  const all = Object.values(CASES).flatMap(([text]) => read(text).problems);
  for (const problem of all) {
    expect(problemMessage(problem).text).not.toBe('');
    expect(isQuiet(problem)).toBe(/^(ref|phrase)-|^text-after-quote$/.test(problem.kind));
  }
  expect(problemMessage(read(at('+const b = next(1);')).problems[0]))
    .toEqual({ text: 'Место не найдено. Его начало, как указал агент:', code: '+const b = next(1);' });
});

test('сообщение называет именно то, чего не хватает', () => {
  const said = {
    'файла нет': /файла среди переданных нет/,
    'путь подходит нескольким файлам': /подходит несколько файлов/,
    'место в файле без кода': /Код этого файла не передан/,
    'начало встречается несколько раз': /неоднозначно/,
    'конца после начала нет': /только первая строка.*конец не найден/,
    'дифф и код в одном файле': /как изменения, а часть как есть/,
    'файл назван дважды': /передан дважды/,
    'потеряна строка': /часть потеряна или есть лишние/,
    'пропуск изменений без заметки': /пропущены изменённые строки/,
    'итог без шагов': /итога передан, но без шагов/,
    'нет ни шагов, ни файлов': /^Ни шагов, ни файлов не передано$/,
  };
  for (const [name, text] of Object.entries(said)) expect(read(CASES[name][0]).problems.map((problem) => problemMessage(problem).text), name).toEqual([expect.stringMatching(text)]);
  expect(read(CASES['шаги не прочитаны'][0]).problems.map((problem) => problemMessage(problem).text)).toContainEqual(expect.stringMatching(/Шаги не удалось прочитать/));
  expect(problemMessage(read('@@ summary Итог').problems[0]).text).toMatch(/не передано.*Текст итога передан/);
});

test('сообщение о статусе говорит, какие строки ему противоречат', () => {
  const said = { added: /добавленным.*удалённые/, deleted: /удалённым.*добавленные/, unchanged: /неизменённым.*добавленные или удалённые/, renamed: /прежний путь не указан/ };
  for (const [status, text] of Object.entries(said)) {
    const { problems } = read(`@@ file a.ts\n@@ status ${status}\n@@ -1 +1 @@\n-a\n+b`);
    expect(problems.map((problem) => problemMessage(problem).text), status).toEqual([expect.stringMatching(text)]);
  }
});

test('файл, которого нет, остаётся на шаге под тем путём, который написал агент', () => {
  const { part } = read(`${at('x', 'a/three.ts')}\n@@ at two.ts\n  stop();`);
  expect(part.steps[0].files.map(({ path, file }) => [path, file?.path])).toEqual([['a/three.ts', undefined], ['src/b/two.ts', 'src/b/two.ts']]);
});

test('проверка из командной строки: номера строк файла, тихие проблемы и код возврата', async ({}, testInfo) => {
  const check = async (name, html) => {
    const file = testInfo.outputPath(name);
    await writeFile(file, html);
    return new Promise((resolve) => {
      execFile('node', ['scripts/check-walk.js', file, '-v'], (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr }));
    });
  };
  const good = await check('good.html', `<h2>Часть</h2>\n<script type="text/x-walk">\n${at('+const c = 3;')}\n</script>`);
  expect(good).toMatchObject({ code: 0, stderr: '' });
  expect(good.stdout).toContain('место one.ts, строк 1: +const c = 3;');

  const bad = await check('bad.html', `<h2>Часть</h2>\n<script type="text/x-walk">\n${ref('run()')}\n</script>`);
  expect(bad.code).toBe(1);
  expect(bad.stdout).toMatch(/строка 25, ref-ambiguous \(виджет промолчит\)/);

  const torn = await check('torn.html', `<script type="text/x-walk">\n${ONE}@@ step Ш\n\`</script>\` в тексте\n@@ summary\nИтог\n</script>`);
  expect(torn.code).toBe(1);
  expect(torn.stdout).toMatch(/строка 12, cut-block: [^\n]+\n {6}\| @@ step Ш\n {6}\| `/);

  expect((await check('none.html', '<p>нет</p>')).code).toBe(2);
});

test('сообщение о ненайденном конце приводит и начало места, и конец', () => {
  const [problem] = read(at('-const b = 2;\n...\n-const z = 2;')).problems;
  expect(problemMessage(problem).code).toBe('-const b = 2;\n...\n-const z = 2;');
});
