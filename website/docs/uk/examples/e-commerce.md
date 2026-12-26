---
title: "Електронна комерція"
description: "Складні транзакційні патерни для електронної комерції"
slug: "/uk/docs/examples/e-commerce"
locale: "uk"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# Застосунок електронної комерції {#e-commerce-application}

Просунуті патерни для продакшн-систем електронної комерції зі складними транзакціями.

## Можливості {#features}

- Складні ACID-транзакції
- Управління запасами з оптимістичним блокуванням
- Операції з кошиком покупок
- Життєвий цикл замовлення (скінченний автомат)
- Перевірка наявності товару на складі
- Патерн Repository із валідацією Zod

## Схема бази даних {#database-schema}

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

## Скінченний автомат замовлень {#order-state-machine}

Репозиторій замовлень реалізує скінченний автомат для переходів між статусами замовлення:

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

## Транзакція оформлення замовлення {#checkout-transaction}

Цей варіант для PostgreSQL резервує рядки кошика та перевіряє залишки в тій самій транзакції, що й створення замовлення. Він використовує стандартне десяткове представлення `pg` та цілочисельні центи для арифметики. Передайте автентифікований ID користувача. Повторне оформлення замовлення не може придбати ті самі рядки кошика двічі. Щоб повторно відтворити успішну відповідь після мережевого збою, також збережіть ключ ідемпотентності разом із замовленням.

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

### Альтернатива: із плагінами {#alternative-with-plugins}

Передайте `[orderAudit(userId, ip)]` третім аргументом у `checkout`. Розширення репозиторію фіксує створення замовлення, зокрема після `withTransaction`. Прямі записи до кошика, запасів і позицій замовлення не проходять через це розширення. Щоб відстежувати запаси, фіксуйте рухи в тій самій транзакції.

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

### Управління запасами з оптимістичним блокуванням {#stock-management-with-optimistic-locking}

Метод `decreaseStock` використовує оптимістичне блокування для запобігання станам гонитви. Ось фактична реалізація:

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

**Ключові моменти:**

- **Явне блокування** (`forUpdate()`) не використовується — це оптимістичне блокування
- Умова `WHERE stock >= quantity` гарантує атомарність
- Якщо запасів недостатньо, UPDATE зачіпає 0 рядків
- Метод викидає `InsufficientStockError`, коли запасів недостатньо
- Умовне оновлення захищає цей запис. Додайте перевірочне обмеження (CHECK constraint) на рівні бази даних, якщо інший код може змінювати запаси.
- Простіше та часто продуктивніше, ніж песимістичне блокування

## Оновлення статусу замовлення {#update-order-status}

Репозиторій замовлень забезпечує валідацію переходів статусів за допомогою скінченного автомата:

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

**Використання з прикладу:**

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

## Операції з кошиком покупок {#shopping-cart-operations}

Репозиторій кошика відповідає за додавання, оновлення та керування товарами в кошику. Ось основні методи:

### Додавання товару до кошика {#add-item-to-cart}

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

### Отримання кошика з деталями товарів {#get-cart-with-product-details}

Примітка: позиції кошика не зберігають ціну — ціни отримуються через JOIN із таблицею товарів:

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

**Ключові моменти:**

- Позиції кошика зберігають лише `product_id` та `quantity`
- Ціни завжди отримуються з таблиці товарів через JOIN
- Проміжні підсумки обчислюються під час виконання запиту: `products.price * cart_items.quantity`
- Це гарантує, що кошик завжди відображає актуальні ціни товарів

## Продемонстровані ключові патерни {#key-patterns-demonstrated}

Цей приклад демонструє такі готові до продакшну патерни:

1. **Оптимістичне блокування** — `WHERE stock >= quantity` запобігає перепродажу без явних блокувань
2. **Патерн Repository** — чітке відокремлення логіки доступу до даних із валідацією Zod
3. **Скінченний автомат** — явні допустимі переходи для життєвого циклу замовлення з валідацією
4. **Атомарні транзакції** — процес оформлення замовлення за принципом «усе або нічого» з використанням транзакцій Kysely
5. **Типобезпека** — повна типізація TypeScript із валідацією під час виконання через Zod
6. **Узгодженість цін** — ціни в кошику завжди отримуються через JOIN і ніколи не зберігаються
7. **Обробка помилок** — користувацькі типи помилок, такі як `InsufficientStockError` та `InvalidStatusTransitionError`

### Покращення за допомогою плагінів {#plugin-enhancements}

Ви можете доповнити цей приклад такими можливостями:

- **Автоматичне ведення журналу аудиту** — застосуйте `@kysera/audit` до записів, що виконуються через репозиторій.
- **Підтримка м'якого видалення** — використовуйте плагін `@kysera/soft-delete` для позицій кошика або архівованих товарів
- **Транзакції з урахуванням плагінів** — використовуйте `withTransaction(executor)` з `@kysera/dal` для поширення плагінів
- **Полегшений патерн CQRS** — поєднуйте Repository для записів із DAL-запитами для складної аналітики

## Додаткові патерни для розгляду {#additional-patterns-to-consider}

Приклад містить таблицю `inventory_movements` у схемі, але наразі її не використовує. Для продакшн-систем варто розглянути такі додаткові патерни:

### Песимістичне блокування з `forUpdate()` {#pessimistic-locking-with-forupdate}

**Примітка: поточний приклад НЕ використовує песимістичне блокування.** Однак для сценаріїв із високою конкуренцією, де оптимістичне блокування призводить до частих повторних спроб, ви можете реалізувати таке:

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

**Компроміси:**

- ✅ Гарантує відсутність одночасних модифікацій
- ✅ Не потребує логіки повторних спроб
- ❌ Може спричиняти конкуренцію за блокування під високим навантаженням
- ❌ Може впливати на пропускну здатність
- ❌ Ризик взаємоблокувань (deadlock) за необережного використання

### Відстеження руху запасів {#inventory-movement-tracking}

**Примітка: приклад визначає таблицю `inventory_movements`, але ще не використовує її.** Для аудиторських журналів і звіряння запасів варто додати:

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

Це забезпечить повний аудиторський слід усіх змін запасів для звіряння та налагодження.

## Запуск прикладу {#running-the-example}

Повний готовий до запуску застосунок міститься в репозиторії за шляхом
[examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce).

Щоб запустити цей приклад:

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

## Залежності {#dependencies}

Цей приклад використовує такі пакети:

**Пакети Kysera (активно використовуються):**

- `@kysera/core` — базові типи, тип `Executor` та обробка помилок
- `@kysera/infra` — перевірки стану через `checkDatabaseHealth()`
- `@kysera/debug` — логування запитів через `withDebug()` (див. `src/db/connection.ts`)

**Пакети Kysera (перелічені, але наразі не використовуються):**

- `@kysera/repository` — не використовується (приклад застосовує власний патерн репозиторію)
- `@kysera/audit` — ще не використовується (заплановано)
- `@kysera/timestamps` — ще не використовується (заплановано)

**Інші залежності:**

- `kysely` — конструктор SQL-запитів
- `pg` — драйвер PostgreSQL
- `zod` — валідація під час виконання

## Структура репозиторію {#repository-structure}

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
