import { extractMarks } from '../marks';
import { dropEmptyEnd, readDiffLine } from '../parse';
import { showBrackets } from './escape';
import type { Chunk, FileLine, Problem, RawFile, RawHeader, RawLine, Status, WalkFile } from './types';

const STATUSES: readonly string[] = ['added', 'deleted', 'renamed', 'modified', 'unchanged'] satisfies Status[];

// Строки, которые git пишет перед первым заголовком `@@`. Кодом они не считаются.
const GIT_LINE = /^(diff --git |index [0-9a-f]+\.\.|--- |\+\+\+ |(new|deleted) file mode |(old|new) mode |(dis)?similarity index |(rename|copy) (from|to) |Binary files )/;

/** Прочитанный кусок и его заголовок: длины и номер строки из заголовка нужны только проверкам. */
interface ReadChunk {
  chunk: Chunk;
  header: RawHeader;
}

/** Кусок, строки которого ещё читаются. */
interface Draft {
  header: RawHeader;
  isDiff: boolean;
  lines: { type: FileLine['type']; text: string; line: number }[];
  /** Сколько строк без единого символа стоит в конце. В диффе неизвестно, контекст это или перенос перед следующим разделом. */
  blank: number;
  /** Первая строка диффа без знака: обычно это контекст, потерявший пробел. */
  unsigned: RawLine | null;
}

/**
 * Читает файлы части: куски и фрагменты, статус, фон и всё, что в них не сходится.
 * Файл, названный несколько раз, остаётся на месте первого упоминания.
 */
export function readFiles(raw: RawFile[]): WalkFile[] {
  // Файлы без пути не считаются одним и тем же, поэтому ключом служит сам раздел.
  const mentions = new Map<string | RawFile, RawFile[]>();
  for (const file of raw) {
    const key = file.path ? pathKey(file.path) : file;
    const same = mentions.get(key);
    if (same) same.push(file);
    else mentions.set(key, [file]);
  }
  return [...mentions.values()].map(readFile);
}

/**
 * Ищет файл по полному пути или по его окончанию из целых имён. Полное совпадение важнее.
 * Если файлов в ответе несколько, ссылка неоднозначна.
 */
export function findFile(files: WalkFile[], path: string): WalkFile[] {
  const key = pathKey(path);
  if (key === '/') return [];
  const exact = files.filter((file) => pathKey(file.path) === key);
  return exact.length ? exact : files.filter((file) => pathKey(file.path).endsWith(key));
}

/** Код есть, если в нём есть хотя бы одна строка: под заголовком куска может не оказаться ничего. */
export function hasCode(file: WalkFile): boolean {
  return file.lines.length > 0;
}

/** Нужны ли в части значки статусов. Если объясняется готовый код, в котором ничего не менялось, они не нужны. */
export function showsStatuses(files: WalkFile[]): boolean {
  // Без диффа и прежнего пути статус не выводится, значит, такой статус назвал агент.
  return files.some(({ was, status, chunks }) => was || chunks.some(isHunk) || (status && status !== 'unchanged'));
}

/** Путь для сравнения: `src/a.ts`, `./src/a.ts` и `/src/a.ts` означают один файл. */
function pathKey(path: string): string {
  return '/' + path.replace(/^(\.?\/)+/, '');
}

/** Собирает файл из всех его упоминаний. Свойство берётся из первого упоминания, где оно есть, а код и фон складываются. */
function readFile(mentions: RawFile[]): WalkFile {
  const first = (key: 'was' | 'status' | 'lang' | 'note') => mentions.find((mention) => mention[key])?.[key] ?? '';
  const { path, line } = mentions[0];
  const was = first('was');
  const note = first('note');
  const problems = mentions.flatMap((mention) => mention.problems);
  if (mentions.length > 1) problems.push({ kind: 'file-twice', line: mentions[1].line });

  const read = readChunks(mentions, problems);
  const chunks = read.map(({ chunk }) => chunk);
  const lines = chunks.flatMap(chunkLines);
  if (chunks.some(isHunk) && !chunks.every(isHunk)) problems.push({ kind: 'mixed-kinds', line });
  if (!note) checkSkipped(read, problems);

  const status = readStatus(first('status'), was, chunks, line, problems);
  const shown = new Set(chunks.flatMap((chunk) => (chunk.kind === 'code' ? chunk.lines.map((_, i) => chunk.start + i) : [])));
  const readMark = (key: 'mark' | 'markBlue', word: 'mark' | 'mark-blue') => {
    const { marked, bad } = readRanges(mentions.map((mention) => mention[key]).join(','), shown);
    if (bad.length) problems.push({ kind: 'bad-mark', line, word, text: bad.join(', ') });
    return marked;
  };
  const mark = readMark('mark', 'mark');
  const markBlue = readMark('markBlue', 'mark-blue');

  problems.sort((a, b) => a.line - b.line);
  return { path, was, status, lang: first('lang'), note, chunks, lines, mark, markBlue, problems };
}

function isHunk(chunk: Chunk): boolean {
  return chunk.kind === 'diff';
}

