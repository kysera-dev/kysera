---
title: "電子商務"
description: "電子商務的複雜交易模式"
slug: "/zh-tw/docs/examples/e-commerce"
locale: "zh-tw"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# 電子商務應用程式 {#e-commerce-application}

適用於具有複雜交易之正式環境電子商務系統的進階模式。

## 功能特色 {#features}

- 複雜的 ACID 交易
- 具備樂觀鎖（optimistic locking）的庫存管理
- 購物車操作
- 訂單生命週期（狀態機）
- 庫存驗證
- 搭配 Zod 驗證的 Repository 模式

## 資料庫結構描述 {#database-schema}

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

## 訂單狀態機 {#order-state-machine}

訂單儲存庫為訂單狀態轉換實作了狀態機：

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

## 結帳交易 {#checkout-transaction}

這個 PostgreSQL 變體會在與建立訂單相同的交易中認領購物車資料列並檢查庫存。它使用預設的 `pg` decimal 表示法以及以「分」為單位的整數來進行算術運算。請傳入已驗證的使用者 ID。第二次結帳無法重複購買相同的購物車資料列。若要在網路失敗後重播成功的回應，也請將冪等鍵（idempotency key）與訂單一併持久化儲存。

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

### 替代方案：搭配外掛 {#alternative-with-plugins}

將 `[orderAudit(userId, ip)]` 作為第三個參數傳入 `checkout`。儲存庫擴充會記錄訂單建立，包括在 `withTransaction` 之後。直接對購物車、庫存與訂單明細執行的寫入不會經過該擴充。若要追蹤庫存，請在同一個交易中記錄異動。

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

### 具備樂觀鎖的庫存管理 {#stock-management-with-optimistic-locking}

`decreaseStock` 方法使用樂觀鎖來防止競爭條件。以下為實際實作：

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

**重點摘要：**

- **不使用明確鎖定**（`forUpdate()`）——這就是樂觀鎖
- `WHERE stock >= quantity` 子句確保了原子性
- 若庫存不足，UPDATE 會影響 0 列資料
- 當庫存不足時，該方法會擲出 `InsufficientStockError`
- 條件式更新保護了這項寫入操作。若有其他程式碼可能會調整庫存，請加上資料庫檢查約束（check constraint）。
- 相較於悲觀鎖更簡單，且通常效能更好

## 更新訂單狀態 {#update-order-status}

訂單儲存庫為狀態轉換提供狀態機驗證：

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

**範例中的用法：**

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

## 購物車操作 {#shopping-cart-operations}

購物車儲存庫負責處理新增、更新及管理購物車項目。以下為主要方法：

### 將項目加入購物車 {#add-item-to-cart}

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

### 取得包含商品詳情的購物車 {#get-cart-with-product-details}

注意：購物車項目不儲存價格——價格是透過與 products 資料表 JOIN 取得：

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

**重點摘要：**

- 購物車項目僅儲存 `product_id` 與 `quantity`
- 價格一律透過 JOIN 從 products 資料表取得
- 小計於查詢時計算：`products.price * cart_items.quantity`
- 這可確保購物車永遠反映目前的商品價格

## 展示的關鍵模式 {#key-patterns-demonstrated}

此範例展示了下列可用於正式環境的模式：

1. **樂觀鎖** - `WHERE stock >= quantity` 在不使用明確鎖定的情況下防止超賣
2. **Repository 模式** - 搭配 Zod 驗證，清楚分離資料存取邏輯
3. **狀態機** - 透過驗證明確定義訂單生命週期的有效轉換
4. **原子性交易** - 使用 Kysely 交易確保全有或全無的結帳流程
5. **型別安全** - 透過 Zod 提供的執行期驗證實現完整 TypeScript 型別安全
6. **價格一致性** - 購物車價格一律透過 JOIN 取得，絕不儲存
7. **錯誤處理** - 自訂錯誤型別，例如 `InsufficientStockError` 與 `InvalidStatusTransitionError`

### 外掛強化 {#plugin-enhancements}

您可以透過以下方式強化此範例：

- **自動稽核日誌** - 將 `@kysera/audit` 套用至透過儲存庫執行的寫入操作
- **軟刪除支援** - 對購物車項目或已封存商品使用 `@kysera/soft-delete` 外掛
- **支援外掛的交易** - 使用來自 `@kysera/dal` 的 `withTransaction(executor)` 來傳遞外掛
- **輕量 CQRS 模式** - 結合用於寫入的 Repository 與用於複雜分析的 DAL 查詢

## 可考慮的其他模式 {#additional-patterns-to-consider}

此範例在結構描述中包含了 `inventory_movements` 資料表，但目前尚未使用。對於正式環境系統，您可能會想考慮這些額外模式：

### 使用 `forUpdate()` 的悲觀鎖 {#pessimistic-locking-with-forupdate}

**注意：目前的範例未使用悲觀鎖。** 不過，在樂觀鎖會導致頻繁重試的高競爭情境下，您可以實作：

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

**權衡取捨：**

- ✅ 保證不會發生併發修改
- ✅ 不需要重試邏輯
- ❌ 在高負載下可能造成鎖定競爭
- ❌ 可能影響吞吐量
- ❌ 若未謹慎處理，可能有死結（deadlock）風險

### 庫存異動追蹤 {#inventory-movement-tracking}

**注意：此範例定義了 `inventory_movements` 資料表，但尚未使用。** 為了建立稽核軌跡與庫存對帳，您可以新增：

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

這將為所有庫存變更提供完整的稽核軌跡，方便進行對帳與除錯。

## 執行範例 {#running-the-example}

完整的可執行應用程式位於儲存庫中的
[examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce)。

若要執行此範例：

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

## 相依套件 {#dependencies}

此範例使用下列套件：

**Kysera 套件（實際使用中）：**

- `@kysera/core` - 核心型別、`Executor` 型別與錯誤處理
- `@kysera/infra` - 透過 `checkDatabaseHealth()` 進行健康檢查
- `@kysera/debug` - 透過 `withDebug()` 進行查詢日誌記錄（請參閱 `src/db/connection.ts`）

**Kysera 套件（已列出但目前未使用）：**

- `@kysera/repository` - 未使用（範例採用自訂的儲存庫模式）
- `@kysera/audit` - 尚未使用（規劃中）
- `@kysera/timestamps` - 尚未使用（規劃中）

**其他相依套件：**

- `kysely` - SQL 查詢建構器
- `pg` - PostgreSQL 驅動程式
- `zod` - 執行期驗證

## 儲存庫結構 {#repository-structure}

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
