import type { Code } from './code';
import { clamp, element } from './controls';
import type { Pane } from './pane';
import { HEAD, LINE } from './sizes';
import { stackRoom } from './stacks';
import type { Piece } from './types';

// Имя подсветки в CSS. Реестр подсветок общий на страницу, но курсор бывает только на одной фразе.
const HIGHLIGHT = 'dw-lit';

// Высота метки, и она же вместе с отступом от края.
const FAR = 22;
const FAR_ROOM = 30;

/** Подсветка кусков кода из пояснения: наведение на фразу, метка о кусках за краем и переход к ним по щелчку. */
export interface Lit {
  /** Метка у правого края кода. */
  far: HTMLElement;
  /** Новый шаг: куски его фраз по именам. */
  show(pieces: Map<string, Piece[]>): void;
  /** Подсвечивает заново, если курсор на фразе: строки перерисованы или стоят на другом месте. */
  refresh(): void;
}

/** Кусок на экране: его строки и то место, которое они занимают в области кода. */
interface Shown {
  piece: Piece;
  pane: Pane;
  rows: HTMLElement[];
  top: number;
  bottom: number;
  /** Только у части строки. */
  range: Range | null;
}

/** text — панель с пояснением, isSelecting отличает выделение текста от щелчка. unfold разворачивает файл, onJump вызывается после перехода к куску. */
export function createLit(code: Code, text: HTMLElement, isSelecting: (click: MouseEvent) => boolean, unfold: (pane: Pane) => void, onJump: () => void): Lit {
  const far = element('<div class="dw-far" hidden></div>');
  let pieces = new Map<string, Piece[]>();
  let phrase: HTMLElement | null = null;
  let litRows: HTMLElement[] = [];
  /** Кусок, к которому вёл последний щелчок по фразе. */
  let last = new WeakMap<HTMLElement, number>();

  const piecesOf = (el: HTMLElement) => pieces.get(el.dataset.ref!) ?? [];
  const paneOf = ({ file }: Piece) => code.panes.find((pane) => pane.file === file);
  const edges = () => el.getBoundingClientRect();
  const { el } = code;

  function locate(piece: Piece): Shown | null {
    const pane = paneOf(piece);
    const rows = pane?.rowOf.length ? piece.lines.map((line) => pane.rows[pane.rowOf[line]]) : [];
    if (!pane || !rows.length) return null;
    const { top } = edges();
    const first = rows[0].getBoundingClientRect();
    const shown: Shown = { piece, pane, rows, top: first.top - top, bottom: rows[rows.length - 1].getBoundingClientRect().bottom - top, range: null };
    if (!piece.part) return shown;
    const range = rangeOf(rows[0].querySelector('.dv-c')!, piece.part.from, piece.part.to);
    // Перенесённая строка может быть выше экрана, поэтому место части считается по тем её строкам, где она стоит.
    const height = first.height / Math.max(1, Math.round(first.height / LINE));
    const box = range.getBoundingClientRect();
    const from = Math.floor((box.top - first.top) / height);
    const to = Math.ceil((box.bottom - first.top) / height);
    return { ...shown, range, top: first.top - top + from * height, bottom: first.top - top + to * height };
  }

  /** Виден ли кусок хотя бы частично. У нескольких строк считаются только свои: между ними бывают чужие. */
  function isSeen({ pane, rows, range, top, bottom }: Shown): boolean {
    if (!range) return rows.some((row) => code.isSeen(pane, row));
    const { from, to } = code.window(pane);
    return bottom > from + 4 && top < to - 4;
  }

  /** Края части строки и края места, где она видна: слева его закрывают номера. */
  function sides({ rows, range }: Shown) {
    const { left, right } = range!.getBoundingClientRect();
    const from = rows[0].querySelector('.dv-m')!.getBoundingClientRect().right;
    return { left, right, from, to: edges().left + el.clientWidth };
  }

  /** Виден ли кусок целиком. Без части строки смотрим только по вертикали: строка бывает шире экрана. */
  function isWhole(shown: Shown): boolean {
    const { from, to } = code.window(shown.pane);
    return shown.top >= from - 1 && shown.bottom <= to + 1 && isWholeAcross(shown);
  }

  function isWholeAcross(shown: Shown): boolean {
    if (!shown.range) return true;
    const { left, right, from, to } = sides(shown);
    return left >= from - 1 && right <= to + 1;
  }

  /** Прокрутка, при которой кусок виден целиком, насколько он помещается. */
  function target(shown: Shown): { top: number; left: number } {
    const { from, to } = code.room(shown.pane);
    const { scrollTop, scrollLeft } = el;
    const highest = scrollTop + shown.top - from;
    const lowest = scrollTop + shown.bottom - to;
    const spare = highest - lowest;
    let top = scrollTop;
    if (spare < 0) top = highest; // кусок выше экрана показан с начала
    else if (scrollTop < lowest || scrollTop > highest) {
      if (!isSeen(shown)) top = highest - Math.min(spare, 5 * LINE);
      else top = scrollTop < lowest ? lowest + Math.min(spare, LINE) : highest - Math.min(spare, LINE);
    }
    let left = 0;
    if (shown.range) {
      const part = sides(shown);
      // Вбок код сдвигается, только если от начала строк кусок не помещается.
      const beyond = part.right + scrollLeft - part.to;
      if (isWholeAcross(shown)) left = scrollLeft;
      else if (beyond > 0) left = Math.min(beyond + 16, part.left + scrollLeft - part.from - 16);
    }
    return {
      top: clamp(top, 0, el.scrollHeight - el.clientHeight),
      left: clamp(left, 0, el.scrollWidth - el.clientWidth),
    };
  }

  /** Некуда ли вести: кусок виден целиком или виден настолько, насколько помещается. */
  function isShown(piece: Piece): boolean {
    const shown = paneOf(piece)?.folded ? null : locate(piece);
    if (!shown) return false;
    if (isWhole(shown)) return true;
    const { top, left } = target(shown);
    return Math.abs(top - el.scrollTop) <= 2 && Math.abs(left - el.scrollLeft) <= 2;
  }

  function clear(): void {
    if (!phrase) return;
    for (const row of litRows) row.classList.remove('dw-lit');
    litRows = [];
    if ('highlights' in CSS) CSS.highlights.delete(HIGHLIGHT);
    far.hidden = true;
    phrase = null;
  }

  function light(next: HTMLElement): void {
    clear();
    phrase = next;
    const ranges: Range[] = [];
    const away = { up: 0, down: 0, left: 0, right: 0 };
    for (const piece of piecesOf(next)) {
      const pane = paneOf(piece);
      if (pane?.folded) {
        // У свёрнутого файла видна только шапка, по ней и видно, в какой он стороне.
        if (pane.head.getBoundingClientRect().top - edges().top < el.clientHeight / 2) away.up++;
        else away.down++;
        continue;
      }
      const shown = locate(piece);
      if (!shown) continue;
      if (shown.range && 'highlights' in CSS) ranges.push(shown.range);
      else litRows.push(...shown.rows);
      if (!isSeen(shown)) {
        if (shown.top < code.window(shown.pane).from) away.up++;
        else away.down++;
      } else if (shown.range) {
        const { left, right, from, to } = sides(shown);
        if (left < from - 2) away.left++;
        else if (right > to + 2 && left > from + 40) away.right++;
      }
    }
    for (const row of litRows) row.classList.add('dw-lit');
    if (ranges.length) CSS.highlights.set(HIGHLIGHT, new Highlight(...ranges));
    showFar(away);
  }

  function showFar({ up, down, left, right }: Record<'up' | 'down' | 'left' | 'right', number>): void {
    far.textContent = [up && `↑ ${up} выше`, down && `↓ ${down} ниже`, left && `← ${left} левее`, right && `→ ${right} правее`].filter(Boolean).join('   ');
    far.hidden = !far.textContent;
    const stuck = Math.min(code.panes.length, stackRoom(el.clientHeight));
    const isAbove = up && !down && !left && !right;
    far.style.top = `${freeTop(isAbove ? stuck * HEAD + 8 : el.clientHeight - FAR_ROOM - (stuck - 1) * HEAD)}px`;
  }

  /** Место для метки как можно ближе к нужному, но не на шапке: если кода мало, шапки стоят не у края. */
  function freeTop(wanted: number): number {
    const heads = code.panes.map(({ head }) => head.getBoundingClientRect().top - edges().top);
    const lowest = Math.max(0, el.clientHeight - FAR_ROOM);
    const places = [wanted, ...heads.map((top) => top + HEAD + 4), ...heads.map((top) => top - FAR - 4)]
      .filter((top) => top >= 0 && top <= lowest && heads.every((head) => top >= head + HEAD || top + FAR <= head))
      .sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
    return places[0] ?? clamp(wanted, 0, lowest);
  }

  /** Ведёт к следующему куску, который виден не целиком, по кругу. */
  function jump(next: HTMLElement): void {
    const own = piecesOf(next);
    const start = (last.get(next) ?? -1) + 1;
    const index = own.map((_, i) => (start + i) % own.length).find((i) => paneOf(own[i]) && !isShown(own[i]));
    if (index === undefined) return;
    last.set(next, index);
    const pane = paneOf(own[index])!;
    if (pane.folded) unfold(pane);
    const shown = locate(own[index]);
    if (!shown) return;
    const { top, left } = target(shown);
    code.scrollTo(top, left);
    // Частые щелчки по фразе выделяют в ней слово, а оно владельцу не нужно.
    getSelection()!.removeAllRanges();
    onJump();
    if (phrase) light(phrase);
  }

  const phraseAt = (event: Event) => (event.target as HTMLElement).closest<HTMLElement>('.dw-ref');
  text.addEventListener('pointerover', (event) => {
    const next = phraseAt(event);
    if (next === phrase) return;
    if (next) light(next);
    else clear();
  });
  text.addEventListener('pointerleave', clear);
  text.addEventListener('click', (event) => {
    const next = phraseAt(event);
    // Выделение текста мышью и ссылка внутри фразы щелчком по фразе не считаются.
    if (next && !isSelecting(event) && !(event.target as HTMLElement).closest('a')) jump(next);
  });

  return {
    far,
    show(next) {
      clear();
      pieces = next;
      last = new WeakMap();
    },
    refresh() { if (phrase) light(phrase); },
  };
}

/** Диапазон символов ячейки с from до to. Строится каждый раз заново, потому что раскраска заменяет содержимое ячеек. */
function rangeOf(cell: HTMLElement, from: number, to: number): Range {
  const range = new Range();
  range.selectNodeContents(cell);
  const texts = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  let pos = 0;
  while (texts.nextNode()) {
    const node = texts.currentNode as Text;
    const end = pos + node.length;
    if (from >= pos && from < end) range.setStart(node, from - pos);
    if (to > pos && to <= end) {
      range.setEnd(node, to - pos);
      break;
    }
    pos = end;
  }
  return range;
}
