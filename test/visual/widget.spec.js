import { test, expect, openCase, highlightedBlocks } from './sandbox.js';
import { cases } from './cases.js';

const BS = '\\';

for (const [name, c] of Object.entries(cases)) {
  test(name, async ({ page }) => {
    const root = await openCase(page, name, c);
    expect(await highlightedBlocks(page), 'какие блоки подсвечены').toEqual(c.highlighted);
    await expect(root).toHaveScreenshot(`${name}.png`);
  });
}

test('подсказка с полным путём при обрезанном пути', async ({ page }) => {
  const root = await openCase(page, 'long-path', cases['long-path']);
  const headers = page.locator('.dv-h');

  await headers.nth(0).locator('.dv-path').hover();
  await expect(headers.nth(0)).toHaveClass(/dv-cut/);
  await expect(headers.nth(0).locator('.dv-tip')).toBeVisible();
  await expect(root).toHaveScreenshot('long-path-hover-dir.png');

  await headers.nth(1).locator('.dv-path').hover();
  await expect(headers.nth(0)).not.toHaveClass(/dv-cut/);
  await expect(headers.nth(1)).toHaveClass(/dv-cut/);
  await expect(root).toHaveScreenshot('long-path-hover-name.png');
});

test('без подсказки, если путь виден целиком', async ({ page }) => {
  await openCase(page, 'diff-single-hunk', cases['diff-single-hunk']);
  await page.locator('.dv-path').hover();
  await expect(page.locator('.dv-h')).not.toHaveClass(/dv-cut/);
  await expect(page.locator('.dv-tip')).toBeHidden();
});

test('галочка после копирования пути', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const root = await openCase(page, 'diff-multi-hunk', cases['diff-multi-hunk']);
  const icon = page.locator('.dv-copy');

  await icon.click();
  await expect(icon).toHaveClass(/ti-check/);
  await expect(root.locator('.dv-h')).toHaveScreenshot('copy-check.png');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('server/routes/users.ts');

  // Через полторы секунды иконка возвращается.
  await expect(icon).toHaveClass(/ti-copy/, { timeout: 3000 });
});

test('\\\\u в блоке превращается в \\u, остальные слеши не трогаются', async ({ page }) => {
  await openCase(page, 'escaped-u', cases['escaped-u']);
  const lines = await page.locator('.dv-r .dv-c').allTextContents();
  const u = BS + 'u';
  expect(lines[0]).toBe(`const NBSP = '${u}00a0';`);
  expect(lines[1]).toBe(`const QUOTES = /[${u}201c${u}201d${u}00ab${u}00bb]/g;`);
  expect(lines[2]).toBe(`const lines = (text: string) => text.split('${BS}n');`);
  expect(lines[3]).toBe(`const tempDir = 'C:${BS}${BS}temp';`);
});

test('меню: открытие, закрытие и перенос строк', async ({ page }) => {
  const root = await openCase(page, 'long-lines', cases['long-lines']);
  const blocks = page.locator('.dv');
  const menu = blocks.nth(0).locator('.dv-menu-list');

  await blocks.nth(0).locator('.dv-menu-btn').click();
  await expect(menu).toBeVisible();
  await expect(root).toHaveScreenshot('menu-open.png');

  // Нажатие мимо меню закрывает его, в том числе на кнопку соседнего меню.
  await blocks.nth(1).locator('.dv-menu-btn').click();
  await expect(menu).toBeHidden();
  await blocks.nth(1).locator('.dv-wrap-item').click();
  await expect(blocks.nth(0)).not.toHaveClass(/dv-wrap/);

  await blocks.nth(0).locator('.dv-menu-btn').click();
  await blocks.nth(0).locator('.dv-wrap-item').click();
  await expect(menu).toBeHidden();
  await page.mouse.move(0, 0);
  for (const i of [0, 1]) {
    const overflow = await blocks.nth(i).locator('.dv-b').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow, 'прокрутки по горизонтали нет').toBe(0);
  }
  await expect(root).toHaveScreenshot('wrap.png');

  // У включённого переноса в меню галочка, повторное нажатие его выключает.
  await blocks.nth(0).locator('.dv-menu-btn').click();
  await expect(blocks.nth(0).locator('.dv-menu-tick')).toBeVisible();
  await blocks.nth(0).locator('.dv-wrap-item').click();
  await expect(blocks.nth(0)).not.toHaveClass(/dv-wrap/);
});

