// Поведение вида, который проводит по коду: то, что держится на расчётах прокрутки и памяти.
import { test, expect, openCase } from './sandbox.js';
import {
  CART, HEAD, LINE, ORDERS, PART, PRICES, STYLES, drag, fileRow, lines, lit, next, number, openWalk, openedFiles, phrase, scrollTop, setScroll, size, tops,
  walk, wheel,
} from './walk-page.js';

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
  await page.locator('[data-act=back]').dblclick();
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
  await page.click('[data-act=back]');
  await page.click('[data-act=files]');
  expect(await openedFiles(page)).toEqual(['prices.ts']);
  await page.click('[data-act=back]');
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

  await drag(page, '.dw-side-edge', 1000, 0);
  expect(await sideWidth(), 'коду остаётся 320px').toBe(1298 - 6 - 320);
  await drag(page, '.dw-side-edge', 300 - 972, 0);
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

const manyFiles = (count, text) => walk(`${lines(count, (i) => `@@ file src/f${i}.ts\n@@ 1 @@\n${lines(40, (n) => `const f${i}x${n} = 1;`)}`)}
@@ step Много файлов
${text}
${lines(count, (i) => `@@ at f${i}.ts\nconst f${i}x20 = 1;`)}`);

test('когда шапок слишком много, коду остаётся место, и к соседнему файлу можно перейти', async ({ page }) => {
  await openWalk(page, 'walk-many-heads', manyFiles(16, lines(20, (i) => `Абзац \`${i}\`.\n`)));
  await drag(page, '.dw-bottom-edge', 0, -600);
  const check = () => page.locator('.dw-code').evaluate((el) => {
    const top = el.getBoundingClientRect().top;
    const heads = [...el.querySelectorAll('.dv-h')].map((head) => head.getBoundingClientRect().top - top).filter((y) => y > -31 && y < el.clientHeight);
    let free = 0;
    for (let y = 0; y < el.clientHeight; y++) if (heads.every((head) => y < head || y >= head + 31)) free++;
    // Шапки не накладываются друг на друга больше, чем наезжающая на соседнюю.
    return { free, heads: heads.length };
  });
  for (const part of [0, 0.2, 0.5, 0.9, 1]) {
    await page.locator('.dw-code').evaluate((el, value) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * value; }, part);
    await page.waitForTimeout(50);
    const { free, heads } = await check();
    expect(free, `прокрутка ${part}`).toBeGreaterThanOrEqual(119);
    expect(heads).toBeGreaterThan(1);
  }
  await setScroll(page, 0);
  for (const index of [1, 2, 3, 4, 5, 6, 7]) {
    await page.locator('.dv-path').nth(index).click();
    const seen = await page.locator('.dw-code').evaluate((el, i) => {
      const row = el.querySelectorAll('.dw-in')[i].getBoundingClientRect();
      const at = document.elementFromPoint(row.left + 60, row.top + 10);
      return at?.closest('.dw-in') === el.querySelectorAll('.dw-in')[i];
    }, index);
    expect(seen, `место файла ${index} не закрыто шапками`).toBe(true);
  }
  const y = (await tops(page, '.dv-h'))[7];
  await page.locator('.dw-fold').nth(7).click();
  expect(Math.abs((await tops(page, '.dv-h'))[7] - y)).toBeLessThanOrEqual(1);
});

test('свёрнутый последний файл остаётся на месте, даже если весь код стал короче экрана', async ({ page }) => {
  await openWalk(page, 'walk-fold-short', walk(`@@ file a.ts\n@@ 1 @@\n${lines(10, (i) => `a${i}();`)}\n@@ file b.ts\n@@ 1 @@\n${lines(60, (i) => `b${i}();`)}
@@ step Шаг\nТекст.\n@@ at a.ts\na1();\n@@ at b.ts\nb1();`));
  for (const scroll of [1e6, 200, 60]) {
    await setScroll(page, scroll);
    const before = (await tops(page, '.dv-h'))[1];
    await page.locator('.dw-fold').nth(1).click();
    expect(Math.abs((await tops(page, '.dv-h'))[1] - before), `прокрутка ${scroll}`).toBeLessThanOrEqual(1);
    await page.locator('.dw-fold').nth(1).click();
  }
});

