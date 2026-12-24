// Вид части, которая проводит по коду: каждый снимок отвечает за один экран или одно состояние.
import { test, expect, openCase } from './sandbox.js';
import { walkCases } from './walk-cases.js';

const next = async (page, times) => { for (let i = 0; i < times; i++) await page.click('[data-act=next]'); };
const openFile = (page, index) => page.locator('.dw-file-row').nth(index).click();

// Название снимка → часть, ширина, что сделать перед снимком и что снять, если не весь виджет.
const SHOTS = {
  slide: { part: 'delivery' },
  step: { part: 'delivery', act: (page) => next(page, 1) },
  // Здесь же видно, что строки шага, цветной фон и место фразы различимы на одной строке.
  phrase: { part: 'delivery', act: async (page) => { await next(page, 2); await page.hover('[data-ref=value]'); }, hover: true },
  // Низкий виджет, в котором места фразы остались с обеих сторон: о них говорят столбики у края.
  bars: {
    part: 'delivery',
    hover: true,
    act: async (page) => {
      await next(page, 2);
      await shrink(page);
      await page.locator('.dw-code').evaluate((el) => { el.scrollTop = 90; });
      await page.hover('[data-ref=limit]');
    },
  },
  // Оттенки мест на строках всех цветов, среди них текущее.
  tints: { part: 'spots', act: async (page) => { await page.click('[data-ref=all]'); } },
  // Кусок с середины строки до середины другой, одной фигурой.
  middle: { part: 'spots', act: async (page) => { await page.click('[data-ref=middle]'); } },
  // Черта у выбранной фразы, у фразы под указателем и в покое.
  underline: {
    part: 'spots',
    only: '.dw-text',
    hover: true,
    act: async (page) => {
      await page.click('[data-ref=middle]');
      await page.hover('[data-ref=all]');
    },
  },
  folded: { part: 'delivery', act: async (page) => { await next(page, 2); await page.locator('.dw-fold').first().click(); } },
  'file-note': { part: 'delivery', act: (page) => openFile(page, 0) },
  'file-no-code': { part: 'delivery', act: (page) => openFile(page, 5) },
  tree: { part: 'delivery', only: '.dw-side', act: async (page) => { await next(page, 2); await page.click('[data-act=tree]'); } },
  // Свёрнутая папка с числом файлов, под указателем сосед выбранного файла, ветка их папки темнее.
  'tree-hover': {
    part: 'delivery',
    only: '.dw-side',
    hover: true,
    act: async (page) => {
      await next(page, 1);
      await page.click('[data-act=tree]');
      await page.locator('.dw-folder-row', { hasText: 'ui' }).click();
      await page.locator('.dw-file-row', { hasText: 'coupon.ts' }).hover();
    },
  },
  // Синяя линия стоит посередине полосы.
  'side-edge': { part: 'delivery', hover: true, act: async (page) => { await next(page, 1); await page.hover('.dw-side-edge'); } },
  'text-edge': { part: 'delivery', hover: true, act: async (page) => { await next(page, 1); await page.hover('.dw-text-edge'); } },
  summary: { part: 'delivery', act: (page) => next(page, 4) },
  'steps-list': { part: 'delivery', act: async (page) => { await next(page, 1); await page.click('.dw-number'); } },
  // Текущий шаг с длинным названием и кодом в нём, а под указателем соседний.
  'steps-list-long': {
    part: 'long-names',
    width: 680,
    hover: true,
    act: async (page) => {
      await next(page, 1);
      await page.click('.dw-number');
      await page.locator('.dw-popover .dw-item').nth(2).hover();
    },
  },
  menu: { part: 'delivery', act: async (page) => { await next(page, 1); await page.click('.dv-menu-btn'); } },
  wrap: {
    part: 'delivery',
    width: 900,
    act: async (page) => {
      await next(page, 2);
      await page.locator('.dv-menu-btn').first().click();
      await page.click('[data-act=wrap]');
    },
  },
  'width-900': { part: 'delivery', width: 900, act: (page) => next(page, 2) },
  'width-680': { part: 'delivery', width: 680, act: (page) => next(page, 2) },
  'broken-step': { part: 'broken-step' },
  'broken-file': { part: 'broken-file' },
  'no-steps': { part: 'no-steps', act: (page) => openFile(page, 1) },
  empty: { part: 'empty' },
};

/** Уменьшает виджет до наименьшей высоты. */
async function shrink(page) {
  const box = await page.locator('.dw-bottom-edge').boundingBox();
  await page.mouse.move(box.x + 200, box.y + 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, 0, { steps: 4 });
  await page.mouse.up();
}

for (const [name, { part, width = 1100, act, hover, only = '#root' }] of Object.entries(SHOTS)) {
  test(`вид: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: width + 40, height: 920 });
    await openCase(page, `walk-${name}`, { width, html: walkCases[part] });
    await act?.(page);
    if (!hover) await page.mouse.move(0, 0);
    await expect(page.locator(only)).toHaveScreenshot(`walk-${name}.png`);
  });
}
