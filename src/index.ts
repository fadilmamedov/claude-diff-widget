import { parseDiff, parseFragments, parseRanges, unescapeBlock } from './parse';
import { mount } from './render';
import { codeTable, diffTable } from './rows';
import { readWalk } from './walk/model';
import { mountWalk } from './walk/mount';
import { isQuiet, problemMessage } from './walk/problems';

// Точка входа: находит блоки кода на странице и рисует на месте каждого виджет.
// Скрипт выполняется после того, как песочница дорисовала HTML, но на всякий
// случай ждёт окончания разбора страницы.

// Тип блока с шагами узнаётся по началу, потому что агент может дописать слово до конца: text/x-walkthrough.
const BLOCKS = ['[type="text/x-diff"]', '[type="text/x-code"]', '[type^="text/x-walk"]']
  .map((type) => `script${type}:not([data-rendered])`).join(',');

function renderBlocks(): void {
  for (const block of document.querySelectorAll<HTMLScriptElement>(BLOCKS)) {
    block.setAttribute('data-rendered', '');
    // Ошибка в одном блоке не должна мешать остальным.
    try {
      if (block.type.startsWith('text/x-walk')) renderWalk(block);
      else renderBlock(block);
    } catch (error) {
      console.error('diff-widget: block skipped', error);
    }
  }
}

function renderBlock(block: HTMLScriptElement): void {
  const { file = '', lang, start, mark, markBlue } = block.dataset;
  const text = unescapeBlock(block.textContent || '');
  const table = block.type === 'text/x-code'
    ? codeTable(parseFragments(text, Number(start) || 1), parseRanges(mark), parseRanges(markBlue))
    : diffTable(parseDiff(text));
  mount(block, file, lang, table);
}

function renderWalk(block: HTMLScriptElement): void {
  const { part, problems } = readWalk(block.textContent || '', htmlAfter(block));
  if (Object.keys(block.dataset).some((name) => name !== 'rendered')) console.warn('diff-widget: text/x-walk has no attributes, they are ignored');
  // Остальные проблемы видны в самом виджете.
  for (const problem of problems.filter(isQuiet)) {
    const { text, code = '' } = problemMessage(problem);
    console.warn(`diff-widget: line ${problem.line}: ${text} ${code}`.trimEnd());
  }
  mountWalk(block, part);
}

/** HTML страницы от конца блока до следующего блока с шагами: по нему видно, что блок оборвался на `</script>` в тексте. */
function htmlAfter(block: HTMLScriptElement): string {
  const blocks = [...document.querySelectorAll('script[type^="text/x-walk"]')];
  const next = blocks[blocks.indexOf(block) + 1];
  const range = document.createRange();
  range.setStartAfter(block);
  if (next) range.setEndBefore(next);
  else range.setEnd(document.body, document.body.childNodes.length);
  const box = document.createElement('div');
  box.append(range.cloneContents());
  return box.innerHTML;
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderBlocks);
else renderBlocks();
