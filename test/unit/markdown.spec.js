import { test, expect } from '@playwright/test';
import { phrasesIn, renderInline, renderMarkdown } from '../../src/walk/markdown';
import { readSections } from '../../src/walk/sections';

const names = (...list) => new Set(list);

/** Ничего из разметки не должно стать живым элементом. */
function expectInert(html) {
  expect(html).not.toMatch(/<(script|img|iframe|svg|style|div class="x")/i);
  expect(html).not.toMatch(/<[a-z]+[^>]*\son[a-z]+=/i);
  expect(html).not.toMatch(/href="(?!https?:)/i);
}

test('HTML показывается буквально, а Markdown после него работает', () => {
  const html = renderMarkdown('<div>\n\nтекст <script>x\n\n**жив**\n\nList<Item> и <b>b</b>');
  expect(html).toContain('&lt;div&gt;');
  expect(html).toContain('&lt;script&gt;');
  expect(html).toContain('<strong>жив</strong>');
  expect(html).toContain('List&lt;Item&gt;');
  expect(html).not.toMatch(/<(div|script|b)>/);
});

test('комментарий и строка с тегом посреди абзаца остаются текстом', () => {
  const html = renderMarkdown('до\n<!-- c -->\nпосле `x`');
  expect(html).toContain('&lt;!-- c --&gt;');
  expect(html).toContain('<code>x</code>');
});

test('картинка заменяется подписью', () => {
  expect(renderMarkdown('![схема <b>](http://x/y.png)')).toBe('<p>схема &lt;b&gt;</p>\n');
  expect(renderMarkdown('![](http://x/y.png)')).not.toContain('<img');
});

test('ссылки: только http и https, в новой вкладке', () => {
  expect(renderMarkdown('[a](https://x.y/?q=1&r=2)')).toBe(
    '<p><a href="https://x.y/?q=1&amp;r=2" target="_blank" rel="noopener">a</a></p>\n',
  );
  expect(renderMarkdown('[a](HTTP://x.y)')).toContain('target="_blank" rel="noopener"');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'mailto:a@b.ru', '//x.y', '/p', '#h', ' javascript:x']) {
    expect(renderMarkdown(`[**a**](${bad.trim()})`)).toBe('<p><strong>a</strong></p>\n');
  }
  expect(renderMarkdown('[r][k]\n\n[k]: javascript:x')).not.toContain('<a');
  expect(renderMarkdown('<javascript:alert(1)> a@b.ru')).not.toContain('href="javascript');
});

test('автоссылка на адрес с http работает, bare www тоже', () => {
  expect(renderMarkdown('<https://a.b/c>')).toContain('href="https://a.b/c"');
  expect(renderMarkdown('www.example.com')).toContain('href="http://www.example.com"');
});

test('блок кода одинаков с ограждением, тильдами, отступом и в списке', () => {
  const want = '<pre class="dw-fence" data-lang="ts"><code>const a: B&lt;C&gt; = 1;</code></pre>';
  expect(renderMarkdown('```ts\nconst a: B<C> = 1;\n```')).toContain(want);
  expect(renderMarkdown('~~~ts\nconst a: B<C> = 1;\n~~~')).toContain(want);
  expect(renderMarkdown('- a\n\n  ```ts\n  const a: B<C> = 1;\n  ```')).toContain(want);
  expect(renderMarkdown('1. a\n\n   ~~~ts\n   const a: B<C> = 1;\n   ~~~')).toContain(want);
  expect(renderMarkdown('```ts title=x\nconst a: B<C> = 1;\n```')).toContain(want);
});

test('блок кода без языка и с отступом', () => {
  expect(renderMarkdown('~~~\na\n~~~')).toContain('<pre class="dw-fence" data-lang=""><code>a</code></pre>');
  expect(renderMarkdown('    a < b')).toContain('<pre class="dw-fence" data-lang=""><code>a &lt; b</code></pre>');
});

