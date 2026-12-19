import { escapeHtml } from '../html';
import { attributes, buttonHtml, containWheel, element, nameOf, noCodeHtml, statusHtml } from './controls';
import { paintFences } from './fences';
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
    next() {
      // У края остаётся виден прежний текст, в том числе погасший. Для низкой панели такой запас был бы больше её самой.
      el.scrollTop += Math.max(el.clientHeight - 70, Math.round(el.clientHeight * 0.6));
    },
    fade() {
      const below = el.scrollTop + el.clientHeight < el.scrollHeight - 12;
      el.classList.toggle('dw-above', el.scrollTop > 4);
      el.classList.toggle('dw-below', below);
      more.hidden = !below;
      containWheel(el);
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
    `<div class="dw-item${showStatuses ? '' : ' dw-plain'}" role="button"${attributes('file', files.indexOf(file))}>`
    + `${showStatuses ? `<span>${statusHtml(file, showStatuses)}</span>` : ''}`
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
