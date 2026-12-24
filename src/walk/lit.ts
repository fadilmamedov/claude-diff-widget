import type { MarkRange } from '../types';
import type { Code } from './code';
import { clamp, element } from './controls';
import type { Pane } from './pane';
import { outline, type Box } from './plate';
import { createRail } from './rail';
import { LINE } from './sizes';
import type { Piece } from './types';

/** Отступ плашки от кода по бокам. */
const PAD = 3;

/** Цвета строк, у которых место рисуется своим оттенком. */
const TINTS = ['add', 'del', 'mark', 'mark-blue'];

/** Место в коде. С part это часть: from — позиция в первой строке, to — в последней. Без part строки целиком. */
interface PlaceSpot {
  pane: Pane;
  lines: number[];
  part?: MarkRange;
}

/** Связь пояснения с кодом: наведение на фразу показывает все её места, щелчки ведут по ним по кругу. */
export interface Lit {
  /** Плашки под местами. Лежат в области кода и прокручиваются вместе с ней. */
  layer: HTMLElement;
  /** Столбики у края кода. Стоят поверх него и не прокручиваются. */
  rail: HTMLElement;
  /** Новый шаг: куски его фраз по именам. Панели файлов к этому времени уже стоят на месте. */
  show(pieces: Map<string, Piece[]>): void;
  /** Рисует всё заново: строки перерисованы или стоят на другом месте. */
  refresh(): void;
}

/** Строка экрана: сам код места на ней и какого цвета её фон. */
interface Strip extends Box {
  tint: string;
}

/** Место на экране. */
interface Shown {
  spot: PlaceSpot;
  rows: HTMLElement[];
  /** Сам код места по строкам экрана, в координатах окна, без отступов слева. Пустая строка имеет нулевую ширину. */
  strips: Strip[];
  /** Края места по вертикали относительно верха области кода. */
  top: number;
  bottom: number;
}

