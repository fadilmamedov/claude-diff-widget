import { showBrackets } from './escape';
import { signLength } from './quotes';
import type { FileLine, Problem, RawQuote, RawStep } from './types';

/**
 * Текст шага, который агент написал сразу под цитатами, забыв `@@ text`. Он считался бы
 * продолжением цитаты, она не нашлась бы, и текст пропал бы с экрана. Поэтому он либо
 * возвращается в текст шага, либо о нём видно сообщение.
 */
export class Tails {
  /** Имена кусков шага строчными буквами. */
  private readonly names: Set<string>;
  private readonly returned: { line: number; text: string }[] = [];
  private readonly missed: { quote: RawQuote; suspect: number; shown: string }[] = [];

  constructor(private readonly step: RawStep) {
    this.names = new Set(step.refs.map(({ name }) => name.toLowerCase()));
  }

  /**
   * Отделяет текст от цитаты, которая не нашлась в коде code, и возвращает её без него. Если
   * отделять нечего или признаков мало, возвращает null.
   *
   * Принять за текст конец цитаты с опечаткой хуже, чем не узнать текст: место молча сузилось
   * бы. Поэтому, если у шага есть и свой текст, и места, нужен самый сильный признак: фраза с
   * именем куска этого шага.
   */
  cut(quote: RawQuote, code: FileLine[]): string[] | null {
    const start = findText(quote.lines, code, this.names);
    if (start < 0) return null;
    const text = quote.lines.slice(start);
    if (this.step.text && this.step.places.length && !text.some((line) => hasPhrase(line, this.names))) return null;
    this.returned.push({ line: quote.line + 1 + start, text: text.join('\n').trimEnd() });
    return quote.lines.slice(0, start);
  }

  /** Запоминает цитату, которая так и не нашлась. shown — то, что из неё приводит другое видимое сообщение. */
  miss(quote: RawQuote, code: FileLine[], shown = ''): void {
    this.missed.push({ quote, suspect: findSuspect(quote.lines, code, this.names), shown });
  }

  /** Текст шага: свой, а за ним по порядку тот, что стоял под цитатами. */
  text(): string {
    const returned = [...this.returned].sort((a, b) => a.line - b.line).map(({ text }) => text);
    return [this.step.text, ...returned].filter(Boolean).join('\n\n');
  }

  /** Тихие сообщения о тексте, который вернулся в шаг. */
  returnedProblems(): Problem[] {
    return this.returned.map(({ line, text }) => ({ kind: 'text-after-quote', line, text: showBrackets(text.split('\n')[0]) }));
  }

  /** Видимые сообщения о тексте, который мог остаться в ненайденных цитатах. */
  missedProblems(): Problem[] {
    const { step } = this;
    const missed = this.missed.map((entry) => ({ ...entry, text: quoteText(entry.quote.lines) })).filter(({ text }) => text);
    if (step.places.length && !this.text() && missed.length) {
      // Из нескольких цитат текст скорее в той, где есть непохожая на код строка, а потом в самой длинной.
      missed.sort((a, b) => Number(b.suspect >= 0) - Number(a.suspect >= 0) || b.text.length - a.text.length);
      return [{ kind: 'text-missing', line: step.line, text: missed[0].text }];
    }
    // На слайде не ищется ни одна цитата, поэтому верную отличает только то, что подозрительная строка в ней не первая.
    const isFirst = (quote: RawQuote, suspect: number) => !quoteText(quote.lines.slice(0, suspect));
    return missed
      .filter(({ quote, suspect, shown }) => suspect >= 0 && !shown.includes(quoteText([quote.lines[suspect]])))
      .filter(({ quote, suspect }) => step.places.length || !isFirst(quote, suspect))
      .map(({ quote, suspect, text }) => ({ kind: 'text-in-quote', line: quote.line + 1 + suspect, text }));
  }
}

/** Цитата, как её написал агент. */
export function quoteText(lines: string[]): string {
  return showBrackets(lines.join('\n').trim());
}

/** Номер строки, с которой под цитатой начинается текст, или -1. */
function findText(quote: string[], code: FileLine[], names: Set<string>): number {
  const isCode = codeIn(code, quote);
  const first = quote.findIndex((line) => line.trim());
  return quote.findIndex((source, i) => {
    const line = source.trimEnd();
    if (!line || isCode(line)) return false;
    // Первая строка обычно и есть цитата, поэтому текстом она считается, только если это законченное предложение.
    return hasPhrase(line, names) || (i === first ? isSentence(line) : isProse(line));
  });
}

