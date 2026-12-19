import { showBrackets, unescapeWalk } from './escape';
import type { Problem, RawFile, RawHeader, RawLine, RawQuote, RawStep, RawWalk } from './types';

const FILE_WORDS = ['status', 'was', 'lang', 'mark', 'mark-blue', 'note'] as const;
const STEP_WORDS = ['about', 'text', 'at', 'ref'] as const;
const TEXT_WORDS = ['note', 'text', 'summary'] as const;
const WORDS = ['part', 'file', ...FILE_WORDS, 'step', ...STEP_WORDS, 'summary'] as const;
type Word = (typeof WORDS)[number];

/** Служебная строка. typo — слово, как его написал агент, если оно прочитано с поправкой. */
type Directive =
  | { type: 'header'; header: RawHeader }
  | { type: 'word'; word: Word; value: string; typo?: string }
  | { type: 'unknown' };

/** Куда попадают строки содержимого: в код файла, в текст, в цитату или в сообщение о непрочитанной строке. */
interface Sink {
  kind: 'code' | 'text' | 'quote' | 'lost';
  add(line: RawLine): void;
}

/**
 * Делит блок на разделы. Содержимое кода, цитат и ссылок здесь не проверяется, но всё, что
 * не удалось прочитать, становится сообщением: ни одна строка блока не пропадает молча.
 */
export function readSections(source: string): RawWalk {
  const lines = unescapeWalk(source).split('\n');
  const walk: RawWalk = { title: '', files: [], steps: [], summary: '', problems: [] };
  let file: RawFile | null = null;
  let step: RawStep | null = null;
  let sink: Sink | null = null;
  let afterHunk = false;
  let stray: Extract<Problem, { kind: 'stray' }> | null = null;
  let orphan = 0;
  let summaryLine = 0;
  let fenceEnd = -1;
  // Строки текстов собираются целиком, а склеиваются в конце, потому что раздел можно продолжить.
  const texts: { lines: string[]; save(text: string): void }[] = [];

  const owner = () => step ?? file ?? walk;
  const textSink = (save: (text: string) => void): Sink => {
    const text: string[] = [];
    texts.push({ lines: text, save });
    return { kind: 'text', add: (line) => text.push(line.text) };
  };
  /** Записывает значение раздела, у которого оно одно. Действует первое. */
  const setOnce = <K extends string>(target: Record<K, string>, key: K, word: Word, value: string, line: number) => {
    if (!value) owner().problems.push({ kind: 'no-value', line, word });
    else if (target[key]) owner().problems.push({ kind: 'repeated-word', line, word });
    else target[key] = value;
  };

  const open = (word: Word, value: string, line: number): void => {
    stray = null;
    switch (word) {
      case 'part':
        file = step = sink = null;
        if (value) setOnce(walk, 'title', word, value, line);
        break;
      case 'file': {
        const opened: RawFile = { path: value, line, was: '', status: '', lang: '', mark: '', markBlue: '', note: '', code: [], problems: [] };
        file = opened;
        step = null;
        afterHunk = false;
        walk.files.push(opened);
        if (!value) opened.problems.push({ kind: 'no-value', line, word });
        sink = codeSink(opened);
        break;
      }
      case 'status': case 'was': case 'lang': case 'mark':
        setOnce(file!, word, word, value, line);
        sink = codeSink(file!);
        break;
      case 'mark-blue':
        setOnce(file!, 'markBlue', word, value, line);
        sink = codeSink(file!);
        break;
      case 'note': {
        const target = file!;
        sink = textSink((text) => { target.note = joinTexts(target.note, text); });
        break;
      }
      case 'step': {
        const opened: RawStep = { title: value, line, about: '', text: '', places: [], refs: [], problems: [] };
        step = opened;
        file = null;
        walk.steps.push(opened);
        sink = stepText(opened);
        break;
      }
      case 'about':
        setOnce(step!, 'about', word, value, line);
        sink = stepText(step!);
        break;
      case 'text':
        sink = stepText(step!);
        break;
      case 'at': {
        const place: RawQuote = { path: value, line, lines: [] };
        step!.places.push(place);
        sink = { kind: 'quote', add: ({ text }) => place.lines.push(text) };
        break;
      }
      case 'ref': {
        const [, name, path] = value.match(/^(\S*)\s*(.*)$/)!;
        const ref = { name, path, line, lines: [] as string[] };
        step!.refs.push(ref);
        sink = { kind: 'quote', add: ({ text }) => ref.lines.push(text) };
        break;
      }
      case 'summary':
        file = step = null;
        summaryLine ||= line;
        sink = textSink((text) => { walk.summary = joinTexts(walk.summary, text); });
        break;
    }
  };
  const stepText = (target: RawStep): Sink => textSink((text) => { target.text = joinTexts(target.text, text); });

  /** Показывает непрочитанную строку в сообщении вместе со всем, что стоит под ней. */
  const lose = (kind: 'unknown-word' | 'misplaced-word', text: string, line: number): void => {
    const problem = { kind, line, text, body: '' };
    owner().problems.push(problem);
    const body: string[] = [];
    texts.push({ lines: body, save: (saved) => { problem.body = showBrackets(saved); } });
    sink = { kind: 'lost', add: (item) => body.push(item.text) };
  };

  lines.forEach((source, index) => {
    const line = index + 1;
    const escaped = /^\\+@@/.test(source);
    const text = escaped ? source.slice(1) : source;
    // Спрятанные скобки нужны только коду, цитатам и Markdown. Значения разделов и сообщения получают строку, как она есть.
    const shown = showBrackets(text);
    const directive = escaped || index <= fenceEnd ? null : readDirective(shown, sink?.kind === 'code' && afterHunk);

    if (!directive) {
      if (sink?.kind === 'text' && index > fenceEnd) fenceEnd = Math.max(fenceEnd, findFenceEnd(lines, index));
      if (sink) sink.add({ text, line });
      else if (text.trim()) {
        if (!stray) walk.problems.push(stray = { kind: 'stray', line, text: shown, count: 0 });
        stray.count++;
      }
    } else if (directive.type === 'header') {
      if (file) {
        // Заголовок возвращает к коду файла и после заметки.
        file.code.push({ ...directive.header, line });
        afterHunk = directive.header.kind === 'diff';
        sink = codeSink(file);
      } else {
        if (sink?.kind !== 'quote') owner().problems.push({ kind: 'header-in-text', line, text: shown });
        sink?.add({ text, line });
      }
    } else if (directive.type === 'unknown') {
      lose('unknown-word', shown, line);
    } else {
      const { word, value, typo } = directive;
      const lacksFile = isOneOf(FILE_WORDS, word) && !file;
      const lacksStep = isOneOf(STEP_WORDS, word) && !step;
      if (lacksFile || lacksStep) {
        if (lacksStep) orphan ||= line;
        lose('misplaced-word', shown, line);
        return;
      }
      open(word, value, line);
      // Короткий текст можно написать в самой строке раздела.
      if (value && isOneOf(TEXT_WORDS, word)) sink!.add({ text: text.slice(shown.lastIndexOf(value)).slice(0, value.length), line });
      if (typo !== undefined) owner().problems.push({ kind: 'typo', line, text: shown, word });
    }
  });

  for (const { lines: text, save } of texts) save(joinLines(text));
  if (!walk.steps.length) {
    if (orphan) walk.problems.push({ kind: 'steps-unreadable', line: orphan });
    if (!walk.files.length) walk.problems.push({ kind: 'empty-part', line: 1, summary: !!walk.summary });
    else if (walk.summary) walk.problems.push({ kind: 'summary-without-steps', line: summaryLine });
  }
  return walk;
}

