// Ошибки в данных на экране: сообщение стоит там, где чего-то не хватает, видно целиком, а остальное работает.
// Какие ошибки находит чтение блока и какими словами о них сказано, проверяет test/unit/model.spec.js.
import { test, expect } from './sandbox.js';
import { CART, ORDERS, PRICES, STYLES, fileRow, lines, next, number, openWalk, openedFiles, size, walk } from './walk-page.js';

const step = (body) => `@@ step Шаг\nПояснение.\n${body}`;
const messages = (page) => page.locator('.dw-message');
/** Видно ли первое сообщение в области кода целиком: оно не за краем и не под шапками. */
const isWhole = (page) => page.locator('.dw-code').evaluate((code) => {
  const { top, bottom } = code.querySelector('.dw-message').getBoundingClientRect();
  const box = code.getBoundingClientRect();
  const heads = [...code.querySelectorAll('.dv-h')].map((head) => head.getBoundingClientRect());
  return top >= box.top - 1 && bottom <= box.bottom + 1 && heads.every((head) => head.bottom <= top + 1 || head.top >= bottom - 1);
});

// Шаг с ошибкой → сообщение, пути на экране и число отмеченных строк.
const BROKEN = {
  'файла нет': [`${ORDERS}\n${step('@@ at src/lost.ts\nx();\n@@ at orders.ts\nconst order50 = 50;')}`, /Такого файла среди переданных нет/, ['src/lost.ts', 'src/orders.ts'], 1],
  'путь подходит двум файлам': [`${CART}\n@@ file lib/cart.ts\n@@ 1 @@\nx();\n${step('@@ at cart.ts\nx();')}`, /несколько файлов/, ['cart.ts'], 0],
  'начало места повторяется': [`${ORDERS}\n@@ file src/twice.ts\n@@ 1 @@\n${lines(60, (i) => (i % 30 ? `t${i}();` : 'again();'))}\n${step('@@ at orders.ts\nconst order50 = 50;\n@@ at twice.ts\nagain();')}`, /неоднозначно.*again\(\);/, ['src/orders.ts', 'src/twice.ts'], 1],
  'у места нет конца': [`${ORDERS}\n${step('@@ at orders.ts\nconst order50 = 50;\n...\nconst order5 = 5;')}`, /Отмечена только первая строка/, ['src/orders.ts'], 1],
  'ошибка в последнем коротком файле': [`${ORDERS}\n${CART}\n${step('@@ at orders.ts\nconst order5 = 5;\n@@ at cart.ts\n+const total = 1;')}`, /Место не найдено/, ['src/orders.ts', 'src/cart.ts'], 1],
};

for (const [name, [body, message, paths, marked]] of Object.entries(BROKEN)) {
  test(`шаг с ошибкой: ${name}`, async ({ page }) => {
    const errors = await openWalk(page, `walk-broken-${name}`, walk(body));
    await expect(messages(page)).toHaveCount(1);
    await expect(messages(page)).toHaveText(message);
    expect(await isWhole(page)).toBe(true);
    expect(await page.locator('.dw-code .dv-path').evaluateAll((all) => all.map((el) => el.title))).toEqual(paths);
    await expect(page.locator('.dw-in')).toHaveCount(marked);
    await expect(number(page)).toHaveText('Шаг 1 из 1');
    await expect(page.locator('.dw-text')).toHaveText(/Пояснение\./);
    expect(errors).toEqual([]);
  });
}

test('шаг указал место в файле без кода: под сообщением стоит заметка, а без неё ничего', async ({ page }) => {
  await openWalk(page, 'walk-broken-no-code', walk(`${STYLES}\n@@ file src/bare.css\n@@ status modified\n${step('@@ at cart.css\n.a {')}\n${step('@@ at bare.css\n.a {')}`));
  await expect(messages(page)).toHaveText('Код этого файла не передан');
  await expect(page.locator('.dw-instead')).toHaveText('Только отступы.');
  await next(page);
  await expect(messages(page)).toHaveText('Код этого файла не передан');
  await expect(page.locator('.dw-instead')).toBeHidden();
});

test('сообщения самого файла видны на шаге, но открыт он всё равно у места', async ({ page }) => {
  await openWalk(page, 'walk-broken-file', walk(`${PRICES.replace('added', 'unchanged')}\n${step('@@ at prices.ts\n+const price40 = 40;')}`));
  await expect(messages(page)).toHaveText(/назван неизменённым/);
  await expect(page.locator('.dw-in')).toBeInViewport();
  expect(await size(page, '.dw-code', 'scrollTop')).toBeGreaterThan(300);
});

test('место пересекает пропуск: отмечены строки по обе стороны, разделитель виден и не отмечен', async ({ page }) => {
  await openWalk(page, 'walk-over-gap', walk(`@@ file a.ts\n@@ 1 @@\na1();\na2();\n@@ 30 @@ >> дальше\na30();\na31();\n${step('@@ at a.ts\na2();\n...\na30();')}`));
  await expect(page.locator('.dw-in .dv-c')).toHaveText(['a2();', 'a30();']);
  await expect(page.locator('.dw-code .dv-gap')).toHaveText(/дальше/);
  await expect(page.locator('.dv-gap.dw-in')).toHaveCount(0);
  await expect(messages(page)).toHaveCount(0);
});

