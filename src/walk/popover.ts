import { element } from './controls';

// Отступ окна от краёв виджета.
const EDGE = 8;

/** Всплывающее окно: список шагов или меню файла. На часть оно одно, поэтому второе закрывает первое. */
export interface Popover {
  el: HTMLElement;
  /** Кнопка, под которой окно открыто. */
  owner: HTMLElement | null;
  open(button: HTMLElement, html: string, width?: number): void;
  close(): void;
}

/** Окно лежит прямо в корне части: внутри прокручиваемых областей оно обрезалось бы. */
export function createPopover(root: HTMLElement): Popover {
  const el = element('<div class="dw-popover" hidden></div>');
  const popover: Popover = {
    el,
    owner: null,
    open(button, html, width) {
      const anchor = button.getBoundingClientRect();
      const box = root.getBoundingClientRect();
      el.innerHTML = html;
      el.hidden = false;
      el.style.width = width ? `${width}px` : '';
      el.style.maxHeight = `${box.bottom - anchor.bottom - 12}px`;
      el.style.top = `${anchor.bottom - box.top + 4}px`;
      el.style.right = `${box.right - anchor.right}px`;
      if (el.offsetLeft < EDGE) el.style.right = `${Math.max(EDGE, root.clientWidth - EDGE - el.offsetWidth)}px`;
      const current = el.querySelector<HTMLElement>('.dw-current');
      if (current) el.scrollTop = current.offsetTop - (el.clientHeight - current.offsetHeight) / 2;
      popover.owner = button;
    },
    close() {
      el.hidden = true;
      popover.owner = null;
    },
  };
  return popover;
}
