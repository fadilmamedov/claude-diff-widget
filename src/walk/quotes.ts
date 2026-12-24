import { showBrackets } from './escape';
import type { FileLine, Place, PiecesResult, PlaceResult } from './types';

/** Часть строки цитаты, взятая в скобки. pair — номер пары: одна пара может охватить несколько строк. */
interface Mark {
  from: number;
  to: number;
  pair: number;
  /** Пара занимает и соседние строки. */
  isPartial: boolean;
}

/** Строка цитаты без скобок и без пробелов в конце. */
interface QuoteLine {
  text: string;
  /** Та же строка, как её написал агент. */
  source: string;
  marks: Mark[];
}

/** Отмеченная скобками часть найденной строки файла: позиции уже в её тексте, без знака. */
interface Chosen extends Mark {
  row: number;
}

/** Найденный диапазон. chosen пуст, если нужно всё процитированное. */
type Range = { from: number; to: number; chosen: Chosen[] };
type RangeResult = Range | { error: 'not-found' | 'ambiguous' } | { error: 'no-end'; start: number; end: QuoteLine[] };

/**
 * Находит место шага: целые строки от начала цитаты до её конца. Если в цитате есть
 * скобки, место занимает строки от первой скобки до последней, а остальное уточняет поиск.
 */
export function findPlace(lines: FileLine[], quote: string[]): PlaceResult {
  const parts = readQuote(quote);
  if (!parts[0]?.length) return { error: 'empty' };
  const found = findRange(lines, parts);
  if ('error' in found) {
    const start = sourceOf(parts[0]);
    return found.error === 'no-end' ? { error: 'no-end', place: { lines: [found.start] }, start, end: sourceOf(found.end) } : { error: found.error, start };
  }
  const { from, to, chosen } = found;
  return { place: chosen.length ? pickLines(lines, chosen[0].row, chosen[chosen.length - 1].row) : pickLines(lines, from, to) };
}

/** Находит куски для фразы. Обычно кусок один, но каждая пара скобок в цитате даёт свой. */
export function findPieces(lines: FileLine[], quote: string[]): PiecesResult {
  const parts = readQuote(quote);
  if (!parts[0]?.length) return { error: 'empty' };
  if (parts.length === 1 && parts[0].length === 1) return findInLine(lines, parts[0][0]);

  const found = findRange(lines, parts);
  // Кусок без найденного конца не показывается совсем: в отличие от места, о нём не сообщают.
  if ('error' in found) return { error: found.error === 'ambiguous' ? 'ambiguous' : 'not-found' };
  const { from, to, chosen } = found;
  if (!chosen.length) return { pieces: [pickLines(lines, from, to)] };
  return { pieces: toPieces(lines, chosen) };
}

/**
 * Делит цитату на отрезки по строкам из одного многоточия и вынимает из неё скобки.
 * Многоточие с отступом остаётся кодом, в Python так пишется пустое тело. Пустые строки
 * вокруг отрезков не считаются. Если искать нечего, отрезков нет.
 */
function readQuote(quote: string[]): QuoteLine[][] {
  const pairs: { from: number; to: number }[] = [];
  const code = quote.map((line) => line.trimEnd()).join('\n').replace(/⟦([^⟦⟧]*)⟧/g, (_, content: string, offset: number) => {
    const from = offset - pairs.length * 2;
    pairs.push({ from, to: from + content.length });
    return content;
  });

  if (!code.trim()) return [];

  const parts: QuoteLine[][] = [[]];
  let start = 0;
  for (const [i, line] of code.split('\n').entries()) {
    const marks = pairs.flatMap(({ from, to }, pair) => {
      const isPartial = from < start || to > start + line.length;
      const mark = { from: Math.max(from - start, 0), to: Math.min(to - start, line.length), pair, isPartial };
      return mark.from < mark.to ? [mark] : [];
    });
    if (line === '...' || line === '…') parts.push([]);
    else parts[parts.length - 1].push({ text: showBrackets(line), source: showBrackets(quote[i].trimEnd()), marks });
    start += line.length + 1;
  }
  for (const part of parts) {
    while (part.length && !part[0].text) part.shift();
    while (part.length && !part[part.length - 1].text) part.pop();
  }
  return parts;
}

function sourceOf(part: QuoteLine[]): string {
  return part.map(({ source }) => source).join('\n');
}

/** Длина знака диффа в строке, как её цитируют: 1 в диффе, 0 в коде как есть. */
export function signLength({ raw, text }: FileLine): number {
  return raw.length - text.trimEnd().length;
}

/** Совпадает ли строка файла со строкой цитаты. Цитата без знака читается в диффе как контекст, так же, как сам код. */
function sameLine(line: FileLine, quoted: string): boolean {
  return line.raw === quoted || (signLength(line) === 1 && !/^[+\- ]/.test(quoted) && line.raw === ' ' + quoted);
}

/** Стоят ли строки отрезка подряд, начиная со строки файла row. Через пропуск между кусками они не идут. */
function matchesAt(lines: FileLine[], row: number, part: QuoteLine[]): boolean {
  return part.every(({ text }, i) => {
    const line = lines[row + i];
    return line !== undefined && line.chunk === lines[row].chunk && sameLine(line, text);
  });
}

/**
 * Ищет диапазон. Первый отрезок должен встретиться в файле один раз, а каждый следующий —
 * это первое совпадение, которое кончается не раньше предыдущего.
 */
