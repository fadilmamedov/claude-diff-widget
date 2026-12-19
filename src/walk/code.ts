import { clamp, element } from './controls';
import type { Pane } from './pane';
import type { Spot } from './session';

/** Высота шапки файла, та же, что в стилях. */
const HEAD = 31;

/** Область кода: панели файлов одна под другой с общей прокруткой. Шапки складываются стопками сверху и снизу. */
export interface Code {
  el: HTMLElement;
  panes: Pane[];
  /** Прокручивал ли код владелец после последнего перерисовывания. Браузер при смене размеров двигает код и сам. */
  touched: boolean;
  /** notes — сообщения самого шага, они стоят над первым файлом. */
  show(panes: Pane[], notes: string): void;
  /** Высота всего кода, если развернуть свёрнутые файлы. */
  fullHeight(): number;
  /** Часть области по вертикали, которую в этом файле не закрывают шапки. */
  window(pane: Pane): { from: number; to: number };
  /** Видна ли строка, то есть не за краем и не под шапками. */
  isSeen(pane: Pane, row: HTMLElement): boolean;
  /** Показывает начало шага: первое сообщение об ошибке, а если ошибок нет, первое место. */
  toStart(): void;
  /** Показывает в файле первую строку шага, а без неё ошибку или начало файла. */
  toPlace(pane: Pane): void;
  /** Прокручивает к строке так, чтобы над ней осталось above строк. */
  toRow(pane: Pane, row: HTMLElement, above: number): void;
  spot(): Spot;
  restore(spot: Spot): void;
  /** Меняет что-то вокруг, а верхнюю видимую строку оставляет на месте. */
  hold(change: () => void): void;
  /** Сворачивает или разворачивает файл так, чтобы его шапка осталась на месте. */
  fold(pane: Pane, folded: boolean): void;
}

/** onScroll вызывается, только когда код прокручивает владелец. */
export function createCode(onScroll: () => void): Code {
  const el = element('<div class="dw-code"><div class="dw-sheet"></div></div>');
  const sheet = el.firstElementChild as HTMLElement;
  const notes = element('<div class="dw-notes"></div>');

  const topOf = (item: HTMLElement) => item.getBoundingClientRect().top - el.getBoundingClientRect().top;
  // Сколько места заслоняют шапки: сверху своя и всех предыдущих файлов, снизу всех следующих.
  const above = (pane: Pane) => (code.panes.indexOf(pane) + 1) * HEAD;
  const below = (pane: Pane) => (code.panes.length - 1 - code.panes.indexOf(pane)) * HEAD;
  const scrollTo = (pane: Pane, item: HTMLElement) => { el.scrollTop += topOf(item) - above(pane); };

  /**
   * Прокручивает до top. Пока есть свёрнутые файлы, кода может не хватить, и тогда шапка уехала бы
   * из-под курсора, поэтому недостающая высота добавляется под кодом.
   */
  function scrollWithTail(top: number): void {
    sheet.style.paddingBottom = '';
    const missing = top - (el.scrollHeight - el.clientHeight);
    if (missing > 0 && code.panes.some(({ folded }) => folded)) sheet.style.paddingBottom = `${Math.ceil(missing)}px`;
    el.scrollTop = top;
  }

  const code: Code = {
    el,
    panes: [],
    touched: false,
    show(panes, html) {
      code.panes = panes;
      notes.innerHTML = html;
      sheet.style.paddingBottom = '';
      sheet.style.setProperty('--dw-count', String(panes.length));
      sheet.classList.toggle('dw-many', panes.length > 1);
      sheet.replaceChildren(notes, ...panes.map((pane) => pane.el));
    },
    fullHeight() {
      sheet.classList.add('dw-unfolded');
      const height = sheet.getBoundingClientRect().height - (parseFloat(sheet.style.paddingBottom) || 0);
      sheet.classList.remove('dw-unfolded');
      return Math.ceil(height) + el.offsetHeight - el.clientHeight;
    },
    window: (pane) => ({ from: above(pane), to: el.clientHeight - below(pane) }),
    isSeen(pane, row) {
      const { from, to } = code.window(pane);
      const top = topOf(row);
      return !pane.folded && top + row.offsetHeight > from + 4 && top < to - 4;
    },
    toStart() {
      el.scrollLeft = 0;
      const pane = code.panes.find((other) => other.error()) ?? code.panes.find(({ marked }) => marked.length);
      if (notes.firstChild || !pane) el.scrollTop = 0;
      else if (pane.error()) scrollTo(pane, pane.error()!);
      else code.toPlace(pane);
    },
    toPlace(pane) {
      el.scrollLeft = 0;
      const { marked } = pane;
      if (!marked.length) {
        const start = pane.error() ?? pane.first();
        if (start) scrollTo(pane, start);
        return;
      }
      const line = marked[0].getBoundingClientRect();
      const free = el.clientHeight - above(pane) - below(pane) - (marked[marked.length - 1].getBoundingClientRect().bottom - line.top);
      code.toRow(pane, marked[0], code.panes.length > 1 ? 2 : clamp(Math.floor(free / line.height / 2), 2, 5));
    },
    toRow(pane, row, count) {
      const index = pane.rows.indexOf(row) - count;
      const target = index > 0 ? pane.rows[index] : pane.first();
      if (target) scrollTo(pane, target);
    },
    spot() {
      let row: Spot['row'] = null;
      code.panes.some((pane, index) => {
        const seen = pane.rows.findIndex((item) => code.isSeen(pane, item));
        if (seen >= 0) row = { pane: index, row: seen, y: topOf(pane.rows[seen]) };
        return seen >= 0;
      });
      return { top: el.scrollTop, left: el.scrollLeft, row };
    },
    restore({ top, left, row }) {
      scrollWithTail(top);
      const pane = row && code.panes[row.pane];
      const item = pane && !pane.folded && pane.rows[row.row];
      const shift = item ? topOf(item) - row.y : 0;
      if (Math.abs(shift) > 1) el.scrollTop += shift;
      el.scrollLeft = left;
    },
    hold(change) {
      const spot = code.spot();
      change();
      code.restore(spot);
    },
    fold(pane, folded) {
      const { scrollTop } = el;
      const y = topOf(pane.head);
      if (!folded) pane.setFolded(false);
      const start = pane.first();
      // Место шапки в самом коде. Если она прилипла сверху, код под ней прокручен, и нужно вернуться к его началу.
      const stuck = start ? y - (topOf(start) - HEAD) : 0;
      if (folded) pane.setFolded(true);
      scrollWithTail(scrollTop - Math.max(0, stuck));
      // Если код развёрнутого файла оказался за нижним краем, он показывается от начала.
      if (!folded && start && !code.isSeen(pane, pane.rows[Math.min(3, pane.rows.length - 1)] ?? start)) scrollTo(pane, start);
    },
  };

  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    el.addEventListener(event, () => { code.touched = true; }, { passive: true });
  }
  el.addEventListener('scroll', () => {
    if (!code.touched || !code.panes.length) return;
    // Высота, добавленная под кодом ради шапки, убирается по мере того, как перестаёт быть нужна.
    if (sheet.style.paddingBottom) {
      const spare = el.scrollHeight - el.clientHeight - el.scrollTop;
      sheet.style.paddingBottom = `${Math.max(0, parseFloat(sheet.style.paddingBottom) - spare)}px`;
    }
    onScroll();
  });
  return code;
}