test('панель файлов показывает отмеченный файл и тогда, когда её открыли после перехода', async ({ page }) => {
  await openWalk(page, 'walk-side-open', walk(`${lines(45, (i) => `@@ file f${i}.ts\n@@ 1 @@\nx${i}();`)}\n@@ step Слайд\n\`код\`\n@@ step Шаг\nТекст.\n@@ at f43.ts\nx43();`));
  await page.click('[data-act=side]');
  await next(page);
  await page.click('[data-act=side]');
  const inside = await page.locator('.dw-list').evaluate((el) => {
    const row = el.querySelector('.dw-on').getBoundingClientRect();
    return row.top >= el.getBoundingClientRect().top && row.bottom <= el.getBoundingClientRect().bottom;
  });
  expect(inside).toBe(true);
});

test('частые щелчки по фразе ведут по кругу, а видимые куски код не двигают', async ({ page }) => {
  await openWalk(page, 'walk-phrase-fast', PHRASES);
  const box = await phrase(page, 'far').boundingBox();
  const seen = [];
  for (let i = 1; i <= 4; i++) {
    await page.mouse.move(box.x + 20, box.y + 10);
    await page.mouse.down({ clickCount: i });
    await page.mouse.up({ clickCount: i });
    seen.push(await scrollTop(page));
  }
  expect(seen[0]).not.toBe(seen[1]);
  expect(seen.slice(2)).toEqual(seen.slice(0, 2));

  const wide = `const wide = '${'щ'.repeat(170)}';`;
  await openWalk(page, 'walk-phrase-aside', walk(`@@ file a.ts\n@@ 1 @@\nlet abcdefghij = near;\n${wide}\n@@ step Шаг\n⟦фраза⟧(one)\n@@ at a.ts\n${wide}\n@@ ref one\nnear`));
  await page.locator('.dw-code').evaluate((el) => { el.scrollLeft = 40; });
  await phrase(page, 'one').hover();
  await expect(page.locator('.dw-far')).toBeHidden();
  await phrase(page, 'one').click();
  expect(await page.locator('.dw-code').evaluate((el) => el.scrollLeft)).toBe(40);
});

test('метка стоит внизу, если не все куски выше, и не закрывает шапку', async ({ page }) => {
  await openWalk(page, 'walk-far', walk(`@@ file a.ts\n@@ 1 @@\n${lines(60, (i) => `a${i}();`)}\nlet last = '${'щ'.repeat(200)} edge ';\n@@ file b.ts\n@@ 1 @@\nb();
@@ step Шаг\n⟦фраза⟧(all) и ⟦другая⟧(b) с \`кодом\`.\n@@ at a.ts\na1();\n@@ at b.ts\nb();\n@@ ref all\na1\n@@ ref all\nedge\n@@ ref b\nb()`));
  await setScroll(page, 1e6);
  await phrase(page, 'all').hover();
  await expect(page.locator('.dw-far')).toHaveText(/^↑ 1 выше\s+→ 1 правее$/);
  expect(await page.locator('.dw-far').evaluate((el) => el.offsetTop > el.parentElement.querySelector('.dw-code').clientHeight / 2)).toBe(true);

  await page.mouse.move(0, 0);
  await setScroll(page, 0);
  for (const index of [1, 0]) await page.locator('.dw-fold').nth(index).click();
  await phrase(page, 'b').hover();
  await expect(page.locator('.dw-far')).toBeVisible();
  const overlap = await page.evaluate(() => {
    const far = document.querySelector('.dw-far').getBoundingClientRect();
    return [...document.querySelectorAll('.dv-h')].some((head) => {
      const box = head.getBoundingClientRect();
      return box.top < far.bottom && box.bottom > far.top;
    });
  });
  expect(overlap).toBe(false);
});

test('стрелка прокручивает и самую низкую панель', async ({ page }) => {
  await openWalk(page, 'walk-more', walk(`${CART}\n@@ step Шаг\n${lines(20, (i) => `Абзац ${i}.\n`)}\n@@ at cart.ts\n+const total = sum(items);`));
  await drag(page, '.dw-text-edge', 0, 900);
  await page.click('.dw-more');
  expect(await size(page, '.dw-text', 'scrollTop')).toBeGreaterThanOrEqual(25);
});

