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