test('таблица лежит в обёртке', () => {
  const html = renderMarkdown('| a | b |\n|---|---|\n| 1 | List<Item> |');
  expect(html.startsWith('<div class="dw-table"><table>')).toBe(true);
  expect(html).toContain('List&lt;Item&gt;');
});

test('фраза с активным именем становится span, остальные обычным текстом', () => {
  expect(renderMarkdown('Тут ⟦слово⟧(a) и ⟦другое⟧(b) и ⟦без⟧', names('a'))).toBe(
    '<p>Тут <span class="dw-ref" data-ref="a">слово</span> и другое и без</p>\n',
  );
  expect(renderMarkdown('⟦слово⟧(a)')).toBe('<p>слово</p>\n');
});

test('внутри фразы работают обратные кавычки и выделение', () => {
  expect(renderMarkdown('⟦`URL.create` и **жирное**⟧(a)', names('a'))).toBe(
    '<p><span class="dw-ref" data-ref="a"><code>URL.create</code> и <strong>жирное</strong></span></p>\n',
  );
});

test('фраза работает в таблице, заголовке и списке', () => {
  const on = names('r', 'h', 'l');
  expect(renderMarkdown('| a | b |\n|---|---|\n| ⟦`rules`⟧(r) | x |', on)).toContain(
    '<td><span class="dw-ref" data-ref="r"><code>rules</code></span></td>',
  );
  expect(renderMarkdown('### ⟦h⟧(h)', on)).toBe('<h3><span class="dw-ref" data-ref="h">h</span></h3>\n');
  expect(renderMarkdown('- ⟦l⟧(l)\n- 2. ⟦l⟧(l)', on)).toContain('<li><span class="dw-ref" data-ref="l">l</span></li>');
});

test('в обратных кавычках и блоках кода фразы не трогаются', () => {
  const on = names('a');
  expect(renderMarkdown('`⟦не⟧(a)`', on)).toBe('<p><code>⟦не⟧(a)</code></p>\n');
  expect(renderMarkdown('```\n⟦не⟧(a)\n```', on)).toContain('<code>⟦не⟧(a)</code>');
  expect(renderMarkdown('    ⟦не⟧(a)', on)).toContain('<code>⟦не⟧(a)</code>');
  expect(phrasesIn('`⟦не⟧(a)` и\n\n~~~\n⟦и это⟧(b)\n~~~\n\n⟦да⟧(c)')).toEqual([{ name: 'c', text: 'да' }]);
});

test('одинокая скобка остаётся символом', () => {
  expect(renderMarkdown('⟦нет пары и ⟦есть⟧(b)', names('b'))).toBe(
    '<p>⟦нет пары и <span class="dw-ref" data-ref="b">есть</span></p>\n',
  );
  expect(renderMarkdown('просто ⟧ и ⟦', names('b'))).toBe('<p>просто ⟧ и ⟦</p>\n');
  expect(phrasesIn('⟦нет пары')).toEqual([]);
});

test('фраза с именем из недопустимых символов не получает имени', () => {
  expect(phrasesIn('⟦a⟧(b c)')).toEqual([{ name: '', text: 'a' }]);
  expect(renderMarkdown('⟦a⟧(b c)', names('b c'))).toBe('<p>a(b c)</p>\n');
  expect(phrasesIn('⟦a⟧ (b)')).toEqual([{ name: '', text: 'a' }]);
});

test('phrasesIn: имя, текст, порядок и пустое имя', () => {
  expect(phrasesIn('⟦один⟧(a) и ⟦два **x**⟧(b-1_я)\n\n| t |\n|---|\n| ⟦три⟧ |\n\n- ⟦четыре⟧(a)')).toEqual([
    { name: 'a', text: 'один' },
    { name: 'b-1_я', text: 'два **x**' },
    { name: '', text: 'три' },
    { name: 'a', text: 'четыре' },
  ]);
  expect(phrasesIn('')).toEqual([]);
});

