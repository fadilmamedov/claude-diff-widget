import { escapeHtml } from '../html';
import { attributes, buttonHtml, clamp, element, filesCount, fileTip, hasCode, iconHtml, nameOf, signsHtml } from './controls';
import { commonFolder, fitFolders, fitName, splitPath, telling } from './names';
import { treeRows } from './tree';
import type { Walk, WalkFile } from './types';

// Размеры из стилей: поля списка и строки, один значок, стрелка папки, отступ уровня дерева,
// промежуток между именем и папкой и размер её шрифта.
const PADDING = 28;
const SIGN = 18;
const CHEVRON = 14;
const INDENT = 10;
const FOLDER_GAP = 7;
const FOLDER_SIZE = 12;

const MIN_WIDTH = 170;
const MAX_WIDTH = 400;

/** Панель файлов: список в порядке агента или дерево папок. */
export interface Side {
  el: HTMLElement;
  hidden: boolean;
  draw(): void;
  /** Отмечает файлы и прокручивает список так, чтобы они были видны. */
  mark(files: WalkFile[]): void;
  toggle(): void;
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
  const closed = new Set<string>();
  let marked = new Set<number>();
  let tree = false;
  // null, пока владелец не выбрал сам: тогда решает ширина виджета.
  let width: number | null = null;
  let hidden: boolean | null = null;

  function fileRow(index: number, depth: number): string {
    const file = files[index];
    const signs = (showStatuses ? SIGN : 0) + (hasCode(file) ? 0 : SIGN);
    const room = list.clientWidth - PADDING - depth * INDENT - signs;
    const name = nameOf(file);
    let folder = tree ? '' : splitPath(file.path).folders.slice(folderCounts[index] ? -folderCounts[index] : Infinity).join('/');
    if (folder) folder = fitName(folder, Math.max(room * 0.4, room - measure(name) - FOLDER_GAP), measure, FOLDER_SIZE);
    const nameRoom = room - (folder ? measure(folder, FOLDER_SIZE) + FOLDER_GAP : 0);
    const cls = `dw-file-row${marked.has(index) ? ' dw-on' : ''}${hasCode(file) ? '' : ' dw-no-code'}${showStatuses && file.status === 'deleted' ? ' dw-gone' : ''}`;
    return `<div class="${cls}"${attributes('file', index)} title="${escapeHtml(fileTip(file, showStatuses))}" style="padding-left:${8 + depth * INDENT}px">`
      + `<span class="dw-file-name">${escapeHtml(fitName(name, nameRoom, measure))}</span>${folder && `<span class="dw-folder">${escapeHtml(folder)}</span>`}`
      + `<span class="dw-space"></span>${signsHtml(file, showStatuses)}</div>`;
  }

  function folderRow(key: string, folders: string[], depth: number, isClosed: boolean): string {
    const text = fitFolders(folders, list.clientWidth - PADDING - CHEVRON - depth * INDENT, measure);
    return `<div class="dw-folder-row"${attributes('folder', key)} title="${escapeHtml(key)}" style="padding-left:${8 + depth * INDENT}px">`
      + `${iconHtml(isClosed ? 'chevron-right' : 'chevron-down')}${escapeHtml(text)}</div>`;
  }

  function reveal(): void {
    const on = list.querySelectorAll('.dw-on');
    if (!on.length) return;
    const box = list.getBoundingClientRect();
    const top = on[0].getBoundingClientRect().top;
    const bottom = on[on.length - 1].getBoundingClientRect().bottom;
    if (top < box.top) list.scrollTop -= box.top - top + 24;
    else if (bottom > box.bottom) list.scrollTop += bottom - box.bottom + 24;
  }

  const side: Side = {
    el,
    // В узком чате панель свёрнута, пока её не открыли.
    get hidden() { return hidden ?? main.clientWidth < 760; },
    draw() {
      if (side.hidden) return;
      const max = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, main.clientWidth * 0.45));
      el.style.width = `${clamp(width ?? (main.clientWidth < 1000 ? 200 : 236), MIN_WIDTH, max)}px`;
      head.innerHTML = `<b>${filesCount(files.length)}${common ? ` в ${escapeHtml(common)}` : ''}</b>`
        + buttonHtml('tree', '', tree ? 'list' : 'folder', tree ? 'Показать списком' : 'Показать по папкам');
      const { scrollTop } = list;
      list.innerHTML = (tree ? treeRows(paths, closed, marked) : paths.map((_, index) => ({ kind: 'file' as const, index, depth: 0 })))
        .map((row) => (row.kind === 'file' ? fileRow(row.index, row.depth) : folderRow(row.key, row.folders, row.depth, row.closed)))
        .join('');
      list.scrollTop = scrollTop;
    },
    mark(current) {
      marked = new Set(current.map((file) => files.indexOf(file)));
      side.draw();
      reveal();
    },
    toggle() { hidden = !side.hidden; },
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
function textMeasure(el: HTMLElement): (text: string, size?: number) => number {
  const context = document.createElement('canvas').getContext('2d')!;
  let family: string | undefined;
  return (text, size = 13) => {
    family ??= getComputedStyle(el).fontFamily;
    context.font = `${size}px ${family}`;
    return Math.ceil(context.measureText(text).width) + 1;
  };
}
