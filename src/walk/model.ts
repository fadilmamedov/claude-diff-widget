import { showBrackets } from './escape';
import { findFile, readFiles, showsStatuses } from './files';
import { phrasesIn } from './markdown';
import { findPieces, findPlace } from './quotes';
import { readSections } from './sections';
import type { Piece, Problem, RawStep, Step, StepFile, Walk, WalkFile } from './types';

/**
 * Читает блок `text/x-walk`. problems — все проблемы по порядку строк, вместе с теми, о которых
 * виджет молчит. Видимые лежат ещё и в самой части: у неё, у файла, у шага или у файла на шаге.
 */
export function readWalk(text: string): { part: Walk; problems: Problem[] } {
  const raw = readSections(text);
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
function readStep(raw: RawStep, files: WalkFile[], quiet: Problem[]): Step {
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
    if (typeof found === 'string') quiet.push({ kind: found, line: ref.line, name: ref.name, path: ref.path, text: showBrackets(ref.lines.join('\n').trim()) });
    else step.pieces.set(ref.name, [...(step.pieces.get(ref.name) ?? []), ...found]);
  }

  for (const phrase of phrases) {
    if (!phrase.name) quiet.push({ kind: 'phrase-without-name', line, ...phrase });
    else if (!defined.has(phrase.name)) quiet.push({ kind: 'phrase-without-ref', line, ...phrase });
  }
  const used = new Set(phrases.map(({ name }) => name));
  for (const [name, line] of defined) if (!used.has(name)) quiet.push({ kind: 'ref-without-phrase', line, name });
  return step;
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
