// Ядро shiki, движок регулярок и тема вшиваются в сборку, а языки лежат отдельными
// файлами в папке langs рядом со скриптом и загружаются по требованию.
import { createHighlighterCore, type HighlighterCore, type LanguageRegistration } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import githubLight from '@shikijs/themes/github-light';
import type { Segment, Token } from './types';

const THEME = 'github-light';

const LANG_BY_EXT: Record<string, string> = {
  ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'tsx',
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx',
  json: 'json', css: 'css', scss: 'scss', less: 'less', html: 'html', vue: 'vue', svelte: 'svelte',
  md: 'markdown', yml: 'yaml', yaml: 'yaml', toml: 'toml', xml: 'xml', svg: 'xml',
  sh: 'shellscript', bash: 'shellscript', zsh: 'shellscript',
  py: 'python', go: 'go', rs: 'rust', java: 'java', kt: 'kotlin', swift: 'swift',
  rb: 'ruby', php: 'php', sql: 'sql', graphql: 'graphql', dockerfile: 'docker',
};

// Адрес скрипта известен только во время его первого выполнения, поэтому он
// запоминается при загрузке модуля. Без него языки загрузить неоткуда.
const scriptSrc = (document.currentScript as HTMLScriptElement | null)?.src;
const LANGS_BASE = scriptSrc ? new URL('langs/', scriptSrc).href : null;

// Так агент называет текст без языка. Загружать для него нечего.
const PLAIN = new Set(['text', 'txt', 'plain', 'plaintext']);

let highlighterPromise: Promise<HighlighterCore> | undefined;
const loadedLangs = new Map<string, Promise<void>>();

export function langFromPath(file: string): string | undefined {
  const name = file.split('/').pop()!.toLowerCase();
  if (name === 'dockerfile') return 'docker';
  return LANG_BY_EXT[name.split('.').pop()!];
}

/**
 * Раскрашивает код, когда загрузится язык: paint получает цветные кусочки для строк таблицы.
 * Пока язык не загрузился, а также без языка и при ошибке код остаётся без цвета.
 */
export function colorize(lang: string | undefined, segments: Segment[], rowCount: number, paint: (tokens: (Token[] | undefined)[]) => void): void {
  if (!lang || PLAIN.has(lang)) return;
  highlight(lang, segments, rowCount).then(paint).catch((error) => console.warn('diff-widget: highlighting skipped', error));
}

/**
 * Подсвечивает сегменты и возвращает цветные кусочки для строк таблицы: rowCount элементов,
 * где строки, не попавшие ни в один сегмент, остаются undefined.
 */
async function highlight(lang: string, segments: Segment[], rowCount: number): Promise<(Token[] | undefined)[]> {
  // Из языка получается адрес файла со скриптом, а `../` увёл бы его из папки langs.
  if (!/^\w[\w+.-]*$/.test(lang)) throw new Error(`unknown language: ${lang}`);
  const highlighter = await getHighlighter(lang);
  const rowTokens: (Token[] | undefined)[] = new Array(rowCount);
  for (const segment of segments) {
    const tokens = tokenize(highlighter, segment.lines, lang);
    segment.map.forEach((rowIndex, i) => { if (rowIndex != null) rowTokens[rowIndex] = tokens[i]; });
  }
  return rowTokens;
}

async function getHighlighter(lang: string): Promise<HighlighterCore> {
  if (!LANGS_BASE) throw new Error('script URL is unknown, languages cannot be loaded');
  highlighterPromise ??= createHighlighterCore({
    themes: [githubLight],
    langs: [],
    engine: createJavaScriptRegexEngine(),
  });
  const highlighter = await highlighterPromise;
  if (!loadedLangs.has(lang)) {
    const module: Promise<{ default: LanguageRegistration[] }> = import(`${LANGS_BASE}${lang}.js`);
    loadedLangs.set(lang, highlighter.loadLanguage(module));
  }
  await loadedLangs.get(lang);
  return highlighter;
}

function tokenize(highlighter: HighlighterCore, lines: string[], lang: string): Token[][] {
  return highlighter.codeToTokensBase(lines.join('\n'), { lang, theme: THEME }).map((lineTokens) =>
    lineTokens.map((t) => ({ text: t.content, color: t.color })),
  );
}
