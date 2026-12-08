import type { Fragment, Hunk, Row, Segment, Table } from './types';

/**
 * Строит таблицу дифа: строки всех кусков с номерами в старой и новой версии и
 * разделители между кусками. Каждый кусок подсвечивается двумя сегментами: старая
 * версия даёт подсветку удалённым строкам, новая — добавленным и контексту.
 */
export function diffTable(hunks: Hunk[]): Table {
  const rows: Row[] = [];
  const segments: Segment[] = [];
  hunks.forEach((hunk, index) => {
    if (index > 0) {
      const prev = hunks[index - 1];
      rows.push({ kind: 'gap', hidden: hunk.oldStart - (prev.oldStart + prev.oldCount) });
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
        oldNo: line.type === '+' ? '' : oldNo++,
        newNo: line.type === '-' ? '' : newNo++,
      });
    }
    segments.push(oldSide, newSide);
  });
  return { rows, segments, columns: 2 };
}

/** Строит таблицу кода: строки фрагментов с номерами, выделение и разделители между фрагментами. */
export function codeTable(fragments: Fragment[], marked: Set<number>): Table {
  const rows: Row[] = [];
  const segments: Segment[] = [];
  fragments.forEach((fragment, index) => {
    if (index > 0) {
      const prev = fragments[index - 1];
      rows.push({ kind: 'gap', hidden: fragment.start - (prev.start + prev.lines.length) });
    }
    const segment: Segment = { lines: fragment.lines, map: [] };
    fragment.lines.forEach((text, i) => {
      const no = fragment.start + i;
      segment.map.push(rows.length);
      rows.push({ kind: 'line', type: marked.has(no) ? 'mark' : ' ', text, oldNo: '', newNo: no });
    });
    segments.push(segment);
  });
  return { rows, segments, columns: 1 };
}