/** Читает код всех упоминаний подряд. Кусок не продолжается в следующем упоминании. */
function readChunks(mentions: RawFile[], problems: Problem[]): ReadChunk[] {
  const drafts: Draft[] = [];
  const open = (header: RawHeader): Draft => {
    // Испорченный заголовок с минусом после `@@` был заголовком диффа, поэтому знаки строк под ним читаются.
    const isDiff = header.kind === 'diff' || /^@@\s*-/.test(header.bad ?? '');
    const draft: Draft = { header, isDiff, lines: [], blank: 0, unsigned: null };
    drafts.push(draft);
    return draft;
  };

  for (const { code } of mentions) {
    let draft: Draft | null = null;
    for (const item of code) {
      if ('kind' in item) {
        draft = open(item);
        if (item.kind === 'code' && item.bad !== undefined) {
          problems.push({ kind: 'bad-header', line: item.line, text: item.bad, chunk: drafts.length - 1 });
        }
        continue;
      }
      const { text, line } = item;
      if (!draft) {
        if (!text.trim() || GIT_LINE.test(text)) continue;
        draft = open({ kind: 'code', start: 1, label: '', line });
        problems.push({ kind: 'no-header', line, text: showBrackets(text), chunk: drafts.length - 1 });
      }
      // Так git сообщает, что в конце файла нет переноса строки.
      if (draft.isDiff && text.startsWith('\\ ')) continue;
      draft.blank = text ? 0 : draft.blank + 1;
      if (draft.isDiff && text && !/^[+\- ]/.test(text)) draft.unsigned ??= item;
      draft.lines.push({ ...(draft.isDiff ? readDiffLine(text) : { type: ' ', text }), line });
    }
  }

  const suspect = drafts.map(findCodeBrackets).find((line) => line);
  if (suspect) problems.push({ kind: 'code-brackets', line: suspect.line, text: showBrackets(suspect.text) });
  return drafts.map((draft, chunk) => {
    checkLength(draft, chunk, problems);
    return { header: draft.header, chunk: finishChunk(draft) };
  });
}

/**
 * Первая строка, в которой скобки `⟦⟧`, похоже, стоят в самом коде, а не подчёркивают его: они
 * без пары, пустые или с одним многоточием. Агент забыл поставить перед ними черту, и на экране
 * они бы пропали.
 */
function findCodeBrackets({ lines }: Draft): Draft['lines'][number] | undefined {
  const left = lines
    .map(({ text }) => text)
    .join('\n')
    .replace(/⟦([^⟦⟧]*)⟧/g, (pair, content: string) => (content === '' || content === '…' ? pair : content))
    .split('\n');
  return lines.find((_, i) => /[⟦⟧]/.test(left[i]));
}

/** Отрезает пустые строки в конце куска и вырезает из кода скобки подчёркивания. */
function finishChunk({ header, isDiff, lines }: Draft): Chunk {
  dropEmptyEnd(lines);
  const marked = lines.length ? extractMarks(lines.map((line) => line.text)) : [];
  // Теперь скобки, которые стоят в самом коде, с отметкой уже не спутать.
  for (const line of marked) line.text = showBrackets(line.text);
  if (!isDiff && header.kind === 'code') return { kind: 'code', start: header.start, label: header.label, lines: marked };
  const { oldStart, newStart } = header.kind === 'diff' ? header : { oldStart: header.start, newStart: header.start };
  return { kind: 'diff', oldStart, newStart, label: header.label, lines: marked.map((line, i) => ({ type: lines[i].type, ...line })) };
}

/** Строки куска для модели: со знаком, номером куска и видом, в котором их цитирует агент. */
function chunkLines(chunk: Chunk, index: number): FileLine[] {
  if (chunk.kind === 'code') return chunk.lines.map((line) => ({ ...line, type: ' ', chunk: index, raw: line.text.trimEnd() }));
  return chunk.lines.map((line) => ({ ...line, chunk: index, raw: (line.type + line.text).trimEnd() }));
}

/** Длины старой и новой версии из заголовка диффа. Длина, которой в заголовке нет, неизвестна, и сверить её не с чем. */
function declaredLengths(header: RawHeader): [old: number | undefined, new: number | undefined] {
  return header.kind === 'diff' ? [header.oldLength, header.newLength] : [undefined, undefined];
}

/** Сколько строк куска есть в старой и в новой версии. */
function countLines(lines: { type: FileLine['type'] }[]): [old: number, new: number] {
  return [lines.filter(({ type }) => type !== '+').length, lines.filter(({ type }) => type !== '-').length];
}

/**
 * Сверяет длину куска с заголовком до отрезания пустых строк. Строки без единого символа
 * в конце засчитываются, только если их не хватает до длины из заголовка. Если длин нет,
 * испорченный дифф выдают лишь строки без знака.
 */
