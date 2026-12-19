import { showBrackets } from './escape';
import { findFile, readFiles, showsStatuses } from './files';
import { phrasesIn } from './markdown';
import { findPieces, findPlace } from './quotes';
import { isCut, readSections } from './sections';
import { findStranger, findTextStart, hasPhrase } from './tails';
import type { FileLine, Piece, Problem, RawQuote, RawStep, Step, StepFile, Walk, WalkFile } from './types';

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
  const tails = new Tails(raw, quiet);
  const onStep = readPlaces(raw, files, tails);
  const sources = onStep.flatMap(({ file }) => file ?? []);
  const slide = !raw.places.length && !raw.problems.length;
  // Кода рядом со слайдом нет, поэтому подсвечивать нечего, даже если цитата верна.
  if (slide && raw.refs.length) quiet.push({ kind: 'ref-on-slide', line: raw.refs[0].line });

  const found = new Map<string, Piece[]>();
  const defined = new Map<string, number>();
  for (const ref of raw.refs) {
    const { name, path } = ref;
    const named = path ? findFile(sources, path) : sources;
    const result = tails.search(ref, named.flatMap((file) => file.lines), (lines) => findRef(path, lines, named, files), (result) => typeof result === 'string');
    if (slide) continue;
    if (!/^[\p{L}\p{N}_-]+$/u.test(name)) {
      quiet.push({ kind: 'ref-name', line: ref.line, text: name });
      continue;
    }
    if (!defined.has(name)) defined.set(name, ref.line);
    if (typeof result === 'string') quiet.push({ kind: result, line: ref.line, name, path, text: tails.quoteText(ref) });
    else found.set(name, [...(found.get(name) ?? []), ...result]);
  }

  const text = tails.join(raw.text);
  const pieces = new Map(found);
  const used = new Set<string>();
  for (const phrase of phrasesIn(text)) {
    const name = findName(phrase.name, [...defined.keys()]);
    if (slide) quiet.push({ kind: 'phrase-outside-step', line, ...phrase });
    else if (!phrase.name) quiet.push({ kind: 'phrase-without-name', line, ...phrase });
    else if (!name) quiet.push({ kind: 'phrase-without-ref', line, ...phrase });
    else {
      used.add(name);
      // Текст рисуется по имени из фразы, поэтому её написание тоже должно вести к кускам.
      if (found.has(name)) pieces.set(phrase.name, found.get(name)!);
    }
  }
  for (const [name, line] of defined) if (!used.has(name)) quiet.push({ kind: 'ref-without-phrase', line, name });
  return { title, about, text, slide, files: onStep, pieces, problems: [...raw.problems, ...tails.problems(!!text)] };
}

/** Имя куска, к которому относится фраза. Если точного нет, подходит единственное, отличающееся только регистром. */
function findName(name: string, defined: string[]): string | undefined {
  if (defined.includes(name)) return name;
  const same = defined.filter((other) => other.toLowerCase() === name.toLowerCase());
  return same.length === 1 ? same[0] : undefined;
}

/**
 * Ищет цитаты шага и следит, чтобы текст, который агент написал сразу под ними, не пропал.
 * Такой текст считался бы продолжением цитаты, и она не нашлась бы. Но принять за текст конец
 * цитаты с опечаткой ещё хуже: место молча сузилось бы. Поэтому, если у шага есть свой текст,
 * нужен самый сильный признак, фраза с именем куска этого шага.
 */
class Tails {
  private readonly names: Set<string>;
  private readonly found: { line: number; text: string }[] = [];
  private readonly lost: { quote: RawQuote; start: number }[] = [];
  private readonly shortened = new Map<RawQuote, string[]>();

  constructor(private readonly step: RawStep, private readonly quiet: Problem[]) {
    this.names = new Set(step.refs.map(({ name }) => name.toLowerCase()));
  }

  /** Ищет цитату целиком, а если её нет, то без текста под ней. lines — код, в котором она должна быть. */
  search<T>(quote: RawQuote, lines: FileLine[], find: (quote: string[]) => T, isError: (result: T) => boolean): T {
    const whole = find(quote.lines);
    if (!isError(whole)) return whole;
    const start = findTextStart(lines, quote.lines, this.names);
    const tail = start < 0 ? [] : quote.lines.slice(start);
    if (!tail.length || (this.step.text && !tail.some((line) => hasPhrase(line, this.names)))) {
      this.lost.push({ quote, start: start < 0 ? findStranger(lines, quote.lines) : start });
      return whole;
    }
    const line = quote.line + 1 + start;
    this.found.push({ line, text: tail.join('\n').trimEnd() });
    this.quiet.push({ kind: 'text-after-quote', line, text: showBrackets(tail[0]) });
    const head = quote.lines.slice(0, start);
    this.shortened.set(quote, head);
    return find(head);
  }

  /** Цитата, как её написал агент, уже без текста под ней. */
  quoteText(quote: RawQuote): string {
    return showBrackets((this.shortened.get(quote) ?? quote.lines).join('\n').trim());
  }

  /** Текст шага вместе с тем, что стояло под цитатами, по порядку. */
  join(text: string): string {
    return [text, ...this.found.sort((a, b) => a.line - b.line).map((tail) => tail.text)].filter(Boolean).join('\n\n');
  }

  /** Сообщения о тексте, который мог остаться в ненайденных цитатах. О месте сообщают и так, вместе с его началом. */
  problems(hasText: boolean): Problem[] {
    const { step, lost } = this;
    const quotes = lost.map(({ quote, start }) => ({ text: this.quoteText(quote), start })).filter(({ text }) => text);
    if (step.places.length && !hasText && quotes.length) {
      // Из нескольких цитат текст скорее в той, где есть непохожая на код строка, а потом в самой длинной.
      quotes.sort((a, b) => Number(b.start >= 0) - Number(a.start >= 0) || b.text.length - a.text.length);
      return [{ kind: 'text-missing', line: step.line, text: quotes[0].text }];
    }
    return lost.flatMap(({ quote, start }) => (start < 0 || step.places.includes(quote)
      ? []
      : [{ kind: 'text-in-quote' as const, line: quote.line + 1 + start, text: this.quoteText(quote) }]));
  }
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
    const result = tails.search(place, code, (lines) => findPlace(code, lines), (result) => 'error' in result);
    if (!file) entry.problems.push({ kind: candidates.length ? 'file-ambiguous' : 'file-missing', line, path });
    else if (!code.length) entry.problems.push({ kind: 'no-code', line, path });
    else {
      if ('place' in result) entry.places.push(result.place);
      if (!('error' in result)) continue;
      if (result.error === 'empty') entry.problems.push({ kind: 'place-empty', line, path });
      else if (result.error === 'no-end') entry.problems.push({ kind: 'place-no-end', line, path, start: result.start, text: result.end });
      else entry.problems.push({ kind: `place-${result.error}`, line, path, text: result.start });
    }
  }
  return onStep;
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
