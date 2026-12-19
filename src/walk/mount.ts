import { injectStyles } from '../table';
import { createCode } from './code';
import { attributes, clamp, element, iconHtml, messagesHtml, watchSelection } from './controls';
import { makeDraggable, watchZoom } from './drag';
import { createLit } from './lit';
import { createPane, type Pane } from './pane';
import { createPopover } from './popover';
import { Session, type Spot } from './session';
import { createSide } from './side';
import { HEAD, LINE } from './sizes';
import { MIN_CODE } from './stacks';
import { createText, noteHtml, slideHtml, stepHtml, summaryHtml } from './text';
import { createTop, stepsListHtml } from './top';
import type { Problem, Step, StepFile, Walk, WalkFile } from './types';
import CSS from './walk.css';

const DEFAULT_HEIGHT = 860;
const MIN_HEIGHT = 420;
const MAX_HEIGHT = 1400;
/** Высота разделителя между кусками и промежуток между файлами. */
const GAP = 24;
const BETWEEN = 12;
/** Высота верхней строки, полосы под кодом и рамки, с запасом в пару пикселей на округление. */
const FRAME = 56;
const MIN_TEXT = 60;
/** Доля места, которую текст занимает сам, когда кода много. */
const TEXT_SHARE = 0.42;
/** Толщина черты между кодом и текстом. */
const EDGE = 1;
/** Сколько миллисекунд ждать второго нажатия двойного щелчка. */
const DOUBLE_CLICK = 500;