test('путь отсутствующего файла ведёт к сообщению о нём', async ({ page }) => {
  await openWalk(page, 'walk-missing', walk(`${ORDERS}\n@@ step Шаг\nТекст.\n@@ at orders.ts\nconst order5 = 5;\n@@ at lost.ts\nx();`));
  await setScroll(page, 0);
  await page.locator('.dv-path').nth(1).click();
  const [y] = await tops(page, '.dw-message');
  expect(y).toBeLessThan(await size(page, '.dw-code', 'clientHeight') - 30);
});

test('прокрутка клавишами после нажатия на шапку запоминается', async ({ page }) => {
  await openWalk(page, 'walk-keys', PART);
  await next(page);
  await page.click('.dv-path');
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(300);
  const top = await scrollTop(page);
  await next(page);
  await page.click('[data-act=prev]');
  expect(await scrollTop(page)).toBeCloseTo(top, 0);
});

test('в длинном списке шагов текущий виден, щелчок по выделенному тексту открывает шаг', async ({ page }) => {
  const name = 'Название шага, которое занимает в списке две строки, потому что оно длинное';
  await openWalk(page, 'walk-long-list', walk(`${CART}\n${lines(40, (i) => `@@ step ${name} ${i}${'щ'.repeat(90)}\n\`код\``)}`));
  await page.click('.dw-number');
  await page.locator('.dw-popover .dw-item').nth(34).click();
  await page.click('.dw-number');
  const popover = page.locator('.dw-popover');
  const inside = await popover.evaluate((el) => {
    const row = el.querySelector('.dw-current').getBoundingClientRect();
    return row.top >= el.getBoundingClientRect().top && row.bottom <= el.getBoundingClientRect().bottom;
  });
  expect(inside).toBe(true);
  expect(await popover.evaluate((el) => el.scrollWidth - el.clientWidth), 'длинное слово переносится').toBe(0);
  expect(await page.locator('.dw-text').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);

  await popover.locator('.dw-item').first().click();
  const item = page.locator('.dw-own .dw-item').nth(2);
  await item.scrollIntoViewIfNeeded();
  const box = await item.boundingBox();
  await page.mouse.move(box.x + 40, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 12, { steps: 4 });
  await page.mouse.up();
  await expect(number(page)).toHaveText('Шаг 1 из 40');
  await page.mouse.click(box.x + 80, box.y + 12);
  await expect(number(page)).toHaveText('Шаг 3 из 40');
});

test('меню файла закрывается, когда код прокрутили', async ({ page }) => {
  await openWalk(page, 'walk-menu-scroll', PART);
  await next(page);
  await page.click('.dv-menu-btn');
  await expect(page.locator('.dw-popover')).toBeVisible();
  await wheel(page, 100);
  await expect(page.locator('.dw-popover')).toBeHidden();
});

test('небольшая часть помещается целиком, вместе с разделителями, сообщениями и промежутками', async ({ page }) => {
  const file = (name) => `@@ file ${name}\n@@ 1 @@ >> начало\n${lines(3, (i) => `${name[0]}${i}();`)}\n@@ 20 @@ >> конец\nend();`;
  await openWalk(page, 'walk-own-height', walk(`${['a.ts', 'b.ts', 'c.ts'].map(file).join('\n')}
@@ step Шаг\nТекст.\n@@ at a.ts\na1();\n@@ at b.ts\nzzz();\n@@ at c.ts\nyyy();`));
  expect(await size(page, '.dw', 'offsetHeight')).toBeLessThan(860);
  expect(await page.locator('.dw-code').evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
});

test('над панелью, в которой нечего прокручивать, колесо прокручивает страницу, а длинный код его не отдаёт', async ({ page }) => {
  await openWalk(page, 'walk-wheel', `${PART}<div style="height:2000px"></div>`);
  const pageTop = () => page.evaluate(() => document.scrollingElement.scrollTop);
  const roll = async (selector) => {
    await page.evaluate(() => { document.scrollingElement.scrollTop = 0; });
    await page.waitForTimeout(200);
    await page.locator(selector).hover({ position: { x: 100, y: 30 } });
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(200);
    return pageTop();
  };
  await next(page);
  expect(await roll('.dw-list')).toBe(100);
  expect(await roll('.dw-text')).toBe(100);
  await setScroll(page, 1e6);
  expect(await roll('.dw-code')).toBe(0);
  await fileRow(page, 'cart.ts').click();
  expect(await roll('.dw-code')).toBe(100);
});

test('блоки кода в заметке к файлу без кода раскрашены', async ({ page }) => {
  await openWalk(page, 'walk-note-fence', walk('@@ file a.css\n@@ note\n```ts\nconst a = 1;\n```'));
  await expect(page.locator('.dw-instead .dw-fence span[style]').first()).toBeAttached();
});

test('язык не может увести за пределы папки языков', async ({ page }) => {
  const asked = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await openWalk(page, 'walk-lang', [
    walk('@@ file a.ts\n@@ lang ../../evil\n@@ 1 @@\nconst a = 1;\n@@ file b.ts\n@@ lang TypeScript\n@@ 1 @@\nconst b = 2;'),
    '<script type="text/x-code" data-lang="../diff">\nconst c = 3;\n</script>',
  ].join('\n'));
  expect(asked.filter((path) => path.endsWith('.js') && !/^\/dist\/(diff|langs\/[\w-]+)\.js$/.test(path))).toEqual([]);
  expect(asked).toContain('/dist/langs/typescript.js');
});

test('проверка обрыва не загружает картинки страницы второй раз', async ({ page }) => {
  await openWalk(page, 'walk-inert', `<script>window.failed = 0;</script>${walk(CART)}<img src="/нет.png" onerror="window.failed++">`);
  expect(await page.evaluate(() => window.failed)).toBe(1);
});

test('недоступная «Назад» не похожа на кнопку, а в итоге без статусов нет пустой колонки', async ({ page }) => {
  await openWalk(page, 'walk-small', walk('@@ file a.ts\n@@ 1 @@\na();\n@@ file b.ts\n@@ 1 @@\nb();\n@@ step Шаг\n`код`'));
  expect(await page.locator('[data-act=prev]').evaluate((el) => getComputedStyle(el).cursor)).toBe('default');
  await page.locator('[data-act=prev]').click();
  await expect(number(page)).toHaveText('Шаг 1 из 1');
  await next(page);
  // Меряются сами буквы: ячейка растянута на всю ширину, где бы в ней ни стоял текст.
  const text = (selector) => page.locator(selector).first().evaluate((el) => {
    const node = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
    const range = document.createRange();
    range.selectNodeContents(node);
    return { left: Math.round(range.getBoundingClientRect().left), color: getComputedStyle(node.parentElement).color };
  });
  expect(await text('.dw-own .dw-item')).toEqual(await text('.dw-own h2'));
});

test('стили хоста для заголовков, списков, таблиц и кода не меняют вид текста', async ({ page }) => {
  const text = `# Заголовок\n\nАбзац с \`кодом\`, **жирным**, *курсивом* и [ссылкой](https://example.com).\n\n### Ещё\n\n- пункт\n  - вложенный\n\n1. первый\n\n> цитата\n\n| Имя | Число |\n| --- | --- |\n| а | 1 |\n\n---\n\n~~~ts\nconst a = 1;\n~~~`;
  const part = walk(`${CART}\n@@ step Слайд\n@@ about Описание\n${text}\n@@ step Второй\n${text}`);
  const look = async (name, html) => {
    await openWalk(page, name, html);
    return page.locator('.dw-text').evaluate((el) => {
      const keys = ['color', 'background', 'border', 'borderRadius', 'margin', 'padding', 'font', 'letterSpacing', 'textTransform'];
      const { left, top } = el.getBoundingClientRect();
      return [...el.querySelectorAll('*')].map((item) => {
        const box = item.getBoundingClientRect();
        const style = getComputedStyle(item);
        return [item.tagName, Math.round(box.left - left), Math.round(box.top - top), Math.round(box.width), Math.round(box.height), ...keys.map((key) => style[key]), item.tagName === 'LI' && style.listStyleType];
      });
    });
  };
  const plain = await look('walk-host-none', part);
  const host = `<style>
    h1, h2, h3, p, ul, ol, li, table, thead, tr, th, td, blockquote, pre, code, strong, em, hr {
      margin: 7px; padding: 9px; border: 3px solid red; border-radius: 6px; background: yellow; color: blue;
      font-family: serif; font-size: 22px; line-height: 2; letter-spacing: 2px; text-transform: uppercase; list-style: none;
    }
    table { border-spacing: 5px; border-collapse: separate; width: auto; }
  </style>`;
  expect(await look('walk-host-styles', host + part)).toEqual(plain);
});

