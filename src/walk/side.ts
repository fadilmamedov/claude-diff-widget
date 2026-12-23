import { escapeHtml } from '../html';
import { attributes, buttonHtml, clamp, containWheel, element, filesCount, fileTip, iconHtml, nameOf, noCodeHtml, statusHtml } from './controls';
import { hasCode } from './files';
import { commonFolder, fitFolders, fitName, splitPath, telling } from './names';
import { treeRows } from './tree';
import type { Branch, Measure, TreeRow, Walk, WalkFile } from './types';

/** Высота строки из стилей. */
export const ROW = 30;
// Остальные размеры из стилей: поля списка и строки, иконка перед именем с промежутком, значок справа, отступ
// уровня дерева, промежуток между именем и тем, что стоит после него, мелкий шрифт и толщина имени папки.
const PADDING = 26;
const ICON = 25;
const SIGN = 18;
const INDENT = 20;
const GAP = 7;
const SMALL = 12;
const BOLD = 600;

// Если увести границу левее, панель сворачивается.
const HIDE_AT = 110;
const MIN_WIDTH = 170;
/** Сколько всегда остаётся коду и тексту. */
const MIN_COLUMN = 320;

/** Панель файлов: список в порядке агента или дерево папок. */
export interface Side {
  el: HTMLElement;
  hidden: boolean;
  draw(): void;
  /** Отмечает файлы и прокручивает список так, чтобы они были видны. */
  mark(files: WalkFile[]): void;
  toggle(): void;
  /** Начинает менять ширину и возвращает функцию, которая получает сдвиг границы. У левого края панель сворачивается. */
  resize(): (dx: number) => void;
  /** Ширина, в которую имена видимых строк помещаются целиком. */
  fitWidth(): void;
  toggleTree(): void;
  toggleFolder(key: string): void;
}

