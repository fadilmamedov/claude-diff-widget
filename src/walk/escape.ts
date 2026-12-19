import { unescapeBlock } from '../parse';

// Скобки, перед которыми агент поставил черту, стоят в самом коде или тексте. До конца
// разбора их заменяют символы, которых в тексте не бывает, чтобы никто не принял их за отметку.
const HIDDEN: Record<string, string> = { '⟦': '\uFDD0', '⟧': '\uFDD1' };
const SHOWN: Record<string, string> = { '\uFDD0': '⟦', '\uFDD1': '⟧' };

/**
 * Возвращает текст блока `text/x-walk` таким, каким его задумал агент. Черта, добавленная
 * перед `\u`, `/script` и скобками, убирается по одной, поэтому записать можно любое их число.
 * Скобки из самого кода остаются спрятанными, пока их не вернёт showBrackets.
 */
export function unescapeWalk(text: string): string {
  return unescapeBlock(text.replace(/\r\n?/g, '\n'))
    .replace(/\n$/, '')
    .replace(/<\\(\\*\/script)/gi, '<$1')
    .replace(/\\([⟦⟧])/g, (_, bracket: string) => HIDDEN[bracket]);
}

/** Возвращает на место скобки, которые стоят в самом коде или тексте. Длина строки не меняется. */
export function showBrackets(text: string): string {
  return text.replace(/[\uFDD0\uFDD1]/g, (hidden) => SHOWN[hidden]);
}