test('нижний край идёт за указателем и при другом масштабе страницы', async ({ page }) => {
  await openWalk(page, 'walk-zoom', PART);
  // При масштабе 125% экранные координаты растут в 1,25 раза быстрее координат страницы.
  const height = await page.evaluate(() => {
    Element.prototype.setPointerCapture = () => {};
    const edge = document.querySelector('.dw-bottom-edge');
    const send = (type, x, y) => edge.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 1, button: type === 'pointermove' ? -1 : 0, clientX: x, clientY: y, screenX: x * 1.25 + 300, screenY: y * 1.25 + 80,
    }));
    const drag = () => {
      send('pointerdown', 130, 500);
      const before = document.querySelector('.dw').offsetHeight;
      send('pointermove', 130, 504);
      send('pointermove', 130, 600);
      edge.dispatchEvent(new PointerEvent('lostpointercapture'));
      return document.querySelector('.dw').offsetHeight - before;
    };
    const straight = drag();
    for (const x of [100, 115, 130]) send('pointermove', x, 500);
    return [straight, drag()];
  });
  expect(height, 'указатель пришёл сверху и после движения вбок').toEqual([100, 100]);
});

const THREE = walk(`${['a', 'b', 'c'].map((name) => `@@ file ${name}.ts\n@@ 1 @@\n${lines(60, (i) => `${name}${i}();`)}`).join('\n')}
@@ step Шаг\nТекст с \`кодом\`.\n${['a', 'b', 'c'].map((name) => `@@ at ${name}.ts\n${name}5();`).join('\n')}
@@ step Другой\nСлайд.`);

