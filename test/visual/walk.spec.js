// Поведение вида, который проводит по коду: то, что держится на расчётах прокрутки и памяти.
import { test, expect, openCase } from './sandbox.js';

const lines = (count, line) => Array.from({ length: count }, (_, i) => line(i + 1)).join('\n');
const walk = (body) => `<script type="text/x-walk">\n${body}\n</script>`;

const ORDERS = `@@ file src/orders.ts
@@ status unchanged
@@ 1 @@
${lines(90, (i) => `const order${i} = ${i};`)}`;
const PRICES = `@@ file src/prices.ts
@@ status added
@@ note Цены в копейках.
@@ -0,0 +1,60 @@
${lines(60, (i) => `+const price${i} = ${i};`)}`;
const CART = `@@ file src/cart.ts
@@ status modified
@@ -1,3 +1,3 @@
 const items = [];
-const total = 0;
+const total = sum(items);
 show(total);`;
const STYLES = `@@ file src/cart.css
@@ status modified
@@ note Только отступы.`;

const PART = walk(`@@ part 1 из 2. Заказ

${ORDERS}

${PRICES}

${CART}

${STYLES}

@@ step С чего начинается заказ
Это слайд про \`orders.ts\`.

@@ step Один файл
Пояснение.
@@ at orders.ts
const order40 = 40;
...
const order44 = 44;

@@ step Три файла
Пояснение.
@@ at orders.ts
const order70 = 70;
@@ at prices.ts
+const price30 = 30;
@@ at cart.ts
+const total = sum(items);

@@ summary
Всё проверено.`);

const HEAD = 31;
const LINE = 20.15;

async function openWalk(page, name, html, width = 1300) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.setViewportSize({ width: width + 40, height: 900 });
  await openCase(page, name, { width, html });
  return errors;
}

const next = async (page, times = 1) => { for (let i = 0; i < times; i++) await page.click('[data-act=next]'); };
const number = (page) => page.locator('.dw-number span');
const fileRow = (page, name) => page.locator('.dw-file-row', { hasText: name });
const openedFiles = (page) => page.locator('.dw-code .dv-name').allTextContents();
const scrollTop = (page) => page.locator('.dw-code').evaluate((el) => el.scrollTop);
const setScroll = (page, top) => page.locator('.dw-code').evaluate((el, value) => { el.scrollTop = value; }, top);
/** Расстояние от верха области кода до элементов. */
const tops = (page, selector) => page.locator('.dw-code').evaluate((el, query) =>
  [...el.querySelectorAll(query)].map((item) => Math.round(item.getBoundingClientRect().top - el.getBoundingClientRect().top)), selector);

async function wheel(page, delta) {
  await page.locator('.dw-code').hover({ position: { x: 300, y: 200 } });
  await page.mouse.wheel(0, delta);
  await page.waitForTimeout(150);
}

test('шаги: края, место с контекстом над ним и отметка', async ({ page }) => {
  const errors = await openWalk(page, 'walk-steps', PART);
  await expect(number(page)).toHaveText('Шаг 1 из 3');
  await expect(page.locator('[data-act=prev]')).toHaveClass(/dw-off/);
  await next(page);
  await expect(page.locator('.dw-in')).toHaveCount(5);
  expect(Math.abs((await tops(page, '.dw-in'))[0] - HEAD - 5 * LINE)).toBeLessThan(2);
  await next(page, 2);
  await expect(number(page)).toHaveText('Итог');
  await expect(page.locator('[data-act=next]')).toHaveClass(/dw-off/);
  await expect(page.locator('.dw-own .dw-item')).toHaveText([/cart\.css/]);
  expect(errors).toEqual([]);
});

