---
title: E-Commerce
description: Complex transaction patterns for e-commerce
---

# E-Commerce Application {#e-commerce-application}

Advanced patterns for production e-commerce systems with complex transactions.

## Features {#features}

- Complex ACID transactions
- Inventory management with optimistic locking
- Shopping cart operations
- Order lifecycle (state machine)
- Stock validation
- Repository pattern with Zod validation

## Database Schema {#database-schema}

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

## Order State Machine {#order-state-machine}

The order repository implements a state machine for order status transitions:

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

## Checkout Transaction {#checkout-transaction}

This PostgreSQL variant claims cart rows and checks stock in the same transaction as the order. It uses the default `pg` decimal representation and integer cents for arithmetic. Supply the authenticated user ID. A second checkout cannot purchase the same cart rows twice. To replay a successful response after a network failure, also persist an idempotency key with the order.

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

### Alternative: With Plugins {#alternative-with-plugins}

Pass `[orderAudit(userId, ip)]` as the third argument to `checkout`. The repository extension records order creation, including after `withTransaction`. Direct writes to the cart, stock and order lines do not pass through that extension. To track inventory, record movements in the same transaction.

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

### Stock Management with Optimistic Locking {#stock-management-with-optimistic-locking}

The `decreaseStock` method uses optimistic locking to prevent race conditions. This is the actual implementation:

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

**Key Points:**

- **No explicit locking** (`forUpdate()`) is used - this is optimistic locking
- The `WHERE stock >= quantity` clause ensures atomicity
- If stock is insufficient, the UPDATE affects 0 rows
- The method throws `InsufficientStockError` when stock is insufficient
- The conditional update protects this write. Add a database check constraint if other code can adjust stock.
- Simpler and often more performant than pessimistic locking

## Update Order Status {#update-order-status}

The order repository provides state machine validation for status transitions:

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

**Usage from the example:**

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

## Shopping Cart Operations {#shopping-cart-operations}

The cart repository handles adding, updating, and managing cart items. Here are the key methods:

### Add Item to Cart {#add-item-to-cart}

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

### Get Cart with Product Details {#get-cart-with-product-details}

Note: The cart items don't store price - prices are fetched via JOIN with products table:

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

**Key Points:**

- Cart items only store `product_id` and `quantity`
- Prices are always fetched from the products table via JOIN
- Subtotals are calculated at query time: `products.price * cart_items.quantity`
- This ensures cart always reflects current product prices

## Key Patterns Demonstrated {#key-patterns-demonstrated}

This example demonstrates the following production-ready patterns:

1. **Optimistic Locking** - `WHERE stock >= quantity` prevents overselling without explicit locks
2. **Repository Pattern** - Clean separation of data access logic with Zod validation
3. **State Machine** - Explicit valid transitions for order lifecycle with validation
4. **Atomic Transactions** - All-or-nothing checkout process using Kysely transactions
5. **Type Safety** - Full TypeScript types with runtime validation via Zod
6. **Price Consistency** - Cart prices are always fetched via JOIN, never stored
7. **Error Handling** - Custom error types like `InsufficientStockError` and `InvalidStatusTransitionError`

### Plugin Enhancements {#plugin-enhancements}

You can enhance this example with:

- **Automatic Audit Logging** - Apply `@kysera/audit` to writes made through a repository.
- **Soft Delete Support** - Use `@kysera/soft-delete` plugin for cart items or archived products
- **Plugin-Aware Transactions** - Use `withTransaction(executor)` from `@kysera/dal` to propagate plugins
- **CQRS-lite Pattern** - Combine Repository for writes with DAL queries for complex analytics

## Additional Patterns to Consider {#additional-patterns-to-consider}

The example includes the `inventory_movements` table in the schema but doesn't currently use it. For production systems, you may want to consider these additional patterns:

### Pessimistic Locking with `forUpdate()` {#pessimistic-locking-with-forupdate}

**Note: The current example does NOT use pessimistic locking.** However, for high-contention scenarios where optimistic locking leads to frequent retries, you could implement:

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

**Trade-offs:**

- ✅ Guarantees no concurrent modifications
- ✅ No retry logic needed
- ❌ Can cause lock contention under high load
- ❌ May impact throughput
- ❌ Risk of deadlocks if not careful

### Inventory Movement Tracking {#inventory-movement-tracking}

**Note: The example defines `inventory_movements` table but doesn't use it yet.** For audit trails and inventory reconciliation, you would add:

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

This would provide a complete audit trail of all inventory changes for reconciliation and debugging.

## Running the Example {#running-the-example}

The full runnable application lives in the repository at
[examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce).

To run this example:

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

## Dependencies {#dependencies}

This example uses the following packages:

**Kysera packages (actively used):**

- `@kysera/core` - Core types, `Executor` type, and error handling
- `@kysera/infra` - Health checks via `checkDatabaseHealth()`
- `@kysera/debug` - Query logging via `withDebug()` (see `src/db/connection.ts`)

**Kysera packages (listed but not currently used):**

- `@kysera/repository` - Not used (example uses custom repository pattern)
- `@kysera/audit` - Not used yet (planned)
- `@kysera/timestamps` - Not used yet (planned)

**Other dependencies:**

- `kysely` - SQL query builder
- `pg` - PostgreSQL driver
- `zod` - Runtime validation

## Repository Structure {#repository-structure}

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
