// Переходы между экранами части и то, что каждый из них помнит.
import { test, expect } from './sandbox.js';
import {
  CART, HEAD, LINE, ORDERS, PART, PRICES, STYLES, drag, fileRow, lines, next, number, openWalk, openedFiles, scrollTop, setScroll, size, tops, walk, wheel,
} from './walk-page.js';

const popover = (page) => page.locator('.dw-popover');
const box = (page, selector) => page.locator(selector).boundingBox();
/** Прокручивает код за владельца и тут же нажимает: событие прокрутки к этому времени ещё не пришло. */
const wheelAndClick = (page, delta, selector) => page.evaluate(([by, button]) => {
  const code = document.querySelector('.dw-code');
  code.dispatchEvent(new WheelEvent('wheel'));
  code.scrollTop += by;
  document.querySelector(button).click();
}, [delta, selector]);

test('кнопки не сдвигаются при переходах, а в режиме «Файлы» остаются только вкладки', async ({ page }) => {
  await openWalk(page, 'walk-buttons', PART);
  const arrow = page.locator('[data-act=next]');
  const modes = page.locator('.dw-modes');
  const [before, tabs] = [await arrow.boundingBox(), await modes.boundingBox()];
  await next(page, 3);
  await expect(number(page)).toHaveText('Итог');
  expect(await arrow.boundingBox()).toEqual(before);
  await page.click('[data-act=files]');
  await expect(page.locator('.dw-stepper')).toBeHidden();
  expect(await modes.boundingBox()).toEqual(tabs);
  await page.locator('[data-act=back]').dblclick();
  await expect(number(page), 'двойное нажатие на вкладку только возвращает').toHaveText('Итог');
  expect(await arrow.boundingBox()).toEqual(before);
  await expect(page.locator('[data-act=back]')).toHaveClass(/dw-on/);
});

test('без итога «Дальше» на последнем шаге недоступно', async ({ page }) => {
  await openWalk(page, 'walk-no-summary', walk(`${CART}\n@@ step Первый\nТекст.\n@@ at cart.ts\n show(total);\n@@ step Второй\nСлайд.`));
  await next(page);
  await expect(number(page)).toHaveText('Шаг 2 из 2');
  await expect(page.locator('[data-act=next]')).toHaveClass(/dw-off/);
  await page.click('[data-act=next]');
  await expect(number(page)).toHaveText('Шаг 2 из 2');
  await expect(page.locator('.dw-own'), 'список шагов есть только на первом слайде').toHaveCount(0);
});

test('список шагов закрывают выбор, повторное нажатие и нажатие мимо', async ({ page }) => {
  await openWalk(page, 'walk-steps-list', PART);
  await next(page);
  await page.click('.dw-number');
  await expect(popover(page).locator('.dw-item')).toHaveText(['1С чего начинается заказ', '2Один файл', '3Три файла', 'Итог']);
  await expect(popover(page).locator('.dw-current')).toHaveText('2Один файл');
  await expect(popover(page).locator('.dw-item:has(.ti-check)'), 'галочка только у текущего шага').toHaveText('2Один файл');
  await page.click('.dw-number');
  await expect(popover(page)).toBeHidden();
  await page.click('.dw-number');
  await page.click('.dw-text');
  await expect(popover(page)).toBeHidden();
  await page.click('.dw-number');
  await popover(page).locator('.dw-item').last().click();
  await expect(popover(page)).toBeHidden();
  await expect(number(page)).toHaveText('Итог');
});

test('прокрутка прямо перед переходом не теряется и не достаётся другому шагу', async ({ page }) => {
  await openWalk(page, 'walk-late-scroll', PART);
  await next(page, 2);
  const third = await scrollTop(page);
  await page.click('[data-act=prev]');
  const second = await scrollTop(page);
  await wheelAndClick(page, 200, '[data-act=next]');
  await page.waitForTimeout(100);
  expect(await scrollTop(page)).toBeCloseTo(third, 0);
  await page.click('[data-act=prev]');
  expect(await scrollTop(page)).toBeCloseTo(second + 200, 0);
});

test('шаг помнит прокрутку текста и свёрнутые файлы, а вбок открывается с начала', async ({ page }) => {
  const wide = `const wide = '${'щ'.repeat(200)}';`;
  await openWalk(page, 'walk-step-memory', walk(`${CART}\n@@ file src/wide.ts\n@@ 1 @@\n${wide}\n${lines(60, (i) => `wide(${i});`)}
@@ step Шаг\n${lines(20, (i) => `Абзац ${i}.\n`)}\n@@ at cart.ts\n show(total);\n@@ at wide.ts\nwide(1);\n@@ step Другой\nСлайд.`));
  const text = () => size(page, '.dw-text', 'scrollTop');
  await page.locator('.dw-code').evaluate((el) => { el.scrollLeft = 50; });
  const edge = await box(page, '.dw-text');
  await page.locator('.dw-fold').first().click();
  expect(await box(page, '.dw-text'), 'граница текста при сворачивании не двигается').toEqual(edge);
  await page.click('.dw-more');
  const read = await text();
  expect(read).toBeGreaterThan(0);

  await next(page);
  expect(await text()).toBe(0);
  await page.click('[data-act=prev]');
  expect(await text()).toBe(read);
  await expect(page.locator('.dw-folded')).toHaveCount(1);
  expect(await size(page, '.dw-code', 'scrollLeft')).toBe(0);
  expect(await box(page, '.dw-text')).toEqual(edge);
  await page.locator('.dv-path').first().click();
  await expect(page.locator('.dw-folded'), 'нажатие на путь разворачивает').toHaveCount(0);
});

