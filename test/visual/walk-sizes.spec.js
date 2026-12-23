// Размеры части: что выбирает виджет и что меняет владелец. Пределы границ проверены в walk.spec.js.
import { test, expect } from './sandbox.js';
import { CART, LINE, PART, drag, fileRow, lines, next, openWalk, size, walk } from './walk-page.js';

const height = (page, selector) => size(page, selector, 'offsetHeight');
const sideWidth = (page) => size(page, '.dw-side', 'offsetWidth');
const resize = async (page, width) => {
  await page.locator('#root').evaluate((el, value) => { el.style.width = `${value}px`; }, width);
  await page.waitForTimeout(100);
};
const file = (name, count) => `@@ file ${name}\n@@ 1 @@\n${lines(count, (i) => `${name[0]}${i}();`)}`;
const LONG_TEXT = lines(40, (i) => `Абзац ${i}.\n`);

test('высота части: по содержанию от 420 до 860px, короткий код виден целиком', async ({ page }) => {
  const part = (count) => walk(`${file('a.ts', count)}\n@@ step Шаг\nТекст.\n@@ at a.ts\na1();`);
  await openWalk(page, 'walk-height', [3, 22, 80].map(part).join('\n'));
  const parts = await page.locator('.dw').evaluateAll((all) => all.map((el) => {
    const code = el.querySelector('.dw-code');
    return { height: el.offsetHeight, hidden: code.scrollHeight - code.clientHeight };
  }));
  expect(parts[0]).toEqual({ height: 420, hidden: 0 });
  expect(parts[1].height).toBeGreaterThan(420);
  expect(parts[1].height).toBeLessThan(860);
  expect(parts[1].hidden).toBe(0);
  expect(parts[2].height).toBe(860);
});

test('длинный текст берёт не больше 42%, а рядом с коротким кодом весь остаток', async ({ page }) => {
  await openWalk(page, 'walk-share', walk(`${file('a.ts', 99)}\n${file('b.ts', 8)}
@@ step Длинный код\n${LONG_TEXT}\n@@ at a.ts\na1();\n@@ step Короткий код\n${LONG_TEXT}\n@@ at b.ts\nb1();`));
  const share = async () => await height(page, '.dw-text') / (await height(page, '.dw-text') + await height(page, '.dw-code') + 6);
  expect(await share()).toBeCloseTo(0.42, 2);
  await next(page);
  expect(await share()).toBeGreaterThan(0.6);
  const spare = await page.locator('.dw-code').evaluate((el) => el.getBoundingClientRect().bottom - [...el.querySelectorAll('.dv-r')].at(-1).getBoundingClientRect().bottom);
  expect(spare, 'код помещается без пустоты под ним').toBeGreaterThanOrEqual(0);
  expect(spare).toBeLessThan(LINE);
});

test('высота, которую выбрал владелец, действует и на заметки, но коду всегда остаётся 120px под шапкой', async ({ page }) => {
  await openWalk(page, 'walk-note-height', PART);
  await next(page);
  const natural = await height(page, '.dw-text');
  await drag(page, '.dw-text-edge', 0, -150);
  await fileRow(page, 'prices.ts').click();
  expect(await height(page, '.dw-text')).toBe(natural + 150);
  await drag(page, '.dw-text-edge', 0, -800);
  expect(await height(page, '.dw-code')).toBe(31 + 120);
});

test('нажатие на границу без сдвига оставляет высоту автоматической', async ({ page }) => {
  await openWalk(page, 'walk-edge-click', walk(`${file('a.ts', 80)}\n@@ step Шаг\n${'Длинное пояснение. '.repeat(20)}\n@@ at a.ts\na1();`));
  const before = await height(page, '.dw-text');
  await drag(page, '.dw-text-edge', 0, 1);
  await resize(page, 420);
  expect(await height(page, '.dw-text')).toBeGreaterThan(before);
});

test('панель файлов: не уже 170px, коду остаётся 320px, двойной щелчок помещает имена, из свёрнутой вытягивается', async ({ page }) => {
  const name = 'CartSummaryWithExpiredCoupon.module.ts';
  await openWalk(page, 'walk-side-width', walk(`${file(`src/${name}`, 3)}\n${file('src/b.ts', 3)}`));
  const shown = page.locator('.dw-file-name').first();
  await drag(page, '.dw-side-edge', -100, 0);
  expect(await sideWidth(page)).toBe(170);
  await expect(shown).toHaveText(/….*\.ts$/);
  await page.locator('.dw-side-edge').dblclick();
  await expect(shown).toHaveText(name);
  await drag(page, '.dw-side-edge', 700, 0);
  expect(await sideWidth(page), 'своего предела у панели нет').toBeGreaterThan(900);
  await resize(page, 700);
  expect(await sideWidth(page)).toBe(698 - 6 - 320);

  await drag(page, '.dw-side-edge', -320, 0);
  await expect(page.locator('.dw-side')).toBeHidden();
  await expect(page.locator('[data-act=side]')).toHaveAttribute('title', 'Показать файлы');
  await drag(page, '.dw-side-edge', 220, 0);
  await expect(page.locator('.dw-side')).toBeVisible();
  expect(Math.abs(await sideWidth(page) - 220)).toBeLessThan(6);
});