test('файл назван дважды, в нём есть и изменения, и код: одна строка в списке и всё содержимое подряд', async ({ page }) => {
  await openWalk(page, 'walk-twice', walk(`@@ file a.ts\n@@ -1 +1 @@\n-a();\n+b();\n@@ file c.ts\n@@ 1 @@\nc();\n@@ file a.ts\n@@ 30 @@\nd();`));
  await expect(page.locator('.dw-file-name')).toHaveText(['a.ts', 'c.ts']);
  await expect(page.locator('.dw-code .dv-r:not(.dv-gap) .dv-c')).toHaveText(['a();', 'b();', 'd();']);
  await expect(messages(page)).toHaveText([/часть как есть/, /передан дважды/]);
});

test('статус не назван и не выводится: иконка с вопросом и подсказка', async ({ page }) => {
  await openWalk(page, 'walk-unknown', walk(`${CART}\n@@ file a.ts\n@@ 1 @@\na();`));
  await expect(fileRow(page, 'a.ts').locator('.dw-unknown')).toHaveClass(/ti-file-unknown/);
  await expect(fileRow(page, 'a.ts')).toHaveAttribute('title', /Статус не указан/);
  await fileRow(page, 'a.ts').click();
  await expect(page.locator('.dw-code .dw-unknown')).toHaveClass(/ti-file-unknown/);
});

test('шаги не прочитаны или есть только итог: файлы показаны, как в части без шагов', async ({ page }) => {
  await openWalk(page, 'walk-unreadable', [
    walk(`${CART}\n${STYLES}\n@@ at cart.ts\n show(total);`),
    walk(`${CART}\n${STYLES}\n@@ summary Всё готово.`),
  ].join('\n'));
  for (const [index, message] of [/Шаги не удалось прочитать/, /Текст итога передан, но без шагов/].entries()) {
    const part = page.locator('.dw').nth(index);
    await expect(part.locator('.dw-problems')).toHaveText(message);
    await expect(part.locator('.dw-stepper, .dw-modes')).toHaveCount(0);
    await expect(part.locator('.dw-code .dv-c')).toHaveCount(4);
    await part.locator('.dw-file-row').last().click();
    await expect(part.locator('.dw-instead')).toHaveText('Только отступы.');
  }
});

test('без названий: у шага нет заголовка, в списке «Без названия», а кнопки части на своих местах', async ({ page }) => {
  const body = `${CART}\n@@ step\nСлайд.\n@@ step\nПояснение.\n@@ at cart.ts\n show(total);`;
  await openWalk(page, 'walk-nameless', [walk(body), walk(`@@ part Название\n${body}`)].join('\n'));
  const [part, named] = [0, 1].map((i) => page.locator('.dw').nth(i));
  await expect(part.locator('.dw-text h1')).toHaveCount(0);
  await expect(part.locator('.dw-own .dw-item')).toHaveText(['1Без названия', '2Без названия']);
  await part.locator('[data-act=next]').click();
  await expect(part.locator('.dw-text h1')).toHaveCount(0);
  await expect(part.locator('.dw-text')).toHaveText('Пояснение.');
  await expect(messages(page)).toHaveCount(0);
  const [a, b] = await Promise.all([part, named].map((item) => item.locator('.dw-modes').boundingBox()));
  expect(a.x).toBe(b.x);
});

test('нет ни шагов, ни файлов: название, сообщение и слова о пропавшем итоге', async ({ page }) => {
  const errors = await openWalk(page, 'walk-nothing', [walk('@@ part Название\n@@ summary Итог'), walk('')].join('\n'));
  const parts = page.locator('.dw');
  await expect(parts.nth(0).locator('.dw-title')).toHaveText('Название');
  await expect(parts.nth(0).locator('.dw-message')).toHaveText(/Ни шагов, ни файлов не передано.*Текст итога/);
  await expect(parts.nth(1).locator('.dw-message')).toHaveText('Ни шагов, ни файлов не передано');
  expect(errors).toEqual([]);
});

test('ошибка на одном шаге не мешает остальным', async ({ page }) => {
  await openWalk(page, 'walk-broken-next', walk(`${ORDERS}\n${step('@@ at orders.ts\nconst lost = 1;')}\n${step('@@ at orders.ts\nconst order50 = 50;')}`));
  await expect(messages(page)).toHaveCount(1);
  await next(page);
  await expect(messages(page)).toHaveCount(0);
  await expect(page.locator('.dw-in')).toHaveCount(1);
  await page.click('[data-act=files]');
  expect(await openedFiles(page)).toEqual(['orders.ts']);
  await expect(messages(page)).toHaveCount(0);
});
