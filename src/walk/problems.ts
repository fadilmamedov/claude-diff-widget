import type { Message, Problem, Status } from './types';

// Все тексты сообщений о проблемах. Сообщение говорит владельцу, чего не хватает на экране,
// поэтому о куске для фразы, который не нашёлся, виджет молчит: пояснение понятно и без подсветки.

const CONFLICT: Record<Exclude<Status, 'modified'>, string> = {
  added: 'Файл назван добавленным, но в его коде есть удалённые или неизменённые строки',
  deleted: 'Файл назван удалённым, но в его коде есть добавленные или неизменённые строки',
  renamed: 'Файл назван переименованным, но прежний путь не указан',
  unchanged: 'Файл назван неизменённым, но в его коде есть добавленные или удалённые строки',
};

/** Тихая ли проблема: о ней пишут только консоль и проверка из командной строки. */
export function isQuiet({ kind }: Problem): boolean {
  return kind.startsWith('ref-') || kind.startsWith('phrase-') || kind === 'text-after-quote';
}

/** Сообщение о проблеме. В code стоит то, что написал агент. */
export function problemMessage(problem: Problem): Message {
  switch (problem.kind) {
    case 'stray':
      return { text: 'Часть строк стоит вне разделов и не показана. Первая из них:', code: problem.text };
    case 'cut-block':
      return { text: 'Часть показана не целиком: блок оборвался на строке с </script>, и всё после неё потеряно. Последнее, что прочитано:', code: problem.text };
    case 'steps-unreadable':
      return { text: 'Шаги не удалось прочитать, поэтому показано только остальное' };
    case 'summary-without-steps':
      return { text: 'Текст итога передан, но без шагов он не показывается' };
    case 'empty-part':
      return { text: `Ни шагов, ни файлов не передано${problem.summary ? '. Текст итога передан, но без них он не показывается' : ''}` };
    case 'unknown-word':
    case 'misplaced-word':
      return {
        text: problem.kind === 'unknown-word' ? 'Эту служебную строку не удалось прочитать:' : 'Эта служебная строка стоит не на своём месте:',
        code: [problem.text, problem.body].filter(Boolean).join('\n'),
      };
    case 'typo':
      return { text: `Служебная строка с опечаткой прочитана как «@@ ${problem.word}»:`, code: problem.text };
    case 'repeated-word':
      return { text: 'Указано дважды, действует первое значение:', code: `@@ ${problem.word}` };
    case 'no-value':
      return { text: 'После служебного слова ничего не указано:', code: `@@ ${problem.word}` };
    case 'header-in-text':
      return { text: 'Среди текста стоит заголовок кода:', code: problem.text };
    case 'text-missing':
      return { text: 'У этого шага нет текста. Возможно, он попал в цитату, которая не нашлась:', code: problem.text };

    case 'file-twice':
      return { text: 'Файл передан дважды, его код показан подряд' };
    case 'mixed-kinds':
      return { text: 'Часть кода передана как изменения, а часть как есть' };
    case 'no-header':
      return { text: 'Перед кодом не указан номер первой строки, поэтому номера могут быть неверны' };
    case 'bad-header':
      return { text: 'Заголовок кода не удалось прочитать, поэтому номера могут быть неверны:', code: problem.text };
    case 'no-sign':
      return { text: 'В изменениях есть строка без знака в начале, возможно, лишняя:', code: problem.text };
    case 'code-brackets':
      return { text: 'Скобки в этой строке, похоже, стоят в самом коде, а прочитаны как подчёркивание, поэтому код может быть показан неточно:', code: problem.text };
    case 'bad-status':
      return { text: 'Статус файла назван неизвестным словом:', code: problem.text };
    case 'status-conflict':
      return { text: CONFLICT[problem.status] };
    case 'bad-mark':
      return { text: `${problem.word === 'mark' ? 'Жёлтый' : 'Голубой'} фон указан для строк, которых здесь нет:`, code: problem.text };
    case 'hunk-length':
      return { text: 'Строк в этом куске не столько, сколько указано в его заголовке: часть потеряна или есть лишние' };
    case 'changes-skipped':
      return { text: 'Перед этим куском пропущены изменённые строки, а причина не указана' };

    case 'file-missing':
      return { text: 'Такого файла среди переданных нет' };
    case 'file-ambiguous':
      return { text: 'Под этот путь подходит несколько файлов, поэтому неясно, какой из них показать' };
    case 'no-code':
      return { text: 'Код этого файла не передан' };
    case 'place-empty':
      return { text: 'Не указано, о каких строках этого файла говорит шаг' };
    case 'place-not-found':
      return { text: 'Место не найдено. Его начало, как указал агент:', code: problem.text };
    case 'place-ambiguous':
      return { text: 'Место неоднозначно: его начало встречается в файле несколько раз. Начало, как указал агент:', code: problem.text };
    case 'place-no-end':
      return problem.text
        ? { text: 'Отмечена только первая строка места, потому что его конец не найден. Начало и конец, как указал агент:', code: `${problem.start}\n...\n${problem.text}` }
        : { text: 'Отмечена только первая строка места, потому что его конец не указан. Начало, как указал агент:', code: problem.start };

    case 'text-in-quote':
      return { text: 'Под цитатой стоит что-то похожее на текст шага, но ни цитату, ни текст прочитать не удалось:', code: problem.text };
    case 'text-after-quote':
      return { text: 'Текст шага стоит сразу после цитаты, без «@@ text», и прочитан как текст. Он начинается так:', code: problem.text };
    case 'ref-name':
      return { text: 'У куска нет имени или в нём есть лишние символы:', code: problem.text };
    case 'ref-not-found':
      return { text: `Кусок «${problem.name}» не найден:`, code: problem.text };
    case 'ref-ambiguous':
      return { text: `Кусок «${problem.name}» подходит нескольким местам:`, code: problem.text };
    case 'ref-empty':
      return { text: `У куска «${problem.name}» нет цитаты` };
    case 'ref-file-missing':
      return { text: `Файла для куска «${problem.name}» нет:`, code: problem.path };
    case 'ref-file-not-on-step':
      return { text: `Файла для куска «${problem.name}» нет на этом шаге:`, code: problem.path };
    case 'ref-without-phrase':
      return { text: `Куску «${problem.name}» не соответствует ни одна фраза` };
    case 'ref-on-slide':
      return { text: 'На слайде кода нет, поэтому куски не подсвечиваются' };
    case 'phrase-without-ref':
      return { text: `Для фразы «${problem.text}» нет куска с именем «${problem.name}»` };
    case 'phrase-without-name':
      return { text: `У фразы «${problem.text}» нет имени` };
    case 'phrase-outside-step':
      return { text: `Фраза «${problem.text}» стоит там, где подсвечивать нечего` };
  }
}
