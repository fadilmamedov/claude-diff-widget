import { copyText, pathHtml, resultIcon } from '../header';
import { highlight, langFromPath } from '../highlight';
import { escapeHtml } from '../html';
import { codeTable, codeToCopy, diffTable } from '../rows';
import { drawTable, tableColumns } from '../table';
import type { Row, Table } from '../types';
import { attributes, buttonHtml, element, hasCode, messagesHtml, setButton, signsHtml } from './controls';
import { renderMarkdown } from './markdown';
import type { Problem, StepFile, WalkFile } from './types';

/** Что меняется у панели файла от шага к шагу. */
export interface PaneState {
  /** Место среди панелей на экране: по нему её находят нажатия и по нему складываются шапки. */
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
  /** Первый элемент под шапкой, если он есть. */
  first(): HTMLElement | null;
  /** Первое сообщение об ошибке места на этом шаге. */
  error(): HTMLElement | null;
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
  const el = element(`<div class="dw-file"><div class="dv-h"><i role="button" class="dw-button dw-fold ti ti-chevron-down"${attributes('fold')}></i>`
    + `${pathHtml(path || 'Без пути')}${buttonHtml('path', '', 'copy', 'Скопировать путь', 'dv-copy')}${file ? signsHtml(file, showStatuses) : ''}`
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
    first: () => [...el.children].find((child): child is HTMLElement => child !== head && child.getBoundingClientRect().height > 0) ?? null,
    error: () => errors.firstElementChild as HTMLElement | null,
    update({ index, count, folded, stepFile }) {
      el.style.setProperty('--dw-index', String(index));
      for (const button of head.querySelectorAll<HTMLElement>('[data-act]')) button.dataset.arg = String(index);
      foldButton.hidden = count < 2;
      pane.setFolded(folded && count > 1);

      // В режиме «Файлы» строк шага нет, поэтому переходить по нажатию на путь некуда.
      if (stepFile && file) {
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
  const lang = file.lang || langFromPath(file.path);
  if (lang) {
    highlight(lang, table.segments, table.rows.length)
      .then(paint)
      .then(onPaint)
      .catch((error) => console.warn('diff-widget: highlighting skipped', error));
  }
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

/**
 * Таблица файла. Изменения и код как есть строят разные функции, поэтому соседние куски одного
 * вида собираются в группы, а строки групп складываются подряд.
 */
export function fileTable(file: WalkFile): { table: Table; rowOf: number[]; chunkRows: number[] } {
  const groups: WalkFile['chunks'][] = [];
  for (const chunk of file.chunks) {
    const group = groups[groups.length - 1];
    if (group?.[0].kind === chunk.kind) group.push(chunk);
    else groups.push([chunk]);
  }

  const table: Table = { rows: [], segments: [], columns: 1 };
  const chunkRows: number[] = [];
  groups.forEach((group, index) => {
    const part = groupTable(group, file);
    let row = table.rows.length;
    group.forEach((chunk, i) => {
      chunkRows.push(row);
      row += chunk.lines.length + (index > 0 || i > 0 || chunk.label ? 1 : 0);
    });
    if (index > 0) {
      // Сколько строк пропущено между группами, неизвестно: номера в них могут относиться к разным версиям файла.
      const gap: Row = { kind: 'gap', label: group[0].label, hidden: 0 };
      if (part.rows[0]?.kind === 'gap') part.rows[0] = gap;
      else table.rows.push(gap);
    }
    const shift = table.rows.length;
    table.rows.push(...part.rows);
    table.segments.push(...part.segments.map(({ lines, map }) => ({ lines, map: map.map((row) => row === null ? null : row + shift) })));
    if (part.columns === 2) table.columns = 2;
  });
  return { table, chunkRows, rowOf: table.rows.flatMap((row, i) => (row.kind === 'line' ? [i] : [])) };
}

function groupTable(chunks: WalkFile['chunks'], { mark, markBlue }: WalkFile): Table {
  const hunks = chunks.filter((chunk) => chunk.kind === 'diff');
  return hunks.length ? diffTable(hunks) : codeTable(chunks.filter((chunk) => chunk.kind === 'code'), mark, markBlue);
}
