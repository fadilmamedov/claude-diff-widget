import { escapeHtml } from '../html';
import { attributes, buttonHtml, element, iconHtml, setButton } from './controls';
import { renderInline } from './markdown';
import type { Session } from './session';
import type { Walk } from './types';

/** Верхняя строка: кнопка панели файлов, название части, переход по шагам и вкладки режимов. */
export interface Top {
  el: HTMLElement;
  update(session: Session): void;
  /** Показывает на кнопке панели, что она сделает. */
  setSide(hidden: boolean): void;
}

export function createTop(walk: Walk, hasSide: boolean): Top {
  const count = walk.steps.length;
  const title = escapeHtml(walk.title);
  const stepper = `<div class="dw-stepper">${buttonHtml('prev', '', 'chevron-left', 'Назад', 'dw-arrow')}`
    + `<i role="button" class="dw-number" title="Все шаги"${attributes('steps')}><span data-longest="Шаг ${count} из ${count}"></span>${iconHtml('chevron-down')}</i>`
    + `${buttonHtml('next', '', 'chevron-right', 'Дальше', 'dw-arrow')}</div>`;
  // Без файлов режим один, и переключать нечего.
  const modes = walk.files.length ? `<div class="dw-modes"><i role="button" class="dw-mode"${attributes('back')}>Шаги</i>`
    + `<i role="button" class="dw-mode"${attributes('files')}>Файлы</i></div>` : '';
  const el = element(`<div class="dw-top">${hasSide ? buttonHtml('side', '', 'layout-sidebar', '') : ''}`
    + `<b class="dw-title" title="${title}">${title}</b>${count ? stepper + modes : ''}</div>`);
  const find = (selector: string) => el.querySelector<HTMLElement>(selector);

  return {
    el,
    update({ step, mode, last }) {
      if (!count) return;
      find('.dw-stepper')!.hidden = mode === 'files';
      find('[data-act=back]')?.classList.toggle('dw-on', mode === 'steps');
      find('[data-act=files]')?.classList.toggle('dw-on', mode === 'files');
      find('.dw-number span')!.textContent = step < count ? `Шаг ${step + 1} из ${count}` : 'Итог';
      find('[data-act=prev]')!.classList.toggle('dw-off', step === 0);
      find('[data-act=next]')!.classList.toggle('dw-off', step === last);
    },
    setSide(hidden) {
      const button = find('[data-act=side]');
      if (button) setButton(button, 'layout-sidebar', hidden ? 'Показать файлы' : 'Скрыть файлы');
    },
  };
}

/** Список шагов для всплывающего окна: номера и названия, итог в конце без номера. */
export function stepsListHtml({ walk, step, last }: Session): string {
  const row = (index: number, number: number | '', title: string) =>
    `<div class="dw-item${index === step ? ' dw-current' : ''}" role="button"${attributes('go', index)}><span>${number}</span><span>${title}</span>${index === step ? iconHtml('check') : ''}</div>`;
  const rows = walk.steps.map(({ title }, i) => row(i, i + 1, stepTitle(title)));
  if (last === walk.steps.length) rows.push(row(last, '', 'Итог'));
  return rows.join('');
}

/** HTML названия шага для списков. */
export function stepTitle(title: string): string {
  return title ? renderInline(title) : 'Без названия';
}
