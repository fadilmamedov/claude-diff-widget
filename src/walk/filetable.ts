import { codeTable, diffTable } from '../rows';
import type { Row, Table } from '../types';
import type { WalkFile } from './types';

/**
 * Таблица файла. Изменения и код как есть строят разные функции, поэтому соседние куски одного
 * вида собираются в группы, а строки групп складываются подряд.
 */
export function fileTable(file: WalkFile): { table: Table; rowOf: number[]; chunkRows: number[] } {
  const groups: WalkFile['chunks'][] = [];
  for (const chunk of file.chunks) {
    const group = groups[groups.length - 1];
    if (group?.[0].kind === chunk.kind) group.push(chunk);
    else groups.push([chunk]);
  }

  const table: Table = { rows: [], segments: [], columns: 1 };
  const chunkRows: number[] = [];
  groups.forEach((group, index) => {
    const part = groupTable(group, file);
    let row = table.rows.length;
    group.forEach((chunk, i) => {
      chunkRows.push(row);
      row += chunk.lines.length + (index > 0 || i > 0 || chunk.label ? 1 : 0);
    });
    if (index > 0) {
      // Сколько строк пропущено между группами, неизвестно: номера в них могут относиться к разным версиям файла.
      const gap: Row = { kind: 'gap', label: group[0].label, hidden: 0 };
      // Свой разделитель у первого куска группы есть, только если у него есть подпись.
      if (group[0].label) part.rows[0] = gap;
      else table.rows.push(gap);
    }
    const shift = table.rows.length;
    table.rows.push(...part.rows);
    table.segments.push(...part.segments.map(({ lines, map }) => ({ lines, map: map.map((row) => row === null ? null : row + shift) })));
    if (part.columns === 2) table.columns = 2;
  });
  return { table, chunkRows, rowOf: table.rows.flatMap((row, i) => (row.kind === 'line' ? [i] : [])) };
}

function groupTable(chunks: WalkFile['chunks'], { mark, markBlue }: WalkFile): Table {
  const hunks = chunks.filter((chunk) => chunk.kind === 'diff');
  return hunks.length ? diffTable(hunks) : codeTable(chunks.filter((chunk) => chunk.kind === 'code'), mark, markBlue);
}
