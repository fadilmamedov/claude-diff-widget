import { showBrackets } from './escape';
import { findFile, readFiles, showsStatuses } from './files';
import { phrasesIn } from './markdown';
import { findPieces, findPlace } from './quotes';
import { isCut, readSections } from './sections';
import { findTextStart } from './tails';
import type { Piece, Problem, RawQuote, RawStep, Step, StepFile, Walk, WalkFile } from './types';

/**
 * Читает блок `text/x-walk`. problems — все проблемы по порядку строк, вместе с теми, о которых
 * виджет молчит. Видимые лежат ещё и в самой части: у неё, у файла, у шага или у файла на шаге.
 * after — HTML страницы от конца блока до следующего блока с шагами. По нему видно, что блок
 * оборвался: сама прочитанная половина выглядит как целая часть.
 */
export function readWalk(text: string, after = ''): { part: Walk; problems: Problem[] } {
  const raw = readSections(text);
  if (isCut(after)) {
    const lines = text.replace(/\r\n?/g, '\n').replace(/^\n/, '').trimEnd().split('\n');
    // Последняя строка бывает обрывком в пару знаков, поэтому для узнавания берутся две.
    const last = lines.filter((line) => line.trim()).slice(-2).join('\n');
    raw.problems.unshift({ kind: 'cut-block', line: lines.length, text: last });
  }
  const files = readFiles(raw.files);
  const quiet: Problem[] = [];
  const steps = raw.steps.map((step) => readStep(step, files, quiet));

  // В итоге и заметках кода рядом нет, поэтому отмеченная там фраза останется обычным текстом.
  for (const text of [raw.summary, ...files.map(({ note }) => note)]) {
    for (const phrase of phrasesIn(text)) quiet.push({ kind: 'phrase-outside-step', line: 1, ...phrase });
  }

  const told = new Set(steps.flatMap((step) => step.files.map(({ file }) => file)));
  const rest = files.filter((file) => !told.has(file));
  const part: Walk = {
    title: raw.title,
    files,
    steps,
    summary: raw.summary,
    rest,
    hasSummary: steps.length > 0 && (raw.summary !== '' || rest.length > 0),
    showStatuses: showsStatuses(files),
    problems: raw.problems,
  };
  const problems = [
    ...part.problems,
    ...files.flatMap((file) => file.problems),
    ...steps.flatMap((step) => [...step.problems, ...step.files.flatMap((file) => file.problems)]),
    ...quiet,
  ].sort((a, b) => a.line - b.line);
  return { part, problems };
}

/** Находит места шага и куски для его фраз. Ошибки мест попадают к файлам шага, ошибки кусков в quiet. */
function readStep(written: RawStep, files: WalkFile[], quiet: Problem[]): Step {
  const raw = separateText(written, files, quiet);
  const { title, about, text, line, problems } = raw;
  const step: Step = { title, about, text, slide: !raw.places.length && !problems.length, files: readPlaces(raw, files), pieces: new Map(), problems };
  const phrases = phrasesIn(text);
  if (step.slide) {
    // Кода рядом нет, поэтому подсвечивать нечего, даже если цитата верна.
    if (raw.refs.length) quiet.push({ kind: 'ref-on-slide', line: raw.refs[0].line });
    for (const phrase of phrases) quiet.push({ kind: 'phrase-outside-step', line, ...phrase });
    return step;
  }

  const onStep = step.files.flatMap(({ file }) => file ?? []);
  const defined = new Map<string, number>();
  for (const ref of raw.refs) {
    if (!/^[\p{L}\p{N}_-]+$/u.test(ref.name)) {
      quiet.push({ kind: 'ref-name', line: ref.line, text: ref.name });
      continue;
    }
    if (!defined.has(ref.name)) defined.set(ref.name, ref.line);
    const found = findRef(ref.path, ref.lines, onStep, files);
    if (typeof found === 'string') quiet.push({ kind: found, line: ref.line, name: ref.name, path: ref.path, text: quoteText(ref) });
    else step.pieces.set(ref.name, [...(step.pieces.get(ref.name) ?? []), ...found]);
  }

  const used = new Set<string>();
  for (const phrase of phrases) {
    const name = findName(phrase.name, [...defined.keys()]);
    if (!phrase.name) quiet.push({ kind: 'phrase-without-name', line, ...phrase });
    else if (!name) quiet.push({ kind: 'phrase-without-ref', line, ...phrase });
    else {
      used.add(name);
      // Текст рисуется по имени из фразы, поэтому её написание тоже должно вести к кускам.
      const pieces = step.pieces.get(name);
      if (pieces) step.pieces.set(phrase.name, pieces);
    }
  }
  for (const [name, line] of defined) if (!used.has(name)) quiet.push({ kind: 'ref-without-phrase', line, name });
  return step;
}

/** Имя куска, к которому относится фраза. Если точного нет, подходит единственное, отличающееся только регистром. */
function findName(name: string, defined: string[]): string | undefined {
  if (defined.includes(name)) return name;
  const same = defined.filter((other) => other.toLowerCase() === name.toLowerCase());
  return same.length === 1 ? same[0] : undefined;
}

