// Тестовая песочница: страница с CSS-переменными хоста show_widget и локальными
// шрифтами вместо тех, что даёт хост. Все запросы страницы проходят через
// page.route: файлы репозитория, в том числе собранный dist/diff.js и языки из
// dist/langs, отдаются с выдуманного origin, а любой другой запрос блокируется и
// считается ошибкой теста.
import { test as base, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ORIGIN = 'https://widget.test';

const TYPES = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.html': 'text/html',
};

// Значения переменных повторяют то, что задаёт песочница; --font-mono в ней
// начинается с JetBrains Mono, поэтому здесь он тоже первый.
const SANDBOX_HEAD = `
<link rel="stylesheet" href="/node_modules/@fontsource/jetbrains-mono/400.css">
<link rel="stylesheet" href="/node_modules/@tabler/icons-webfont/dist/tabler-icons.min.css">
<style>
  :root {
    --font-sans: system-ui, -apple-system, sans-serif;
    --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    --border: rgba(0, 0, 0, 0.1);
    --text-primary: #1f1e1d;
    --text-secondary: #5f5e5a;
    --text-muted: #888780;
    --bg-neutral: #f4f3ef;
  }
  body { margin: 0; padding: 16px; background: #fff; font-family: var(--font-sans); }
  #root { width: var(--width); padding: 8px; }
</style>`;

export function pageHtml({ width = 680, html }) {
  return `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"><title>diff.js</title>${SANDBOX_HEAD}</head>
<body><div id="root" style="--width:${width}px">
${html}
<script src="/dist/diff.js"></script>
</div></body></html>`;
}

export const test = base.extend({
  blocked: async ({}, use) => { await use([]); },
  page: async ({ page, blocked }, use) => {
    const pages = new Map();
    page.__pages = pages;
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === ORIGIN) {
        if (url.pathname.startsWith('/case/')) {
          const html = pages.get(decodeURIComponent(url.pathname.slice(6)));
          return html ? route.fulfill({ contentType: 'text/html', body: html }) : route.fulfill({ status: 404 });
        }
        const file = path.join(ROOT, decodeURIComponent(url.pathname));
        if (!file.startsWith(ROOT) || !existsSync(file)) return route.fulfill({ status: 404 });
        return route.fulfill({ contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: await readFile(file) });
      }
      blocked.push(url.href);
      return route.abort();
    });
    await use(page);
    expect(blocked, 'запросы в сеть мимо перехвата').toEqual([]);
  },
});

export { expect };

// Открывает страницу с блоками и ждёт, пока виджет дорисуется: блоки разобраны,
// подсветка пришла (DOM перестал меняться), шрифты загружены.
export async function openCase(page, name, { width, html }) {
  page.__pages.set(name, pageHtml({ width, html }));
  await page.goto(`${ORIGIN}/case/${encodeURIComponent(name)}`);
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => !document.querySelector('script[type^="text/x-"]:not([data-rendered])'));
  await page.evaluate(() => new Promise((resolve) => {
    let timer = setTimeout(done, 300);
    const observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(done, 300); });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    function done() { observer.disconnect(); resolve(); }
  }));
  await page.evaluate(() => document.fonts.ready);
  // Шрифт браузер грузит, только если на странице есть то, что им написано. На слайде, например, может не быть кода.
  const fonts = await page.evaluate(() => ({
    loaded: [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')))],
    code: !!document.querySelector('.dv-h, .dv-c, code'),
    icons: !!document.querySelector('.ti'),
  }));
  const expected = [fonts.code && 'JetBrains Mono', fonts.icons && 'tabler-icons'].filter(Boolean);
  expect(fonts.loaded, 'локальные шрифты загружены').toEqual(expect.arrayContaining(expected));
  return page.locator('#root');
}

// Подсвечен ли код в каждом блоке: shiki красит токены через style="color:…".
export function highlightedBlocks(page) {
  return page.locator('.dv').evaluateAll((blocks) => blocks.map((b) => !!b.querySelector('.dv-c span[style*="color"]')));
}
