import type { Walk, WalkFile } from './types';

/** Положение прокрутки кода. Строка надёжнее пикселей: после смены ширины или переноса строк она стоит на другой высоте. */
export interface Spot {
  top: number;
  left: number;
  /** Верхняя видимая строка: номер панели на экране, номер строки таблицы и её расстояние от края области кода. */
  row: { pane: number; row: number; y: number } | null;
}

/** То, что помнит один шаг или один файл. */
export interface View {
  /** null, пока владелец не прокручивал код: тогда положение каждый раз вычисляется заново. */
  code: Spot | null;
  textTop: number;
  /** Пути свёрнутых файлов. */
  folded: Set<string>;
}

/** С какого места показать открытый файл: с запомненного, с места текущего шага или с начала. */
export type OpenAt = 'memory' | 'place' | 'start';

interface FileView extends View {
  /** Шаг, на котором файл открывали в последний раз. */
  step: number;
}

/** Состояние одной части: шаг, режим, открытый файл и память о прокрутке. О странице не знает. */
export class Session {
  /** Номер шага с 0. Число шагов означает итог. */
  step = 0;
  mode: 'steps' | 'files' = 'steps';
  /** Файл, который смотрели последним в режиме «Файлы». */
  file: WalkFile | null = null;
  wrap = false;

  private stepViews = new Map<number, View>();
  private fileViews = new Map<WalkFile, FileView>();
  /** Шаг, с которого в последний раз открывали режим «Файлы». */
  private filesStep: number | null = null;

  constructor(readonly walk: Walk) {
    if (walk.steps.length) return;
    this.mode = 'files';
    this.file = this.firstWithCode();
  }

  /** Номер последнего экрана: итога, а если его нет, последнего шага. */
  get last(): number {
    return this.walk.steps.length - (this.walk.hasSummary ? 0 : 1);
  }

  /** Память того, что сейчас на экране. У шагов и файлов она раздельная. */
  view(): View {
    if (this.mode === 'files' && this.file) return this.fileView(this.file);
    let view = this.stepViews.get(this.step);
    if (!view) this.stepViews.set(this.step, view = { code: null, textTop: 0, folded: new Set() });
    return view;
  }

  /** Переходит к шагу, если он есть. */
  go(step: number): void {
    if (!(step >= 0 && step <= this.last)) return;
    this.step = step;
    this.back();
  }

  /** Возвращает к шагам, на тот же шаг. */
  back(): void {
    if (!this.walk.steps.length) return;
    this.mode = 'steps';
    const { code } = this.view();
    if (code) code.left = 0;
  }

  /** Открывает файл в режиме «Файлы». Шаг при этом не меняется. */
  openFile(file: WalkFile): OpenAt {
    const seen = this.fileViews.get(file);
    const view = this.fileView(file);
    const atPlace = this.placeLine(file) !== null && (!seen || seen.step !== this.step);
    if (atPlace) view.code = null;
    view.step = this.step;
    this.file = file;
    this.mode = 'files';
    this.filesStep = this.step;
    return atPlace ? 'place' : view.code ? 'memory' : 'start';
  }

  /** Какой файл открывает кнопка «Файлы»: первый файл нового шага, иначе тот, который смотрели последним. */
  fileToOpen(): WalkFile | null {
    const onStep = this.filesStep !== this.step && this.walk.steps[this.step]?.files.find(({ file }) => file)?.file;
    return onStep || this.file || this.firstWithCode();
  }

  /** Первая по порядку в файле строка, отмеченная на текущем шаге: номер в WalkFile.lines. */
  placeLine(file: WalkFile): number | null {
    const places = this.walk.steps[this.step]?.files.find((stepFile) => stepFile.file === file)?.places ?? [];
    const lines = places.flatMap((place) => place.lines);
    return lines.length ? Math.min(...lines) : null;
  }

  private fileView(file: WalkFile): FileView {
    let view = this.fileViews.get(file);
    if (!view) this.fileViews.set(file, view = { code: null, textTop: 0, folded: new Set(), step: this.step });
    return view;
  }

  private firstWithCode(): WalkFile | null {
    return this.walk.files.find((file) => file.lines.length) ?? this.walk.files[0] ?? null;
  }
}
