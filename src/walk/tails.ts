import { showBrackets } from './escape';
import type { FileLine } from './types';

/**
 * Номер строки цитаты, с которой начинается текст шага, или -1. Агенты забывают отделить
 * текст от последней цитаты, поэтому конец цитаты приходится узнавать по самим строкам.
 * Ошибиться в сторону кода безопаснее: опечатка в цитате не должна превращаться в короткий
 * кусок и обрывок кода среди текста. names — имена кусков шага строчными буквами.
 */
export function findTextStart(lines: FileLine[], quote: string[], names: Set<string>): number {
  const isCode = codeIn(lines);
  const first = quote.findIndex((line) => line.trim());
  return quote.findIndex((source, index) => {
    const line = source.trimEnd();
    if (!line || isCode(line)) return false;
    // Первая строка обычно и есть цитата, поэтому текстом она считается, только если это законченное предложение.
    return hasPhrase(line, names) || (index === first ? isSentence(line) : isProse(line));
  });
}

/**
 * Номер строки цитаты, которая не похожа ни на текст, ни на код вокруг неё, или -1: в диффе она
 * без знака, а в коде как есть стоит после пустой строки. Переносить её в текст нельзя, но
 * сообщить о ней стоит.
 */
export function findStranger(lines: FileLine[], quote: string[]): number {
  const isCode = codeIn(lines);
  const first = quote.findIndex((line) => line.trim());
  return quote.findIndex((line, i) => i > first && line.trim() && (isDiffCode(lines) || !quote[i - 1].trim()) && !isCode(line.trimEnd()));
}

/** Есть ли в коде знаки диффа. Если кода нет и сверить не с чем, знак в начале строки тоже считается знаком диффа. */
function isDiffCode(lines: FileLine[]): boolean {
  return !lines.length || lines.some(({ raw, text }) => raw.length > text.trimEnd().length);
}

/** Узнаёт строки, которые точно относятся к цитате: многоточие, строку из файла или почти такую же, строку с отступом или со знаком диффа. */
function codeIn(lines: FileLine[]): (line: string) => boolean {
  const known = [...new Set(lines.map(({ raw }) => raw))];
  const isDiff = isDiffCode(lines);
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
export function hasPhrase(line: string, names: Set<string>): boolean {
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