/** text — панель с пояснением, isSelecting отличает выделение текста от щелчка. unfold разворачивает файл, onJump вызывается, когда код встал на место. */
export function createLit(code: Code, text: HTMLElement, isSelecting: (click: MouseEvent) => boolean, unfold: (pane: Pane) => void, onJump: () => void): Lit {
  const layer = element('<div class="dw-spots"></div>');
  const { el } = code;
  const rail = createRail(el);
  let byName = new Map<string, PlaceSpot[]>();
  /** Выбранная фраза и место, на котором сейчас владелец. */
  let chosen: { name: string; spot: PlaceSpot } | null = null;
  /** Фраза под указателем. */
  let hovered: string | null = null;

  const edges = () => el.getBoundingClientRect();
  const spotsOf = (name: string | null | undefined) => (name && byName.get(name)) || [];

  function locate(spot: PlaceSpot): Shown {
    const rows = spot.lines.map((line) => spot.pane.rows[spot.pane.rowOf[line]]);
    const strips = rows.flatMap((row, i): Strip[] => {
      const cell = row.querySelector<HTMLElement>('.dv-c')!;
      const own = cell.textContent!;
      const from = spot.part && i === 0 ? spot.part.from : own.length - own.trimStart().length;
      const to = spot.part && i === rows.length - 1 ? spot.part.to : own.trimEnd().length;
      const box = row.getBoundingClientRect();
      const inked = from < to ? linesOf([...rangeOf(cell, from, to).getClientRects()]) : [];
      const lines = inked.length ? inked : [rect(box.left, box.top, box.left, box.bottom)];
      const tint = TINTS.find((name) => row.classList.contains(`dv-${name}`)) ?? 'plain';
      return lines.map(({ left, right, top, bottom }) => ({ left, right, top, bottom, tint }));
    });
    const { top } = edges();
    return { spot, rows, strips, top: strips[0].top - top, bottom: strips[strips.length - 1].bottom - top };
  }

  /** Края места по горизонтали и края, между которыми оно видно: слева его закрывают номера. Нужны только части одной строки. */
  function sides({ spot, rows, strips }: Shown) {
    if (!spot.part || rows.length > 1) return null;
    const from = rows[0].querySelector('.dv-m')!.getBoundingClientRect().right;
    return { left: Math.min(...strips.map(({ left }) => left)), right: Math.max(...strips.map(({ right }) => right)), from, to: edges().left + el.clientWidth };
  }

  /** Видно ли место целиком. Длинные строки целиком смотрятся только по вертикали: они бывают шире экрана. */
  function isWhole(shown: Shown): boolean {
    const { from, to } = code.window(shown.spot.pane);
    return shown.top >= from - 1 && shown.bottom <= to + 1 && isWholeAcross(shown);
  }

  function isWholeAcross(shown: Shown): boolean {
    const part = sides(shown);
    return !part || (part.left >= part.from - 1 && part.right <= part.to + 1);
  }

  /** Прокрутка, при которой место видно целиком, насколько оно помещается, и вокруг него есть код. */
  function target(shown: Shown): { top: number; left: number } {
    const { from, to } = code.room(shown.spot.pane);
    const { scrollTop, scrollLeft } = el;
    const spare = to - from - (shown.bottom - shown.top);
    // Если не хватает только ширины, по вертикали код стоит.
    const isWholeDown = shown.top >= from - 1 && shown.bottom <= to + 1;
    const top = isWholeDown ? scrollTop : scrollTop + shown.top - from - Math.max(0, spare) * 0.4;
    let left = 0;
    const part = sides(shown);
    if (part) {
      // Вбок код сдвигается, только если от начала строк место не помещается.
      const beyond = part.right + scrollLeft - part.to;
      if (isWholeAcross(shown)) left = scrollLeft;
      else if (beyond > 0) left = Math.min(beyond + 24, part.left + scrollLeft - part.from - 24);
    }
    return { top: clamp(top, 0, el.scrollHeight - el.clientHeight), left: clamp(left, 0, el.scrollWidth - el.clientWidth) };
  }

  /** Где место во всей высоте прокрутки. Место свёрнутого файла стоит там, где его шапка. */
  function extentOf(spot: PlaceSpot, shown: Shown | null): { from: number; to: number } {
    if (shown) return { from: shown.top + el.scrollTop, to: shown.bottom + el.scrollTop };
    const from = spot.pane.start.getBoundingClientRect().top - edges().top + el.scrollTop;
    return { from, to: from };
  }

  function draw(): void {
    layer.replaceChildren();
    // Пока указатель на другой фразе, и в коде, и на полосе видны только её места: места двух фраз вместе не различить.
    const name = hovered ?? chosen?.name ?? null;
    const current = name === chosen?.name ? chosen?.spot : null;
    rail.show(name, spotsOf(name).map((spot) => {
      const shown = spot.pane.folded ? null : locate(spot);
      const isCurrent = spot === current;
      if (shown) drawSpot(shown, isCurrent);
      return { ...extentOf(spot, shown), isCurrent };
    }));
    for (const phrase of text.querySelectorAll<HTMLElement>('.dw-ref')) {
      phrase.classList.toggle('dw-chosen', phrase.dataset.ref === chosen?.name);
    }
  }

  /** Рисует место одной плашкой, а если между его строками есть чужие, то по плашке на каждый кусок. */
  function drawSpot({ spot, strips }: Shown, isCurrent: boolean): void {
    const origin = edges();
    const groups: Strip[][] = [];
    for (const strip of strips) {
      const last = groups[groups.length - 1];
      if (last && Math.abs(last[last.length - 1].bottom - strip.top) < 2) last.push(strip);
      else groups.push([strip]);
    }
    groups.forEach((group, index) => {
      const inked = group.filter((strip) => strip.right > strip.left);
      if (!inked.length) return;
      const left = Math.min(...inked.map((strip) => strip.left)) - PAD;
      const right = Math.max(...inked.map((strip) => strip.right)) + PAD;
      const { top } = group[0];
      const { bottom } = group[group.length - 1];
      const bands = group.map((strip, row): Strip => ({
        // У плашки вырезаны только углы: до начала места в первой строке и после его конца в последней.
        left: spot.part && index === 0 && row === 0 ? strip.left - PAD - left : 0,
        right: (spot.part && index === groups.length - 1 && row === group.length - 1 ? strip.right + PAD : right) - left,
        top: strip.top - top,
        bottom: (group[row + 1]?.top ?? bottom) - top,
        tint: strip.tint,
      }));
      const plate = element(`<div class="dw-spot${isCurrent ? ' dw-current' : ''}"></div>`);
      const colors = bands.map((band) => `var(--dw-on-${band.tint}) ${band.top}px ${band.bottom}px`);
      plate.style.cssText = `left:${left - origin.left + el.scrollLeft}px;top:${top - origin.top + el.scrollTop}px;`
        + `width:${right - left}px;height:${bottom - top}px;clip-path:path("${outline(bands)}");background:linear-gradient(${colors.join()})`;
      layer.append(plate);
    });
  }

  /** Ведёт к месту. Если оно видно целиком, код стоит. */
  function go(name: string, spot: PlaceSpot): void {
    chosen = { name, spot };
    if (spot.pane.folded) unfold(spot.pane);
    const shown = locate(spot);
    if (code.isGliding() || !isWhole(shown)) {
      const { top, left } = target(shown);
      code.glideTo(top, left, () => {
        onJump();
        draw();
      });
    }
    draw();
  }

  const phraseAt = (event: Event) => (event.target as HTMLElement).closest<HTMLElement>('.dw-ref')?.dataset.ref ?? null;
  const hover = (name: string | null) => {
    if (name === hovered) return;
    hovered = name;
    draw();
  };
  text.addEventListener('pointerover', (event) => hover(phraseAt(event)));
  text.addEventListener('pointerleave', () => hover(null));
  // Второй и следующие щелчки подряд браузер считает выделением слова, а здесь это переходы по местам.
  text.addEventListener('mousedown', (event) => {
    if (event.detail > 1 && phraseAt(event)) event.preventDefault();
  });
  text.addEventListener('click', (event) => {
    // Выделение текста мышью и ссылка внутри фразы щелчком по фразе не считаются.
    if (isSelecting(event) || (event.target as HTMLElement).closest('a')) return;
    const name = phraseAt(event);
    const spots = spotsOf(name);
    if (name && spots.length) {
      const next = chosen?.name === name ? spots.indexOf(chosen.spot) + 1 : 0;
      go(name, spots[next % spots.length]);
    } else if (chosen) {
      chosen = null;
      draw();
    }
  });

  // Места могут сдвинуться от размеров, свёрнутых файлов и переноса строк.
  let frame = 0;
  const later = () => {
    if (!chosen && hovered === null) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  };
  // Плашки прокручиваются вместе с кодом сами, но место за боковым краем зависит и от прокрутки.
  el.addEventListener('scroll', later);
  const observer = new ResizeObserver(later);
  observer.observe(el);
  observer.observe(el.firstElementChild!);
  return {
    layer,
    rail: rail.el,
    show(pieces) {
      cancelAnimationFrame(frame);
      chosen = hovered = null;
      byName = collect(pieces, code.panes);
      draw();
    },
    refresh: draw,
  };
}

