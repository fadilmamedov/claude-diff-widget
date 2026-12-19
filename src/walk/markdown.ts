import { Marked } from 'marked';
import type { Tokens } from 'marked';
import { escapeHtml } from '../html';
import { showBrackets } from './escape';
import type { Phrase } from './types';

/** Имя фразы: буквы, цифры, `_` и `-`. */
const PHRASE = /^⟦([^⟦⟧]*)⟧(?:\(([\p{L}\p{N}_-]+)\))?/u;

/** Фразы, у которых есть куски кода, на время одного разбора. Разбор синхронный, поэтому общая переменная безопасна. */
let current: Set<string> | undefined;

interface PhraseToken extends Tokens.Generic {
  type: 'phrase';
  name: string;
  /** Текст между скобками как он написан, до разбора разметки. */
  source: string;
}

/**
 * Разбор Markdown. HTML в нём не работает: теги разбор не узнаёт, остаются обычным текстом и экранируются, и поэтому
 * разметка после них продолжает работать. Это делают токенайзеры `html` и `tag`, которые ничего не находят, а не
 * отрисовка, которая только выводила бы найденный тег как текст и съедала бы разметку после него.
 * Так же не узнаются определения ссылок `[имя]: адрес`: Markdown убирает их из текста, даже если на них никто не
 * ссылается, а здесь ничего не должно пропадать. Ссылка по такому имени тоже остаётся текстом.
 */
const marked = new Marked({
  gfm: true,
  tokenizer: {
    html: () => undefined,
    tag: () => undefined,
    def: () => undefined,
  } as never,
  renderer: {
    // Ограждение, отступ и список дают один и тот же блок. Раскрашивает его код, который вставляет текст на страницу.
    code({ text, lang }) {
      const language = (lang ?? '').match(/^\S*/)![0];
      return `<pre class="dw-fence" data-lang="${escapeHtml(language)}"><code>${escapeHtml(text)}</code></pre>\n`;
    },
    // Песочница не пускает на чужие адреса, поэтому картинку заменяет подпись.
    image: ({ text }) => escapeHtml(text),
    link({ href, tokens }) {
      const inner = this.parser.parseInline(tokens);
      if (!/^https?:\/\//i.test(href)) return inner;
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${inner}</a>`;
    },
  },
  extensions: [
    {
      name: 'phrase',
      level: 'inline',
      start: (src) => {
        const i = src.indexOf('⟦');
        return i < 0 ? undefined : i;
      },
      tokenizer(src) {
        const found = PHRASE.exec(src);
        if (!found) return undefined;
        const token: PhraseToken = {
          type: 'phrase',
          raw: found[0],
          name: found[2] ?? '',
          source: found[1],
          tokens: this.lexer.inlineTokens(found[1]),
        };
        return token;
      },
      renderer(token) {
        const { name, tokens } = token as PhraseToken;
        const inner = this.parser.parseInline(tokens ?? []);
        if (!name || !current?.has(name)) return inner;
        return `<span class="dw-ref" data-ref="${escapeHtml(name)}">${inner}</span>`;
      },
    },
  ],
});

/** Обратные кавычки в простом тексте: одна и та же длина открывает и закрывает, как в Markdown. */
const CODE_SPAN = /(?<!`)(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g;

/** Текст целиком экранированный, с переносами. Так выглядит текст, который не удалось разобрать. */
function plain(text: string): string {
  return escapeHtml(text).replace(/\n/g, '<br>');
}

/**
 * HTML пояснения, слайда, итога или заметки. active — имена фраз, у которых есть куски кода: такая фраза
 * становится `<span class="dw-ref" data-ref="имя">`, остальные обычным текстом без скобок. Если разбор бросил
 * исключение, текст виден экранированным.
 */
export function renderMarkdown(text: string, active?: Set<string>): string {
  current = active;
  try {
    const html = (marked.parse(text, { async: false }) as string)
      .replace(/<table>/g, '<div class="dw-table"><table>')
      .replace(/<\/table>/g, '</table></div>');
    return showBrackets(html);
  } catch {
    return showBrackets(plain(text));
  } finally {
    current = undefined;
  }
}

/** Название или описание шага: текст экранирован, работают только обратные кавычки. */
export function renderInline(text: string): string {
  let html = '';
  let pos = 0;
  for (const found of text.matchAll(CODE_SPAN)) {
    let code = found[2].replace(/\n/g, ' ');
    if (code.startsWith(' ') && code.endsWith(' ') && code.trim()) code = code.slice(1, -1);
    html += `${escapeHtml(text.slice(pos, found.index))}<code>${escapeHtml(code)}</code>`;
    pos = found.index + found[0].length;
  }
  return html + escapeHtml(text.slice(pos));
}

/** Все фразы текста по порядку, кроме тех, что внутри обратных кавычек и блоков кода. Имя пустое, если его нет. */
export function phrasesIn(text: string): Phrase[] {
  const phrases: Phrase[] = [];
  try {
    marked.walkTokens(marked.lexer(text), (token) => {
      if (token.type === 'phrase') phrases.push({ name: (token as PhraseToken).name, text: showBrackets((token as PhraseToken).source) });
    });
  } catch {
    return [];
  }
  return phrases;
}