/**
 * Оборвался ли блок на `</script>` из кода или текста. after — HTML страницы сразу за блоком.
 * Остаток блока виден в нём по разделам, по второму закрывающему тегу без открывающего и по
 * знаку вплотную к первому: так `</script>` стоит внутри кавычек. Обычный текст и подключение
 * скрипта ничего такого не содержат, а соседний блок с кодом может показывать пример этого же
 * формата, поэтому такие блоки не смотрятся. Если же в блоке есть `<\/script`, это не сосед, а
 * пример из потерянной половины, который захватил всё после себя.
 */
export function isCut(page: string): boolean {
  const after = page.replace(/<script\b[^>]*type="text\/x-(?:diff|code)"[^>]*>[\s\S]*?<\/script\s*>/gi, (block) => (/<\\+\/script/i.test(block) ? block : ''));
  if (/^[`'"|)\],;\\]/.test(after) || /^(?:(?!<script\b)[\s\S])*<\/script\b/i.test(after)) return true;
  return after.split(/\r\n?|\n/).some((line) => {
    const directive = readDirective(line);
    return directive?.type === 'word' && directive.typo === undefined;
  });
}

function codeSink(file: RawFile): Sink {
  return { kind: 'code', add: (line) => file.code.push(line) };
}

/** Читает служебную строку. null означает обычное содержимое. */
function readDirective(text: string, inDiff = false): Directive | null {
  if (!text.startsWith('@@')) return null;
  const header = readHeader(text);
  if (header) return { type: 'header', header };
  const found = text.match(/^@@(\s*)([\p{L}\p{N}_-]+)(?=[\s:]|$):?(.*)$/u);
  const written = found?.[2] ?? '';
  const word = nearestWord(written.toLowerCase());
  // Закрывающие `@@`, как у заголовка кода, названием не считаются.
  const value = (found?.[3] ?? '').replace(/\s+@@\s*$/, '').trim();
  const spaced = /^@@(\s|$)/.test(text);
  // Без пробела так пишутся переменные класса в Ruby, поэтому нужны известное слово и что-то кроме знака операции после него.
  if (!spaced && (!word || /^[=+\-*/<>|&?.,)\]]/.test(value))) {
    // Но в диффе строка кода начинается со знака, и без него это уже не код.
    return inDiff ? { type: 'unknown' } : null;
  }
  if (!word) return { type: 'unknown' };
  return word === written.toLowerCase() ? { type: 'word', word, value } : { type: 'word', word, value, typo: written };
}

/**
 * Читает заголовок куска диффа или фрагмента кода. Закрывающие `@@` можно забыть: прочитать
 * такую строку всё равно можно только одним способом. Текст, который git дописывает после
 * второго `@@`, пропускается, если это не подпись после `>>`.
 */
function readHeader(text: string): RawHeader | null {
  const number = (digits: string | undefined) => (digits === undefined ? undefined : Number(digits));
  const label = (found: string | undefined) => (found ?? '').trim();
  const diff = text.match(/^@@\s*-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?(?:\s*(?:@@\s*)?>>(.*)|\s*@@.*|\s*)$/);
  if (diff) {
    return { kind: 'diff', oldStart: Number(diff[1]), oldLength: number(diff[2]), newStart: Number(diff[3]), newLength: number(diff[4]), label: label(diff[5]), line: 0 };
  }
  const code = text.match(/^@@\s*(\d+)\s*(?:@@\s*)?(?:>>(.*))?$/);
  if (code) return { kind: 'code', start: Number(code[1]), label: label(code[2]), line: 0 };
  const bad = text.match(/^@@\s*-?(\d+)/);
  return bad && { kind: 'code', start: Number(bad[1]), label: '', line: 0, bad: text };
}

/**
 * Известное слово или ближайшее к нему, если отличие — опечатка и другого такого же близкого
 * нет. Если опечатку не прочитать, содержимое раздела досталось бы соседнему разделу.
 */
function nearestWord(written: string): Word | null {
  const exact = WORDS.find((word) => word === written);
  if (exact) return exact;
  const near = WORDS
    .map((word) => ({ word, distance: editDistance(written, word) }))
    .filter(({ word, distance }) => distance <= (word.length > 5 ? 2 : 1))
    .sort((a, b) => a.distance - b.distance);
  return near.length && near[0].distance !== near[1]?.distance ? near[0].word : null;
}

/** Сколько букв нужно заменить, вставить, убрать или переставить с соседней, чтобы получить из одного слова другое. */
function editDistance(a: string, b: string): number {
  const table = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i && j ? 0 : i + j)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      table[i][j] = Math.min(table[i - 1][j] + 1, table[i][j - 1] + 1, table[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) table[i][j] = Math.min(table[i][j], table[i - 2][j - 2] + 1);
    }
  }
  return table[a.length][b.length];
}

/**
 * Номер строки, которая закрывает блок кода Markdown, открытый в строке index, или -1. Внутри
 * него `@@` — обычный текст. Блок должен закрыться до следующего раздела: иначе забытое
 * ограждение съело бы все шаги после себя.
 */
function findFenceEnd(lines: string[], index: number): number {
  const open = lines[index].match(/^\s*(`{3,}|~{3,})/);
  if (!open) return -1;
  const close = new RegExp(`^\\s*${open[1][0]}{${open[1].length},}\\s*$`);
  for (let i = index + 1; i < lines.length; i++) {
    if (close.test(lines[i])) return i;
    if (readDirective(lines[i])?.type === 'word') return -1;
  }
  return -1;
}

/** Текст без пустых строк в начале и пробелов в конце. Отступ первой строки остаётся: в Markdown он значим. */
function joinLines(lines: string[]): string {
  return lines.join('\n').replace(/^(\s*\n)+/, '').trimEnd();
}

function joinTexts(first: string, second: string): string {
  return [first, second].filter(Boolean).join('\n\n');
}

function isOneOf(words: readonly string[], word: string): boolean {
  return words.includes(word);
}