test('двойной щелчок по границе в дереве учитывает отступы и жирные папки', async ({ page }) => {
  const folder = 'components/availability/legend';
  await openWalk(page, 'walk-tree-width', walk(`${file(`src/${folder}/SeatAvailabilityLegendCountdown.ts`, 3)}\n${file('src/b.ts', 3)}`));
  await page.click('[data-act=tree]');
  await expect(page.locator('.dw-folder-name')).toHaveText(/…/);
  await page.locator('.dw-side-edge').dblclick();
  await expect(page.locator('.dw-folder-name')).toHaveText(folder);
  await expect(page.locator('.dw-file-name').first()).toHaveText('SeatAvailabilityLegendCountdown.ts');
  expect(await page.locator('.dw-list').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test('в узком чате панель файлов сначала свёрнута, но выбор владельца важнее порога', async ({ page }) => {
  await openWalk(page, 'walk-narrow', PART, 900);
  const side = page.locator('.dw-side');
  await expect(side).toBeVisible();
  await resize(page, 700);
  await expect(side).toBeHidden();
  await page.click('[data-act=side]');
  await expect(side).toBeVisible();
  await resize(page, 600);
  await expect(side).toBeVisible();
  await page.click('[data-act=side]');
  await resize(page, 900);
  await expect(side).toBeHidden();
});

test('в узком чате обрезается только название части, место кнопки приложения свободно', async ({ page }) => {
  const title = `${'Очень длинное название части '.repeat(8)}конец`;
  await openWalk(page, 'walk-title', walk(`@@ part ${title}\n${CART}\n@@ step Шаг\nТекст.`), 680);
  const { width, text, right, inside } = await page.locator('.dw').evaluate((el) => {
    const name = el.querySelector('.dw-title');
    return {
      width: name.scrollWidth - name.clientWidth, text: name.title,
      right: el.getBoundingClientRect().right - el.querySelector('.dw-modes').getBoundingClientRect().right, inside: el.scrollWidth - el.clientWidth,
    };
  });
  expect(width).toBeGreaterThan(0);
  expect(text).toBe(title);
  expect(right).toBeGreaterThanOrEqual(48);
  expect(inside).toBe(0);
});

test('вбок едет только код: шапки, номера и знаки стоят', async ({ page }) => {
  await openWalk(page, 'walk-aside', walk(`@@ file a.ts\n@@ -1,2 +1,2 @@\n-${'x'.repeat(400)}\n+${'y'.repeat(400)}\n z\n${file('b.ts', 2)}\n@@ step Шаг\nТекст.\n@@ at a.ts\n z\n@@ at b.ts\nb1();`));
  const left = () => page.locator('.dw-code').evaluate((el) => ['.dv-h', '.dv-n', '.dv-n + .dv-n', '.dv-m', '.dv-menu-btn', '.dv-c'].map((item) => Math.round(el.querySelector(item).getBoundingClientRect().left)));
  const before = await left();
  await page.locator('.dw-code').evaluate((el) => { el.scrollLeft = 300; });
  const after = await left();
  expect(after.slice(0, -1)).toEqual(before.slice(0, -1));
  expect(after.at(-1)).toBe(before.at(-1) - 300);
});

test('перенос строк действует на все файлы и на блоки кода в тексте', async ({ page }) => {
  const wide = `const wide = '${'слово '.repeat(60)}';`;
  await openWalk(page, 'walk-wrap-all', walk(`@@ file a.ts\n@@ 1 @@\n${wide}\n@@ file b.ts\n@@ 1 @@\n${wide}\n@@ step Шаг\n~~~ts\n${wide}\n~~~\n@@ at a.ts\n${wide}`));
  const aside = (selector) => page.locator(selector).evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(await aside('.dw-fence')).toBeGreaterThan(0);
  await page.click('.dv-menu-btn');
  await page.click('[data-act=wrap]');
  expect(await aside('.dw-fence')).toBe(0);
  expect(await aside('.dw-code')).toBe(0);
  await fileRow(page, 'b.ts').click();
  expect(await aside('.dw-code')).toBe(0);
  await page.click('.dv-menu-btn');
  await expect(page.locator('.dw-popover .ti-check')).toBeVisible();
  await page.click('[data-act=wrap]');
  expect(await aside('.dw-code')).toBeGreaterThan(0);
});
