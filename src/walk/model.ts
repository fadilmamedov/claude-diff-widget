import { findFile, readFiles, showsStatuses } from './files';
import { phrasesIn } from './markdown';
import { findPieces, findPlace } from './quotes';
import { isCut, readSections } from './sections';
import { quoteText, Tails } from './tails';
import type { Piece, PlaceResult, Problem, RawStep, Step, StepFile, Walk, WalkFile } from './types';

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
function readStep(raw: RawStep, files: WalkFile[], quiet: Problem[]): Step {
  const { title, about, line } = raw;
  const tails = new Tails(raw);
  const onStep = readPlaces(raw, files, tails);
  const sources = onStep.flatMap(({ file }) => file ?? []);

  // Кода рядом со слайдом нет, поэтому подсвечивать нечего, даже если цитата верна.
  const hasPlaces = raw.places.length > 0;
  if (!hasPlaces && raw.refs.length) quiet.push({ kind: 'ref-on-slide', line: raw.refs[0].line });

  const found = new Map<string, Piece[]>();
  const defined = new Map<string, number>();
  for (const ref of raw.refs) {
    const { name, path } = ref;
    const named = path ? findFile(sources, path) : sources;
    // Если названный файл не определён, сверять цитату не с чем.
    const code = path && named.length !== 1 ? [] : named.flatMap((file) => file.lines);
    let { lines } = ref;
    let result = findRef(path, lines, named, files);
    if (typeof result === 'string') {
      const cut = tails.cut(ref, code);
      if (cut) result = findRef(path, lines = cut, named, files);
      else tails.miss(ref, code);
    }
    if (!hasPlaces) continue;
    if (!/^[\p{L}\p{N}_-]+$/u.test(name)) {
      quiet.push({ kind: 'ref-name', line: ref.line, text: name });
      continue;
    }
    if (!defined.has(name)) defined.set(name, ref.line);
    if (typeof result === 'string') quiet.push({ kind: result, line: ref.line, name, path, text: quoteText(lines) });
    else found.set(name, [...(found.get(name) ?? []), ...result]);
  }

  quiet.push(...tails.returnedProblems());
  const text = tails.text();
  const pieces = new Map(found);
  const used = new Set<string>();
  for (const phrase of phrasesIn(text)) {
    const name = findName(phrase.name, [...defined.keys()]);
    if (!hasPlaces) quiet.push({ kind: 'phrase-outside-step', line, ...phrase });
    else if (!phrase.name) quiet.push({ kind: 'phrase-without-name', line, ...phrase });
    else if (!name) quiet.push({ kind: 'phrase-without-ref', line, ...phrase });
    else {
      used.add(name);
      // Текст рисуется по имени из фразы, поэтому её написание тоже должно вести к кускам.
      if (found.has(name)) pieces.set(phrase.name, found.get(name)!);
    }
  }
  for (const [name, line] of defined) if (!used.has(name)) quiet.push({ kind: 'ref-without-phrase', line, name });
  const problems = [...raw.problems, ...tails.missedProblems()];
  return { title, about, text, slide: !hasPlaces && !problems.length, files: onStep, pieces, problems };
}

/** Имя куска, к которому относится фраза. Если точного нет, подходит единственное, отличающееся только регистром. */
function findName(name: string, defined: string[]): string | undefined {
  if (defined.includes(name)) return name;
  const same = defined.filter((other) => other.toLowerCase() === name.toLowerCase());
  return same.length === 1 ? same[0] : undefined;
}

/** Собирает файлы шага: каждый один раз, в порядке первых упоминаний, со всеми местами и ошибками. */
function readPlaces(raw: RawStep, files: WalkFile[], tails: Tails): StepFile[] {
  const onStep: StepFile[] = [];
  for (const place of raw.places) {
    const { line } = place;
    const candidates = findFile(files, place.path);
    const file = candidates.length === 1 ? candidates[0] : null;
    const path = file?.path ?? place.path;
    let entry = onStep.find((other) => other.path === path && other.file === file);
    if (!entry) onStep.push(entry = { path, file, places: [], problems: [] });

    const code = file?.lines ?? [];
    let result = findPlace(code, place.lines);
    const cut = 'error' in result ? tails.cut(place, code) : null;
    if (cut) result = findPlace(code, cut);
    if ('place' in result) entry.places.push(result.place);
    if (!('error' in result)) continue;

    const problem = !file ? { kind: candidates.length ? 'file-ambiguous' as const : 'file-missing' as const, line, path }
      : !code.length ? { kind: 'no-code' as const, line, path }
        : placeProblem(result, line, path);
    entry.problems.push(problem);
    if (!cut) tails.miss(place, code, 'text' in problem ? problem.text : '');
  }
  return onStep;
}

/** Сообщение о месте, которое не нашлось в коде файла. Оно приводит ту часть цитаты, из-за которой это случилось. */
function placeProblem(result: Extract<PlaceResult, { error: string }>, line: number, path: string): Problem {
  if (result.error === 'empty') return { kind: 'place-empty', line, path };
  if (result.error === 'no-end') return { kind: 'place-no-end', line, path, start: result.start, text: result.end };
  return { kind: `place-${result.error}`, line, path, text: result.start };
}

type RefError = 'ref-not-found' | 'ref-ambiguous' | 'ref-empty' | 'ref-file-missing' | 'ref-file-not-on-step';

/** Ищет куски цитаты в файлах named. Если файл не назван, это все файлы шага, и цитата должна найтись ровно в одном. */
function findRef(path: string, lines: string[], named: WalkFile[], files: WalkFile[]): Piece[] | RefError {
  if (path && named.length !== 1) return named.length ? 'ref-ambiguous' : findFile(files, path).length ? 'ref-file-not-on-step' : 'ref-file-missing';
  const results = named.map((file) => ({ file, result: findPieces(file.lines, lines) }));
  if (results.some(({ result }) => 'error' in result && result.error === 'empty')) return 'ref-empty';
  if (results.some(({ result }) => 'error' in result && result.error === 'ambiguous')) return 'ref-ambiguous';
  const found = results.flatMap(({ file, result }) => ('pieces' in result ? [result.pieces.map((piece) => ({ file, ...piece }))] : []));
  if (found.length > 1) return 'ref-ambiguous';
  return found[0] ?? 'ref-not-found';
}
