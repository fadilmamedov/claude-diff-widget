/** Выделенная агентом часть строки: символы с from до to, не включая to. */
export interface MarkRange {
  from: number;
  to: number;
}

/** Строка кода без меток `⟦…⟧` и части, которые были в них. Части идут по порядку и не пересекаются. */
export interface CodeLine {
  text: string;
  marks: MarkRange[];
}

/** Строка куска дифа: добавленная, удалённая или контекст. */
export interface DiffLine extends CodeLine {
  type: '+' | '-' | ' ';
}

/** Кусочек строки одного цвета. Без подсветки вся строка — один кусочек без цвета. */
export interface Token {
  text: string;
  color?: string;
}

/** Кусок дифа: строки между заголовками `@@ -a,b +c,d @@`. */
export interface Hunk {
  oldStart: number;
  newStart: number;
  /** Подпись для разделителя над куском, может быть пустой. */
  label: string;
  lines: DiffLine[];
}

/** Фрагмент файла в режиме кода: строки подряд, начиная со строки start. */
export interface Fragment {
  start: number;
  /** Подпись для разделителя над фрагментом, может быть пустой. */
  label: string;
  lines: CodeLine[];
}

/** Строка кода в таблице. В режиме кода oldNo не используется, а type бывает только ' ', 'mark' или 'mark-blue'. */
export interface LineRow extends CodeLine {
  kind: 'line';
  type: '+' | '-' | ' ' | 'mark' | 'mark-blue';
  oldNo: number | '';
  newNo: number | '';
}

/** Разделитель над куском или фрагментом: подпись агента и число пропущенных строк. */
export interface GapRow {
  kind: 'gap';
  label: string;
  hidden: number;
}

export type Row = LineRow | GapRow;

/**
 * Строки, которые подсвечиваются вместе, чтобы shiki правильно разобрал многострочные
 * конструкции. map[i] — индекс строки таблицы для lines[i], или null, если подсветка
 * этой строки не нужна (контекст в старой версии куска рисуется по новой).
 */
export interface Segment {
  lines: string[];
  map: (number | null)[];
}

/** Всё, что нужно для отрисовки одного блока. */
export interface Table {
  rows: Row[];
  segments: Segment[];
  /** Сколько колонок номеров: две в дифе (старый и новый), одна в режиме кода. */
  columns: 1 | 2;
}
