// Подсветка кода из пояснения: случаи, которых нет в walk.spec.js.
import { test, expect, openCase } from './sandbox.js';
import { HEAD, current, fileRow, follow, lines, lit, next, openWalk, phrase, scrollTop, setScroll, size, spots, tops, walk } from './walk-page.js';

const LONG = `@@ file src/long.ts
@@ status unchanged
@@ 1 @@
${lines(90, (i) => `const long${i} = ${i};`)}
const wide = '${'щ'.repeat(170)} край';`;
const DIFF = `@@ file src/diff.ts
@@ status modified
@@ -1,42 +1,42 @@
${lines(40, (i) => ` const diff${i} = ${i};`)}
-old1();
+new1();
-old2();
+new2();`;

const PART = walk(`${LONG}
${DIFF}
@@ step Слайд
На слайде ⟦подсвечивать нечего⟧(here), ведь \`кода\` нет.
@@ step Один файл
⟦Рядом⟧(here), ⟦далеко⟧(far), ⟦сбоку⟧(side), ⟦высокий⟧(tall) и ⟦[ссылка](https://example.com)⟧(far).
@@ at long.ts
const long40 = 40;
@@ ref here
long41
@@ ref far
const long85 = 85;
@@ ref side
край
@@ ref tall
const long2 = 2;
...
const long80 = 80;
@@ step Два файла
⟦Оба файла⟧(both), ⟦удалённое⟧(old) и ⟦всё вместе⟧(mixed).
@@ at long.ts
const long5 = 5;
@@ at diff.ts
-old1();
@@ ref both long.ts
long7
@@ ref both diff.ts
 const diff30 = 30;
@@ ref old diff.ts
-old1();
...
-old2();
@@ ref mixed diff.ts
 const diff40 = 40;
...
-old2();`);

test('на слайде фразы — обычный текст, а уход с шага снимает подсветку', async ({ page }) => {
  await openWalk(page, 'walk-phrase-leave', PART);
  await expect(page.locator('.dw-ref')).toHaveCount(0);
  await expect(page.locator('.dw-text')).toContainText('На слайде подсвечивать нечего, ведь');
  await next(page);
  await phrase(page, 'here').hover();
  expect(await lit(page)).toEqual(['long41']);
  // Нажатие без движения мыши: курсор остаётся там, где была фраза.
  const left = await page.evaluate(() => {
    document.querySelector('[data-act=files]').click();
    return document.querySelectorAll('.dw-spot, .dw-bar').length;
  });
  expect(left).toBe(0);
});

test('щелчок сдвигает код вбок, только если нужно, и обратно, а высокий кусок показывает с начала', async ({ page }) => {
  await openWalk(page, 'walk-phrase-scroll', PART);
  await next(page);
  const aside = () => size(page, '.dw-code', 'scrollLeft');
  const start = await scrollTop(page);
  await follow(page, 'here');
  expect(await scrollTop(page), 'видимый кусок код не двигает').toBe(start);
  await follow(page, 'side');
  expect(await aside()).toBeGreaterThan(0);
  const [edge, right] = await page.locator('.dw-code').evaluate((el) => [el.querySelector('.dw-spot').getBoundingClientRect().right, el.getBoundingClientRect().right]);
  expect(edge, 'место видно целиком').toBeLessThan(right);
  await follow(page, 'here');
  expect(await aside()).toBe(0);
  await follow(page, 'tall');
  expect((await tops(page, '.dv-r'))[1]).toBe(HEAD);
});

test('ссылка внутри фразы открывается, а код не прокручивает', async ({ page }) => {
  await openWalk(page, 'walk-phrase-link', PART);
  await next(page);
  const before = await scrollTop(page);
  await page.evaluate(() => document.addEventListener('click', (event) => event.preventDefault()));
  await phrase(page, 'far').locator('a').click();
  await page.waitForTimeout(300);
  expect(await scrollTop(page)).toBe(before);
});

test('на двух файлах: отобранные строки изменений, строка под стопкой шапок и свёрнутый файл', async ({ page }) => {
  await openWalk(page, 'walk-phrase-files', PART);
  await next(page, 2);
  await phrase(page, 'old').hover();
  expect(await lit(page)).toEqual(['old1();', 'old2();']);
  await phrase(page, 'mixed').hover();
  expect(await lit(page), 'соседние строки — одна плашка').toEqual(['const diff40 = 40;\nold1();\nnew1();\nold2();']);

  // Седьмая строка стоит в области кода, но закрыта шапкой, поэтому щелчок к ней ведёт.
  await setScroll(page, await scrollTop(page) + (await tops(page, '.dv-r'))[6] - 8);
  await follow(page, 'both');
  expect((await tops(page, '.dv-r'))[6]).toBeGreaterThanOrEqual(HEAD);
  expect(await current(page)).toBe(0);
  await follow(page, 'both');
  expect(await current(page)).toBe(1);
  await page.locator('.dw-fold').first().click();
  await follow(page, 'both');
  await expect(page.locator('.dw-folded'), 'свёрнутый файл разворачивается').toHaveCount(0);
  expect(await current(page)).toBe(0);
});

test('цвета, которые пришли во время наведения, подсветку не сбрасывают', async ({ page }) => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route('**/langs/*.js', async (route) => { await held; await route.fallback(); });
  await page.setViewportSize({ width: 1340, height: 900 });
  const opened = openCase(page, 'walk-phrase-late', { width: 1300, html: PART });
  await page.locator('.dw').waitFor();
  await next(page);
  await phrase(page, 'here').hover();
  await expect(page.locator('.dw-code .dv-c span[style]')).toHaveCount(0);
  release();
  await opened;
  await expect(page.locator('.dw-code .dv-c span[style]').first()).toBeAttached();
  expect(await lit(page)).toEqual(['long41']);
});

test('в режиме «Файлы» подсветки нет, и заметка показывает фразу обычным текстом', async ({ page }) => {
  await openWalk(page, 'walk-phrase-note', walk(`@@ file a.ts\n@@ note Здесь ⟦фраза⟧(x).\n@@ 1 @@\na();\n@@ file b.ts\n@@ 1 @@\nb();\n@@ step Шаг\n⟦Фраза⟧(x)\n@@ at a.ts\na();\n@@ ref x\na`));
  await expect(phrase(page, 'x')).toHaveCount(1);
  await fileRow(page, 'a.ts').click();
  await expect(page.locator('.dw-text')).toHaveText('Здесь фраза.');
  await expect(page.locator('.dw-ref')).toHaveCount(0);
});

const BLOCK = walk(`@@ file a.ts
@@ 1 @@
start();
  const held = (event) => {
    dispatch(event);
  };
end();
@@ step Шаг
⟦Кусок⟧(middle)
@@ at a.ts
start();
@@ ref middle
  const held = ⟦(event) => {
...
  }⟧;`);

test('кусок с середины строки до середины другой — одна плашка с вырезанными углами', async ({ page }) => {
  await openWalk(page, 'walk-phrase-middle', BLOCK);
  await phrase(page, 'middle').hover();
  expect(await spots(page)).toEqual([{ lines: ['(event) => {', 'dispatch(event);', '}'], isCurrent: false }]);
  await page.locator('.dv-menu-btn').click();
  await page.click('[data-act=wrap]');
  await phrase(page, 'middle').hover();
  expect(await lit(page), 'и после включения переноса').toEqual(['(event) => {\ndispatch(event);\n}']);
});
