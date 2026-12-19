import { showBrackets } from './escape';
import type { FileLine } from './types';

/**
 * Номер строки цитаты, с которой начинается текст шага, или -1. Агенты забывают отделить
 * текст от последней цитаты, поэтому конец цитаты приходится узнавать по самим строкам.
 * Ошибиться в сторону кода безопаснее: опечатка в цитате не должна превращаться в короткий
 * кусок и обрывок кода среди текста. names — имена кусков шага строчными буквами.
 */
export function findTextStart(lines: FileLine[], quote: string[], names: Set<string>): number {
  const known = new Set(lines.map(({ raw }) => raw));
  const isDiff = lines.some(({ raw, text }) => raw.length > text.trimEnd().length);
  let afterBlank = false;
  let isFirst = true;
  for (const [index, source] of quote.entries()) {
    const line = source.trimEnd();
    if (!line) {
      afterBlank = true;
      continue;
    }
    // Первая строка обычно и есть цитата, поэтому текстом она считается, только если это законченное предложение.
    const isText = !isCode(line, known, isDiff)
      && (hasPhrase(line, names) || (isFirst ? isSentence(line) : isProse(line) || (afterBlank && !looksLikeCode(line))));
    if (isText) return index;
    isFirst = false;
    afterBlank = false;
  }
  return -1;
}

/** Строка, которая точно относится к цитате: многоточие, строка из файла, строка с отступом или со знаком диффа. */
function isCode(line: string, known: Set<string>, isDiff: boolean): boolean {
  const shown = showBrackets(line.replace(/⟦([^⟦⟧]*)⟧/g, '$1'));
  if (shown === '...' || shown === '…' || /^\s/.test(line) || known.has(shown)) return true;
  // Список Markdown тоже начинается со знака, но после него стоит один пробел и слово.
  return isDiff && /^[+-]/.test(line) && !/^- [\p{L}`*⟦«"[\d]/u.test(line);
}

/**
 * Есть ли в строке фраза, имя которой совпадает с именем куска на этом шаге. Так же выглядит
 * отмеченный в цитате вызов `⟦save⟧(x);`, поэтому вокруг фразы должны быть слова, а не код.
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
  if (/[^\x00-\x7F]/.test(first) && !/[{}]|=>|;$|^(\/\/|\/\*|\* |# )/.test(rest)) return true;
  return isSentence(line);
}

/** Законченное предложение: несколько слов и точка или двоеточие в конце. */
function isSentence(line: string): boolean {
  const words = withoutCode(line).match(/\p{L}{2,}/gu) ?? [];
  return words.length >= 4 && !looksLikeCode(line) && /[.!?:]$/.test(line);
}
