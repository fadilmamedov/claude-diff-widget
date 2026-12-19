import { extractMarks } from './marks';
import type { DiffLine, Fragment, Hunk } from './types';

// Куски и фрагменты, из которых ещё не вырезаны метки `⟦…⟧`.
type RawDiffLine = Omit<DiffLine, 'marks'>;
type RawHunk = Omit<Hunk, 'lines'> & { lines: RawDiffLine[] };
type RawFragment = Omit<Fragment, 'lines'> & { lines: string[] };

/**
 * Возвращает текст блока таким, каким его задумал агент. Перенос после открывающего
 * тега не относится к коду. При передаче параметров инструмента \uXXXX превращается
 * в символ, поэтому агент пишет \\u, а здесь \\u превращается обратно в \u.
 */
export function unescapeBlock(text: string): string {
  return text.replace(/^\n/, '').replace(/\\\\u/g, '\\u');
}

/** Отделяет знак от строки диффа. Строка без знака считается контекстом: агент мог потерять пробел в начале. */
export function readDiffLine(raw: string): RawDiffLine {
  const sign = raw[0];
  if (sign === '+' || sign === '-') return { type: sign, text: raw.slice(1) };
  return { type: ' ', text: sign === ' ' ? raw.slice(1) : raw };
}

/**
 * Отрезает от самого массива пустые строки в конце, в том числе ту, что остаётся от
 * переноса перед </script>. Добавленные и удалённые пустые строки диффа остаются.
 */
export function dropEmptyEnd(lines: (string | RawDiffLine)[]): void {
  const isEmpty = (line: string | RawDiffLine) => (typeof line === 'string' ? line === '' : line.type === ' ' && line.text === '');
  while (lines.length && isEmpty(lines[lines.length - 1])) lines.pop();
}

/**
 * Разбирает фрагмент `git diff` на куски. Всё до первого заголовка `@@` (строки
 * `diff --git`, `index`, `---`, `+++`) и строки `\ No newline at end of file` пропускаются.
 * После заголовка может идти подпись: `@@ -a,b +c,d @@ >> подпись`. Текст без `>>`
 * дописывает сам git, он пропускается.
 */
export function parseDiff(diff: string): Hunk[] {
  const hunks: RawHunk[] = [];
  let hunk: RawHunk | null = null;
  for (const raw of diff.replace(/\r\n/g, '\n').split('\n')) {
    const header = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(?:\s*>>(.*))?/);
    if (header) {
      hunk = { oldStart: +header[1], newStart: +header[2], label: (header[3] ?? '').trim(), lines: [] };
      hunks.push(hunk);
      continue;
    }
    if (!hunk || raw.startsWith('\\')) continue;
    hunk.lines.push(readDiffLine(raw));
  }
  for (const h of hunks) dropEmptyEnd(h.lines);
  return hunks.map((h) => {
    const lines = extractMarks(h.lines.map((l) => l.text));
    return { ...h, lines: h.lines.map(({ type }, i) => ({ type, ...lines[i] })) };
  });
}

/**
 * Разбирает текст блока кода на фрагменты. Каждый фрагмент начинается со строки
 * `@@ N @@` или `@@ N @@ >> подпись`; строки до первой такой строки начинаются с номера start.
 */
export function parseFragments(code: string, start: number): Fragment[] {
  const fragments: RawFragment[] = [];
  let fragment: RawFragment | null = null;
  for (const raw of code.replace(/\r\n/g, '\n').split('\n')) {
    const header = raw.match(/^@@ (\d+) @@\s*(?:>>(.*))?$/);
    if (header) {
      fragment = { start: +header[1], label: (header[2] ?? '').trim(), lines: [] };
      fragments.push(fragment);
      continue;
    }
    if (!fragment) {
      fragment = { start, label: '', lines: [] };
      fragments.push(fragment);
    }
    fragment.lines.push(raw);
  }
  for (const f of fragments) dropEmptyEnd(f.lines);
  return fragments.map((f) => ({ ...f, lines: extractMarks(f.lines) }));
}

/** Разбирает `data-mark` или `data-mark-blue` вида `41-42,45` в набор номеров строк. */
export function parseRanges(spec: string | undefined): Set<number> {
  const set = new Set<number>();
  for (const part of String(spec || '').split(',')) {
    const [from, to] = part.split('-').map((n) => Number(n.trim()));
    if (!from) continue;
    for (let n = from; n <= (to || from); n++) set.add(n);
  }
  return set;
}
