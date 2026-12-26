---
title: "Электронная коммерция"
description: "Сложные паттерны транзакций для электронной коммерции"
slug: "/ru/docs/examples/e-commerce"
locale: "ru"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# Приложение для электронной коммерции {#e-commerce-application}

Продвинутые паттерны для промышленных систем электронной коммерции со сложными транзакциями.

## Возможности {#features}

- Сложные ACID-транзакции
- Управление запасами с оптимистичной блокировкой
- Операции с корзиной покупок
- Жизненный цикл заказа (конечный автомат)
- Проверка наличия товара на складе
- Паттерн Repository с валидацией Zod

## Схема базы данных {#database-schema}

```typescript example
// TypeScript schema types (from examples/e-commerce/src/db/schema.ts)

export interface CategoriesTable {
  id: Generated<number>
  name: string
  slug: string
  parent_id: number | null
  created_at: Generated<Date>
}

export interface ProductsTable {
  id: Generated<number>
  category_id: number
  name: string
  description: string
  price: number
  stock: number
  is_active: Generated<boolean>
  created_at: Generated<Date>
  updated_at: Date | null
}

export interface CartItemsTable {
  id: Generated<number>
  user_id: number
  product_id: number
  quantity: number
  created_at: Generated<Date>
}

export type OrderStatus = 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled'

export interface OrdersTable {
  id: Generated<number>
  user_id: number
  status: OrderStatus
  total_amount: number
  created_at: Generated<Date>
  updated_at: Date | null
}

export interface OrderItemsTable {
  id: Generated<number>
  order_id: number
  product_id: number
  quantity: number
  price: number
  created_at: Generated<Date>
}

export interface InventoryMovementsTable {
  id: Generated<number>
  product_id: number
  quantity_change: number // Note: actual field name is quantity_change
  reason: string
  created_at: Generated<Date>
}
```

## Конечный автомат статусов заказа {#order-state-machine}

Репозиторий заказов реализует конечный автомат для переходов между статусами заказа:

```typescript example
// From examples/e-commerce/src/repositories/order.repository.ts

export type OrderStatus = 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled'

// State machine for order status transitions
const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: []
}

export class InvalidStatusTransitionError extends Error {
  constructor(from: OrderStatus, to: OrderStatus) {
    super(`Invalid status transition from ${from} to ${to}`)
    this.name = 'InvalidStatusTransitionError'
  }
}
```

## Транзакция оформления заказа {#checkout-transaction}

Этот вариант для PostgreSQL резервирует строки корзины и проверяет остатки на складе в той же транзакции, что и создание заказа. Он использует стандартное для `pg` представление десятичных чисел и целочисленные центы для арифметики. Передайте ID аутентифицированного пользователя. Повторное оформление не сможет выкупить те же строки корзины дважды. Чтобы повторно вернуть успешный ответ после сетевого сбоя, также сохраняйте ключ идемпотентности вместе с заказом.

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import type { Plugin } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'

interface Database {
  cart_items: { user_id: number; product_id: number; quantity: number }
  products: { id: number; price: string; stock: number; is_active: boolean }
  orders: { id: Generated<number>; user_id: number; total_amount: string; status: string }
  order_items: { order_id: number; product_id: number; quantity: number; price: string }
}

async function checkout(db: Kysely<Database>, userId: number, plugins: Plugin[] = []) {
  const orm = await createORM(db, plugins)
  const orders = orm.createRepository(exec => createSimpleRepository(exec, 'orders', row => row))
  return orders.transaction(async trx => {
    // Claim exactly these rows. A rollback restores the cart and stock together.
    const items = await trx.deleteFrom('cart_items').where('user_id', '=', userId)
      .returning(['product_id', 'quantity']).execute()
    if (items.length === 0) throw new Error('Cart is empty')

    const lines = []
    let cents = 0n
    for (const item of items.sort((a, b) => a.product_id - b.product_id)) {
      const { product_id, quantity } = item
      if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Invalid quantity')
      const product = await trx.updateTable('products')
        .set(eb => ({ stock: eb('stock', '-', quantity) }))
        .where('id', '=', product_id).where('is_active', '=', true)
        .where('stock', '>=', quantity).returning('price').executeTakeFirst()
      if (!product) throw new Error('Product unavailable or insufficient stock')

      // PostgreSQL numeric(10, 2) with the default pg parser returns decimal strings.
      const { price } = product
      if (!/^\d+\.\d{2}$/.test(price)) throw new Error('Invalid price')
      cents += BigInt(price.replace('.', '')) * BigInt(quantity)
      lines.push({ product_id, quantity, price })
    }

    const total = String(cents / 100n) + '.' + String(cents % 100n).padStart(2, '0')
    const order = await orders.withTransaction(trx).create({
      user_id: userId, total_amount: total, status: 'pending'
    })
    await trx.insertInto('order_items').values(lines.map(line => ({
      ...line, order_id: order.id
    }))).execute()
    return order
  })
}
```

### Альтернатива: с плагинами {#alternative-with-plugins}

Передайте `[orderAudit(userId, ip)]` третьим аргументом в `checkout`. Расширение репозитория фиксирует создание заказа, в том числе после `withTransaction`. Прямые записи в корзину, остатки и позиции заказа не проходят через это расширение. Для отслеживания запасов записывайте движения в той же транзакции.

```typescript standalone
import { auditPlugin } from '@kysera/audit'

