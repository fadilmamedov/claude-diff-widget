import type { CodeLine, MarkRange } from './types';

/**
 * Вырезает из строк куска метки `⟦…⟧` и запоминает, какие части строк в них были.
 * Выделение может занимать несколько строк: тогда оно делится по строкам, а отступы
 * и пробелы в конце строк в него не входят. Метка без пары остаётся в коде как есть.
 */
export function extractMarks(lines: string[]): CodeLine[] {
  const marked: MarkRange[] = [];
  let removed = 0;
  const code = lines.join('\n').replace(/⟦([^⟦⟧]*)⟧/g, (_, content: string, offset: number) => {
    const from = offset - removed;
    marked.push({ from, to: from + content.length });
    removed += 2;
    return content;
  });

  let start = 0;
  return code.split('\n').map((text) => {
    const end = start + text.length;
    const marks: MarkRange[] = [];
    for (const { from, to } of marked) {
      const range = { from: Math.max(from, start) - start, to: Math.min(to, end) - start };
      if (from < start || to > end) {
        range.from = Math.max(range.from, text.length - text.trimStart().length);
        range.to = Math.min(range.to, text.trimEnd().length);
      }
      if (range.from < range.to) marks.push(range);
    }
    start = end + 1;
    return { text, marks };
  });
}