test('если владелец код не прокручивал, место шага при новом открытии вычисляется заново', async ({ page }) => {
  await openWalk(page, 'walk-untouched', walk(`${ORDERS}\n@@ step Шаг\nТекст.\n@@ at orders.ts\nconst order88 = 88;\n@@ step Слайд\nТекст.`));
  const isSeen = async () => (await tops(page, '.dw-in'))[0] + LINE <= await size(page, '.dw-code', 'clientHeight');
  expect(await isSeen()).toBe(true);
  await drag(page, '.dw-text-edge', 0, -250);
  expect(await isSeen(), 'код стоит на месте, и граница закрыла строку').toBe(false);
  await next(page);
  await page.click('[data-act=prev]');
  expect(await isSeen()).toBe(true);
});

test('файл шага открывается у места, а видимый остаётся, где был; у каждого файла своя прокрутка', async ({ page }) => {
  await openWalk(page, 'walk-file-memory', PART);
  await next(page);
  await wheel(page, 40);
  const before = (await tops(page, '.dv-r'))[43];
  await fileRow(page, 'orders.ts').click();
  expect((await tops(page, '.dv-r'))[43], 'строки шага уже видны').toBe(before);

  await page.click('[data-act=back]');
  await next(page);
  const step = await scrollTop(page);
  await fileRow(page, 'prices.ts').click();
  expect(Math.abs((await tops(page, '.dv-r'))[29] - HEAD - 5 * LINE), 'у места нового шага').toBeLessThan(2);
  await wheel(page, 120);
  const own = await scrollTop(page);
  await fileRow(page, 'cart.ts').click();
  expect(await scrollTop(page)).toBe(0);
  await fileRow(page, 'prices.ts').click();
  expect(await scrollTop(page)).toBeCloseTo(own, 0);
  await page.click('[data-act=back]');
  expect(await scrollTop(page), 'шаг остался, каким был').toBeCloseTo(step, 0);
});

test('файл из итога открывается в режиме «Файлы», и возврат ведёт на итог', async ({ page }) => {
  await openWalk(page, 'walk-from-summary', PART);
  await next(page, 3);
  await page.locator('.dw-own .dw-item').click();
  expect(await openedFiles(page)).toEqual(['cart.css']);
  await expect(page.locator('[data-act=files]')).toHaveClass(/dw-on/);
  await page.click('[data-act=back]');
  await expect(number(page)).toHaveText('Итог');
  await expect(page.locator('.dw-own .dw-item')).toHaveCount(1);
});

test('в режиме «Файлы» путь не нажимается, а нижняя панель есть, только если есть заметка', async ({ page }) => {
  await openWalk(page, 'walk-files-mode', PART);
  await next(page);
  await expect(page.locator('.dv-path[role=button]')).toHaveCount(1);
  await page.click('[data-act=files]');
  await expect(page.locator('.dv-path[role=button], .dv-path[data-act]')).toHaveCount(0);
  await expect(page.locator('.dw-text')).toBeHidden();
  await fileRow(page, 'prices.ts').click();
  await expect(page.locator('.dw-text')).toBeVisible();
});

test('части без файлов и с одним файлом обходятся без лишних кнопок', async ({ page }) => {
  await openWalk(page, 'walk-few-files', [
    walk('@@ step Первый\nСлайд.\n@@ step Второй\nСлайд.'),
    walk(`${CART}\n@@ step Шаг\nТекст.\n@@ at cart.ts\n show(total);`),
    walk('@@ file a.ts'),
  ].join('\n'));
  const [none, one, bare] = [0, 1, 2].map((i) => page.locator('.dw').nth(i));
  await expect(none.locator('.dw-modes')).toHaveCount(0);
  await none.locator('[data-act=next]').click();
  await expect(none.locator('.dw-number span')).toHaveText('Шаг 2 из 2');
  await expect(one.locator('[data-act=files]')).toHaveCount(1);
  await expect(one.locator('.dw-side, [data-act=side]')).toHaveCount(0);
  await expect(one.locator('.dw-fold')).toBeHidden();
  await expect(bare.locator('.dw-instead')).toHaveText('Код не передан');
});