/** main — область под верхней строкой: от её ширины зависит, сколько может занять панель. */
export function createSide({ files, showStatuses }: Walk, main: HTMLElement): Side {
  const el = element('<div class="dw-side"><div class="dw-side-head"></div><div class="dw-list"></div></div>');
  const [head, list] = el.children as HTMLCollectionOf<HTMLElement>;
  const paths = files.map(({ path }) => path);
  const common = commonFolder(paths).join('/');
  const folderCounts = telling(paths);
  const measure = textMeasure(main);
  const maxWidth = () => Math.max(MIN_WIDTH, main.clientWidth - MIN_COLUMN);
  const closed = new Set<string>();
  let marked = new Set<number>();
  let tree = false;
  let isDrawn = false;
  // null, пока владелец не выбрал сам: тогда решает ширина виджета.
  let width: number | null = null;
  let hidden: boolean | null = null;

  const boldMeasure = (text: string) => measure(text, 13, BOLD);
  const signWidth = (file: WalkFile) => (hasCode(file) ? 0 : SIGN);
  const countWidth = (row: TreeRow) => (row.kind === 'folder' && row.closed ? measure(String(row.count), SMALL) + GAP : 0);
  /** Папка, которая отличает файл от тёзок. Пустая, если имя и так единственное. */
  const folderOf = (index: number) =>
    splitPath(paths[index]).folders.slice(folderCounts[index] ? -folderCounts[index] : Infinity).join('/');
  const folderWidth = (folder: string) => (folder ? measure(folder, SMALL) + GAP : 0);

  /** Строки, которые сейчас видны в списке или в дереве. */
  const visibleRows = (): TreeRow[] => (tree ? treeRows(paths, closed, marked) : paths.map((_, index) => ({ kind: 'file', index, branches: [] })));

  /** Место под имя и всё, что стоит после него. */
  const roomOf = ({ branches }: TreeRow) => list.clientWidth - PADDING - ICON - branches.length * INDENT;

  /** Начало строки: отступ и ветки. from — папка, чья ветка темнеет под указателем. */
  function rowStart(cls: string, action: string, branches: Branch[], from: string, title: string): string {
    const depth = branches.length;
    const lines = branches.map(({ key, last }, i) => {
      const own = i === depth - 1;
      // Под последней строкой папки её ветка уже кончилась.
      if (last && !own) return '';
      return `<span class="dw-branch${own ? ' dw-own-branch' : ''}${last ? ' dw-last' : ''}" data-key="${escapeHtml(key)}" style="left:${16.5 + i * INDENT}px"></span>`;
    }).join('');
    return `<div class="${cls}"${action} data-from="${escapeHtml(from)}" title="${escapeHtml(title)}"`
      + ` style="padding-left:${8 + depth * INDENT}px;--dw-plate:${depth ? depth * INDENT + 3 : 0}px">${lines}`;
  }

  function rowHtml(row: TreeRow): string {
    const { branches } = row;
    const outer = branches.at(-1)?.key ?? '';
    if (row.kind === 'folder') {
      const text = fitFolders(row.folders, roomOf(row) - countWidth(row), boldMeasure);
      return rowStart('dw-folder-row', attributes('folder', row.key), branches, row.closed ? outer : row.key, row.key)
        + `${iconHtml(row.closed ? 'folder' : 'folder-open')}<span class="dw-folder-name">${escapeHtml(text)}</span>`
        + `${row.closed ? `<span class="dw-space"></span><span class="dw-count">${row.count}</span>` : ''}</div>`;
    }
    const file = files[row.index];
    const room = roomOf(row) - signWidth(file);
    const name = nameOf(file);
    let folder = tree ? '' : folderOf(row.index);
    if (folder) folder = fitName(folder, Math.max(room * 0.4, room - measure(name) - GAP), measure, SMALL);
    const cls = `dw-file-row${marked.has(row.index) ? ' dw-on' : ''}${hasCode(file) ? '' : ' dw-no-code'}${showStatuses && file.status === 'deleted' ? ' dw-gone' : ''}`;
    return rowStart(cls, attributes('file', row.index), branches, outer, fileTip(file, showStatuses))
      // Без статусов у всех файлов одна и та же иконка: по ней файлы отличаются от папок.
      + `${statusHtml(file, showStatuses) || '<span class="dw-sign dw-status ti ti-file"></span>'}`
      + `<span class="dw-file-name">${escapeHtml(fitName(name, room - folderWidth(folder), measure))}</span>${folder && `<span class="dw-folder">${escapeHtml(folder)}</span>`}`
      + `<span class="dw-space"></span>${noCodeHtml(file)}</div>`;
  }

  /** Делает темнее ветку папки, в которой лежит строка под указателем, а у открытой папки её собственную. */
  function lightBranch(row: HTMLElement | null): void {
    const from = row?.dataset.from;
    for (const branch of list.querySelectorAll<HTMLElement>('.dw-branch')) branch.classList.toggle('dw-lit-branch', !!from && branch.dataset.key === from);
  }
  // Когда строки нарисованы заново под неподвижным указателем, браузер сам сообщает о новой строке под ним.
  list.addEventListener('mouseover', ({ target }) => lightBranch((target as HTMLElement).closest<HTMLElement>('[data-from]')));
  list.addEventListener('mouseleave', () => lightBranch(null));

  function reveal(): void {
    const on = list.querySelectorAll('.dw-on');
    if (!on.length) return;
    const box = list.getBoundingClientRect();
    const top = on[0].getBoundingClientRect().top;
    const bottom = on[on.length - 1].getBoundingClientRect().bottom;
    if (top < box.top) list.scrollTop -= box.top - top + ROW;
    else if (bottom > box.bottom) list.scrollTop += bottom - box.bottom + ROW;
  }

  /** Обновляет то, что зависит от того, прокручивается ли список. */
  function update(): void {
    containWheel(list);
    list.classList.toggle('dw-scrolls', list.scrollHeight > list.clientHeight);
  }
  new ResizeObserver(update).observe(list);

  const side: Side = {
    el,
    // В узком чате панель свёрнута, пока её не открыли.
    get hidden() { return hidden ?? main.clientWidth < 760; },
    draw() {
      if (side.hidden) {
        isDrawn = false;
        return;
      }
      el.style.width = `${clamp(width ?? (main.clientWidth < 1000 ? 200 : 236), MIN_WIDTH, maxWidth())}px`;
      head.innerHTML = `<b>${filesCount(files.length)}${common ? ` в ${escapeHtml(common)}` : ''}</b>`
        + buttonHtml('tree', '', tree ? 'list' : 'folder', tree ? 'Показать списком' : 'Показать по папкам');
      const { scrollTop } = list;
      list.innerHTML = visibleRows().map(rowHtml).join('');
      list.scrollTop = scrollTop;
      // Пока панель была скрыта, прокрутить её к отмеченным файлам было нельзя.
      if (!isDrawn) reveal();
      isDrawn = true;
      update();
    },
    mark(current) {
      marked = new Set(current.map((file) => files.indexOf(file)));
      side.draw();
      reveal();
    },
    toggle() { hidden = !side.hidden; },
    resize() {
      const from = side.hidden ? 0 : el.offsetWidth;
      const before = width;
      return (dx) => {
        const next = from + dx;
        hidden = next < HIDE_AT;
        // Свёрнутая уводом к краю панель откроется с прежней шириной.
        width = hidden ? before : clamp(next, MIN_WIDTH, maxWidth());
      };
    },
    fitWidth() {
      const widest = Math.max(...visibleRows().map((row) => row.branches.length * INDENT + (row.kind === 'folder'
        ? boldMeasure(row.folders.join('/')) + countWidth(row)
        : measure(nameOf(files[row.index])) + (tree ? 0 : folderWidth(folderOf(row.index))) + signWidth(files[row.index]))));
      width = Math.max(MIN_WIDTH, widest + PADDING + ICON);
    },
    toggleTree() {
      tree = !tree;
      side.draw();
      reveal();
    },
    toggleFolder(key) {
      if (!closed.delete(key)) closed.add(key);
      side.draw();
    },
  };
  return side;
}

/** Ширина текста шрифтом элемента. Канвас не трогает страницу, поэтому сокращать имена можно сколько угодно раз. */
function textMeasure(el: HTMLElement): Measure {
  const context = document.createElement('canvas').getContext('2d')!;
  let family: string | undefined;
  return (text, size = 13, weight = 400) => {
    family ??= getComputedStyle(el).fontFamily;
    context.font = `${weight} ${size}px ${family}`;
    return Math.ceil(context.measureText(text).width) + 1;
  };
}