function orderAudit(userId: number, ip: string) {
  return auditPlugin({
    tables: ['orders'],
    getUserId: () => String(userId),
    metadata: () => ({ ip })
  })
}
```

### Управление остатками с оптимистичной блокировкой {#stock-management-with-optimistic-locking}

Метод `decreaseStock` использует оптимистичную блокировку для предотвращения состояний гонки. Вот фактическая реализация:

<!-- doc-snippet: skip -->
```typescript
// From examples/e-commerce/src/repositories/product.repository.ts
// Note: validateDbResults = process.env['NODE_ENV'] === 'development'

/**
 * Decrease stock with optimistic locking to prevent overselling
 * This uses a WHERE clause to ensure stock doesn't go negative
 */
async decreaseStock(productId: number, quantity: number): Promise<Product> {
  const result = await executor
    .updateTable('products')
    .set({
      stock: sql`stock - ${quantity}`,
      updated_at: new Date()
    })
    .where('id', '=', productId)
    .where('stock', '>=', quantity)  // Prevents negative stock
    .returningAll()
    .executeTakeFirst()

  if (!result) {
    throw new InsufficientStockError(productId)
  }

  const product = mapProductRow(result)
  return validateDbResults ? ProductSchema.parse(product) : product
}
```

**Ключевые моменты:**

- **Явная блокировка** (`forUpdate()`) не используется — это оптимистичная блокировка
- Условие `WHERE stock >= quantity` гарантирует атомарность
- Если остаток недостаточен, UPDATE затрагивает 0 строк
- При нехватке товара на складе метод выбрасывает `InsufficientStockError`
- Условное обновление защищает эту операцию записи. Добавьте ограничение `CHECK` на уровне базы данных, если другой код также может изменять остатки
- Проще и зачастую производительнее пессимистичной блокировки

## Обновление статуса заказа {#update-order-status}

Репозиторий заказов обеспечивает валидацию переходов между статусами с помощью конечного автомата:

<!-- doc-snippet: skip -->
```typescript
// From examples/e-commerce/src/repositories/order.repository.ts

/**
 * Validate state transitions using state machine
 */
isValidTransition(from: OrderStatus, to: OrderStatus): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false
}

/**
 * Update order status with state machine validation
 */
async updateStatus(orderId: number, newStatus: OrderStatus): Promise<Order> {
  const order = await this.findById(orderId)
  if (!order) {
    throw new Error(`Order ${orderId} not found`)
  }

  if (!this.isValidTransition(order.status, newStatus)) {
    throw new InvalidStatusTransitionError(order.status, newStatus)
  }

  return await this.update(orderId, { status: newStatus })
}
```

**Использование из примера:**

```typescript
// From examples/e-commerce/src/index.ts

// Valid transitions
console.log('Processing order...')
const processingOrder = await orderRepo.updateStatus(order.id, 'processing')
console.log(`Order status: ${processingOrder.status}`)

console.log('Shipping order...')
const shippedOrder = await orderRepo.updateStatus(order.id, 'shipped')
console.log(`Order status: ${shippedOrder.status}`)

console.log('Delivering order...')
const deliveredOrder = await orderRepo.updateStatus(order.id, 'delivered')
console.log(`Order status: ${deliveredOrder.status}`)