test('шаг помнит прокрутку и после режима «Файлы», а двойной щелчок по номеру не открывает список', async ({ page }) => {
  await openWalk(page, 'walk-memory', PART);
  await next(page, 2);
  await wheel(page, 300);
  const top = await scrollTop(page);
  await page.click('[data-act=prev]');
  await next(page);
  expect(await scrollTop(page)).toBeCloseTo(top, 0);

  await fileRow(page, 'cart.ts').click();
  await expect(page.locator('.dw-in')).toHaveCount(0);
  await page.locator('.dw-number').dblclick();
  await expect(number(page)).toHaveText('Шаг 3 из 3');
  await expect(page.locator('.dw-popover')).toBeHidden();
  expect(await scrollTop(page)).toBeCloseTo(top, 0);
});

test('кнопка «Файлы» открывает файл нового шага или тот, который смотрели последним', async ({ page }) => {
  await openWalk(page, 'walk-files', PART);
  await page.click('[data-act=files]');
  expect(await openedFiles(page)).toEqual(['orders.ts']);
  await fileRow(page, 'prices.ts').click();
  await expect(page.locator('.dw-text')).toHaveText('Цены в копейках.');
  await page.click('.dw-number');
  await page.click('[data-act=files]');
  expect(await openedFiles(page)).toEqual(['prices.ts']);
  await page.click('.dw-number');
  await next(page);
  await page.click('[data-act=files]');
  expect(await openedFiles(page)).toEqual(['orders.ts']);
  await fileRow(page, 'cart.css').click();
  await expect(page.locator('.dw-instead')).toHaveText('Только отступы.');
});

test('шапки складываются стопками, а при сворачивании остаются под курсором', async ({ page }) => {
  await openWalk(page, 'walk-heads', PART);
  await next(page, 2);
  const height = await page.locator('.dw-code').evaluate((el) => el.clientHeight);
  await setScroll(page, 0);
  expect(await tops(page, '.dv-h')).toEqual([0, height - 2 * HEAD, height - HEAD]);
  await setScroll(page, 90 * LINE + 300);
  expect(await tops(page, '.dv-h')).toEqual([0, HEAD, height - HEAD]);

  for (const [scroll, index] of [[300, 0], [1500, 1], [90 * LINE + 300, 1], [1e6, 2]]) {
    await setScroll(page, scroll);
    const before = (await tops(page, '.dv-h'))[index];
    await page.locator('.dw-fold').nth(index).click();
    expect(Math.abs((await tops(page, '.dv-h'))[index] - before), `файл ${index} при прокрутке ${scroll}`).toBeLessThanOrEqual(1);
    await page.locator('.dw-fold').nth(index).click();
  }
  await setScroll(page, 0);
  await page.locator('.dv-path').nth(1).click();
  expect(Math.abs((await tops(page, '.dw-in'))[1] - 2 * HEAD - 2 * LINE)).toBeLessThan(2);
});

test('подсветка синтаксиса не сбрасывает отметку и прокрутку', async ({ page }) => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route('**/langs/*.js', async (route) => { await held; await route.fallback(); });
  await page.setViewportSize({ width: 1340, height: 900 });
  const opened = openCase(page, 'walk-late', { width: 1300, html: PART });
  await page.locator('.dw').waitFor();
  await next(page);
  await wheel(page, 60);
  const top = await scrollTop(page);
  await expect(page.locator('.dw-code .dv-c span[style]')).toHaveCount(0);
  release();
  await opened;
  await expect(page.locator('.dw-code .dv-c span[style]').first()).toBeAttached();
  expect(await scrollTop(page)).toBe(top);
  await expect(page.locator('.dw-in')).toHaveCount(5);
});

test('шаг с ошибкой открыт у сообщения, даже если первый файл верен', async ({ page }) => {
  await openWalk(page, 'walk-error', walk(`${ORDERS}\n${PRICES}\n@@ step Ошибка\nТекст.\n@@ at orders.ts\nconst order5 = 5;\n@@ at prices.ts\n+const price = 1;`));
  await expect(page.locator('.dw-message')).toHaveText(/Место не найдено.*\+const price = 1;/);
  expect(await tops(page, '.dw-message')).toEqual([2 * HEAD]);
  await expect(page.locator('.dw-in')).toHaveCount(1);
});

