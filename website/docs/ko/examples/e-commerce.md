---
title: "이커머스"
description: "이커머스를 위한 복잡한 트랜잭션 패턴"
slug: "/ko/docs/examples/e-commerce"
locale: "ko"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# 이커머스 애플리케이션 {#e-commerce-application}

복잡한 트랜잭션을 포함한 프로덕션 이커머스 시스템을 위한 고급 패턴입니다.

## 주요 기능 {#features}

- 복잡한 ACID 트랜잭션
- 낙관적 잠금(optimistic locking)을 활용한 재고 관리
- 장바구니 작업
- 주문 수명 주기 (상태 머신)
- 재고 검증
- Zod 검증을 결합한 Repository 패턴

## 데이터베이스 스키마 {#database-schema}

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

## 주문 상태 머신 {#order-state-machine}

주문 리포지토리는 주문 상태 전이를 위한 상태 머신을 구현합니다:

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

## 결제(Checkout) 트랜잭션 {#checkout-transaction}

이 PostgreSQL 변형은 주문과 동일한 트랜잭션 내에서 장바구니 행을 점유하고 재고를 확인합니다. 기본 `pg` decimal 표현과 산술 연산용 정수 센트(cents)를 사용합니다. 인증된 사용자 ID를 전달하세요. 두 번째 결제 시도는 동일한 장바구니 행을 중복 구매할 수 없습니다. 네트워크 실패 후 성공 응답을 재전송하려면 주문과 함께 멱등성 키(idempotency key)도 영속화하세요.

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

### 대안: 플러그인과 함께 사용하기 {#alternative-with-plugins}

`checkout`의 세 번째 인자로 `[orderAudit(userId, ip)]`를 전달하세요. 리포지토리 확장은 `withTransaction` 이후를 포함해 주문 생성을 기록합니다. 장바구니, 재고 및 주문 항목에 대한 직접 쓰기는 해당 확장을 거치지 않습니다. 재고를 추적하려면 동일한 트랜잭션 내에서 재고 이동을 기록하세요.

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

### 낙관적 잠금을 사용한 재고 관리 {#stock-management-with-optimistic-locking}

`decreaseStock` 메서드는 경쟁 조건(race condition)을 방지하기 위해 낙관적 잠금을 사용합니다. 실제 구현은 다음과 같습니다:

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

**핵심 포인트:**

- **명시적 잠금**(`forUpdate()`)을 사용하지 않습니다 — 낙관적 잠금 방식입니다
- `WHERE stock >= quantity` 절이 원자성을 보장합니다
- 재고가 부족하면 UPDATE는 0개 행에 영향을 미칩니다
- 재고가 부족할 경우 메서드는 `InsufficientStockError`를 발생시킵니다
- 조건부 업데이트가 이 쓰기 작업을 보호합니다. 다른 코드에서도 재고를 조정할 수 있다면 데이터베이스 check 제약 조건을 추가하세요.
- 비관적 잠금(pessimistic locking)보다 단순하며 종종 더 뛰어난 성능을 제공합니다

## 주문 상태 업데이트 {#update-order-status}

주문 리포지토리는 상태 전이에 대한 상태 머신 검증을 제공합니다:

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

**예제에서의 사용법:**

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

## 장바구니 작업 {#shopping-cart-operations}

장바구니 리포지토리는 장바구니 항목의 추가, 수정 및 관리를 처리합니다. 주요 메서드는 다음과 같습니다:

### 장바구니에 항목 추가 {#add-item-to-cart}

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

### 상품 상세 정보와 함께 장바구니 조회 {#get-cart-with-product-details}

참고: 장바구니 항목에는 가격을 저장하지 않으며, 상품 테이블과의 JOIN을 통해 가격을 조회합니다:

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

**핵심 포인트:**

- 장바구니 항목에는 `product_id`와 `quantity`만 저장합니다
- 가격은 항상 JOIN을 통해 상품 테이블에서 조회합니다
- 소계(subtotal)는 쿼리 시점에 계산합니다: `products.price * cart_items.quantity`
- 이를 통해 장바구니가 항상 최신 상품 가격을 반영하도록 보장합니다

## 시연된 핵심 패턴 {#key-patterns-demonstrated}

