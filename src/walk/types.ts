import type { CodeLine, Fragment, Hunk, MarkRange } from '../types';

/** Статус файла в части. Название файла и значок в списке зависят только от него. */
export type Status = 'added' | 'deleted' | 'renamed' | 'modified' | 'unchanged';

/** Прочитанная часть целиком: файлы, шаги и итог. */
export interface Walk {
  title: string;
  files: WalkFile[];
  steps: Step[];
  /** Текст итога, пустой, если его нет. */
  summary: string;
  /** Файлы, на которые не сослался ни один шаг. Место с ошибкой тоже считается ссылкой. */
  rest: WalkFile[];
  /** Итог есть, если есть шаги и либо текст, либо rest. */
  hasSummary: boolean;
  /** false, если в части объясняется готовый код и значки статусов не нужны. */
  showStatuses: boolean;
  /** Видимые сообщения, которые относятся ко всей части. */
  problems: Problem[];
}

/** Кусок диффа или фрагмент кода. Это типы блоков `text/x-diff` и `text/x-code`, поэтому таблицу строят те же функции. */
export type Chunk = ({ kind: 'diff' } & Hunk) | ({ kind: 'code' } & Fragment);

/** Файл части: шапка, переданный код и сообщения о нём. */
export interface WalkFile {
  path: string;
  was: string;
  /** Статус, названный агентом или выведенный. null значит «неизвестен», в списке стоит значок «?». */
  status: Status | null;
  lang: string;
  note: string;
  /** Пусто, если код не передан. */
  chunks: Chunk[];
  /** Строки всех кусков подряд, без разделителей. Номер в этом массиве единственный адрес строки в модели. */
  lines: FileLine[];
  mark: Set<number>;
  markBlue: Set<number>;
  problems: Problem[];
}

/** Строка файла в модели: строка кода со знаком диффа и ссылкой на свой кусок. */
export interface FileLine extends CodeLine {
  type: '+' | '-' | ' ';
  /** Номер куска в chunks. */
  chunk: number;
  /** Строка так, как её цитирует агент: в диффе со знаком, без пробелов в конце и без скобок подчёркивания. */
  raw: string;
}

/** Шаг части: название, пояснение и места в файлах, о которых он говорит. */
export interface Step {
  /** Пустое, если агент его не дал: в списках пишется «Без названия», над текстом ничего нет. */
  title: string;
  about: string;
  text: string;
  slide: boolean;
  /** Файлы в порядке первых упоминаний, каждый один раз. */
  files: StepFile[];
  /** Найденные куски по имени фразы. Если имени нет, фраза рисуется обычным текстом. */
  pieces: Map<string, Piece[]>;
  /** Ошибки самого шага, не привязанные к файлу: неизвестное слово, повтор. Видны над первым файлом. */
  problems: Problem[];
}

/** Файл, о котором говорит шаг, и места в нём. */
export interface StepFile {
  /** Полный путь, а если файл не найден, то как его написал агент. */
  path: string;
  file: WalkFile | null;
  places: Place[];
  /** Ошибки мест в этом файле, в порядке агента. Только они и Step.problems меняют прокрутку при открытии. */
  problems: Problem[];
}

/** Отмечаемые строки: номера в WalkFile.lines по возрастанию, чужие строки диффа уже исключены. */
export interface Place {
  lines: number[];
}

/** Кусок для фразы. Без part это целые строки, с ним часть: from — позиция в первой строке, to — в последней. */
export interface Piece {
  file: WalkFile;
  lines: number[];
  part?: MarkRange;
}