test('меню копирует код: новая версия из диффа, старая у удалённого файла', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openCase(page, 'copy-code', {
    html: [
      '<script type="text/x-diff" data-file="a.ts">\n@@ -5,3 +5,3 @@ >> load()\n const a = 1;\n-const b = 2;\n+const b = a < 3;\n\n@@ -20,1 +20,1 @@\n-old();\n+next();\n</script>',
      '<script type="text/x-diff" data-file="b.ts">\n@@ -1,2 +0,0 @@\n-const gone = 1;\n-use(gone);\n</script>',
      '<script type="text/x-code" data-file="c.ts">\n@@ 3 @@\n  one();\n@@ 9 @@\n  two();\n</script>',
    ].join('\n'),
  });
  const expected = ['const a = 1;\nconst b = a < 3;\n\nnext();', 'const gone = 1;\nuse(gone);', '  one();\n\n  two();'];
  for (const [i, text] of expected.entries()) {
    const button = page.locator('.dv-menu-btn').nth(i);
    await button.click();
    await page.locator('.dv-code-item').nth(i).click();
    await expect(button).toHaveClass(/ti-check/);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
    await expect(page.locator('.dv-menu-list').nth(i)).toBeHidden();
  }
  await expect(page.locator('.dv-menu-btn').last()).toHaveClass(/ti-dots/, { timeout: 3000 });
});

test('метки ⟦…⟧ вырезаются из кода и при копировании, выделяется то, что внутри', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openCase(page, 'diff-underline', cases['diff-underline']);
  expect(await page.locator('.dv-u').allTextContents()).toEqual([
    'user: User', 'discount', 'discount', 'discount', 'Discount', 'discount ?? 0', 'total,', '0',
  ]);

  await page.locator('.dv-menu-btn').click();
  await page.locator('.dv-code-item').click();
  await expect(page.locator('.dv-menu-btn')).toHaveClass(/ti-check/);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe([
    'function finalPrice(order: Order, user: User) {',
    '  const discount = getDiscount(order, user);',
    '  const total = order.total - (discount ?? 0);',
    '  return Math.max(',
    '    total,',
    '    0,',
    '  );',
    '}',
    '// метка без пары: ⟦ как есть',
  ].join('\n'));
});

test('метки не меняют подсветку, а линия продолжается на перенесённой строке', async ({ page }) => {
  const line = "const label = status === 'done' ? 'Готово' : status === 'review' ? 'На проверке' : 'Черновик';";
  const marked = line.replace("status === 'review' ? 'На проверке'", (part) => `⟦${part}⟧`);
  const root = await openCase(page, 'underline-wrap', {
    width: 480,
    html: [line, marked].map((text) => `<script type="text/x-code" data-file="a.ts">\n${text}\n</script>`).join('\n'),
  });
  const colors = await page.locator('.dv-c').evaluateAll((cells) => cells.map((cell) => {
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    const result = [];
    while (walker.nextNode()) for (const char of walker.currentNode.data) result.push(char + getComputedStyle(walker.currentNode.parentElement).color);
    return result;
  }));
  expect(colors[1]).toEqual(colors[0]);

  await page.locator('.dv-menu-btn').nth(1).click();
  await page.locator('.dv-wrap-item').nth(1).click();
  await page.mouse.move(0, 0);
  expect(await page.locator('.dv-u').evaluate((el) => el.getClientRects().length)).toBeGreaterThan(1);
  await expect(root.locator('.dv').nth(1)).toHaveScreenshot('underline-wrap.png');
});

test('подсветка красит код в тех же строках, а не создаёт их заново', async ({ page }) => {
  await openCase(page, 'same-rows', {
    html: `<script>
  window.addedRows = 0;
  new MutationObserver((records) => {
    for (const { addedNodes } of records) for (const node of addedNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      window.addedRows += node.matches('.dv-r') ? 1 : node.querySelectorAll('.dv-r').length;
    }
  }).observe(document.documentElement, { subtree: true, childList: true });
</script>
<script type="text/x-code" data-file="a.ts">
const a = 1;

const b = 2;
</script>`,
  });
  expect(await highlightedBlocks(page)).toEqual([true]);
  expect(await page.evaluate(() => window.addedRows)).toBe(3);
});

test('ошибка в одном блоке не мешает остальным', async ({ page }) => {
  const errors = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await openCase(page, 'broken-block', {
    html: `<script type="text/x-code" id="broken">const a = 1;</script>
<script>Object.defineProperty(document.getElementById('broken'), 'textContent', { get() { throw new Error('сломан'); } });</script>
<script type="text/x-code">const b = 2;</script>`,
  });
  expect(await page.locator('.dv-c').allTextContents()).toEqual(['const b = 2;']);
  expect(errors).toEqual([expect.stringContaining('diff-widget: block skipped')]);
});
