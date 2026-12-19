import { bindHeader, headerHtml } from './header';
import { highlight, langFromPath } from './highlight';
import { codeToCopy } from './rows';
import { drawTable, injectStyles, tableColumns } from './table';
import type { Table } from './types';

/**
 * Вставляет виджет перед блоком anchor и сразу рисует строки без подсветки;
 * подсветка приходит позже и раскрашивает код в тех же строках.
 */
export function mount(anchor: Element, file: string, lang: string | undefined, table: Table): void {
  injectStyles();
  const view = drawTable(table);
  const root = document.createElement('div');
  root.className = 'dv';
  root.style.setProperty('--dv-cols', tableColumns(table).cols);
  root.innerHTML = headerHtml(file);
  root.append(view.el);
  bindHeader(root, file, codeToCopy(table.rows));
  anchor.parentNode!.insertBefore(root, anchor);

  const resolvedLang = lang || langFromPath(file);
  if (!resolvedLang) return;
  highlight(resolvedLang, table.segments, table.rows.length)
    .then(view.paint)
    .catch((error) => console.warn('diff-widget: highlighting skipped', error));
}