test('перенос строк и смена ширины оставляют верхнюю строку на месте', async ({ page }) => {
  const long = lines(80, (i) => `const text${i} = '${'слово '.repeat(40)}';`);
  await openWalk(page, 'walk-wrap', walk(`@@ file a.ts\n@@ 1 @@\n${long}`));
  const topLine = () => page.locator('.dw-code').evaluate((el) => {
    const row = [...el.querySelectorAll('.dv-r')].find((item) => item.getBoundingClientRect().bottom > el.getBoundingClientRect().top + 36);
    return row.querySelector('.dv-n').textContent;
  });
  await wheel(page, 900);
  const line = await topLine();
  expect(line).not.toBe('1');
  await page.click('.dv-menu-btn');
  await page.click('[data-act=wrap]');
  expect(await topLine()).toBe(line);
  await page.locator('#root').evaluate((el) => { el.style.width = '700px'; });
  await page.waitForTimeout(100);
  expect(await topLine()).toBe(line);
});

test('части и обычные блоки на одной странице не мешают друг другу', async ({ page }) => {
  const errors = await openWalk(page, 'walk-many', [
    '<script type="text/x-diff" data-file="a.ts">\n@@ -1 +1 @@\n-a\n+b\n</script>', PART, walk('@@ part Пусто'), walk(`${CART}\n${STYLES}`),
  ].join('\n'));
  await expect(page.locator('.dv')).toHaveCount(1);
  const parts = page.locator('.dw');
  await expect(parts).toHaveCount(3);
  await next(page);
  await expect(parts.nth(1).locator('.dw-message')).toHaveText('Ни шагов, ни файлов не передано');
  await expect(parts.nth(2).locator('.dw-modes')).toHaveCount(0);
  await expect(parts.nth(2).locator('.dw-code .dv-name')).toHaveText('cart.ts');
  expect(errors).toEqual([]);
});

const PHRASES = walk(`${ORDERS}

${PRICES}

@@ step Один файл
Видно ⟦рядом⟧(near), а ⟦остальное⟧(far) далеко. Куска ⟦здесь⟧(lost) нет.
@@ at orders.ts
const order40 = 40;
@@ ref near
order41
@@ ref far
order1
@@ ref far
const order85 = 85;

@@ step Два файла
Цена стоит ⟦в другом файле⟧(price).
@@ at orders.ts
const order5 = 5;
@@ at prices.ts
+const price30 = 30;
@@ ref price prices.ts
price50`);

const phrase = (page, name) => page.locator(`.dw-ref[data-ref=${name}]`);
const lit = (page) => page.evaluate(() => ({
  parts: [...(CSS.highlights.get('dw-lit') ?? [])].map(String),
  rows: [...document.querySelectorAll('.dw-lit .dv-c')].map((cell) => cell.textContent),
}));

test('фраза подсвечивает куски, метка считает невидимые, щелчок ведёт к ним по кругу', async ({ page }) => {
  await openWalk(page, 'walk-phrases', PHRASES);
  const far = page.locator('.dw-far');
  await expect(phrase(page, 'lost')).toHaveCount(0);
  await phrase(page, 'near').hover();
  expect(await lit(page)).toEqual({ parts: ['order41'], rows: [] });
  await expect(far).toBeHidden();

  await phrase(page, 'far').hover();
  expect(await lit(page)).toEqual({ parts: ['order1'], rows: ['const order85 = 85;'] });
  await expect(far).toHaveText(/^↑ 1 выше\s+↓ 1 ниже$/);
  await phrase(page, 'far').click();
  const first = await scrollTop(page);
  await expect(far).toHaveText('↓ 1 ниже');
  await phrase(page, 'far').click();
  await expect(far).toHaveText('↑ 1 выше');
  await phrase(page, 'far').click();
  expect(await scrollTop(page)).toBe(first);

  await page.mouse.move(0, 0);
  expect(await lit(page)).toEqual({ parts: [], rows: [] });
  await expect(far).toBeHidden();
  await next(page);
  await page.click('[data-act=prev]');
  expect(await scrollTop(page), 'переход запомнился').toBe(first);
});

