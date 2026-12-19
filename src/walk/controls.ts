import { escapeHtml } from '../html';
import { plural } from '../table';
import { splitPath } from './names';
import { problemMessage } from './problems';
import type { Problem, Status, WalkFile } from './types';

// Кусочки HTML, общие для частей виджета. Нажатия ловит один обработчик на корне части:
// data-act называет действие, data-arg — к чему оно относится.

const LETTERS: Record<Status, string> = { added: 'A', modified: 'M', deleted: 'D', renamed: 'R', unchanged: '=' };
const WORDS: Record<Status, string> = { added: 'Добавлен', modified: 'Изменён', deleted: 'Удалён', renamed: 'Переименован', unchanged: 'Не менялся' };

const NO_CODE = 'Код не передан';

export function attributes(act: string, arg: string | number = ''): string {
  return ` data-act="${act}"${arg === '' ? '' : ` data-arg="${escapeHtml(String(arg))}"`}`;
}

export function iconHtml(name: string): string {
  return `<i class="ti ti-${name}" aria-hidden="true"></i>`;
}

/** Кнопка из одного значка. `<button>` не подходит, потому что песочница его стилизует. */
export function buttonHtml(act: string, arg: string | number, icon: string, label: string, cls = 'dw-button'): string {
  return `<i role="button" class="${cls} ti ti-${icon}"${attributes(act, arg)} title="${label}" aria-label="${label}"></i>`;
}

/** Заменяет значок и подпись кнопки. */
export function setButton(button: HTMLElement, icon: string, label: string): void {
  button.className = button.className.replace(/ti-\S+/, `ti-${icon}`);
  button.title = label;
  button.ariaLabel = label;
}

export function nameOf({ path }: WalkFile): string {
  return splitPath(path).name || path || 'Без пути';
}

/** Код есть, если в нём есть хотя бы одна строка: под заголовком куска может не оказаться ничего. */
export function hasCode(file: WalkFile): boolean {
  return file.lines.length > 0;
}

/** Значки файла: нет кода, статус. Они одинаковы в панели, в шапке и в итоге. */
export function signsHtml(file: WalkFile, showStatuses: boolean): string {
  return noCodeHtml(file) + statusHtml(file, showStatuses);
}

export function noCodeHtml(file: WalkFile): string {
  return hasCode(file) ? '' : `<span class="dw-sign ti ti-code-off" title="${NO_CODE}"></span>`;
}

export function statusHtml(file: WalkFile, showStatuses: boolean): string {
  if (!showStatuses) return '';
  return `<span class="dw-sign dw-${file.status ?? 'unknown'}" title="${escapeHtml(statusWords(file))}">${file.status ? LETTERS[file.status] : '?'}</span>`;
}

function statusWords({ status, was }: WalkFile): string {
  return (status ? WORDS[status] : 'Статус не указан') + (was ? `, раньше: ${was}` : '');
}

/** Подсказка файла: полный путь и то, что показано значками. */
export function fileTip(file: WalkFile, showStatuses: boolean): string {
  return [file.path, showStatuses && statusWords(file), !hasCode(file) && NO_CODE].filter(Boolean).join('\n');
}

export function filesCount(count: number): string {
  return `${count} ${plural(count, 'файл', 'файла', 'файлов')}`;
}

/** Сообщения о проблемах, одинаковые не повторяются. */
export function messagesHtml(problems: Problem[]): string {
  const messages = problems.map((problem) => {
    const { text, code } = problemMessage(problem);
    // Несколько строк стоят отдельным блоком, чтобы был виден их отступ.
    const quote = code ? ` <code${code.includes('\n') ? ' class="dw-lines"' : ''}>${escapeHtml(code)}</code>` : '';
    return `<div class="dw-message">${escapeHtml(text)}${quote}</div>`;
  });
  return [...new Set(messages)].join('');
}

/** Элемент из HTML с одним корнем. */
export function element(html: string): HTMLElement {
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content.firstElementChild as HTMLElement;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Не пускает колесо дальше области, которая прокручивается сама. Если прокручивать в ней нечего,
 * колесо должно доставаться чату: иначе над неподвижной панелью он кажется зависшим.
 */
export function containWheel(el: HTMLElement): void {
  const own = (isLong: boolean) => (isLong ? 'contain' : 'auto');
  el.style.overscrollBehavior = `${own(el.scrollWidth > el.clientWidth)} ${own(el.scrollHeight > el.clientHeight)}`;
}

/**
 * Отличает нажатие от выделения текста мышью: возвращает функцию, которая отвечает, выделял ли
 * владелец текст, когда пришло это событие click. Слово, выделенное двойным щелчком, не считается.
 */
export function watchSelection(root: HTMLElement): (click: MouseEvent) => boolean {
  let x = 0;
  let y = 0;
  root.addEventListener('pointerdown', ({ clientX, clientY }) => { [x, y] = [clientX, clientY]; }, true);
  return (click) => {
    const isDragged = Math.abs(click.clientX - x) + Math.abs(click.clientY - y) > 3;
    return (isDragged || click.shiftKey) && !getSelection()!.isCollapsed;
  };
}
