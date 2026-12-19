// Общее для проверок части, которая проводит по коду: придуманный код, нажатия и измерения.
import { openCase } from './sandbox.js';

export const lines = (count, line) => Array.from({ length: count }, (_, i) => line(i + 1)).join('\n');
export const walk = (body) => `<script type="text/x-walk">\n${body}\n</script>`;

export const ORDERS = `@@ file src/orders.ts
@@ status unchanged
@@ 1 @@
${lines(90, (i) => `const order${i} = ${i};`)}`;
export const PRICES = `@@ file src/prices.ts
@@ status added
@@ note Цены в копейках.
@@ -0,0 +1,60 @@
${lines(60, (i) => `+const price${i} = ${i};`)}`;
export const CART = `@@ file src/cart.ts
@@ status modified
@@ -1,3 +1,3 @@
 const items = [];
-const total = 0;
+const total = sum(items);
 show(total);`;
export const STYLES = `@@ file src/cart.css
@@ status modified
@@ note Только отступы.`;

export const PART = walk(`@@ part 1 из 2. Заказ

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

export const HEAD = 31;
export const LINE = 20.15;

export async function openWalk(page, name, html, width = 1300) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.setViewportSize({ width: width + 40, height: 900 });
  await openCase(page, name, { width, html });
  return errors;
}

export const next = async (page, times = 1) => { for (let i = 0; i < times; i++) await page.click('[data-act=next]'); };
export const number = (page) => page.locator('.dw-number span');
export const fileRow = (page, name) => page.locator('.dw-file-row', { hasText: name });
export const openedFiles = (page) => page.locator('.dw-code .dv-name').allTextContents();
export const scrollTop = (page) => page.locator('.dw-code').evaluate((el) => el.scrollTop);
export const setScroll = (page, top) => page.locator('.dw-code').evaluate((el, value) => { el.scrollTop = value; }, top);
/** Расстояние от верха области кода до элементов. */
export const tops = (page, selector) => page.locator('.dw-code').evaluate((el, query) =>
  [...el.querySelectorAll(query)].map((item) => Math.round(item.getBoundingClientRect().top - el.getBoundingClientRect().top)), selector);

export async function wheel(page, delta) {
  await page.locator('.dw-code').hover({ position: { x: 300, y: 200 } });
  await page.mouse.wheel(0, delta);
  await page.waitForTimeout(150);
}

export const phrase = (page, name) => page.locator(`.dw-ref[data-ref=${name}]`);
export const lit = (page) => page.evaluate(() => ({
  parts: [...(CSS.highlights.get('dw-lit') ?? [])].map(String),
  rows: [...document.querySelectorAll('.dw-lit .dv-c')].map((cell) => cell.textContent),
}));

export async function drag(page, selector, dx, dy) {
  const box = await page.locator(selector).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
}

export const size = (page, selector, side) => page.locator(selector).evaluate((el, key) => el[key], side);
