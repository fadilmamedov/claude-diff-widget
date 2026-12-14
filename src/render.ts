import { bindHeader, headerHtml } from './header';
import { highlight, langFromPath } from './highlight';
import { codeHtml, escapeHtml } from './html';
import { codeToCopy } from './rows';
import CSS from './styles.css';
import type { Row, Table, Token } from './types';

/**
 * Вставляет виджет перед блоком anchor и сразу рисует строки без подсветки;
 * подсветка приходит позже, и таблица перерисовывается.
 */
export function mount(anchor: Element, file: string, lang: string | undefined, { rows, segments, columns }: Table): void {
  injectStyles();
  const root = document.createElement('div');
  root.className = 'dv';
  anchor.parentNode!.insertBefore(root, anchor);

  // Ширина колонок номеров — по самому длинному номеру в блоке.
  const maxNo = rows.reduce((max, r) => (r.kind === 'line' ? Math.max(max, Number(r.oldNo) || 0, Number(r.newNo) || 0) : max), 1);
  const nw = `calc(${String(maxNo).length}ch + 12px)`;
  root.style.setProperty('--dv-cols', columns === 2 ? `${nw} ${nw} 18px` : `${nw} 10px`);
  root.innerHTML = headerHtml(file) + '<div class="dv-b"><div class="dv-t"></div></div>';
  bindHeader(root, file, codeToCopy(rows));

  const table = root.querySelector('.dv-t')!;
  const draw = (tokens: (Token[] | undefined)[] = []) => {
    table.innerHTML = rows.map((row, i) => rowHtml(row, columns, tokens[i])).join('');
  };
  draw();

  const resolvedLang = lang || langFromPath(file);
  if (!resolvedLang) return;
  highlight(resolvedLang, segments, rows.length)
    .then(draw)
    .catch((error) => console.warn('diff-widget: highlighting skipped', error));
}

function rowHtml(row: Row, columns: 1 | 2, tokens?: Token[]): string {
  if (row.kind === 'gap') {
    const label = row.label ? `<span class="dv-gap-label">${escapeHtml(row.label)}</span>` : '';
    const hidden = row.hidden > 0 ? `${row.hidden} ${plural(row.hidden, 'строка', 'строки', 'строк')}` : '';
    return `<div class="dv-r dv-gap">${'<span class="dv-n"><i class="ti ti-dots" aria-hidden="true"></i></span>'.repeat(columns)}<span></span><span class="dv-c">${[label, hidden].filter(Boolean).join(' · ')}</span></div>`;
  }
  const numbers = columns === 2 ? `<span class="dv-n">${row.oldNo}</span><span class="dv-n">${row.newNo}</span>` : `<span class="dv-n">${row.newNo}</span>`;
  const cls = row.type === '+' ? ' dv-add' : row.type === '-' ? ' dv-del' : row.type === 'mark' ? ' dv-mark' : row.type === 'mark-blue' ? ' dv-mark-blue' : '';
  const mark = columns === 1 ? '' : row.type === '-' ? '−' : row.type === '+' ? '+' : '';
  // Пустой строке нужен пробел, иначе у неё не будет высоты.
  return `<div class="dv-r${cls}">${numbers}<span class="dv-m">${mark}</span><span class="dv-c" style="--dv-hang:${hangingIndent(row.text)}ch">${codeHtml(tokens ?? [{ text: row.text }], row.marks) || ' '}</span></div>`;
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

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function injectStyles(): void {
  if (document.getElementById('dv-styles')) return;
  const style = document.createElement('style');
  style.id = 'dv-styles';
  style.textContent = CSS;
  document.head.appendChild(style);
}
