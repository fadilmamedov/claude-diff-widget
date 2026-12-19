import { parseDiff, parseFragments, parseRanges, unescapeBlock } from './parse';
import { mount } from './render';
import { codeTable, diffTable } from './rows';

// Точка входа: находит блоки кода на странице и рисует на месте каждого виджет.
// Скрипт выполняется после того, как песочница дорисовала HTML, но на всякий
// случай ждёт окончания разбора страницы.

const BLOCKS = 'script[type="text/x-diff"]:not([data-rendered]), script[type="text/x-code"]:not([data-rendered])';

function renderBlocks(): void {
  for (const block of document.querySelectorAll<HTMLScriptElement>(BLOCKS)) {
    block.setAttribute('data-rendered', '');
    // Ошибка в одном блоке не должна мешать остальным.
    try {
      renderBlock(block);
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

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderBlocks);
else renderBlocks();
