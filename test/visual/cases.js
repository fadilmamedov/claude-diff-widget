// Тестовые случаи: HTML ровно в том виде, в каком агент передаёт его в show_widget,
// без строки подключения diff.js (её добавляет страница). Код придуман для тестов.
// Строки берутся через String.raw, чтобы обратные слеши доходили как есть.

const attrs = (a) => Object.entries(a).filter(([, v]) => v != null).map(([k, v]) => ` data-${k}="${v}"`).join('');
const diff = (a, body) => `<script type="text/x-diff"${attrs(a)}>\n${body.replace(/^\n/, '')}</script>`;
const code = (a, body) => `<script type="text/x-code"${attrs(a)}>\n${body.replace(/^\n/, '')}</script>`;

// Обратный слеш и u по отдельности: так в исходнике нет последовательности,
// которую инструменты записи файлов могли бы раскрыть в символ.
const BS = '\\';
const U2 = BS + BS + 'u';

export const cases = {
  'diff-single-hunk': {
    highlighted: [true],
    html: diff({ file: 'src/components/OrderSummary.tsx' }, String.raw`
@@ -14,9 +14,11 @@ export function OrderSummary({ items, currency }: Props) {
   const total = items.reduce((sum, item) => sum + item.price * item.qty, 0);
-  const label = total > 0 ? formatMoney(total) : 'Пусто';
+  const discount = useDiscount(items);
+  const label = total > 0 ? formatMoney(total - discount, currency) : 'Корзина пуста';

   return (
     <section className="summary">
-      <h2>Итого</h2>
+      <h2>Итого к оплате</h2>
+      {discount > 0 && <p className="summary__discount">Скидка {formatMoney(discount, currency)}</p>}
       <p className="summary__total">{label}</p>
     </section>
   );
`),
  },

  // Пропуски в 1 и 47 строк проверяют формы слова «строка».
  'diff-multi-hunk': {
    highlighted: [true],
    html: diff({ file: 'server/routes/users.ts' }, String.raw`
@@ -3,5 +3,6 @@
 import { Router } from 'express';
 import { z } from 'zod';
 import { db } from '../db';
+import { requireRole } from '../auth';

 const router = Router();
@@ -9,6 +10,6 @@ const UserInput = z.object({
   name: z.string().min(1).max(80),
   email: z.string().email(),
 });

-router.post('/users', async (req, res) => {
+router.post('/users', requireRole('admin'), async (req, res) => {
   const body = UserInput.parse(req.body);
@@ -62,6 +63,7 @@ router.patch('/users/:id', async (req, res) => {
 router.delete('/users/:id', async (req, res) => {
-  await db.user.delete({ where: { id: req.params.id } });
-  res.status(204).end();
+  const removed = await db.user.deleteMany({ where: { id: req.params.id } });
+  if (removed.count === 0) return res.status(404).json({ error: 'not_found' });
+  res.status(204).end();
 });

 export default router;
`),
  },

  'diff-new-file': {
    highlighted: [true],
    html: diff({ file: 'scripts/rotate_logs.py' }, String.raw`
@@ -0,0 +1,14 @@
+import gzip
+import shutil
+from pathlib import Path
+
+
+def rotate(log_dir: Path, keep: int = 7) -> None:
+    """Сжимает вчерашние логи и удаляет самые старые архивы."""
+    for log in sorted(log_dir.glob("*.log")):
+        with log.open("rb") as src, gzip.open(f"{log}.gz", "wb") as dst:
+            shutil.copyfileobj(src, dst)
+        log.unlink()
+    archives = sorted(log_dir.glob("*.log.gz"), key=lambda p: p.stat().st_mtime)
+    for old in archives[:-keep]:
+        old.unlink()
`),
  },

  // У нового файла все старые номера равны нулю, поэтому пропуски в 31 и 52 строки
  // считаются по новым.
  'diff-new-file-multi-hunk': {
    highlighted: [true],
    html: diff({ file: 'src/queue/worker.ts' }, String.raw`
@@ -0,0 +1,4 @@
+import { Queue } from './queue';
+import { logger } from '../logger';
+
+const MAX_ATTEMPTS = 5;
@@ -0,0 +36,3 @@
+export function backoff(attempt: number): number {
+  return Math.min(1000 * 2 ** attempt, 30_000);
+}
@@ -0,0 +91,3 @@
+export function stop(queue: Queue): void {
+  queue.close();
+}
`),
  },

  // git diff -U0: у куска только с добавленными строками старый номер указывает на
  // строку перед ним, у куска только с удалёнными — новый. Пропуски в 10 и 11 строк.
  'diff-no-context': {
    highlighted: [true],
    html: diff({ file: 'config/server.yml' }, String.raw`
@@ -4,0 +5,2 @@
+  keep_alive: true
+  max_connections: 200
@@ -15 +17 @@
-  level: debug
+  level: info
@@ -27,2 +28,0 @@
-  legacy_auth: true
-  legacy_port: 8081
`),
  },

  // Строка «\ No newline at end of file» должна пропускаться.
  'diff-deletions-only': {
    highlighted: [true],
    html: diff({ file: 'styles/legacy/buttons.css' }, String.raw`
@@ -20,11 +20,4 @@
 .btn {
   padding: 6px 12px;
   border-radius: 6px;
-  -webkit-border-radius: 6px;
-  -moz-border-radius: 6px;
 }
-
-.btn--ie9 {
-  filter: progid:DXImageTransform.Microsoft.gradient(startColorstr='#fafafa', endColorstr='#eaeaea');
-  behavior: url(/polyfills/PIE.htc);
-}
\ No newline at end of file
`),
  },

  // HTML встраивает CSS и JavaScript: их грамматики догружаются из файла языка
  // html по относительным ссылкам, и подсветка внутри style и onclick это проверяет.
  // Тега script в примере нет, потому что строка с закрывающим тегом script
  // закрыла бы сам блок.
  'html-embedded': {
    highlighted: [true],
    html: code({ file: 'public/offline.html', start: 1 }, String.raw`
<!doctype html>
<html lang="ru">
<head>
  <style>
    body { margin: 0; font: 16px/1.5 system-ui; color: #333; }
    .retry { padding: 8px 16px; border-radius: 6px; }
  </style>
</head>
<body>
  <h1>Нет соединения</h1>
  <button class="retry" type="button" onclick="location.reload()">Повторить</button>
</body>
</html>
`),
  },

  // Табуляция в Go рисуется как есть; выделены строка и диапазон.
  'code-single-fragment': {
    highlighted: [true],
    html: code({ file: 'internal/cache/lru.go', start: 41, mark: '44,49-51' }, String.raw`
func (c *LRU[K, V]) Get(key K) (V, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	el, ok := c.items[key]
	if !ok {
		var zero V
		return zero, false
	}
	c.order.MoveToFront(el)
	c.hits++
	return el.Value.(*entry[K, V]).value, true
}
`),
  },

  // Три фрагмента, номера переходят в четыре знака, пропуски в 72 и 1113 строк.
  'code-multi-fragment': {
    highlighted: [true],
    html: code({ file: 'src/billing/invoice.ts', mark: '12,1206-1208' }, String.raw`
@@ 10 @@
export interface Invoice {
  id: string;
  total: number;
  issuedAt: Date;
}
@@ 87 @@
export function isOverdue(invoice: Invoice, now = new Date()): boolean {
  const due = addDays(invoice.issuedAt, 30);
  return now > due;
}
@@ 1204 @@
export async function sendReminders(invoices: Invoice[]) {
  const overdue = invoices.filter((i) => isOverdue(i));
  for (const invoice of overdue) {
    await mailer.send('invoice-overdue', { id: invoice.id });
  }
  return overdue.length;
`),
  },

  // Два цвета выделения: отдельно, вплотную друг к другу и строка 33 в обоих
  // наборах, она остаётся жёлтой.
  'code-mark-blue': {
    highlighted: [true],
    html: code({ file: 'src/orders/StatusModal.tsx', mark: '32-33', 'mark-blue': '19,33-34' }, String.raw`
@@ 18 @@ >> StatusModal
  const [status, setStatus] = useState(order.status);
  const [isSaving, setIsSaving] = useState(false);
  const canEdit = order.owner === user.id;
@@ 31 @@ >> StatusModal › handleSubmit
    setIsSaving(true);
    await updateStatus(order.id, status);
    onClose();
    notify('Статус обновлён');
  };
`),
  },

  // Подписи в разделителях: над первым фрагментом разделитель появляется только из-за
  // подписи, у третьего подписи нет. Во втором блоке фрагмент начинается с первой
  // строки, поэтому видна одна подпись, и в ней экранируется HTML.
  'code-gap-label': {
    highlighted: [true, true],
    html: [
      code({ file: 'src/orders/StatusModal.tsx', mark: '93' }, String.raw`
@@ 48 @@ >> StatusModal
  const [status, setStatus] = useState(order.status);
  const [isSaving, setIsSaving] = useState(false);
@@ 92 @@ >> StatusModal › handleSubmit
    setIsSaving(true);
    await updateStatus(order.id, status);
    onClose();
@@ 160 @@
export default memo(StatusModal);
`),
      code({ file: 'src/orders/StatusBadge.tsx' }, String.raw`
@@ 1 @@ >> <StatusBadge> & Co
import { Badge } from '../ui/Badge';
`),
    ].join('\n'),
  },

  // У второго куска после @@ стоит текст от git без >>: он не выводится.
  'diff-gap-label': {
    highlighted: [true],
    html: diff({ file: 'src/orders/StatusModal.tsx' }, String.raw`
@@ -92,3 +92,4 @@ >> StatusModal › handleSubmit
     setIsSaving(true);
-    await updateStatus(order.id, status);
+    const saved = await updateStatus(order.id, status);
+    onSaved(saved);
     onClose();
@@ -103,2 +104,2 @@ export function StatusModal({ order, onClose }: Props) {
-  const title = 'Статус';
+  const title = 'Статус заказа';
   const isClosed = status === 'closed';
@@ -118,2 +119,2 @@ >> StatusModal › JSX
-      <Select value={status} onChange={setStatus} />
+      <Select value={status} onChange={setStatus} disabled={isSaving} />
       <Button onClick={handleSubmit}>Сохранить</Button>
`),
  },

  // Метки ⟦…⟧ в диффе: на всех видах строк, на выражении из нескольких токенов,
  // два места в строке, выделение на две строки и метка без пары, которая видна как есть.
  'diff-underline': {
    highlighted: [true],
    html: diff({ file: 'src/cart/price.ts' }, String.raw`
@@ -21,7 +21,9 @@ >> finalPrice()
 function finalPrice(order: Order, ⟦user: User⟧) {
-  const ⟦discount⟧ = getDiscount(order);
-  return order.total - ⟦discount⟧;
+  const ⟦discount⟧ = get⟦Discount⟧(order, user);
+  const total = order.total - (⟦discount ?? 0⟧);
+  return Math.max(
+    ⟦total,
+    0⟧,
+  );
 }
 // метка без пары: ⟦ как есть
`),
  },

  // Метки в коде: на обычной, жёлтой и голубой строках, во втором блоке без подсветки
  // синтаксиса и с символами, которые экранируются в HTML.
  'code-underline': {
    highlighted: [true, false],
    html: [
      code({ file: 'src/api/request.ts', mark: '10', 'mark-blue': '12' }, String.raw`
@@ 8 @@
const ⟦timeout⟧ = options.timeout ?? 5000;
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), ⟦timeout⟧);
try {
  return await fetch(url, { signal: ⟦controller.signal⟧ });
} finally {
  clearTimeout(⟦timer⟧);
}
`),
      code({ file: 'docs/notes.txt', start: 1 }, String.raw`
Поле ⟦<Select> & "Статус"⟧ закрыто на время сохранения.
`),
    ].join('\n'),
  },

  // Узкая шапка: в первом блоке обрезается папка, во втором и имя файла.
  'long-path': {
    width: 360,
    highlighted: [true, true],
    html: [
      code({ file: 'packages/storefront/src/features/checkout/components/payment-methods/SavedCardSelector.tsx', start: 1 }, String.raw`
import { useState } from 'react';
import { CardRow } from './CardRow';

export function SavedCardSelector({ cards }: Props) {
  const [selected, setSelected] = useState(cards[0]?.id);
  return cards.map((card) => <CardRow key={card.id} card={card} />);
}
`),
      code({ file: 'src/AnExtremelyLongComponentNameThatDoesNotFitIntoTheHeader.tsx', start: 1 }, String.raw`
export function AnExtremelyLongComponentNameThatDoesNotFitIntoTheHeader() {
  return null;
}
`),
    ].join('\n'),
  },

  // Без data-file шапки нет; язык первого блока задан через data-lang,
  // второй блок без языка остаётся без подсветки.
  'no-header': {
    highlighted: [true, false],
    html: [
      diff({ lang: 'javascript' }, String.raw`
@@ -1,3 +1,3 @@
 const retries = 3;
-const timeout = 1000;
+const timeout = 5000;
 export { retries, timeout };
`),
      code({ start: 7 }, String.raw`
2026-12-08 10:42:17 WARN  pool exhausted, waiting for connection
2026-12-08 10:42:19 ERROR request timed out after 5000 ms
`),
    ].join('\n'),
  },

  // Расширение без языка и неизвестный data-lang: код рисуется без подсветки.
  'no-highlight': {
    highlighted: [false, false],
    html: [
      code({ file: 'docs/RELEASE_NOTES.txt', start: 1 }, String.raw`
Версия 2.4.0
- Добавлен экспорт отчётов в CSV.
- Исправлена сортировка по дате.
`),
      diff({ file: 'build/rules.ninja', lang: 'no-such-language' }, String.raw`
@@ -1,2 +1,2 @@
-rule cc
+rule cxx
   command = clang -c $in -o $out
`),
    ].join('\n'),
  },

  // Длинные строки для переноса: отступ пробелами, табуляцией и без пробелов внутри,
  // длинная подпись в разделителе.
  'long-lines': {
    width: 480,
    highlighted: [true, true],
    html: [
      diff({ file: 'src/orders/status.ts' }, String.raw`
@@ -12,3 +12,3 @@ >> createStatusFormatter() › formatStatusWithOwnerAndDate()
   const owner = order.owner ?? 'никто';
-    const label = status === 'done' ? 'Готово' : status === 'review' ? 'На проверке' : 'Черновик';
+    const label = status === 'done' ? 'Готово' : status === 'review' ? 'На проверке' : status === 'rejected' ? 'Отклонено' : 'Черновик';
   return label;
`),
      code({ file: 'internal/report/build.go', mark: '21' }, String.raw`
@@ 20 @@
	if err != nil {
		return nil, fmt.Errorf("build report for customer %s between %s and %s: %w", customer.Name, from, to, err)
	}
@@ 40 @@
const url = "https://reports.example.test/v1/customers/monthly/summary/with-a-very-long-address-without-spaces"
`),
    ].join('\n'),
  },

  // Агент пишет \u как \\u, скрипт превращает \\u обратно в \u;
  // остальные обратные слеши остаются как есть.
  'escaped-u': {
    highlighted: [true],
    html: code({ file: 'src/text/normalize.ts', start: 1 }, String.raw`
const NBSP = '${U2}00a0';
const QUOTES = /[${U2}201c${U2}201d${U2}00ab${U2}00bb]/g;
const lines = (text: string) => text.split('\n');
const tempDir = 'C:\\temp';
export const normalize = (s: string) => s.replace(QUOTES, '"').replaceAll(NBSP, ' ');
`),
  },
};