/** Места по фразам, в том порядке, в котором они стоят в коде: по нему идут щелчки. */
function collect(pieces: Map<string, Piece[]>, panes: Pane[]): Map<string, PlaceSpot[]> {
  return new Map([...pieces].map(([name, own]) => {
    const spots = own.flatMap(({ file, lines, part }): PlaceSpot[] => {
      const pane = panes.find((other) => other.file === file);
      return pane?.rowOf.length && lines.length ? [{ pane, lines, part }] : [];
    });
    return [name, spots.sort(inOrder(panes))];
  }));
}

function inOrder(panes: Pane[]) {
  return (a: PlaceSpot, b: PlaceSpot) => panes.indexOf(a.pane) - panes.indexOf(b.pane)
    || a.lines[0] - b.lines[0]
    || (a.part?.from ?? 0) - (b.part?.from ?? 0);
}

const rect = (left: number, top: number, right: number, bottom: number) => new DOMRect(left, top, right - left, bottom - top);

/** Кусочки разного цвета на одной строке экрана складываются в одну полосу высотой со строку кода. */
function linesOf(parts: DOMRect[]): DOMRect[] {
  const lines: DOMRect[] = [];
  for (const part of parts) {
    if (!part.width) continue;
    const middle = part.top + part.height / 2;
    const index = lines.findIndex((line) => Math.abs(line.top + line.height / 2 - middle) < LINE / 2);
    const own = rect(part.left, middle - LINE / 2, part.right, middle + LINE / 2);
    if (index < 0) lines.push(own);
    else lines[index] = rect(Math.min(lines[index].left, own.left), lines[index].top, Math.max(lines[index].right, own.right), lines[index].bottom);
  }
  return lines;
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