test('внедрение HTML через язык блока кода', () => {
  const html = renderMarkdown('```"><img src=x onerror=1>\nx\n```');
  expectInert(html);
  expect(html).toContain('data-lang="&quot;&gt;&lt;img');
  expectInert(renderMarkdown('~~~ts" onmouseover="x\nx\n~~~'));
});

test('внедрение HTML через адрес и подпись ссылки', () => {
  const href = renderMarkdown('[a](https://x.y/"onmouseover="1)');
  expect(href).not.toMatch(/"onmouseover/);
  const href2 = renderMarkdown('[a](<https://x.y/"><script>>)');
  expectInert(href2);
  expectInert(renderMarkdown('[<img src=x onerror=1>](https://x.y)'));
  expectInert(renderMarkdown('[a "t\\" onclick=\\"1"](https://x.y "t\\" onclick=\\"1")'));
});

test('внедрение HTML через подпись картинки', () => {
  expectInert(renderMarkdown('![<img src=x onerror=1>](http://a/b.png)'));
  expectInert(renderMarkdown('![x" onerror="1](http://a/b.png)'));
  expect(renderMarkdown('![<b>](a)')).toContain('&lt;b&gt;');
});

test('внедрение HTML через имя фразы', () => {
  // Имя из чужих символов не становится именем, а значит, не попадает в атрибут.
  expectInert(renderMarkdown('⟦x⟧(a" onmouseover="1)', names('a" onmouseover="1')));
  expectInert(renderMarkdown('⟦x⟧(<img>)', names('<img>')));
  expect(renderMarkdown('⟦<img src=x onerror=1>⟧(a)', names('a'))).toContain('&lt;img');
});

test('сущности не становятся живыми тегами', () => {
  const html = renderMarkdown('&lt;script&gt; &#60;img src=x onerror=1&#62; &amp;lt; &nbsp;');
  expectInert(html);
  expect(html).not.toContain('<script');
  expectInert(renderMarkdown('`&lt;` <img src=x onerror=1>&nbsp;'));
});

test('если разбор бросил исключение, виден весь текст экранированным с переносами', () => {
  const broken = { has() { throw new Error('сломано'); } };
  expect(renderMarkdown('a <b>\nc & "d" ⟦x⟧(n)', broken)).toBe('a &lt;b&gt;<br>c &amp; &quot;d&quot; ⟦x⟧(n)');
  // Состояние после сбоя не залипает.
  expect(renderMarkdown('⟦x⟧(n)')).toBe('<p>x</p>\n');
});

test('renderInline: работают только обратные кавычки', () => {
  expect(renderInline('Метод `a<b>` и **не жирный** <i>x</i> [l](http://x)')).toBe(
    'Метод <code>a&lt;b&gt;</code> и **не жирный** &lt;i&gt;x&lt;/i&gt; [l](http://x)',
  );
  expect(renderInline('``a`b`` и ` x ` и `` `')).toBe('<code>a`b</code> и <code>x</code> и `` `');
  expect(renderInline('одинокая ` кавычка & "q"')).toBe('одинокая ` кавычка &amp; &quot;q&quot;');
  expect(renderInline('')).toBe('');
});

test('скобки из самого текста, спрятанные при чтении блока, видны и фразой не становятся', () => {
  const text = readSections('@@ step Ш\nСкобки \\⟦x\\⟧(a) и ⟦фраза `\\⟦`⟧(a)').steps[0].text;
  expect(renderMarkdown(text, names('a'))).toBe('<p>Скобки ⟦x⟧(a) и <span class="dw-ref" data-ref="a">фраза <code>⟦</code></span></p>\n');
  expect(phrasesIn(text)).toEqual([{ name: 'a', text: 'фраза `⟦`' }]);
});

test('определение ссылки не пропадает, а остаётся текстом', () => {
  expect(renderMarkdown('до\n\n[прим]: https://a.b/c "Имя"\n\nпосле')).toContain('[прим]: <a href="https://a.b/c"');
  expect(renderMarkdown('[текст][id]\n\n[id]: https://a.b')).toContain('[текст][id]');
});