이 예제는 다음과 같은 프로덕션 수준의 패턴을 보여줍니다:

1. **낙관적 잠금** - `WHERE stock >= quantity`를 통해 명시적 잠금 없이 초과 판매 방지
2. **Repository 패턴** - Zod 검증을 결합한 깔끔한 데이터 접근 로직 분리
3. **상태 머신** - 검증이 포함된 명시적이고 유효한 주문 수명 주기 상태 전이
4. **원자적 트랜잭션** - Kysely 트랜잭션을 사용한 전부 아니면 전무(all-or-nothing) 결제 프로세스
5. **타입 안전성** - Zod를 통한 런타임 검증과 완전한 TypeScript 타입 지원
6. **가격 일관성** - 장바구니 가격은 저장하지 않고 항상 JOIN으로 조회
7. **에러 처리** - `InsufficientStockError` 및 `InvalidStatusTransitionError`와 같은 커스텀 에러 타입

### 플러그인으로 확장하기 {#plugin-enhancements}

이 예제는 다음과 같이 확장할 수 있습니다:

- **자동 감사 로깅** - 리포지토리를 통해 수행되는 쓰기에 `@kysera/audit` 적용
- **소프트 삭제 지원** - 장바구니 항목이나 보관된 상품에 `@kysera/soft-delete` 플러그인 사용
- **플러그인 인식 트랜잭션** - `@kysera/dal`의 `withTransaction(executor)`를 사용하여 플러그인 전파
- **CQRS-lite 패턴** - 쓰기에는 Repository를, 복잡한 분석에는 DAL 쿼리를 결합

## 추가로 고려할 만한 패턴 {#additional-patterns-to-consider}

이 예제의 스키마에는 `inventory_movements` 테이블이 포함되어 있지만 현재는 사용하지 않고 있습니다. 프로덕션 시스템에서는 다음 추가 패턴을 고려해 볼 수 있습니다:

### `forUpdate()`를 사용한 비관적 잠금 {#pessimistic-locking-with-forupdate}

**참고: 현재 예제는 비관적 잠금을 사용하지 않습니다.** 하지만 경합이 높아 낙관적 잠금으로 인해 재시도가 빈번히 발생하는 시나리오에서는 다음과 같이 구현할 수 있습니다:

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

**장단점:**

- ✅ 동시 수정을 확실하게 방지
- ✅ 재시도 로직이 필요 없음
- ❌ 높은 부하에서 잠금 경합을 유발할 수 있음
- ❌ 처리량(throughput)에 영향을 줄 수 있음
- ❌ 주의하지 않으면 데드락 위험 존재

### 재고 이동 추적 {#inventory-movement-tracking}

**참고: 이 예제는 `inventory_movements` 테이블을 정의하지만 아직 사용하지는 않습니다.** 감사 추적과 재고 대사를 위해 다음을 추가할 수 있습니다:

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

이를 통해 대사 및 디버깅을 위한 모든 재고 변경 이력의 완전한 감사 추적을 제공할 수 있습니다.

## 예제 실행하기 {#running-the-example}

실행 가능한 전체 애플리케이션은 리포지토리의 [examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce)에 있습니다.

이 예제를 실행하려면:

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

## 의존성 {#dependencies}

이 예제는 다음 패키지를 사용합니다:

**Kysera 패키지 (실제 사용 중):**

- `@kysera/core` - 코어 타입, `Executor` 타입 및 에러 처리
- `@kysera/infra` - `checkDatabaseHealth()`를 통한 헬스 체크
- `@kysera/debug` - `withDebug()`를 통한 쿼리 로깅 (`src/db/connection.ts` 참고)

**Kysera 패키지 (목록에 있으나 현재 미사용):**

- `@kysera/repository` - 미사용 (예제에서는 커스텀 리포지토리 패턴 사용)
- `@kysera/audit` - 아직 미사용 (예정)
- `@kysera/timestamps` - 아직 미사용 (예정)

**기타 의존성:**

- `kysely` - SQL 쿼리 빌더
- `pg` - PostgreSQL 드라이버
- `zod` - 런타임 검증

## 리포지토리 구조 {#repository-structure}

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
