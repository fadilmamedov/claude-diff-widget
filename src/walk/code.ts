import { clamp, containWheel, element } from './controls';
import type { Pane } from './pane';
import type { Spot } from './session';
import { HEAD } from './sizes';
import { stackRoom, stacksAt } from './stacks';

/** Сколько длится переход к месту, мс. */
const GLIDE = 200;

/** Часть области кода по вертикали. */
export interface Span {
  from: number;
  to: number;
}

/**
 * Область кода: панели файлов одна под другой с общей прокруткой. Шапки складываются стопками сверху и снизу.
 * Всё, что выводится из размеров и прокрутки, область обновляет сама, см. update().
 */
export interface Code {
  el: HTMLElement;
  panes: Pane[];
  /** Прокручивал ли код владелец после последнего перерисовывания. Браузер при смене размеров двигает код и сам. */
  touched: boolean;
  /** notes — сообщения самого шага, они стоят над первым файлом. */
  show(panes: Pane[], notes: string): void;
  /** Высота всего кода, если развернуть свёрнутые файлы. */
  fullHeight(): number;
  /** Где сейчас виден код файла: между его шапкой и шапкой следующего. */
  window(pane: Pane): Span;
  /** Где будет виден код файла, когда прокрутка дойдёт до него. */
  room(pane: Pane): Span;
  /** Видна ли строка, то есть не за краем и не под шапками. */
  isSeen(pane: Pane, row: HTMLElement): boolean;
  scrollTo(top: number, left?: number): void;
  /** Плавно ведёт к месту, замедляясь к концу. Новый переход и прокрутка владельца его прерывают. onEnd вызывается, когда код встал. */
  glideTo(top: number, left: number, onEnd: () => void): void;
  isGliding(): boolean;
  /** Сразу заканчивает начатый переход. */
  land(): void;
  /** Показывает начало шага: первое сообщение об ошибке, а если ошибок нет, первое место. */
  toStart(): void;
  /** Показывает в файле первую строку шага, а без неё его начало: сообщение об ошибке стоит первым. */
  toPlace(pane: Pane): void;
  /** Прокручивает к строке так, чтобы над ней осталось above строк. */
  toRow(pane: Pane, row: HTMLElement, above: number): void;
  spot(): Spot;
  restore(spot: Spot): void;
  /** Меняет что-то вокруг, а верхнюю видимую строку оставляет на месте. */
  hold(change: () => void): void;
  /** Сворачивает или разворачивает файл. При сворачивании его шапка остаётся на месте. */
  fold(pane: Pane, folded: boolean): void;
}

