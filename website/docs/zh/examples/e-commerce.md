---
title: "电子商务应用"
description: "面向电子商务的复杂事务模式"
slug: "/zh/docs/examples/e-commerce"
locale: "zh"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# 电子商务应用 {#e-commerce-application}

面向生产级电子商务系统的高级复杂事务模式。

## 功能特性 {#features}

- 复杂的 ACID 事务
- 基于乐观锁的库存管理
- 购物车操作
- 订单生命周期（状态机）
- 库存校验
- 结合 Zod 校验的仓储模式

## 数据库模式 {#database-schema}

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

## 订单状态机 {#order-state-machine}

订单仓储实现了一个用于订单状态流转的状态机：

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

## 结账事务 {#checkout-transaction}

这个 PostgreSQL 变体会在创建订单的同一个事务中认领购物车行并检查库存。它使用默认的 `pg` 十进制表示形式和以分为单位的整数进行算术运算。请传入已认证的用户 ID。第二次结账无法重复购买相同的购物车行。若要在网络故障后重放成功响应，还应将幂等键与订单一起持久化。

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

### 替代方案：使用插件 {#alternative-with-plugins}

将 `[orderAudit(userId, ip)]` 作为第三个参数传递给 `checkout`。仓储扩展会记录订单创建，包括在 `withTransaction` 之后的操作。直接对购物车、库存和订单明细表的写入不会经过该扩展。要追踪库存变化，请在同一个事务中记录库存流水。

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

### 基于乐观锁的库存管理 {#stock-management-with-optimistic-locking}

`decreaseStock` 方法使用乐观锁来防止竞态条件。以下是实际实现：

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

**要点：**

- **不使用显式锁**（`forUpdate()`）——这就是乐观锁
- `WHERE stock >= quantity` 子句保证了原子性
- 如果库存不足，UPDATE 影响的行数为 0
- 当库存不足时，该方法会抛出 `InsufficientStockError`
- 条件更新保护了此次写入。如果其他代码也可能调整库存，请添加数据库检查约束（check constraint）
- 比悲观锁更简单，且在多数情况下性能更好

## 更新订单状态 {#update-order-status}

订单仓储为状态流转提供了状态机校验：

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

**示例中的用法：**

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

## 购物车操作 {#shopping-cart-operations}

购物车仓储负责添加、更新和管理购物车商品。以下是核心方法：

### 向购物车添加商品 {#add-item-to-cart}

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

### 获取包含商品详情的购物车 {#get-cart-with-product-details}

注意：购物车条目不存储价格——价格通过与商品表（`products`）进行 JOIN 查询获取：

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

**要点：**

- 购物车条目仅存储 `product_id` 和 `quantity`
- 价格始终通过 JOIN 从商品表中获取
- 小计在查询时实时计算：`products.price * cart_items.quantity`
- 这确保了购物车始终反映当前的商品价格

## 展示的核心模式 {#key-patterns-demonstrated}

本示例展示了以下可用于生产环境的模式：

1. **乐观锁** - `WHERE stock >= quantity` 无需显式加锁即可防止超卖
2. **仓储模式** - 结合 Zod 校验实现清晰的数据访问逻辑分层
3. **状态机** - 为订单生命周期显式定义合法流转并进行校验
4. **原子事务** - 使用 Kysely 事务实现“全有或全无”的结账流程
5. **类型安全** - 完整的 TypeScript 类型，配合 Zod 运行时校验
6. **价格一致性** - 购物车价格始终通过 JOIN 获取，绝不冗余存储
7. **错误处理** - 自定义错误类型，如 `InsufficientStockError` 和 `InvalidStatusTransitionError`

### 插件增强 {#plugin-enhancements}

你可以通过以下方式增强此示例：

- **自动审计日志** - 将 `@kysera/audit` 应用于通过仓储执行的写入操作
- **软删除支持** - 对购物车条目或已归档商品使用 `@kysera/soft-delete` 插件
- **插件感知事务** - 使用 `@kysera/dal` 中的 `withTransaction(executor)` 来传播插件
- **轻量级 CQRS 模式** - 将用于写入的仓储与用于复杂分析的 DAL 查询相结合

## 其他值得考虑的模式 {#additional-patterns-to-consider}

本示例在数据库模式中包含了 `inventory_movements` 表，但目前尚未使用它。对于生产系统，你可能还需要考虑以下附加模式：

### 使用 `forUpdate()` 的悲观锁 {#pessimistic-locking-with-forupdate}

**注意：当前示例未使用悲观锁。** 但是，在乐观锁导致频繁重试的高竞争场景下，你可以这样实现：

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

**权衡取舍：**

- ✅ 保证不会发生并发修改
- ✅ 无需重试逻辑
- ❌ 在高负载下可能导致锁竞争
- ❌ 可能影响吞吐量
- ❌ 若处理不当存在死锁风险

### 库存流水追踪 {#inventory-movement-tracking}

**注意：示例定义了 `inventory_movements` 表，但尚未启用。** 为了实现审计追踪和库存对账，你可以添加：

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

这将为所有库存变更提供完整的审计追踪，便于对账与调试。

## 运行示例 {#running-the-example}

完整的可运行应用位于仓库中的
[examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce)。

运行此示例：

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

## 依赖项 {#dependencies}

本示例使用了以下包：

**Kysera 包（实际使用中）：**

- `@kysera/core` - 核心类型、`Executor` 类型以及错误处理
- `@kysera/infra` - 通过 `checkDatabaseHealth()` 进行健康检查
- `@kysera/debug` - 通过 `withDebug()` 记录查询日志（参见 `src/db/connection.ts`）

**Kysera 包（已列出但当前未使用）：**

- `@kysera/repository` - 未使用（示例采用自定义仓储模式）
- `@kysera/audit` - 暂未使用（计划中）
- `@kysera/timestamps` - 暂未使用（计划中）

**其他依赖项：**

- `kysely` - SQL 查询构建器
- `pg` - PostgreSQL 驱动
- `zod` - 运行时校验

## 仓库结构 {#repository-structure}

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
