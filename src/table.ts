import { codeHtml, escapeHtml } from './html';
import CSS from './styles.css';
import type { LineRow, Row, Table, Token } from './types';

/** Строки таблицы в DOM. Элементы строк создаются один раз, подсветка синтаксиса меняет только содержимое ячеек. */
export interface TableView {
  /** Прокручиваемый блок `.dv-b`, его ещё нужно вставить на страницу. */
  el: HTMLElement;
  /** По одному элементу `.dv-r` на строку `Table.rows`, вместе с разделителями. */
  rows: HTMLElement[];
  /** Раскрашивает код: tokens[i] относится к rows[i], строки без цветов остаются как есть. */
  paint(tokens: (Token[] | undefined)[]): void;
}

/** Создаёт строки таблицы без подсветки. Ширину колонок `--dv-cols` задаёт тот, кто вставляет таблицу. */
export function drawTable({ rows, columns }: Table): TableView {
  const el = document.createElement('div');
  el.className = 'dv-b';
  el.innerHTML = `<div class="dv-t">${rows.map((row) => rowHtml(row, columns)).join('')}</div>`;
  const elements = [...el.firstElementChild!.children] as HTMLElement[];
  return {
    el,
    rows: elements,
    paint(tokens) {
      rows.forEach((row, i) => {
        const rowTokens = tokens[i];
        if (row.kind === 'line' && rowTokens) elements[i].querySelector('.dv-c')!.innerHTML = cellHtml(row, rowTokens);
      });
    },
  };
}

/** Значение CSS-переменной `--dv-cols` и ширина одной колонки номеров, по самому длинному номеру в таблице. */
export function tableColumns({ rows, columns }: Table): { cols: string; number: string } {
  const maxNo = rows.reduce((max, r) => (r.kind === 'line' ? Math.max(max, Number(r.oldNo) || 0, Number(r.newNo) || 0) : max), 1);
  const number = `calc(${String(maxNo).length}ch + 12px)`;
  return { cols: columns === 2 ? `${number} ${number} 18px` : `${number} 10px`, number };
}

function rowHtml(row: Row, columns: 1 | 2): string {
  if (row.kind === 'gap') {
    const label = row.label ? `<span class="dv-gap-label">${escapeHtml(row.label)}</span>` : '';
    const hidden = row.hidden > 0 ? `${row.hidden} ${plural(row.hidden, 'строка', 'строки', 'строк')}` : '';
    return `<div class="dv-r dv-gap">${'<span class="dv-n"><i class="ti ti-dots" aria-hidden="true"></i></span>'.repeat(columns)}<span></span><span class="dv-c">${[label, hidden].filter(Boolean).join(' · ')}</span></div>`;
  }
  const numbers = columns === 2 ? `<span class="dv-n">${row.oldNo}</span><span class="dv-n">${row.newNo}</span>` : `<span class="dv-n">${row.newNo}</span>`;
  const cls = row.type === '+' ? ' dv-add' : row.type === '-' ? ' dv-del' : row.type === 'mark' ? ' dv-mark' : row.type === 'mark-blue' ? ' dv-mark-blue' : '';
  const mark = columns === 1 ? '' : row.type === '-' ? '−' : row.type === '+' ? '+' : '';
  return `<div class="dv-r${cls}">${numbers}<span class="dv-m">${mark}</span><span class="dv-c" style="--dv-hang:${hangingIndent(row.text)}ch">${cellHtml(row, [{ text: row.text }])}</span></div>`;
}

/** Содержимое ячейки с кодом. Пустой строке нужен пробел, иначе у неё не будет высоты. */
function cellHtml(row: LineRow, tokens: Token[]): string {
  return codeHtml(tokens, row.marks) || ' ';
}

/**
 * Отступ продолжения перенесённой строки: чуть правее её начала, но не больше 24
 * символов, чтобы в узком виджете осталось место для кода. Если строка начинается с
 * табуляции, отступ кратен её ширине (8), иначе позиции табуляции сдвинутся.
 */
function hangingIndent(text: string): number {
  const indent = text.match(/^\s*/)![0];
  const tabs = indent.split('\t').length - 1;
  return Math.min(tabs ? (tabs + 1) * 8 : indent.length + 2, 24);
}

/** Форма слова для числа: 1 строка, 2 строки, 5 строк. */
export function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** Добавляет стили на страницу, один раз для каждого id. Без параметров это стили строк и шапки. */
export function injectStyles(id = 'dv-styles', css = CSS): void {
  if (document.getElementById(id)) return;
  const style = document.createElement('style');
  style.id = id;
  style.textContent = css;
  document.head.appendChild(style);
}
