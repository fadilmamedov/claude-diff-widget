import type { Fragment, Hunk, Row, Segment, Table } from './types';

// Пустой кусок перед первой строкой файла: от него считается пропуск над первым куском.
const FILE_START: Hunk = { oldStart: 0, newStart: 0, label: '', lines: [] };

/**
 * Строит таблицу дифа: строки всех кусков с номерами в старой и новой версии и
 * разделители между кусками; над первым куском разделитель есть, только если у него
 * есть подпись. Каждый кусок подсвечивается двумя сегментами: старая
 * версия даёт подсветку удалённым строкам, новая — добавленным и контексту.
 */
export function diffTable(hunks: Hunk[]): Table {
  const rows: Row[] = [];
  const segments: Segment[] = [];
  hunks.forEach((hunk, index) => {
    if (index > 0 || hunk.label) {
      rows.push({ kind: 'gap', label: hunk.label, hidden: hiddenLines(hunks[index - 1] ?? FILE_START, hunk) });
    }
    const oldSide: Segment = { lines: [], map: [] };
    const newSide: Segment = { lines: [], map: [] };
    let oldNo = hunk.oldStart;
    let newNo = hunk.newStart;
    for (const line of hunk.lines) {
      const rowIndex = rows.length;
      if (line.type !== '+') { oldSide.lines.push(line.text); oldSide.map.push(line.type === '-' ? rowIndex : null); }
      if (line.type !== '-') { newSide.lines.push(line.text); newSide.map.push(rowIndex); }
      rows.push({
        kind: 'line',
        type: line.type,
        text: line.text,
        marks: line.marks,
        oldNo: line.type === '+' ? '' : oldNo++,
        newNo: line.type === '-' ? '' : newNo++,
      });
    }
    segments.push(oldSide, newSide);
  });
  return { rows, segments, columns: 2 };
}

/**
 * Сколько строк пропущено между соседними кусками. Считается по обеим версиям и
 * берётся большее: у нового файла нет старой версии, у удалённого — новой.
 */
function hiddenLines(prev: Hunk, next: Hunk): number {
  const [prevOld, prevNew] = hunkRanges(prev);
  const [nextOld, nextNew] = hunkRanges(next);
  return Math.max(nextOld.first - prevOld.end, nextNew.first - prevNew.end);
}

/** Первая строка куска и строка сразу после него в старой и в новой версии. */
function hunkRanges({ oldStart, newStart, lines }: Hunk): { first: number; end: number }[] {
  const range = (start: number, count: number) => {
    // Если в этой версии у куска нет строк, git пишет в заголовке номер строки перед ним.
    const first = count ? start : start + 1;
    return { first, end: first + count };
  };
  return [
    range(oldStart, lines.filter((l) => l.type !== '+').length),
    range(newStart, lines.filter((l) => l.type !== '-').length),
  ];
}

/** Строит таблицу кода: строки фрагментов с номерами, выделение и разделители по тем же правилам, что в дифе. Если строка есть в обоих наборах, она жёлтая. */
export function codeTable(fragments: Fragment[], marked: Set<number>, markedBlue: Set<number>): Table {
  const rows: Row[] = [];
  const segments: Segment[] = [];
  fragments.forEach((fragment, index) => {
    if (index > 0 || fragment.label) {
      const prev = fragments[index - 1];
      const prevEnd = prev ? prev.start + prev.lines.length : 1;
      rows.push({ kind: 'gap', label: fragment.label, hidden: fragment.start - prevEnd });
    }
    const segment: Segment = { lines: fragment.lines.map((line) => line.text), map: [] };
    fragment.lines.forEach(({ text, marks }, i) => {
      const no = fragment.start + i;
      segment.map.push(rows.length);
      rows.push({ kind: 'line', type: marked.has(no) ? 'mark' : markedBlue.has(no) ? 'mark-blue' : ' ', text, marks, oldNo: '', newNo: no });
    });
    segments.push(segment);
  });
  return { rows, segments, columns: 1 };
}

/**
 * Код для копирования, куски разделены пустой строкой. Из дифа берётся новая версия,
 * а если её нет, потому что всё удалено, то старая.
 */
export function codeToCopy(rows: Row[]): string {
  const hasNew = rows.some((row) => row.kind === 'line' && row.type !== '-');
  return rows
    .filter((row, i) => (row.kind === 'gap' ? i > 0 : row.type !== '-' || !hasNew))
    .map((row) => (row.kind === 'gap' ? '' : row.text))
    .join('\n');
}