/** onScroll вызывается, только когда код прокручивает владелец. */
export function createCode(onScroll: () => void): Code {
  const el = element('<div class="dw-code"><div class="dw-sheet"></div></div>');
  const sheet = el.firstElementChild as HTMLElement;
  const notes = element('<div class="dw-notes"></div>');

  const topOf = (item: HTMLElement) => item.getBoundingClientRect().top - el.getBoundingClientRect().top;
  const stacks = (index: number) => stacksAt(index, code.panes.length, stackRoom(el.clientHeight));
  /** Прокручивает так, чтобы то, что стоит на высоте y, оказалось под верхней стопкой файла. */
  const bring = (pane: Pane, y: number) => code.scrollTo(el.scrollTop + y - code.room(pane).from);
  const bringStart = (pane: Pane) => bring(pane, topOf(pane.start) + HEAD);

  /** Номер файла, чей код сейчас под верхней стопкой. */
  function currentIndex(): number {
    let current = 0;
    code.panes.forEach((pane, index) => {
      if (topOf(pane.start) <= (stacks(index).above - 1) * HEAD + 1) current = index;
    });
    return current;
  }

  /**
   * Раздаёт шапкам места в стопках. Пока помещаются все, места не зависят от прокрутки. Иначе
   * прилипают ближайшие к текущему файлу, а остальные получают место за краем.
   */
  function stick(): void {
    const current = currentIndex();
    const { above, below } = stacks(current);
    code.panes.forEach(({ el: pane }, index) => {
      const slot = index > current ? stacks(index).above - 1 : above - 1 - (current - index);
      pane.style.setProperty('--dw-above', String(slot));
      pane.style.setProperty('--dw-below', String(below - (index - current)));
    });
  }

  /**
   * Обновляет всё, что зависит от размеров и прокрутки. Вызывается здесь же: после каждого изменения
   * внутри области и перед каждым расчётом, потому что снаружи могли поменяться размеры. За остальным
   * следит ResizeObserver.
   */
  function update(): void {
    // Шапки и сообщения шириной с видимую часть. Постоянная полоса прокрутки в неё не входит.
    sheet.style.setProperty('--dw-width', `${el.getBoundingClientRect().width - (el.offsetWidth - el.clientWidth)}px`);
    stick();
    containWheel(el);
  }

  const sheetHeight = () => sheet.getBoundingClientRect().height;

  /**
   * Прокручивает до top. Пока есть свёрнутые файлы, кода может не хватить, и тогда шапка уехала бы
   * из-под курсора, поэтому недостающая высота добавляется под кодом.
   */
  function scrollWithTail(top: number): void {
    sheet.style.paddingBottom = '';
    const missing = top + el.clientHeight - sheetHeight();
    if (missing > 1 && code.panes.some(({ folded }) => folded)) sheet.style.paddingBottom = `${missing}px`;
    code.scrollTo(top);
  }

  /** Начатый переход: land ставит код сразу в его конец. */
  let glide: { frame: number; land: () => void } | null = null;
  function stop(): void {
    if (glide) cancelAnimationFrame(glide.frame);
    glide = null;
  }

  const code: Code = {
    el,
    panes: [],
    touched: false,
    show(panes, html) {
      code.panes = panes;
      notes.innerHTML = html;
      sheet.style.paddingBottom = '';
      sheet.classList.toggle('dw-many', panes.length > 1);
      sheet.replaceChildren(notes, ...panes.map((pane) => pane.el));
      update();
    },
    fullHeight() {
      update();
      sheet.classList.add('dw-unfolded');
      const height = sheetHeight() - (parseFloat(sheet.style.paddingBottom) || 0);
      sheet.classList.remove('dw-unfolded');
      return Math.ceil(height) + el.offsetHeight - el.clientHeight;
    },
    window(pane) {
      const next = code.panes[code.panes.indexOf(pane) + 1];
      return { from: topOf(pane.head) + HEAD, to: Math.min(el.clientHeight, next ? topOf(next.head) : Infinity) };
    },
    room(pane) {
      const { above, below } = stacks(code.panes.indexOf(pane));
      return { from: above * HEAD, to: el.clientHeight - below * HEAD };
    },
    isSeen(pane, row) {
      const { from, to } = code.window(pane);
      const top = topOf(row);
      return !pane.folded && top + row.offsetHeight > from + 4 && top < to - 4;
    },
    isGliding: () => !!glide,
    land() {
      const { land } = glide ?? {};
      stop();
      land?.();
    },
    glideTo(top, left, onEnd) {
      stop();
      const [fromTop, fromLeft] = [el.scrollTop, el.scrollLeft];
      const move = (part: number) => {
        el.scrollTop = fromTop + (top - fromTop) * part;
        el.scrollLeft = fromLeft + (left - fromLeft) * part;
        update();
      };
      const land = () => {
        move(1);
        onEnd();
      };
      code.touched = false;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        land();
        return;
      }
      const began = performance.now();
      const own = glide = { frame: 0, land };
      const tick = (now: number) => {
        const time = clamp((now - began) / GLIDE, 0, 1);
        if (time === 1) {
          stop();
          land();
          return;
        }
        move(1 - (1 - time) ** 3);
        own.frame = requestAnimationFrame(tick);
      };
      own.frame = requestAnimationFrame(tick);
    },
    scrollTo(top, left = el.scrollLeft) {
      stop();
      el.scrollTop = top;
      el.scrollLeft = left;
      update();
    },
    toStart() {
      update();
      const pane = code.panes.find((other) => other.hasErrors()) ?? code.panes.find(({ marked }) => marked.length);
      if (notes.firstChild || !pane) code.scrollTo(0, 0);
      else if (pane.hasErrors()) {
        el.scrollLeft = 0;
        bringStart(pane);
      } else code.toPlace(pane);
    },
    toPlace(pane) {
      el.scrollLeft = 0;
      const { marked } = pane;
      if (!marked.length) {
        bringStart(pane);
        return;
      }
      const line = marked[0].getBoundingClientRect();
      const { from, to } = code.room(pane);
      const free = to - from - (marked[marked.length - 1].getBoundingClientRect().bottom - line.top);
      code.toRow(pane, marked[0], code.panes.length > 1 ? 2 : clamp(Math.floor(free / line.height / 2), 2, 5));
    },
    toRow(pane, row, count) {
      const index = pane.rows.indexOf(row) - count;
      if (index > 0) bring(pane, topOf(pane.rows[index]));
      else bringStart(pane);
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
      update();
      scrollWithTail(top);
      const pane = row && code.panes[row.pane];
      const item = pane && !pane.folded && pane.rows[row.row];
      const shift = item ? topOf(item) - row.y : 0;
      code.scrollTo(el.scrollTop + (Math.abs(shift) > 1 ? shift : 0), left);
    },
    hold(change) {
      const spot = code.spot();
      change();
      code.restore(spot);
    },
    fold(pane, folded) {
      const { scrollTop } = el;
      const current = currentIndex();
      if (folded && code.panes.indexOf(pane) < current) {
        // Файл выше того, который на экране: код под стопкой не должен сдвинуться.
        const { start } = code.panes[current];
        const before = topOf(start) + scrollTop;
        pane.setFolded(true);
        scrollWithTail(scrollTop + topOf(start) + el.scrollTop - before);
        return;
      }
      // Если шапка прилипла сверху, код под ней прокручен, и нужно вернуться к его началу.
      const stuck = Math.max(0, topOf(pane.head) - topOf(pane.start));
      pane.setFolded(folded);
      scrollWithTail(scrollTop - stuck);
      if (folded) return;
      // Если код развёрнутого файла оказался за нижним краем, он показывается от начала.
      const row = pane.rows[Math.min(3, pane.rows.length - 1)];
      if (row ? !code.isSeen(pane, row) : topOf(pane.start) + HEAD > code.room(pane).to - 4) bringStart(pane);
    },
  };

  /** Код взял владелец: начатый переход ему уже не мешает. */
  const take = () => {
    code.touched = true;
    stop();
  };
  for (const event of ['wheel', 'touchstart', 'pointerdown']) el.addEventListener(event, take, { passive: true });
  // Клавиши прокручивают область, по которой щёлкнули последней, а событие приходит туда, где фокус, чаще всего в body.
  let isPressed = false;
  document.addEventListener('pointerdown', ({ target }) => { isPressed = el.contains(target as Node); }, true);
  document.addEventListener('keydown', ({ target }) => { if (isPressed || el.contains(target as Node)) take(); }, true);

  el.addEventListener('scroll', () => {
    if (!code.panes.length) return;
    // Высота, добавленная под кодом ради шапки, убирается по мере того, как перестаёт быть нужна.
    if (code.touched && sheet.style.paddingBottom) {
      const spare = sheetHeight() - el.clientHeight - el.scrollTop;
      sheet.style.paddingBottom = `${Math.max(0, parseFloat(sheet.style.paddingBottom) - spare)}px`;
    }
    update();
    if (code.touched) onScroll();
  });
  const observer = new ResizeObserver(update);
  observer.observe(el);
  observer.observe(sheet);
  return code;
}
