// Части для снимков разбора по шагам. Что нажать перед снимком, записано в walk-look.spec.js. Код придуман для тестов.
const walk = (body) => `<script type="text/x-walk">\n${body.replace(/^\n/, '')}</script>`;

export const walkCases = {
  // Почти все экраны: слайд, один файл, два файла, файл без кода, удалённый и переименованный, итог.
  delivery: walk(String.raw`
@@ part 1 из 2. Бесплатная доставка по купону

@@ file src/cart/delivery.ts
@@ status modified
@@ note
Порог стал константой, а правило с купоном вынесено в ${'`'}coupon.ts${'`'}. **Цена доставки** прежняя.
@@ -1,3 +1,5 @@
 import { itemsTotal } from './total';
+import { isActive } from './coupon';
 
+const FREE_DELIVERY_FROM = 3000;
 const DELIVERY_PRICE = 290;
@@ -20,5 +22,7 @@ >> deliveryPrice
 export function deliveryPrice(cart: Cart): number {
+  if (cart.items.length === 0) return 0;
   const total = itemsTotal(cart.items);
-  if (total > 3000) return 0;
+  if (isActive(cart.coupon)) return 0;
+  if (total >= FREE_DELIVERY_FROM) return 0;
   return DELIVERY_PRICE;
 }

@@ file src/cart/coupon.ts
@@ status added
@@ -0,0 +1,5 @@
+export type Coupon = { code: string; until: number };
+
+export function isActive(coupon?: Coupon): boolean {
+  return coupon !== undefined && coupon.until > Date.now();
+}

@@ file src/cart/ui/CartSummary.tsx
@@ status unchanged
@@ mark 20
@@ mark-blue 21
@@ 18 @@ >> CartSummary › return
      <Row label="Товары" value={itemsTotal(cart.items)} />
      <Row label="Доставка" value={deliveryPrice(cart)} />
      <Row label="Итого" value={itemsTotal(cart.items) + deliveryPrice(cart)} />
      <Hint text="Доставка бесплатна от 3000 ₽ или с купоном, который ещё действует в день оформления заказа" />

@@ file src/cart/legacy/freeDelivery.ts
@@ status deleted
@@ -1,3 +0,0 @@
-export function freeDelivery(total: number): boolean {
-  return total > 3000;
-}

@@ file src/shared/price/index.ts
@@ status renamed
@@ was src/cart/price.ts
@@ 1 @@
export const formatPrice = (value: number) => value + ' ₽';

@@ file src/cart/ui/CartSummaryWithExpiredCoupon.test.tsx
@@ status modified
@@ note Добавлен случай с просроченным купоном. Код не показан, потому что он повторяет правила из шага 2.

@@ step Доставка бесплатна ещё и по купону
@@ about Что изменилось для покупателя
@@ text
Раньше доставка была бесплатной только от **3000 ₽**, теперь хватает и купона:

| Корзина | Раньше | Теперь |
| --- | --- | --- |
| ровно 3000 ₽ | 290 ₽ | бесплатно |
| с купоном | 290 ₽ | бесплатно |

${'```'}ts
if (isActive(cart.coupon)) return 0;
${'```'}

@@ step Купон проверяется раньше суммы
@@ about Все причины не брать деньги, по порядку в ${'`'}deliveryPrice${'`'}
@@ text
Функция по очереди ищет причину вернуть ноль: ⟦пустая корзина⟧(empty), затем ⟦купон⟧(coupon) и последней ⟦сумма⟧(total).

- Сравнение стало нестрогим, поэтому ровно 3000 ₽ тоже хватает.
- ${'`'}DELIVERY_PRICE${'`'} не изменилась.
@@ at delivery.ts
+  if (cart.items.length === 0) return 0;
...
   return DELIVERY_PRICE;
@@ ref empty
cart.items.length === 0
@@ ref coupon
+  if (isActive(cart.coupon)) return 0;
@@ ref total
+  if (⟦total >= FREE_DELIVERY_FROM⟧) return 0;

@@ step Покупатель видит ноль в корзине
@@ text
В строке «Доставка» стоит ⟦то, что вернула функция⟧(value), а ⟦сравнение с порогом⟧(limit) покупателю не видно.
@@ at CartSummary.tsx
      <Row label="Доставка" value={deliveryPrice(cart)} />
...
      <Row label="Итого" value={itemsTotal(cart.items) + deliveryPrice(cart)} />
@@ at delivery.ts
 export function deliveryPrice(cart: Cart): number {
@@ ref value CartSummary.tsx
      <Row label="Доставка" value={⟦deliveryPrice(cart)⟧} />
@@ ref value CartSummary.tsx
      <Row label="Итого" value={itemsTotal(cart.items) + ⟦deliveryPrice(cart)⟧} />
@@ ref value delivery.ts
+  if (isActive(cart.coupon)) return 0;
@@ ref value delivery.ts
   return DELIVERY_PRICE;
@@ ref limit CartSummary.tsx
itemsTotal(cart.items)} />
@@ ref limit delivery.ts
+const FREE_DELIVERY_FROM = 3000;
@@ ref limit delivery.ts
+  if (⟦total >= FREE_DELIVERY_FROM⟧) return 0;

@@ step Старое правило удалено
@@ about Его никто не вызывает
@@ text
Файл с прежним правилом больше не нужен.
@@ at freeDelivery.ts
-export function freeDelivery(total: number): boolean {
@@ at coupon.ts
+export function isActive(coupon?: Coupon): boolean {

@@ summary
Расчёт проверен тестами. Под вопросом одно: покупатель не видит, что купон **просрочен**.
`),

  // Места на белой, зелёной, красной, жёлтой и голубой строках и кусок с середины строки до середины другой.
  spots: walk(String.raw`
@@ part Места фраз
@@ file src/cart/hold.ts
@@ status modified
@@ -8,6 +8,9 @@ >> holdItems
 export async function holdItems(cart: Cart) {
-  const until = Date.now() + 300;
-  return save(cart, until);
+  return db.transaction(async (tx) => {
+    const until = Date.now() + minutes(10);
+    const hold = await save(tx, cart, until);
+    return hold;
+  });
 }
 
 export const release = (id: string) => remove(id);
@@ file src/cart/Timer.tsx
@@ status unchanged
@@ mark 5
@@ mark-blue 6
@@ 4 @@ >> Timer
  const left = useCountdown(hold.until);
  if (left === 0) return null;
  return <span>{left}</span>;
@@ step Бронь живёт десять минут
@@ text
Срок виден ⟦во всех этих местах⟧(all), запись идёт ⟦в одной транзакции⟧(middle), а таймер ⟦сам считает ${'`'}left${'`'}⟧(left).
@@ at hold.ts
+    const until = Date.now() + minutes(10);
@@ at Timer.tsx
  const left = useCountdown(hold.until);
@@ ref all hold.ts
 export const release = ⟦(id: string) => remove(id)⟧;
@@ ref all hold.ts
Date.now() + 300
@@ ref all hold.ts
Date.now() + minutes(10)
@@ ref all Timer.tsx
left === 0
@@ ref all Timer.tsx
  return <span>{left}</span>;
@@ ref middle hold.ts
+  return ⟦db.transaction(async (tx) => {
...
+  })⟧;
@@ ref left Timer.tsx
useCountdown(hold.until)
`),

  // Ошибки шага: место во втором файле не найдено, третьего файла нет.
  'broken-step': walk(String.raw`
@@ part Шаг с ошибками
@@ file src/cart/total.ts
@@ status unchanged
@@ 14 @@ >> itemsTotal
  for (const item of items) {
    total += item.price * item.count;
  }
@@ file src/cart/coupon.ts
@@ status added
@@ -0,0 +1,2 @@
+export const COUPON_DAYS = 30;
+export const COUPON_LENGTH = 8;
@@ step Срок купона
@@ text
Сообщения стоят под шапками своих файлов, а верное место отмечено.
@@ at total.ts
    total += item.price * item.count;
@@ at coupon.ts
+export const COUPON_DAYS = 60;
@@ at src/cart/limits.ts
export const LIMIT = 10;
`),

  // Ошибки самого файла: под шапкой о статусе, у кусков о длине и о пропуске. Файл один, поэтому панели нет.
  'broken-file': walk(String.raw`
@@ part Файл с ошибками
@@ file src/cart/total.ts
@@ status added
@@ -1,2 +1,3 @@
 import { round } from './round';
-const DISCOUNT = 5;
+const DISCOUNT = 10;
@@ -20,2 +26,2 @@ >> applyDiscount
-  return total - DISCOUNT;
+  return round(total - DISCOUNT);
 }
`),

  'no-steps': walk(String.raw`
@@ part Настройки корзины
@@ file src/cart/config.json
@@ 1 @@
{ "freeFrom": 3000, "price": 290 }
@@ file src/cart/limits.py
@@ note Файл читает только сервер.
@@ 4 @@
MAX_ITEMS = 100
MAX_TOTAL = 500_000
`),

  'long-names': walk(String.raw`
@@ part Бесплатная доставка
@@ file src/cart/config.json
@@ 1 @@
{ "freeFrom": 3000, "price": 290 }
@@ step Порог стал ниже
Слайд.
@@ step Пустая корзина ничего не стоит, поэтому ${'`'}deliveryPrice${'`'} сразу возвращает ноль
Слайд.
@@ step Сумма считается как прежде
Слайд.
@@ summary
Готово.
`),

  empty: walk(String.raw`
@@ part 3 из 3. Пустая часть
`),
};