function findRange(lines: FileLine[], parts: QuoteLine[][]): RangeResult {
  const starts = lines.flatMap((_, row) => (matchesAt(lines, row, parts[0]) ? [row] : []));
  if (starts.length !== 1) return { error: starts.length ? 'ambiguous' : 'not-found' };
  const start = starts[0];
  const chosen = chooseMarked(lines, parts[0], start);
  let last = start + parts[0].length - 1;
  for (const part of parts.slice(1)) {
    let row = Math.max(start, last - part.length + 1);
    while (row < lines.length && !(part.length && matchesAt(lines, row, part))) row++;
    if (row >= lines.length) return { error: 'no-end', start, end: part };
    chosen.push(...chooseMarked(lines, part, row));
    last = row + part.length - 1;
  }
  return { from: start, to: last, chosen };
}

/** Переводит скобки отрезка в позиции найденных строк. */
function chooseMarked(lines: FileLine[], part: QuoteLine[], row: number): Chosen[] {
  return part.flatMap((quoted, i) => chooseInLine(lines[row + i], quoted, row + i, lines[row + i].raw.length - quoted.text.length));
}

/**
 * Скобки одной строки цитаты, которая в строке файла начинается с позиции shift. Если на том же
 * месте скобки стоят в самом коде, это подчёркивание, скопированное вместе со строкой, и оно
 * не считается: иначе место молча сжалось бы до одной строки.
 */
function chooseInLine(line: FileLine, quoted: QuoteLine, row: number, shift: number): Chosen[] {
  const offset = shift - signLength(line);
  // Подчёркивание на несколько строк не захватывает отступы и пробелы в конце, и здесь их тоже нужно отбросить.
  const indent = line.text.length - line.text.trimStart().length;
  const isUnderline = ({ from, to, isPartial }: Mark) => {
    const [start, end] = isPartial ? [Math.max(from, indent), Math.min(to, line.text.trimEnd().length)] : [from, to];
    return line.marks.some((mark) => mark.from === start && mark.to === end);
  };
  return quoted.marks
    .map((mark) => ({ ...mark, row, from: Math.max(mark.from + offset, 0), to: mark.to + offset }))
    .filter((mark) => !isUnderline(mark));
}

/** Превращает каждую пару скобок в кусок: часть строки, целую строку или несколько строк. */
function toPieces(lines: FileLine[], chosen: Chosen[]): { lines: number[]; part?: { from: number; to: number } }[] {
  const pairs = new Map<number, Chosen[]>();
  for (const mark of chosen) pairs.set(mark.pair, [...(pairs.get(mark.pair) ?? []), mark]);
  return [...pairs.values()].map((marks) => {
    const [{ row, from, to }] = marks;
    const isWhole = from === 0 && to >= lines[row].text.trimEnd().length;
    if (marks.length === 1 && !isWhole) return { lines: [row], part: { from, to } };
    const last = marks[marks.length - 1];
    const place = pickLines(lines, row, last.row);
    // Скобки на несколько строк могут начаться и кончиться посреди строки: from относится к первой строке, to к последней.
    const isWholeStart = !lines[row].text.slice(0, from).trim();
    const isWholeEnd = last.to >= lines[last.row].text.trimEnd().length;
    return isWholeStart && isWholeEnd ? place : { ...place, part: { from, to: last.to } };
  });
}

/**
 * Строки диапазона, о которых идёт речь. В диффе удалённые и добавленные строки перемешаны,
 * поэтому, если обе границы удалённые или обе добавленные, берутся только такие.
 */
function pickLines(lines: FileLine[], from: number, to: number): Place {
  const { type } = lines[from];
  const only = type !== ' ' && type === lines[to].type ? type : null;
  const picked: number[] = [];
  for (let row = from; row <= to; row++) if (!only || lines[row].type === only) picked.push(row);
  return { lines: picked };
}

/** Ищет цитату из одной строки: имя, выражение или целую строку вместе со знаком. Во всём файле она должна быть одна. */
function findInLine(lines: FileLine[], quoted: QuoteLine): PiecesResult {
  const found = lines.flatMap(({ raw }, row) => occurrences(raw, quoted.text).map((at) => ({ row, at })));
  if (found.length !== 1) return { error: found.length ? 'ambiguous' : 'not-found' };
  const [{ row, at }] = found;
  const line = lines[row];
  const chosen = chooseInLine(line, quoted, row, at);
  if (chosen.length) return { pieces: toPieces(lines, chosen) };
  if (at === 0 && quoted.text.length === line.raw.length) return { pieces: [{ lines: [row] }] };
  const indent = quoted.text.length - quoted.text.trimStart().length;
  const sign = signLength(line);
  return { pieces: [{ lines: [row], part: { from: Math.max(at + indent - sign, 0), to: at + quoted.text.length - sign } }] };
}

const NAME_CHAR = /[\p{L}\p{N}_$]/u;

/** Все позиции, с которых в строке начинается часть. Имя внутри другого имени не считается: `uploadFile` в `uploadFiles`. */
function occurrences(text: string, part: string): number[] {
  const found: number[] = [];
  const cutsName = (left: string | undefined, right: string | undefined) => !!left && !!right && NAME_CHAR.test(left) && NAME_CHAR.test(right);
  for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + 1)) {
    const end = at + part.length;
    if (!cutsName(text[at - 1], part[0]) && !cutsName(part[part.length - 1], text[end])) found.push(at);
  }
  return found;
}