test('сворачивание после прокрутки колесом: шапка на месте, а код под стопкой не сдвигается', async ({ page }) => {
  await openWalk(page, 'walk-fold-wheel', THREE);
  const rowTop = (text) => page.locator('.dw-code').evaluate((el, start) => {
    const row = [...el.querySelectorAll('.dv-r')].find((item) => item.querySelector('.dv-c').textContent.startsWith(start));
    return Math.round(row.getBoundingClientRect().top - el.getBoundingClientRect().top);
  }, text);
  // Перейти к третьему файлу, колесом вернуться ко второму и свернуть его.
  await page.locator('.dv-path').nth(2).click();
  await wheel(page, -600);
  expect(await rowTop('b60')).toBeGreaterThan(62);
  const before = (await tops(page, '.dv-h'))[1];
  await page.locator('.dw-fold').nth(1).click();
  expect((await tops(page, '.dv-h'))[1]).toBe(before);

  // Докрутить колесом до второго и свернуть первый: второй остаётся, где был.
  await next(page);
  await page.click('[data-act=prev]');
  await page.locator('.dw-fold').nth(1).click();
  await setScroll(page, 0);
  await wheel(page, 1500);
  const line = await rowTop('b20');
  await page.locator('.dw-fold').nth(0).click();
  expect(Math.abs(await rowTop('b20') - line)).toBeLessThanOrEqual(1);
});