/** Сообщение о проблеме. line — номер строки внутри блока, с 1; его печатает проверка из командной строки, в виджете он не виден. */
export type Problem = { line: number } & (
  // часть
  | { kind: 'stray'; text: string; count: number }
  | { kind: 'cut-block'; text: string }
  | { kind: 'steps-unreadable' | 'summary-without-steps' }
  | { kind: 'empty-part'; summary: boolean }
  // любой раздел
  | { kind: 'unknown-word' | 'misplaced-word'; text: string; body: string }
  | { kind: 'typo'; text: string; word: string }
  | { kind: 'repeated-word' | 'no-value'; word: string }
  | { kind: 'header-in-text'; text: string }
  // шаг
  | { kind: 'text-missing' | 'text-in-quote'; text: string }
  // файл; chunk показывает, перед каким куском стоит сообщение, без него оно под шапкой
  | { kind: 'file-twice' | 'mixed-kinds' }
  | { kind: 'no-header' | 'bad-header'; text: string; chunk: number }
  | { kind: 'no-sign'; text: string; chunk: number }
  | { kind: 'code-brackets'; text: string }
  | { kind: 'bad-status'; text: string }
  | { kind: 'status-conflict'; status: Exclude<Status, 'modified'> }
  | { kind: 'bad-mark'; word: 'mark' | 'mark-blue'; text: string }
  | { kind: 'hunk-length'; chunk: number; declared: [old: number, new: number]; actual: [old: number, new: number] }
  | { kind: 'changes-skipped'; chunk: number }
  // место; text цитата, о которой речь: начало, а у place-no-end ненайденный конец
  | { kind: 'file-missing' | 'file-ambiguous' | 'no-code' | 'place-empty'; path: string }
  | { kind: 'place-not-found' | 'place-ambiguous'; path: string; text: string }
  | { kind: 'place-no-end'; path: string; start: string; text: string }
  // тихие
  | { kind: 'text-after-quote'; text: string }
  | { kind: 'ref-name'; text: string }
  | { kind: 'ref-not-found' | 'ref-ambiguous' | 'ref-empty' | 'ref-file-missing' | 'ref-file-not-on-step'; name: string; path: string; text: string }
  | { kind: 'ref-without-phrase'; name: string }
  | { kind: 'ref-on-slide' }
  | { kind: 'phrase-without-ref' | 'phrase-without-name' | 'phrase-outside-step'; name: string; text: string }
);

/** Строка блока с её номером внутри блока, с 1. */
export interface RawLine {
  text: string;
  line: number;
}

/** Заголовок куска кода до проверки: заголовок диффа или заголовок фрагмента. */
export type RawHeader =
  | { kind: 'diff'; oldStart: number; newStart: number; oldLength?: number; newLength?: number; label: string; line: number }
  | { kind: 'code'; start: number; label: string; line: number; /** Вся строка заголовка, если прочитать его не удалось. */ bad?: string };

/** Раздел файла до проверки содержимого. */
export interface RawFile {
  path: string;
  line: number;
  was: string;
  status: string;
  lang: string;
  mark: string;
  markBlue: string;
  note: string;
  /** Заголовки и строки кода подряд, строки ещё со знаками и скобками. */
  code: (RawLine | RawHeader)[];
  problems: Problem[];
}

/** Цитата из шага: путь файла и строки, как их написал агент. */
export interface RawQuote {
  path: string;
  line: number;
  lines: string[];
}

/** Раздел шага до проверки содержимого. */
export interface RawStep {
  title: string;
  line: number;
  about: string;
  text: string;
  places: RawQuote[];
  refs: (RawQuote & { name: string })[];
  problems: Problem[];
}

/** Блок, разобранный на разделы, без проверки содержимого. */
export interface RawWalk {
  title: string;
  files: RawFile[];
  steps: RawStep[];
  summary: string;
  problems: Problem[];
}

/** Результат поиска места в файле: найденное место, ошибка или место без найденного конца. start и end — начало и конец цитаты, как их написал агент. */
export type PlaceResult =
  | { place: Place }
  | { error: 'empty' }
  | { error: 'not-found' | 'ambiguous'; start: string }
  | { error: 'no-end'; place: Place; start: string; end: string };

/** Результат поиска кусков для фразы. */
export type PiecesResult = { pieces: Omit<Piece, 'file'>[] } | { error: 'not-found' | 'ambiguous' | 'empty' };

/** Фраза в тексте шага: имя и текст, который она показывает. */
export interface Phrase {
  name: string;
  text: string;
}

/** Ширина текста в пикселях при заданном размере шрифта. */
export type Measure = (text: string, size?: number, weight?: number) => number;

/** Ветка дерева слева от строки: из какой папки она идёт и последняя ли на ней эта строка или папка, в которой строка лежит. */
export interface Branch {
  key: string;
  last: boolean;
}

/** Строка дерева файлов: папка или файл. branches идут от внешней папки к своей, их число и есть глубина. */
export type TreeRow =
  | { kind: 'folder'; key: string; folders: string[]; count: number; closed: boolean; branches: Branch[] }
  | { kind: 'file'; index: number; branches: Branch[] };

/** Текст сообщения; code, если он есть, стоит моноширинным шрифтом. */
export interface Message {
  text: string;
  code?: string;
}
