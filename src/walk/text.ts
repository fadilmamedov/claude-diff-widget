import { highlight } from '../highlight';
import { codeHtml, escapeHtml } from '../html';
import { attributes, buttonHtml, element, nameOf, noCodeHtml, statusHtml } from './controls';
import { renderInline, renderMarkdown } from './markdown';
import { splitPath } from './names';
import { stepTitle } from './top';
import type { Step, Walk, WalkFile } from './types';

/** Нижняя панель: пояснение или заметка под кодом. На слайде и в итоге она занимает всё место. */
export interface Text {
  el: HTMLElement;
  /** Стрелка у нижнего края, когда за ним есть продолжение. */
  more: HTMLElement;
  show(html: string, slide: boolean): void;
  /** Высота, в которую текст помещается целиком. */
  fullHeight(): number;
  /** Высота панели под кодом. */
  setHeight(height: number): void;
  scrollTo(top: number): void;
  /** Прокручивает почти на высоту панели. */
  next(): void;
  /** Гасит края, за которыми есть продолжение. Нужно после каждой смены размеров. */
  fade(): void;
}

export function createText(onScroll: () => void): Text {
  const el = element('<div class="dw-text"></div>');
  const more = element(buttonHtml('more', '', 'chevron-down', 'Дальше по тексту', 'dw-more'));

  const text: Text = {
    el,
    more,
    show(html, slide) {
      el.innerHTML = html;
      el.classList.toggle('dw-slide', slide);
      el.style.height = '';
      paintFences(el);
    },
    fullHeight() {
      const { scrollTop } = el;
      const { height } = el.style;
      el.style.height = 'auto';
      const full = el.offsetHeight;
      el.style.height = height;
      el.scrollTop = scrollTop;
      return full;
    },
    setHeight(height) {
      const { scrollTop } = el;
      el.style.height = `${height}px`;
      el.scrollTop = scrollTop;
    },
    scrollTo(top) {
      el.scrollTop = top;
      text.fade();
    },
    next() { el.scrollTop += el.clientHeight - 70; },
    fade() {
      const below = el.scrollTop + el.clientHeight < el.scrollHeight - 12;
      el.classList.toggle('dw-above', el.scrollTop > 4);
      el.classList.toggle('dw-below', below);
      more.hidden = !below;
    },
  };
  el.addEventListener('scroll', () => {
    text.fade();
    onScroll();
  });
  return text;
}

/** Пояснение шага. Фразы, для которых найдены куски кода, получают черту. */
export function stepHtml({ title, text, pieces }: Step): string {
  return (title ? `<h1>${renderInline(title)}</h1>` : '') + markdownHtml(text, new Set(pieces.keys()));
}

/** Слайд. Если им открывается часть, под текстом стоит список всех шагов. */
export function slideHtml(step: Step, steps: Step[]): string {
  if (step !== steps[0] || steps.length < 2) return stepHtml(step);
  return stepHtml(step) + ownListHtml('Шаги', steps.map(({ title, about }, i) =>
    `<div class="dw-item" role="button"${attributes('go', i)}><span>${i + 1}</span>`
    + `<span>${stepTitle(title)}${about ? `<div class="dw-about">${renderInline(about)}</div>` : ''}</span></div>`));
}

/** Итог: текст агента и файлы, о которых не говорил ни один шаг. */
export function summaryHtml({ summary, rest, files, showStatuses }: Walk): string {
  return `<h1>Итог</h1>${markdownHtml(summary)}` + (rest.length ? ownListHtml('Файлы, о которых шагов не было', rest.map((file) =>
    `<div class="dw-item" role="button"${attributes('file', files.indexOf(file))}><span>${statusHtml(file, showStatuses)}</span>`
    + `<span>${escapeHtml(nameOf(file))}<span class="dw-folder">${escapeHtml(splitPath(file.path).folders.join('/'))}</span>${noCodeHtml(file)}`
    + `${file.note ? markdownHtml(file.note) : ''}</span></div>`)) : '');
}

export function noteHtml({ note }: WalkFile): string {
  return markdownHtml(note);
}

function markdownHtml(text: string, phrases?: Set<string>): string {
  return `<div class="dw-md">${renderMarkdown(text, phrases)}</div>`;
}

function ownListHtml(title: string, items: string[]): string {
  return `<div class="dw-own"><h2>${title}</h2><div class="dw-own-list">${items.join('')}</div></div>`;
}

// Раскрашенные блоки кода: один и тот же текст показывается много раз, пока владелец ходит по шагам.
const painted = new Map<string, Promise<string>>();

/** Раскрашивает блоки кода из Markdown. Высота строк при этом не меняется. */
export function paintFences(root: HTMLElement): void {
  for (const fence of root.querySelectorAll<HTMLElement>('.dw-fence')) {
    const lang = fence.dataset.lang!.toLowerCase();
    const code = fence.querySelector('code')!;
    // Язык пишет агент, и из него получается адрес файла, поэтому годятся не любые символы.
    if (!/^\w[\w+.-]*$/.test(lang) || /^(text|txt|plain|plaintext)$/.test(lang)) continue;
    const key = `${lang}\n${code.textContent}`;
    if (!painted.has(key)) painted.set(key, fenceHtml(lang, code.textContent!.split('\n')));
    painted.get(key)!
      .then((html) => { code.innerHTML = html; })
      .catch((error) => console.warn('diff-widget: highlighting skipped', error));
  }
}

async function fenceHtml(lang: string, lines: string[]): Promise<string> {
  const tokens = await highlight(lang, [{ lines, map: lines.map((_, i) => i) }], lines.length);
  return lines.map((line, i) => codeHtml(tokens[i] ?? [{ text: line }], [])).join('\n');
}
