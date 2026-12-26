---
title: "Eコマース"
description: "Eコマース向けの複雑なトランザクションパターン"
slug: "/ja/docs/examples/e-commerce"
locale: "ja"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# Eコマースアプリケーション {#e-commerce-application}

複雑なトランザクションを伴う本番 Eコマースシステム向けの高度なパターンです。

## 機能 {#features}

- 複雑な ACID トランザクション
- 楽観的ロックによる在庫管理
- ショッピングカート操作
- 注文ライフサイクル（ステートマシン）
- 在庫検証
- Zod 検証を備えたリポジトリパターン

## データベーススキーマ {#database-schema}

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

## 注文ステートマシン {#order-state-machine}

注文リポジトリは、注文ステータス遷移のためのステートマシンを実装しています。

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

## チェックアウトトランザクション {#checkout-transaction}

この PostgreSQL バリアントでは、注文と同じトランザクション内でカート行の確保と在庫確認を行います。デフォルトの `pg` decimal 表現と、計算用の整数セントを使用しています。認証済みのユーザー ID を渡してください。2 回目のチェックアウトで同じカート行が二重に購入されることはありません。ネットワーク障害後に成功レスポンスを再送できるようにするには、べき等キーも注文と一緒に永続化してください。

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

### 代替アプローチ: プラグインの使用 {#alternative-with-plugins}

`checkout` の第 3 引数として `[orderAudit(userId, ip)]` を渡します。リポジトリ拡張は、`withTransaction` の後を含めて注文の作成を記録します。カート、在庫、および注文明細への直接書き込みはこの拡張を通過しません。在庫を追跡するには、同じトランザクション内で在庫移動を記録してください。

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

### 楽観的ロックによる在庫管理 {#stock-management-with-optimistic-locking}

`decreaseStock` メソッドは、競合状態を防ぐために楽観的ロックを使用しています。実際の実装は次のとおりです。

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

**重要なポイント:**

- **明示的なロック**（`forUpdate()`）は使用しません — これが楽観的ロックです
- `WHERE stock >= quantity` 句によって原子性が保証されます
- 在庫が不足している場合、UPDATE の影響行数は 0 になります
- 在庫不足のとき、メソッドは `InsufficientStockError` をスローします
- 条件付き更新がこの書き込みを保護します。他のコードが在庫を調整する可能性がある場合は、データベースの CHECK 制約を追加してください。
- 悲観的ロックよりもシンプルで、多くの場合より高いパフォーマンスを発揮します

## 注文ステータスの更新 {#update-order-status}

注文リポジトリは、ステータス遷移に対するステートマシン検証を提供します。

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

**サンプルでの使用例:**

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

## ショッピングカート操作 {#shopping-cart-operations}

カートリポジトリは、カート商品の追加、更新、管理を処理します。主要なメソッドは次のとおりです。

### カートへの商品追加 {#add-item-to-cart}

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

### 商品詳細付きのカート取得 {#get-cart-with-product-details}

注意: カート項目には価格を保存せず、products テーブルとの JOIN によって価格を取得します。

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

**重要なポイント:**

- カート項目は `product_id` と `quantity` のみを保存します
- 価格は常に JOIN によって products テーブルから取得されます
- 小計はクエリ実行時に計算されます: `products.price * cart_items.quantity`
- これにより、カートには常に最新の商品価格が反映されます

## 示されている主要パターン {#key-patterns-demonstrated}

このサンプルは、本番環境でそのまま使える以下のパターンを示しています。

1. **楽観的ロック** - `WHERE stock >= quantity` により、明示的なロックなしで過剰販売を防止
2. **リポジトリパターン** - Zod 検証を伴うデータアクセスロジックの明確な分離
3. **ステートマシン** - 検証付きの注文ライフサイクルに対する明示的な有効遷移
4. **原子的トランザクション** - Kysely トランザクションを使用したオールオアナッシングのチェックアウト処理
5. **型安全性** - Zod によるランタイム検証を備えた完全な TypeScript 型
6. **価格の一貫性** - カート価格は保存せず、常に JOIN で取得
7. **エラーハンドリング** - `InsufficientStockError` や `InvalidStatusTransitionError` などのカスタムエラー型

### プラグインによる拡張 {#plugin-enhancements}

このサンプルは次のように拡張できます。

- **自動監査ログ** - リポジトリ経由の書き込みに `@kysera/audit` を適用
- **論理削除のサポート** - カート項目やアーカイブ済み商品に `@kysera/soft-delete` プラグインを使用
- **プラグイン対応トランザクション** - プラグインを伝播させるために `@kysera/dal` の `withTransaction(executor)` を使用
- **CQRS-lite パターン** - 書き込みにはリポジトリ、複雑な分析には DAL クエリを組み合わせて使用

## 検討すべき追加パターン {#additional-patterns-to-consider}

このサンプルのスキーマには `inventory_movements` テーブルが含まれていますが、現在のところ使用されていません。本番システムでは、以下の追加パターンの導入を検討できます。

### `forUpdate()` による悲観的ロック {#pessimistic-locking-with-forupdate}

**注意: 現在のサンプルでは悲観的ロックを使用していません。** ただし、楽観的ロックで頻繁にリトライが発生するような高競合シナリオでは、次のように実装できます。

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

**トレードオフ:**

- ✅ 同時変更が発生しないことを保証
- ✅ リトライロジックが不要
- ❌ 高負荷時にロック競合を引き起こす可能性あり
- ❌ スループットに影響する可能性あり
- ❌ 注意しないとデッドロックのリスクあり

### 在庫移動の追跡 {#inventory-movement-tracking}

**注意: このサンプルでは `inventory_movements` テーブルを定義していますが、まだ使用していません。** 監査証跡および在庫照合のために、次を追加できます。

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

これにより、照合やデバッグのためにすべての在庫変動の完全な監査証跡が得られます。

## サンプルの実行 {#running-the-example}

実行可能なアプリケーション全体はリポジトリの [examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce) にあります。

このサンプルを実行するには:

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

## 依存関係 {#dependencies}

このサンプルでは次のパッケージを使用しています。

**Kysera パッケージ（実際に使用中）:**

- `@kysera/core` - コア型、`Executor` 型、およびエラーハンドリング
- `@kysera/infra` - `checkDatabaseHealth()` によるヘルスチェック
- `@kysera/debug` - `withDebug()` によるクエリログ（`src/db/connection.ts` を参照）

**Kysera パッケージ（記載されているが現在は未使用）:**

- `@kysera/repository` - 未使用（サンプルは独自のリポジトリパターンを使用）
- `@kysera/audit` - まだ未使用（計画中）
- `@kysera/timestamps` - まだ未使用（計画中）

**その他の依存関係:**

- `kysely` - SQL クエリビルダー
- `pg` - PostgreSQL ドライバー
- `zod` - ランタイム検証

## リポジトリ構成 {#repository-structure}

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
