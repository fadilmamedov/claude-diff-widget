import { copyText, pathHtml, resultIcon } from '../header';
import { colorize, langFromPath } from '../highlight';
import { codeToCopy } from '../rows';
import { drawTable, tableColumns } from '../table';
import { attributes, buttonHtml, element, messagesHtml, noCodeHtml, setButton, statusHtml } from './controls';
import { paintFences } from './fences';
import { hasCode } from './files';
import { fileTable } from './filetable';
import { renderMarkdown } from './markdown';
import type { Problem, StepFile, WalkFile } from './types';

/** Что меняется у панели файла от шага к шагу. */
export interface PaneState {
  /** Место среди панелей на экране: по нему её находят нажатия. */
  index: number;
  count: number;
  folded: boolean;
  /** Файл на шаге: его строки отмечаются, а ошибки мест видны под шапкой. null в режиме «Файлы». */
  stepFile: StepFile | null;
}

/** Панель одного файла: шапка, сообщения, код или заметка вместо него. Создаётся один раз и переходит с экрана на экран. */
export interface Pane {
  el: HTMLElement;
  head: HTMLElement;
  path: string;
  file: WalkFile | null;
  /** Все строки таблицы вместе с разделителями. */
  rows: HTMLElement[];
  /** Номер строки таблицы для номера в WalkFile.lines. */
  rowOf: number[];
  /** Строки шага по порядку. */
  marked: HTMLElement[];
  folded: boolean;
  /** Место шапки в самом коде: сама она бывает прилипшей. */
  start: HTMLElement;
  /** Есть ли под шапкой сообщения об ошибках мест этого шага. Они стоят первыми. */
  hasErrors(): boolean;
  update(state: PaneState): void;
  setFolded(folded: boolean): void;
  copyPath(): Promise<void>;
  copyCode(): Promise<void>;
}

/**
 * Панель файла, а если file — null, то путь, под которым шаг указал файл, которого нет.
 * onPaint вызывается, когда пришла подсветка синтаксиса и содержимое строк заменено.
 */
export function createPane(file: WalkFile | null, path: string, showStatuses: boolean, onPaint: () => void): Pane {
  const code = file && hasCode(file) ? drawCode(file, onPaint) : null;
  const el = element(`<div class="dw-file"><div class="dw-start"></div><div class="dv-h"><i role="button" class="dw-button dw-fold ti ti-chevron-down"${attributes('fold')}></i>`
    + `${file ? statusHtml(file, showStatuses) : ''}${pathHtml(path || 'Без пути')}${buttonHtml('path', '', 'copy', 'Скопировать путь', 'dv-copy')}${file ? noCodeHtml(file) : ''}`
    + `${code ? buttonHtml('menu', '', 'dots', 'Действия', 'dv-menu-btn') : ''}</div><div class="dw-errors"></div></div>`);
  const head = el.querySelector<HTMLElement>('.dv-h')!;
  const pathEl = head.querySelector<HTMLElement>('.dv-path')!;
  const foldButton = head.querySelector<HTMLElement>('.dw-fold')!;
  const errors = el.querySelector<HTMLElement>('.dw-errors')!;
  pathEl.title = path;

  const atChunk = (problem: Problem) => ('chunk' in problem && code ? problem.chunk : null);
  el.insertAdjacentHTML('beforeend', messagesHtml(file?.problems.filter((problem) => atChunk(problem) === null) ?? []));
  if (code) {
    for (const [key, value] of Object.entries(code.columns)) el.style.setProperty(key, value);
    code.chunkRows.forEach((row, chunk) => {
      const html = messagesHtml(file!.problems.filter((problem) => atChunk(problem) === chunk));
      if (row) row.insertAdjacentHTML('beforebegin', html);
      else code.el.firstElementChild!.insertAdjacentHTML('beforeend', html);
    });
    el.append(code.el);
  } else if (file) {
    el.insertAdjacentHTML('beforeend', `<div class="dw-instead dw-md">${renderMarkdown(file.note || 'Код не передан')}</div>`);
  }
  const instead = el.querySelector<HTMLElement>('.dw-instead');
  if (instead) paintFences(instead);

  const showPathResult = resultIcon(head.querySelector('.dv-copy')!, 'ti-copy');
  const menuButton = head.querySelector<HTMLElement>('.dv-menu-btn');
  const showCodeResult = menuButton && resultIcon(menuButton, 'ti-dots');

  const pane: Pane = {
    el,
    head,
    path,
    file,
    rows: code?.rows ?? [],
    rowOf: code?.rowOf ?? [],
    marked: [],
    folded: false,
    start: el.firstElementChild as HTMLElement,
    hasErrors: () => errors.childElementCount > 0,
    update({ index, count, folded, stepFile }) {
      for (const button of head.querySelectorAll<HTMLElement>('[data-act]')) button.dataset.arg = String(index);
      foldButton.hidden = count < 2;
      pane.setFolded(folded && count > 1);

      // В режиме «Файлы» файл один и строк шага нет, поэтому переходить по нажатию на путь некуда.
      if (stepFile) {
        pathEl.setAttribute('role', 'button');
        pathEl.dataset.act = 'place';
        pathEl.dataset.arg = String(index);
      } else {
        pathEl.removeAttribute('role');
        delete pathEl.dataset.act;
      }
      errors.innerHTML = messagesHtml(stepFile?.problems ?? []);
      // На шаге о непереданном коде говорит сообщение, и без заметки добавить к нему нечего.
      if (instead) instead.hidden = !!stepFile && !file!.note;

      for (const row of pane.marked) row.classList.remove('dw-in');
      const marked = new Set(stepFile?.places.flatMap(({ lines }) => lines));
      pane.marked = pane.rowOf.filter((_, line) => marked.has(line)).map((row) => pane.rows[row]);
      for (const row of pane.marked) row.classList.add('dw-in');
    },
    setFolded(folded) {
      pane.folded = folded;
      el.classList.toggle('dw-folded', folded);
      setButton(foldButton, folded ? 'chevron-right' : 'chevron-down', folded ? 'Развернуть' : 'Свернуть');
    },
    async copyPath() { showPathResult(await copyText(path)); },
    async copyCode() { if (code) showCodeResult?.(await copyText(code.text)); },
  };
  return pane;
}

/** Код файла на странице и всё, что нужно, чтобы найти в нём строку модели. */
function drawCode(file: WalkFile, onPaint: () => void) {
  const { table, rowOf, chunkRows } = fileTable(file);
  const { el, rows, paint } = drawTable(table);
  const { cols, number } = tableColumns(table);
  colorize(file.lang.toLowerCase() || langFromPath(file.path), table.segments, table.rows.length, (tokens) => {
    paint(tokens);
    onPaint();
  });
  return {
    el,
    rows,
    rowOf,
    /** Строка, перед которой стоит сообщение о куске. Её нет, если в конце файла кусок без строк. */
    chunkRows: chunkRows.map((row) => rows[row] as HTMLElement | undefined),
    text: codeToCopy(table.rows),
    columns: { '--dv-cols': cols, '--dw-number': number, '--dw-sign': table.columns === 2 ? `calc(2 * ${number})` : number },
  };
}