test('щелчок по фразе разворачивает свёрнутый файл, а выделение текста щелчком не считается', async ({ page }) => {
  await openWalk(page, 'walk-phrase-fold', PHRASES);
  await next(page);
  await page.locator('.dw-fold').nth(1).click();
  const before = await scrollTop(page);
  const box = await phrase(page, 'price').boundingBox();
  await page.mouse.move(box.x + 5, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 10, { steps: 4 });
  await page.mouse.up();
  expect(await scrollTop(page)).toBe(before);
  await expect(page.locator('.dw-folded')).toHaveCount(1);

  await phrase(page, 'price').click({ position: { x: 90, y: 10 } });
  await expect(page.locator('.dw-folded')).toHaveCount(0);
  expect((await lit(page)).parts).toEqual(['price50']);
  await expect(page.locator('.dw-far')).toBeHidden();
});

async function drag(page, selector, dx, dy) {
  const box = await page.locator(selector).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
}

const size = (page, selector, side) => page.locator(selector).evaluate((el, key) => el[key], side);

test('границы тянутся до своих пределов, двойной щелчок возвращает высоту по тексту', async ({ page }) => {
  await openWalk(page, 'walk-sizes', PART);
  await page.setViewportSize({ width: 1340, height: 1700 });
  await next(page);
  const height = () => size(page, '.dw', 'offsetHeight');
  const textHeight = () => size(page, '.dw-text', 'offsetHeight');
  const sideWidth = () => size(page, '.dw-side', 'offsetWidth');
  const natural = await textHeight();

  await drag(page, '.dw-bottom-edge', 0, 100);
  expect(await height()).toBe(960);
  await drag(page, '.dw-text-edge', 0, -150);
  expect(await textHeight()).toBe(natural + 150);
  await next(page);
  expect(await textHeight(), 'высота одна на все шаги').toBe(natural + 150);
  await drag(page, '.dw-text-edge', 0, 600);
  expect(await textHeight()).toBe(60);
  await page.locator('.dw-text-edge').dblclick();
  expect(await textHeight()).toBe(natural);
  await drag(page, '.dw-bottom-edge', 0, -900);
  expect(await height()).toBe(420);
  await drag(page, '.dw-bottom-edge', 0, 1100);
  expect(await height()).toBe(1400);

  await drag(page, '.dw-side-edge', 400, 0);
  expect(await sideWidth()).toBe(400);
  await drag(page, '.dw-side-edge', -100, 0);
  await drag(page, '.dw-side-edge', -280, 0);
  await expect(page.locator('.dw-side')).toBeHidden();
  await page.click('[data-act=side]');
  expect(await sideWidth(), 'прежняя ширина').toBe(300);
});

test('оборванный блок узнаётся по странице после него, соседние блоки на это не влияют', async ({ page }) => {
  const whole = walk(`${CART}\n@@ step Шаг\nТекст.\n@@ at cart.ts\n+const total = sum(items);`);
  const cut = whole.replace('Текст.', 'Тег </script> в тексте.');
  await openWalk(page, 'walk-cut', [whole, cut, '<script type="text/x-code">\nconst a = 1;\n</script>', whole].join('\n'));
  const parts = page.locator('.dw');
  await expect(parts).toHaveCount(3);
  await expect(parts.nth(1).locator('.dw-problems')).toHaveText(/блок оборвался/);
  await expect(page.locator('.dw-problems')).toHaveCount(1);
});