/** Вставляет перед anchor часть, которая проводит по коду, и связывает её панели между собой. */
export function mountWalk(anchor: Element, walk: Walk): void {
  injectStyles();
  // Стили блока `text/x-walk` вставляются вместе с первой частью, поэтому на страницы без неё они не влияют.
  injectStyles('dw-styles', CSS);
  watchZoom();
  const session = new Session(walk);
  const hasSide = walk.files.length > 1;
  const root = element('<div class="dw"></div>');
  const main = element('<div class="dw-main"></div>');
  const column = element('<div class="dw-column"></div>');
  const top = createTop(walk, hasSide);
  const side = hasSide ? createSide(walk, main) : null;
  const code = createCode(keepCode);
  const text = createText(() => { session.view().textTop = text.el.scrollTop; });
  const isSelecting = watchSelection(root);
  const lit = createLit(code, text.el, isSelecting, fold, keepJump);
  const popover = createPopover(root);

  const sideEdge = element('<div class="dw-side-edge" title="Двойной щелчок — ширина по именам"></div>');
  const textEdge = element('<div class="dw-text-edge" title="Двойной щелчок — высота по тексту"></div>');
  const bottomEdge = element('<div class="dw-bottom-edge"></div>');

  // Размеры, которые выбрал владелец. null, пока их выбирает виджет.
  let ownerHeight: number | null = null;
  let ownerTextHeight: number | null = null;
  /** Прокрутка, которую вычислил виджет. При смене ширины верхняя строка остаётся на месте и тогда, когда владелец код не трогал. */
  let placed: Spot | null = null;

  root.append(top.el);
  if (walk.problems.length) root.append(element(`<div class="dw-problems">${messagesHtml(walk.problems)}</div>`));
  if (!walk.steps.length && !walk.files.length) {
    root.classList.add('dw-empty');
    anchor.before(root);
    return;
  }
  if (side) main.append(side.el, sideEdge);
  column.append(code.el, textEdge, text.el, text.more, lit.far);
  main.append(column);
  root.append(main, popover.el, bottomEdge);
  anchor.before(root);

  const filePanes = new Map(walk.files.map((file) => [file, createPane(file, file.path, walk.showStatuses, lit.refresh)]));
  /** Панели файлов, которых нет: их место на шаге занимает путь, как его написал агент. */
  const missingPanes = new Map<StepFile, Pane>();

  function paneOf(stepFile: StepFile): Pane {
    if (stepFile.file) return filePanes.get(stepFile.file)!;
    let pane = missingPanes.get(stepFile);
    if (!pane) missingPanes.set(stepFile, pane = createPane(null, stepFile.path, walk.showStatuses, lit.refresh));
    return pane;
  }

  /** Что занимает место под верхней строкой: код с текстом или один текст. */
  function screen(): 'files' | 'step' | 'slide' {
    if (session.mode === 'files') return 'files';
    const step = walk.steps[session.step];
    return step && !step.slide ? 'step' : 'slide';
  }

  function render(): void {
    const step = walk.steps[session.step];
    const view = session.view();
    const kind = screen();
    const file = session.file!;

    const onStep: StepFile[] = kind === 'step' ? step.files : [];
    const panes = kind === 'files' ? [filePanes.get(file)!] : onStep.map(paneOf);
    panes.forEach((pane, index) => pane.update({
      index, count: panes.length, folded: view.folded.has(pane.path), stepFile: onStep[index] ?? null,
    }));
    code.show(panes, kind === 'step' ? messagesHtml(step.problems) : '');

    root.classList.toggle('dw-only-text', kind === 'slide');
    // Заметка к файлу без кода стоит на месте кода.
    root.classList.toggle('dw-only-code', kind === 'files' && !(file.note && file.lines.length));
    text.show(kind === 'files' ? noteHtml(file) : kind === 'step' ? stepHtml(step) : step ? slideHtml(step, walk.steps) : summaryHtml(walk), kind === 'slide');

    lit.show(kind === 'step' ? step.pieces : new Map());
    top.update(session);
    side?.mark(panes.flatMap((pane) => pane.file ?? []));
    placed = null;
    settle();
    text.scrollTo(view.textTop);
  }

  /** Место, которое делят код и текст. */
  function room(): number {
    return column.clientHeight - parseFloat(getComputedStyle(column).paddingBottom);
  }

  /** Высота текста: вся, какая ему нужна, но не больше своей доли или того, что осталось от кода. */
  function autoTextHeight(): number {
    return Math.min(text.fullHeight(), Math.max(room() * TEXT_SHARE, room() - EDGE - code.fullHeight()));
  }

  const clampText = (height: number) => clamp(height, MIN_TEXT, Math.max(MIN_TEXT, room() - EDGE - HEAD - MIN_CODE));

  /** Делит место между кодом и текстом. */
  function layout(): void {
    if (!root.matches('.dw-only-text, .dw-only-code')) text.setHeight(clampText(ownerTextHeight ?? autoTextHeight()));
    code.arrange();
    text.fade();
    side?.arrange();
  }

  /** Раскладывает высоты и ставит прокрутку кода: запомненную, а если владелец код не трогал, вычисленную. */
  function settle(): void {
    layout();
    code.touched = false;
    if (screen() === 'slide') return;
    const spot = session.view().code ?? placed;
    if (spot) code.restore(spot);
    else {
      code.toStart();
      placed = code.spot();
    }
    lit.refresh();
  }

  function keepCode(): void {
    session.view().code = code.spot();
  }

  /** Запоминает переход по нажатию владельца. Запоздавшее событие такой прокрутки уже ничего не должно менять. */
  function keepJump(): void {
    code.touched = false;
    keepCode();
  }

  /** Событие прокрутки приходит с задержкой, поэтому перед сменой экрана положение сохраняется ещё раз. */
  function leave(): void {
    if (code.touched && screen() !== 'slide') keepCode();
    session.view().textTop = text.el.scrollTop;
  }

  function go(step: number): void {
    leave();
    session.go(step);
    render();
  }

  function openFile(file: WalkFile): void {
    const [pane] = code.panes;
    // Если строки шага уже на экране и файл на шаге один, при переключении код остаётся на месте.
    const stays = screen() === 'step' && code.panes.length === 1 && pane.file === file && pane.marked.some((row) => code.isSeen(pane, row));
    leave();
    const spot = stays ? code.spot() : null;
    if (session.openFile(file) !== 'place') {
      render();
      return;
    }
    const line = session.placeLine(file)!;
    render();
    const opened = filePanes.get(file)!;
    if (spot) code.restore(spot);
    else code.toRow(opened, opened.rows[opened.rowOf[line]], 5);
    keepJump();
  }

  function fold(pane: Pane): void {
    const folded = !pane.folded;
    code.fold(pane, folded);
    const { folded: paths } = session.view();
    if (folded) paths.add(pane.path);
    else paths.delete(pane.path);
    keepJump();
  }

  // Окно стоит на месте, а кнопка, под которой оно открыто, уезжает вместе с кодом.
  code.el.addEventListener('scroll', () => { if (popover.owner && code.el.contains(popover.owner)) popover.close(); });

  let returnedAt = 0;
  const actions: Record<string, (arg: string, button: HTMLElement) => void> = {
    go: (step) => go(Number(step)),
    prev: () => go(session.step - 1),
    next: () => go(session.step + 1),
    back() {
      if (session.mode === 'steps') return;
      returnedAt = performance.now();
      go(session.step);
    },
    steps(_, button) {
      if (session.mode === 'files') actions.back('', button);
      else popover.open(button, stepsListHtml(session), 400);
    },
    files() {
      const file = session.mode === 'steps' && session.fileToOpen();
      if (file) openFile(file);
    },
    file: (index) => openFile(walk.files[Number(index)]),
    side() {
      leave();
      side!.toggle();
      resizeSide();
    },
    tree: () => side!.toggleTree(),
    folder: (key) => side!.toggleFolder(key),
    more: () => text.next(),
    menu: (index, button) => popover.open(button, menuHtml(index, session.wrap)),
    path: (index) => void code.panes[Number(index)].copyPath(),
    copy: (index) => void code.panes[Number(index)].copyCode(),
    wrap() {
      code.hold(() => {
        session.wrap = !session.wrap;
        root.classList.toggle('dv-wrap', session.wrap);
        layout();
      });
      keepJump();
    },
    fold: (index) => fold(code.panes[Number(index)]),
    place(index) {
      const pane = code.panes[Number(index)];
      if (pane.folded) fold(pane);
      code.toPlace(pane);
      keepJump();
    },
  };

  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const button = target.closest<HTMLElement>('[data-act]');
    const { owner } = popover;
    const inPopover = popover.el.contains(target);
    popover.close();
    if (!button || (button === owner && !inPopover) || button.matches('.dw-off')) return;
    // Ссылка в заметке и выделение текста не открывают строку списка, в которой они стоят.
    if (button.matches('.dw-own .dw-item') && (target.closest('a') || isSelecting(event))) return;
    const { act = '', arg = '' } = button.dataset;
    // Второе нажатие двойного щелчка попадает уже на кнопки шагов и не должно ничего делать.
    if (/^(steps|prev|next)$/.test(act) && event.detail > 1 && performance.now() - returnedAt < DOUBLE_CLICK) return;
    actions[act]?.(arg, button);
  });

  function drawSide(): void {
    if (!side) return;
    root.classList.toggle('dw-side-hidden', side.hidden);
    top.setSide(side.hidden);
    side.draw();
  }

  /** Панель файлов стала другой ширины, и код с текстом тоже. */
  function resizeSide(): void {
    drawSide();
    settle();
  }

  makeDraggable(sideEdge, () => {
    leave();
    const resize = side!.resize();
    return (dx) => {
      resize(dx);
      resizeSide();
    };
  });
  sideEdge.addEventListener('dblclick', () => {
    leave();
    side!.fitWidth();
    resizeSide();
  });
  makeDraggable(textEdge, () => {
    leave();
    const from = text.el.offsetHeight;
    return (_, dy) => {
      ownerTextHeight = clampText(from - dy);
      resizeText();
    };
  });
  textEdge.addEventListener('dblclick', () => {
    leave();
    ownerTextHeight = null;
    resizeText();
  });
  makeDraggable(bottomEdge, () => {
    leave();
    const from = root.offsetHeight;
    return (_, dy) => {
      ownerHeight = clamp(from + dy, MIN_HEIGHT, MAX_HEIGHT);
      setHeight();
      resizeText();
    };
  }, true);

  /** Изменилась только высота, поэтому код стоит на месте, а событие его сдвига, если он кончился, не от владельца. */
  function resizeText(): void {
    layout();
    code.touched = false;
  }

  /** Высота части: обычная, а если содержания мало, по самому высокому экрану. При переходах она не меняется. */
  function ownHeight(): number {
    const measure = (html: string, cls: string) => {
      if (!html) return 0;
      const probe = element(`<div class="dw-probe ${cls}">${html}</div>`);
      column.append(probe);
      const height = probe.getBoundingClientRect().height;
      probe.remove();
      return height;
    };
    const textHeight = (html: string) => measure(html, 'dw-text');
    const slideHeight = (html: string) => measure(html, 'dw-text dw-slide');
    const messagesHeight = (problems: Problem[]) => measure(messagesHtml(problems), '');
    const codeHeight = (file: WalkFile | null) => {
      if (!file) return HEAD;
      const { rows, rowOf } = filePanes.get(file)!;
      const body = rows.length ? rowOf.length * LINE + (rows.length - rowOf.length) * GAP : measure(noteHtml(file), '') + 32;
      return HEAD + body + messagesHeight(file.problems);
    };
    const stepHeight = (step: Step) => textHeight(stepHtml(step)) + messagesHeight(step.problems) + (step.files.length - 1) * BETWEEN
      + step.files.reduce((sum, { file, problems }) => sum + codeHeight(file) + messagesHeight(problems), 0);
    const heights = [
      side ? walk.files.length * 24 + 44 : 0,
      ...walk.files.map((file) => codeHeight(file) + (file.note && file.lines.length ? textHeight(noteHtml(file)) : 0)),
      ...walk.steps.map((step) => (step.slide ? slideHeight(slideHtml(step, walk.steps)) : stepHeight(step))),
      walk.hasSummary ? slideHeight(summaryHtml(walk)) : 0,
    ];
    return clamp(Math.ceil(Math.max(...heights)) + messagesHeight(walk.problems) + FRAME, MIN_HEIGHT, DEFAULT_HEIGHT);
  }

  function setHeight(): void {
    root.style.height = `${ownerHeight ?? ownHeight()}px`;
  }

  drawSide();
  setHeight();
  render();

  let width = root.clientWidth;
  new ResizeObserver(() => {
    if (root.clientWidth === width) return;
    // Часть нарисовали, пока места под неё ещё не было, и высота посчитана неверно.
    if (!width) {
      setHeight();
      placed = null;
    }
    width = root.clientWidth;
    resizeSide();
  }).observe(root);
  // Шрифты меняют высоту текста и ширину имён.
  document.fonts?.ready.then(() => {
    placed = null;
    resizeSide();
  });
}

function menuHtml(index: string, wrap: boolean): string {
  return `<div class="dv-menu-item"${attributes('wrap')}>${iconHtml('text-wrap')}Переносить строки${wrap ? iconHtml('check') : ''}</div>`
    + `<div class="dv-menu-item"${attributes('copy', index)}>${iconHtml('copy')}Скопировать код</div>`;
}