// Try invalid transition (should fail)
try {
  await orderRepo.updateStatus(order.id, 'pending') // delivered → pending ❌
  console.log('ERROR: Should have failed!')
} catch (error) {
  console.log(`✓ Correctly rejected invalid transition: ${(error as Error).message}`)
}
```

## Операции с корзиной покупок {#shopping-cart-operations}

Репозиторий корзины отвечает за добавление, обновление и управление позициями корзины. Вот основные методы:

### Добавление товара в корзину {#add-item-to-cart}

<!-- doc-snippet: skip -->
```typescript
// From examples/e-commerce/src/repositories/cart.repository.ts
// Note: validateDbResults = process.env['NODE_ENV'] === 'development'

async addItem(input: unknown): Promise<CartItem> {
  const validated = AddToCartSchema.parse(input)

  // Check if item already exists in cart
  const existing = await executor
    .selectFrom('cart_items')
    .selectAll()
    .where('user_id', '=', validated.user_id)
    .where('product_id', '=', validated.product_id)
    .executeTakeFirst()

  if (existing) {
    // Update quantity if item already exists
    const row = await executor
      .updateTable('cart_items')
      .set({ quantity: sql`quantity + ${validated.quantity}` })
      .where('id', '=', existing.id)
      .returningAll()
      .executeTakeFirstOrThrow()

    const item = mapCartItemRow(row)
    return validateDbResults ? CartItemSchema.parse(item) : item
  }

  // Insert new item
  const row = await executor
    .insertInto('cart_items')
    .values(validated)
    .returningAll()
    .executeTakeFirstOrThrow()

  const item = mapCartItemRow(row)
  return validateDbResults ? CartItemSchema.parse(item) : item
}
```

### Получение корзины с данными о товарах {#get-cart-with-product-details}

Примечание: позиции корзины не хранят цену — цены получаются через JOIN с таблицей товаров:

<!-- doc-snippet: skip -->
```typescript example
// From examples/e-commerce/src/repositories/cart.repository.ts

export interface CartItemWithProduct {
  id: number
  user_id: number
  product_id: number
  product_name: string
  price: number           // From products table, not cart_items
  quantity: number
  subtotal: number        // Calculated as price * quantity
  created_at: Date
}

/**
 * Get cart with product details and calculated subtotals
 */