/** Цитата, как её написал агент. */
function quoteText({ lines }: RawQuote): string {
  return showBrackets(lines.join('\n').trim());
}

/**
 * Возвращает в текст шага то, что агент написал сразу под цитатой. Без этого текст считался бы
 * её продолжением, цитата не нашлась бы, и он пропал бы с экрана. Цитата, которая находится
 * целиком, не меняется, даже если в ней есть пустые строки.
 */
function separateText(raw: RawStep, files: WalkFile[], quiet: Problem[]): RawStep {
  const onStep = raw.places.flatMap(({ path }) => findFile(files, path));
  const tails: { line: number; text: string }[] = [];
  const names = new Set(raw.refs.map(({ name }) => name.toLowerCase()));
  const lost: string[] = [];

  const separate = <Q extends RawQuote>(quote: Q, named: WalkFile[], isFound: (file: WalkFile, lines: string[]) => boolean): Q => {
    const isFoundIn = (lines: string[]) => named.some((file) => isFound(file, lines));
    if (isFoundIn(quote.lines)) return quote;
    const start = findTextStart(named.flatMap((file) => file.lines), quote.lines, names);
    if (start < 0) {
      if (quote.lines.some((line) => line.trim())) lost.push(quoteText(quote));
      return quote;
    }
    const text = quote.lines.slice(start);
    const line = quote.line + 1 + start;
    tails.push({ line, text: text.join('\n').trimEnd() });
    quiet.push({ kind: 'text-after-quote', line, text: showBrackets(text[0]) });
    return { ...quote, lines: quote.lines.slice(0, start) };
  };

  const places = raw.places.map((place) => separate(place, findFile(files, place.path), (file, lines) => !('error' in findPlace(file.lines, lines))));
  const refs = raw.refs.map((ref) => separate(ref, ref.path ? findFile(files, ref.path) : onStep, (file, lines) => 'pieces' in findPieces(file.lines, lines)));
  const text = [raw.text, ...tails.sort((a, b) => a.line - b.line).map((tail) => tail.text)].filter(Boolean).join('\n\n');
  // Если текста так и нет, а цитата не нашлась, он мог остаться в ней, и владелец должен это видеть.
  const problems = [...raw.problems];
  if (places.length && !text && lost.length) problems.push({ kind: 'text-missing', line: raw.line, text: lost.sort((a, b) => b.length - a.length)[0] });
  return { ...raw, places, refs, text, problems };
}

/** Собирает файлы шага: каждый один раз, в порядке первых упоминаний, со всеми местами и ошибками. */
function readPlaces(raw: RawStep, files: WalkFile[]): StepFile[] {
  const onStep: StepFile[] = [];
  for (const { path: written, line, lines } of raw.places) {
    const found = findFile(files, written);
    const file = found.length === 1 ? found[0] : null;
    const path = file?.path ?? written;
    let entry = onStep.find((other) => other.path === path && other.file === file);
    if (!entry) onStep.push(entry = { path, file, places: [], problems: [] });

    if (!file) {
      entry.problems.push({ kind: found.length ? 'file-ambiguous' : 'file-missing', line, path });
    } else if (!file.lines.length) {
      entry.problems.push({ kind: 'no-code', line, path });
    } else {
      const result = findPlace(file.lines, lines);
      if ('place' in result) entry.places.push(result.place);
      if (!('error' in result)) continue;
      const start = firstPart(lines);
      if (result.error === 'empty') entry.problems.push({ kind: 'place-empty', line, path });
      else if (result.error === 'no-end') entry.problems.push({ kind: 'place-no-end', line, path, start, text: result.end });
      else entry.problems.push({ kind: `place-${result.error}`, line, path, text: start });
    }
  }
  return onStep;
}

/** Начало места, как его указал агент: строки цитаты до первого многоточия. */
function firstPart(lines: string[]): string {
  const start = lines.findIndex((line) => line.trim());
  const end = lines.findIndex((line, i) => i > start && /^(\.\.\.|…)\s*$/.test(line));
  return showBrackets(lines.slice(start, end < 0 ? undefined : end).join('\n').trimEnd());
}

type RefError = 'ref-not-found' | 'ref-ambiguous' | 'ref-empty' | 'ref-file-missing' | 'ref-file-not-on-step';

/** Ищет куски цитаты. Если файл не назван, цитата должна найтись ровно в одном файле шага. */
function findRef(path: string, lines: string[], onStep: WalkFile[], files: WalkFile[]): Piece[] | RefError {
  const named = path ? findFile(onStep, path) : onStep;
  if (path && named.length !== 1) return named.length ? 'ref-ambiguous' : findFile(files, path).length ? 'ref-file-not-on-step' : 'ref-file-missing';
  const results = named.map((file) => ({ file, result: findPieces(file.lines, lines) }));
  if (results.some(({ result }) => 'error' in result && result.error === 'empty')) return 'ref-empty';
  if (results.some(({ result }) => 'error' in result && result.error === 'ambiguous')) return 'ref-ambiguous';
  const found = results.flatMap(({ file, result }) => ('pieces' in result ? [result.pieces.map((piece) => ({ file, ...piece }))] : []));
  if (found.length > 1) return 'ref-ambiguous';
  return found[0] ?? 'ref-not-found';
}
