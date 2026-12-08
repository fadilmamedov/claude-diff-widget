/** Строка куска дифа: добавленная, удалённая или контекст. */
export interface DiffLine {
  type: '+' | '-' | ' ';
  text: string;
}

/** Кусок дифа: строки между заголовками `@@ -a,b +c,d @@`. */
export interface Hunk {
  oldStart: number;
  newStart: number;
  lines: DiffLine[];
  /** Сколько строк куска есть в старой версии файла (контекст и удалённые). */
  oldCount: number;
}

/** Фрагмент файла в режиме кода: строки подряд, начиная со строки start. */
export interface Fragment {
  start: number;
  lines: string[];
}

/** Строка кода в таблице. В режиме кода oldNo не используется, а type бывает только ' ' или 'mark'. */
export interface LineRow {
  kind: 'line';
  type: '+' | '-' | ' ' | 'mark';
  text: string;
  oldNo: number | '';
  newNo: number | '';
}

/** Разделитель между кусками или фрагментами с числом пропущенных строк. */
export interface GapRow {
  kind: 'gap';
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