async getCartWithProducts(userId: number): Promise<CartItemWithProduct[]> {
  const rows = await executor
    .selectFrom('cart_items')
    .innerJoin('products', 'products.id', 'cart_items.product_id')
    .select([
      'cart_items.id',
      'cart_items.user_id',
      'cart_items.product_id',
      'products.name as product_name',
      'products.price',
      'cart_items.quantity',
      // NUMERIC comes back as a string from PostgreSQL
      sql<string>`products.price * cart_items.quantity`.as('subtotal'),
      'cart_items.created_at'
    ])
    .where('cart_items.user_id', '=', userId)
    .execute()

  // PostgreSQL returns numeric types as strings, so we parse them
  return rows.map(row => ({
    ...row,
    price: typeof row.price === 'string' ? parseFloat(row.price) : row.price,
    subtotal: typeof row.subtotal === 'string' ? parseFloat(row.subtotal) : row.subtotal
  }))
}
```

**Ключевые моменты:**

- Позиции корзины хранят только `product_id` и `quantity`
- Цены всегда запрашиваются из таблицы товаров через JOIN
- Подытоги вычисляются во время выполнения запроса: `products.price * cart_items.quantity`
- Это гарантирует, что корзина всегда отражает актуальные цены товаров

## Ключевые продемонстрированные паттерны {#key-patterns-demonstrated}

Этот пример демонстрирует следующие готовые к продакшену паттерны:

1. **Оптимистичная блокировка** — условие `WHERE stock >= quantity` предотвращает перепродажу без явных блокировок
2. **Паттерн Repository** — чистое разделение логики доступа к данным с валидацией Zod
3. **Конечный автомат** — явные допустимые переходы жизненного цикла заказа с проверкой
4. **Атомарные транзакции** — процесс оформления заказа по принципу «всё или ничего» на базе транзакций Kysely
5. **Типобезопасность** — полная типизация TypeScript с валидацией во время выполнения через Zod
6. **Консистентность цен** — цены в корзине всегда запрашиваются через JOIN и никогда не дублируются
7. **Обработка ошибок** — пользовательские типы ошибок, такие как `InsufficientStockError` и `InvalidStatusTransitionError`

### Расширение с помощью плагинов {#plugin-enhancements}

Вы можете расширить этот пример следующим образом:

- **Автоматический журнал аудита** — применяйте `@kysera/audit` к операциям записи, выполняемым через репозиторий.
- **Поддержка мягкого удаления** — используйте плагин `@kysera/soft-delete` для позиций корзины или архивных товаров
- **Транзакции с поддержкой плагинов** — используйте `withTransaction(executor)` из `@kysera/dal` для распространения плагинов
- **Упрощённый паттерн CQRS** — комбинируйте Repository для операций записи с запросами DAL для сложной аналитики

## Дополнительные паттерны, которые стоит рассмотреть {#additional-patterns-to-consider}

Пример включает таблицу `inventory_movements` в схеме, но пока не использует её. Для промышленных систем имеет смысл рассмотреть следующие дополнительные паттерны:

### Пессимистичная блокировка с `forUpdate()` {#pessimistic-locking-with-forupdate}

**Примечание: в текущем примере пессимистичная блокировка НЕ используется.** Однако для сценариев с высокой конкуренцией, где оптимистичная блокировка приводит к частым повторам, можно реализовать следующее:

```typescript
// ⚠️ This is NOT in the example - it's an alternative approach
async function checkoutWithPessimisticLocking(userId: number): Promise<Order> {
  return db.transaction().execute(async trx => {
    // Lock cart items and products to prevent concurrent modifications
    const cartItems = await trx
      .selectFrom('cart_items')
      .innerJoin('products', 'products.id', 'cart_items.product_id')
      .where('cart_items.user_id', '=', userId)
      .select([
        'cart_items.id',
        'cart_items.product_id',
        'cart_items.quantity',
        'products.name',
        'products.price',
        'products.stock'
      ])
      .forUpdate() // ⚠️ Locks selected rows
      .execute()

    // ... rest of checkout logic
  })
}
```

**Компромиссы:**

- ✅ Гарантирует отсутствие конкурентных изменений
- ✅ Не требует логики повторных попыток
- ❌ Может вызывать конкуренцию за блокировки под высокой нагрузкой
- ❌ Может снижать пропускную способность
- ❌ Риск взаимных блокировок (deadlock) при неосторожном использовании

### Отслеживание движения запасов {#inventory-movement-tracking}

**Примечание: в примере определена таблица `inventory_movements`, но она пока не используется.** Для аудиторских следов и сверки остатков вы можете добавить:

```typescript
// Track every stock change
await trx
  .insertInto('inventory_movements')
  .values({
    product_id: item.product_id,
    quantity_change: -item.quantity, // Negative for sales
    reason: 'sale'
  })
  .execute()
```

Это обеспечит полный аудиторский след всех изменений запасов для сверки и отладки.

## Запуск примера {#running-the-example}

Полное запускаемое приложение находится в репозитории по адресу
[examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce).

Чтобы запустить этот пример:

```bash
cd examples/e-commerce
pnpm install

# Create the database (defaults to postgresql://localhost/ecommerce_example)
createdb ecommerce_example
# Or point at your own server:
# export DATABASE_URL=postgres://user:pass@localhost:5432/ecommerce_example

pnpm migrate   # create tables
pnpm dev
```

## Зависимости {#dependencies}

В этом примере используются следующие пакеты:

**Пакеты Kysera (активно используются):**

- `@kysera/core` — базовые типы, тип `Executor` и обработка ошибок
- `@kysera/infra` — проверки работоспособности через `checkDatabaseHealth()`
- `@kysera/debug` — логирование запросов через `withDebug()` (см. `src/db/connection.ts`)

**Пакеты Kysera (указаны в зависимостях, но пока не используются):**

- `@kysera/repository` — не используется (в примере применён собственный паттерн Repository)
- `@kysera/audit` — пока не используется (запланировано)
- `@kysera/timestamps` — пока не используется (запланировано)

**Прочие зависимости:**

- `kysely` — конструктор SQL-запросов
- `pg` — драйвер PostgreSQL
- `zod` — валидация во время выполнения

## Структура репозитория {#repository-structure}

```text
examples/e-commerce/src/
├── db/
│   ├── schema.ts          # TypeScript schema types
│   ├── connection.ts      # Database connection
│   ├── migrations.ts      # Migration definitions
│   ├── migrate.ts         # Migration runner
│   └── seed.ts            # Seed data
├── repositories/
│   ├── product.repository.ts   # Product CRUD + stock management
│   ├── cart.repository.ts      # Shopping cart operations
│   └── order.repository.ts     # Order management + state machine
└── index.ts               # Main example demonstrating all features
```