function checkLength({ header, lines, blank, unsigned }: Draft, chunk: number, problems: Problem[]): void {
  const actual = countLines(lines.slice(0, lines.length - blank));
  const declared = declaredLengths(header);
  const missing = declared.flatMap((length, side) => (length === undefined ? [] : [length - actual[side]]));
  if (!missing.length) {
    if (unsigned) problems.push({ kind: 'no-sign', line: unsigned.line, chunk, text: showBrackets(unsigned.text) });
    return;
  }
  if (missing.every((count) => count === missing[0] && count >= 0 && count <= blank)) return;
  problems.push({ kind: 'hunk-length', line: header.line, chunk, declared: [declared[0] ?? actual[0], declared[1] ?? actual[1]], actual });
}

/**
 * Ищет куски диффа, над которыми пропущены изменённые строки: в старой и новой версии
 * там пропущено разное число строк. Над первым куском пропуск считается от начала файла.
 */
function checkSkipped(read: ReadChunk[], problems: Problem[]): void {
  // Если заголовок не прочитан, номерам верить нельзя, и об этом уже есть своё сообщение.
  if (read.some(({ header }) => header.kind === 'code' && header.bad !== undefined)) return;
  const hunks = read.flatMap(({ chunk, header }, index) => {
    if (chunk.kind !== 'diff') return [];
    const declared = declaredLengths(header);
    const [oldLength, newLength] = countLines(chunk.lines).map((count, side) => declared[side] ?? count);
    // Если в этой версии у куска нет строк, git пишет в заголовке номер строки перед ним.
    const oldFirst = oldLength ? chunk.oldStart : chunk.oldStart + 1;
    const newFirst = newLength ? chunk.newStart : chunk.newStart + 1;
    return [{ index, line: header.line, oldFirst, newFirst, oldEnd: oldFirst + oldLength, newEnd: newFirst + newLength }];
  });
  // Куски могли передать не по порядку, а пропуск есть только между соседними в файле.
  hunks.sort((a, b) => a.oldFirst - b.oldFirst || a.newFirst - b.newFirst);
  let prev = { oldEnd: 1, newEnd: 1 };
  for (const hunk of hunks) {
    const oldGap = hunk.oldFirst - prev.oldEnd;
    const newGap = hunk.newFirst - prev.newEnd;
    // Куски, которые перекрываются, например один и тот же дважды, ничего не пропускают.
    if (oldGap >= 0 && newGap >= 0 && oldGap !== newGap) problems.push({ kind: 'changes-skipped', line: hunk.line, chunk: hunk.index });
    prev = hunk;
  }
}

/** Возвращает названный статус, а если его нет или он неизвестен, выводит его. Названный сверяется с кодом. */
function readStatus(given: string, was: string, chunks: Chunk[], line: number, problems: Problem[]): Status | null {
  if (!isStatus(given)) {
    if (given) problems.push({ kind: 'bad-status', line, text: given });
    return deriveStatus(was, chunks);
  }
  if (given === 'modified') return given;
  const types = diffTypes(chunks);
  const conflict = {
    added: types.has('-') || types.has(' '),
    deleted: types.has('+') || types.has(' '),
    renamed: !was,
    unchanged: types.has('+') || types.has('-'),
  }[given];
  if (conflict) problems.push({ kind: 'status-conflict', line, status: given });
  return given;
}

function isStatus(text: string): text is Status {
  return STATUSES.includes(text);
}

/**
 * Выводит статус по первому подходящему правилу. Версия пуста, если её начало в заголовке — 0.
 * По отсутствию строк судить нельзя: вставка без контекста тоже не содержит старых строк.
 */
function deriveStatus(was: string, chunks: Chunk[]): Status | null {
  if (was) return 'renamed';
  const hunks = chunks.filter((chunk) => chunk.kind === 'diff');
  if (!hunks.length) return null;
  if (hunks.every((hunk) => hunk.oldStart === 0)) return 'added';
  if (hunks.every((hunk) => hunk.newStart === 0)) return 'deleted';
  const types = diffTypes(chunks);
  return types.has('+') || types.has('-') ? 'modified' : null;
}

/** Какие строки есть в кусках диффа. Код как есть не учитывается: он не противоречит ни одному статусу. */
function diffTypes(chunks: Chunk[]): Set<FileLine['type']> {
  return new Set(chunks.flatMap((chunk) => (chunk.kind === 'diff' ? chunk.lines.map(({ type }) => type) : [])));
}

/**
 * Читает номера вида `41-42,45`. Отмечаются только показанные строки, а в bad попадает
 * то, что не прочитано или начинается либо кончается на строке, которой здесь нет.
 */
function readRanges(spec: string, shown: Set<number>): { marked: Set<number>; bad: string[] } {
  const marked = new Set<number>();
  const bad: string[] = [];
  for (const part of spec.split(',').map((text) => text.trim())) {
    if (!part) continue;
    const range = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    const from = Number(range?.[1]);
    const to = Number(range?.[2] ?? range?.[1]);
    if (!shown.has(from) || !shown.has(to) || from > to) bad.push(part);
    for (const no of shown) if (no >= from && no <= to) marked.add(no);
  }
  return { marked, bad };
}