/**
 * Номер строки, о которой стоит сообщить, если цитата не нашлась, или -1. Признаки здесь слабее,
 * чем в findText: лишнее сообщение лучше пропавшего текста. Это строка, похожая на текст, а
 * ещё строка без знака в диффе и незнакомая строка после пустой.
 */
function findSuspect(quote: string[], code: FileLine[], names: Set<string>): number {
  const text = findText(quote, code, names);
  if (text >= 0) return text;
  const isCode = codeIn(code, quote);
  const isDiff = hasSigns(code, quote);
  const first = quote.findIndex((line) => line.trim());
  return quote.findIndex((source, i) => {
    const line = source.trimEnd();
    if (!line || isCode(line)) return false;
    return i === first ? isProse(line) || (!code.length && isPlainWords(line)) : isDiff || !quote[i - 1].trim();
  });
}

/** Стоят ли в начале строк знаки диффа. Если кода нет, это видно только по самой цитате. */
function hasSigns(code: FileLine[], quote: string[]): boolean {
  return code.length ? code.some((line) => signLength(line) > 0) : quote.some((line) => /^[+-]/.test(line));
}

/** Узнаёт строки, которые точно относятся к цитате: многоточие, строку из кода или почти такую же, строку с отступом или со знаком диффа. */
function codeIn(code: FileLine[], quote: string[]): (line: string) => boolean {
  const known = [...new Set(code.map(({ raw }) => raw))];
  const isDiff = hasSigns(code, quote);
  return (line) => {
    const shown = showBrackets(line.replace(/⟦([^⟦⟧]*)⟧/g, '$1'));
    if (shown === '...' || shown === '…' || /^\s/.test(line) || known.some((other) => isAlmost(shown, other))) return true;
    // Список Markdown тоже начинается со знака, но после него стоит один пробел и слово.
    return isDiff && /^[+-]/.test(line) && !/^- [\p{L}`*⟦«"[\d]/u.test(line);
  };
}

/** Отличаются ли строки только в одном месте: так выглядит строка кода, процитированная с опечаткой. */
function isAlmost(a: string, b: string): boolean {
  const length = Math.min(a.length, b.length);
  let start = 0;
  while (start < length && a[start] === b[start]) start++;
  let end = 0;
  while (end < length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return (start + end) * 2 > Math.max(a.length, b.length);
}

/**
 * Есть ли в строке фраза, имя которой совпадает с именем куска на этом шаге. Это самый надёжный
 * признак текста, но так же выглядит отмеченный в цитате вызов `⟦save⟧(x);`, поэтому вокруг
 * фразы должны быть слова, а не код.
 */
function hasPhrase(line: string, names: Set<string>): boolean {
  let found = false;
  const around = line.replace(/⟦[^⟦⟧]+⟧\(([\p{L}\p{N}_-]+)\)/gu, (_, name: string) => {
    found ||= names.has(name.toLowerCase());
    return '';
  });
  return found && /\p{L}/u.test(withoutCode(around)) && !/[{};]$|=/.test(withoutCode(around));
}

/** Строка без кода в обратных кавычках: по ней видно, обычный ли это текст. */
function withoutCode(line: string): string {
  return line.replace(/(`+)[^`]+\1/g, '').replace(/[⟦⟧]/g, '');
}

function looksLikeCode(line: string): boolean {
  return /[{}]|=>|;$|^[)\]]|^<.*>$|^(\/\/|\/\*|\*\/)|[([,]$|[\p{L}\p{N}_$]\([^)]*\):?$/u.test(withoutCode(line));
}

/** Похожа ли строка на начало абзаца, таблицы, заголовка или блока кода, даже если перед ней нет пустой строки. */
function isProse(line: string): boolean {
  if (/^(#{2,6} |\||`{3}|~{3}|\d+\. |> |\*\*\S)/.test(line)) return true;
  // Код почти никогда не начинается со слова не латиницей, если это не комментарий, а текст на русском — почти всегда.
  const rest = withoutCode(line);
  const first = rest.match(/\p{L}+/u)?.[0] ?? '';
  if (/[^\x00-\x7F]/.test(first) && !/[{}]|=>|;$|^(\/\/|\/\*|\* |# |<!--|-- |%)/.test(rest)) return true;
  return isSentence(line);
}

/** Законченное предложение: несколько слов и точка или двоеточие в конце. */
function isSentence(line: string): boolean {
  const words = withoutCode(line).match(/\p{L}{2,}/gu) ?? [];
  return words.length >= 4 && !looksLikeCode(line) && /[.!?:]$/.test(line);
}

/** Несколько слов без единого знака, который бывает в коде. */
function isPlainWords(line: string): boolean {
  return /^\p{L}+(?:[ ,-]+\p{L}+){2,}[.!?:]?$/u.test(line);
}