test('в дереве отмеченный файл виден и в свёрнутой папке', async ({ page }) => {
  const files = lines(30, (i) => `@@ file src/d${i % 3}/f${i}.ts\n@@ 1 @@\nx${i}();`);
  await openWalk(page, 'walk-tree-folded', walk(`${files}\n@@ step Шаг\nТекст.\n@@ at f20.ts\nx20();`));
  await page.click('[data-act=tree]');
  for (const index of [0, 1, 2]) await page.locator('.dw-folder-row').nth(index).click();
  await expect(page.locator('.dw-file-row')).toHaveText(['f20.ts']);
  await page.click('[data-act=tree]');
  await expect(page.locator('.dw-file-row'), 'в списке все файлы').toHaveCount(30);
});

test('свёрнутая папка показывает число файлов, а под указателем темнеет ветка своей папки', async ({ page }) => {
  const files = ['src/ui/a.ts', 'src/ui/b.ts', 'src/api/c.ts', 'src/d.ts', 'e.ts'].map((path) => `@@ file ${path}\n@@ 1 @@\nx();`).join('\n');
  await openWalk(page, 'walk-branches', walk(files));
  await page.click('[data-act=tree]');
  const folder = (name) => page.locator('.dw-folder-row', { hasText: name });
  const dark = () => page.locator('.dw-lit-branch').evaluateAll((all) => [...new Set(all.map((el) => el.dataset.key))]);
  await fileRow(page, 'a.ts').hover();
  expect(await dark()).toEqual(['src/ui']);
  await folder('src').hover();
  expect(await dark(), 'у открытой папки её собственная').toEqual(['src']);
  await folder('ui').click();
  await expect.poll(dark, { message: 'у свёрнутой внешняя', timeout: 5000 }).toEqual(['src']);
  await expect(folder('ui').locator('.dw-count')).toHaveText('2');
  await expect(folder('ui').locator('.ti-folder')).toBeVisible();
  await expect(folder('api').locator('.dw-count')).toHaveCount(0);
  await page.locator('.dw-code').hover();
  expect(await dark()).toEqual([]);
});

test('иконка статуса одна и та же в панели, над кодом и в итоге, а без статусов у файлов панели иконка простая', async ({ page }) => {
  await openWalk(page, 'walk-status-icons', [
    walk(`@@ file a.ts\n@@ status added\n@@ note Без кода.\n${CART}\n@@ step Шаг\nТекст.\n@@ at cart.ts\n+const total = sum(items);\n@@ summary\nВсё.`),
    walk('@@ file a.ts\n@@ 1 @@\na();\n@@ file b.ts\n@@ 1 @@\nb();'),
  ].join('\n'));
  const [part, bare] = [0, 1].map((i) => page.locator('.dw').nth(i));
  const added = /ti-file-plus/;
  await expect(part.locator('.dw-file-row .dw-status').first()).toHaveClass(added);
  await expect(part.locator('.dw-code .dw-status')).toHaveClass(/ti-file-diff/);
  await expect(part.locator('.dw-code .dv-h > .dw-status + .dv-path'), 'стоит перед путём').toHaveCount(1);
  await part.locator('[data-act=next]').click();
  await expect(part.locator('.dw-item .dw-status')).toHaveClass(added);
  await expect(bare.locator('.dw-file-row .ti-file')).toHaveCount(2);
  await expect(bare.locator('.dw-code .dw-status')).toHaveCount(0);
});

test('меню и кнопка у пути копируют из своего файла', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openWalk(page, 'walk-copy', PART);
  await next(page, 2);
  await setScroll(page, 1e6);
  const copied = () => page.evaluate(() => navigator.clipboard.readText());
  await page.locator('.dv-menu-btn').nth(2).click();
  await popover(page).locator('[data-act=copy]').click();
  await expect(page.locator('.dv-menu-btn').nth(2)).toHaveClass(/ti-check/);
  expect(await copied()).toBe('const items = [];\nconst total = sum(items);\nshow(total);');
  await page.locator('.dv-copy').nth(1).click();
  await expect(page.locator('.dv-copy').nth(1)).toHaveClass(/ti-check/);
  expect(await copied()).toBe('src/prices.ts');
});

test('на чужое нажатие часть не отзывается, а свой список держит открытым', async ({ page }) => {
  await openWalk(page, 'walk-two-parts', [PART, walk(`${ORDERS}\n${PRICES}\n${STYLES}\n@@ step Шаг\nСлайд.\n@@ step Ещё\nСлайд.`)].join('\n'));
  const [first, second] = [0, 1].map((i) => page.locator('.dw').nth(i));
  await second.locator('.dw-number').click();
  await first.locator('[data-act=next]').click();
  await expect(first.locator('.dw-number span')).toHaveText('Шаг 2 из 3');
  await expect(second.locator('.dw-number span')).toHaveText('Шаг 1 из 2');
  await expect(second.locator('.dw-popover')).toBeVisible();
});

test('клавиши шаг не переключают', async ({ page }) => {
  await openWalk(page, 'walk-no-keys', PART);
  await next(page);
  for (const key of ['Tab', 'ArrowRight', 'Enter', 'ArrowLeft']) await page.keyboard.press(key);
  await expect(number(page)).toHaveText('Шаг 2 из 3');
});