test('после сворачивания и разворачивания колесо достаётся тому, кому есть что прокручивать', async ({ page }) => {
  await openWalk(page, 'walk-fold-page', `${THREE}<div style="height:2000px"></div>`);
  const roll = async (delta = 100) => {
    const before = await page.evaluate(() => document.scrollingElement.scrollTop);
    await page.waitForTimeout(200);
    await page.locator('.dw-code').hover({ position: { x: 300, y: 250 } });
    await page.mouse.wheel(0, delta);
    await page.waitForTimeout(200);
    return (await page.evaluate(() => document.scrollingElement.scrollTop)) - before;
  };
  const foldAll = async () => { for (const i of [0, 1, 2]) await page.locator('.dw-fold').nth(i).click(); };
  await setScroll(page, 0);
  await foldAll();
  expect(await roll(), 'всё свёрнуто').toBe(100);
  await foldAll();
  await setScroll(page, 1e6);
  expect(await roll(), 'развёрнутый код у края').toBe(0);

  // Под кодом остался запас высоты. Когда его выкрутили, прокручивать снова нечего.
  await foldAll();
  for (let i = 0; i < 6 && await scrollTop(page) > 0; i++) await roll(-1000);
  expect(await page.locator('.dw-code').evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  await page.evaluate(() => { document.scrollingElement.scrollTop = 0; });
  expect(await roll(), 'запас под кодом кончился').toBe(100);
});

test('за границу можно взяться чуть дальше полосы, но полосы прокрутки кода и списка она не закрывает', async ({ page }) => {
  await openWalk(page, 'walk-bar', PART);
  await next(page);
  // Что лежит под указателем в стольких пикселях от краёв границы.
  const around = (selector, side) => page.evaluate(([css, isSide]) => {
    const box = document.querySelector(css).getBoundingClientRect();
    const isEdge = (d) => !!document.elementFromPoint(...(isSide ? [d, box.top + 300] : [box.left + 300, d])).closest(css);
    const [from, to] = isSide ? [box.left, box.right] : [box.top, box.bottom];
    return { size: to - from, before: isEdge(from - 1), after: isEdge(to + 2), far: isEdge(to + 4) };
  }, [selector, side]);
  const edge = { size: 6, before: false, after: true, far: false };
  expect(await around('.dw-side-edge', true)).toEqual(edge);
  expect(await around('.dw-text-edge', false)).toEqual(edge);
});

test('у свёрнутой панели полосы нет, и место она не занимает', async ({ page }) => {
  await openWalk(page, 'walk-hidden-edge', PART);
  await next(page);
  await page.click('[data-act=side]');
  await page.mouse.move(0, 0);
  const { shift, background } = await page.evaluate(() => ({
    shift: document.querySelector('.dw-column').getBoundingClientRect().left - document.querySelector('.dw-main').getBoundingClientRect().left,
    background: getComputedStyle(document.querySelector('.dw-side-edge')).background,
  }));
  expect(shift).toBe(0);
  expect(background).toMatch(/^rgba\(0, 0, 0, 0\) none/);
});

test('полупрозрачный серый хоста не просвечивает в шапках и не темнеет у номеров разделителя', async ({ page }) => {
  await openWalk(page, 'walk-translucent', `<style>:root { --bg-neutral: rgba(11, 11, 11, .05) !important; }</style>${walk(`@@ file a.ts\n@@ 10 @@ >> total\n${lines(90, (i) => `const a${i} = ${i};`)}`)}`);
  // Цвет на экране: шапка и обе части разделителя до прокрутки и после неё.
  const pixel = async (selector, x, y) => {
    const box = await page.locator(selector).first().boundingBox();
    const shot = await page.screenshot({ clip: { x: box.x + x, y: box.y + y, width: 1, height: 1 }, scale: 'css' });
    return shot.toString('base64');
  };
  const header = '.dw-file .dv-h';
  const gap = '.dw-file .dv-gap';
  const right = (await page.locator(gap).first().boundingBox()).width - 40;
  expect(await pixel(gap, 3, 12), 'у номеров и в строке один цвет').toBe(await pixel(gap, right, 12));
  expect(await pixel(gap, 3, 1), 'полоса над номерами того же цвета').toBe(await pixel(gap, right, 12));
  const colors = await page.evaluate(([a, b]) => [a, b].map((s) => getComputedStyle(document.querySelector(s)).backgroundColor), [header, gap]);
  for (const color of colors) expect(color, 'цвет непрозрачный').not.toContain('/');
  const strip = async () => {
    const box = await page.locator(header).first().boundingBox();
    return (await page.screenshot({ clip: { x: box.x + 100, y: box.y, width: 400, height: 30 } })).toString('base64');
  };
  const before = await strip();
  await setScroll(page, 705);
  expect(await strip(), 'код под шапкой не виден').toBe(before);
});
