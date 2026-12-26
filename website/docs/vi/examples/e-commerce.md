---
title: "Thương mại điện tử"
description: "Các mẫu giao dịch phức tạp cho ứng dụng thương mại điện tử"
slug: "/vi/docs/examples/e-commerce"
locale: "vi"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# Ứng dụng Thương mại điện tử {#e-commerce-application}

Các mẫu thiết kế nâng cao cho hệ thống thương mại điện tử sẵn sàng vận hành thực tế với các giao dịch phức tạp.

## Tính năng {#features}

- Giao dịch ACID phức tạp
- Quản lý tồn kho với khóa lạc quan (optimistic locking)
- Các thao tác giỏ hàng
- Vòng đời đơn hàng (máy trạng thái)
- Xác thực tồn kho
- Repository pattern kết hợp xác thực bằng Zod

## Lược đồ cơ sở dữ liệu {#database-schema}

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

## Máy trạng thái đơn hàng {#order-state-machine}

Order repository triển khai một máy trạng thái (state machine) cho các bước chuyển đổi trạng thái đơn hàng:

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

## Giao dịch thanh toán {#checkout-transaction}

Biến thể PostgreSQL này giữ chỗ các hàng trong giỏ hàng và kiểm tra tồn kho trong cùng một giao dịch với đơn hàng. Nó sử dụng kiểu biểu diễn thập phân mặc định của `pg` và đơn vị cent nguyên cho các phép tính số học. Hãy cung cấp ID người dùng đã xác thực. Lần thanh toán thứ hai sẽ không thể mua lại cùng các hàng trong giỏ hàng đó. Để phát lại phản hồi thành công sau sự cố mạng, hãy lưu thêm một khóa idempotency cùng với đơn hàng.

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

### Phương án thay thế: Sử dụng với plugin {#alternative-with-plugins}

Truyền `[orderAudit(userId, ip)]` làm đối số thứ ba cho `checkout`. Phần mở rộng repository sẽ ghi nhận việc tạo đơn hàng, bao gồm cả sau `withTransaction`. Các thao tác ghi trực tiếp vào giỏ hàng, tồn kho và dòng đơn hàng không đi qua phần mở rộng đó. Để theo dõi tồn kho, hãy ghi nhận các biến động trong cùng giao dịch.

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

### Quản lý tồn kho với khóa lạc quan {#stock-management-with-optimistic-locking}

Phương thức `decreaseStock` sử dụng khóa lạc quan để ngăn chặn điều kiện tranh chấp (race condition). Đây là phần triển khai thực tế:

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

**Điểm chính:**

- **Không sử dụng khóa tường minh** (`forUpdate()`) — đây là khóa lạc quan
- Mệnh đề `WHERE stock >= quantity` đảm bảo tính nguyên tử (atomicity)
- Nếu tồn kho không đủ, câu lệnh UPDATE sẽ tác động lên 0 hàng
- Phương thức ném ra lỗi `InsufficientStockError` khi tồn kho không đủ
- Câu lệnh cập nhật có điều kiện bảo vệ thao tác ghi này. Hãy thêm ràng buộc kiểm tra (check constraint) ở cơ sở dữ liệu nếu các đoạn mã khác có thể điều chỉnh tồn kho.
- Đơn giản hơn và thường đạt hiệu năng cao hơn so với khóa bi quan (pessimistic locking)

## Cập nhật trạng thái đơn hàng {#update-order-status}

Order repository cung cấp cơ chế xác thực máy trạng thái cho các lần chuyển đổi trạng thái:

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

**Cách dùng trong ví dụ:**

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

## Các thao tác giỏ hàng {#shopping-cart-operations}

Cart repository xử lý việc thêm, cập nhật và quản lý các mục trong giỏ hàng. Dưới đây là các phương thức chính:

### Thêm sản phẩm vào giỏ hàng {#add-item-to-cart}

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

### Lấy giỏ hàng kèm chi tiết sản phẩm {#get-cart-with-product-details}

Lưu ý: Các mục trong giỏ hàng không lưu giá — giá được lấy thông qua phép JOIN với bảng sản phẩm (`products`):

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

**Điểm chính:**

- Các mục trong giỏ hàng chỉ lưu `product_id` và `quantity`
- Giá luôn được lấy từ bảng `products` thông qua JOIN
- Tổng phụ được tính tại thời điểm truy vấn: `products.price * cart_items.quantity`
- Điều này đảm bảo giỏ hàng luôn phản ánh đúng giá sản phẩm hiện tại

## Các mẫu thiết kế chính được minh họa {#key-patterns-demonstrated}

Ví dụ này minh họa các mẫu thiết kế sẵn sàng cho môi trường production sau đây:

1. **Khóa lạc quan (Optimistic Locking)** - `WHERE stock >= quantity` ngăn chặn bán quá số lượng tồn mà không cần khóa tường minh
2. **Repository Pattern** - Tách biệt rõ ràng logic truy cập dữ liệu kèm xác thực bằng Zod
3. **Máy trạng thái (State Machine)** - Định nghĩa tường minh các chuyển đổi hợp lệ cho vòng đời đơn hàng kèm xác thực
4. **Giao dịch nguyên tử (Atomic Transactions)** - Quy trình thanh toán tất-cả-hoặc-không-gì-cả bằng giao dịch của Kysely
5. **An toàn kiểu (Type Safety)** - Đầy đủ kiểu TypeScript kèm xác thực tại thời điểm chạy qua Zod
6. **Tính nhất quán về giá** - Giá trong giỏ hàng luôn được lấy qua JOIN, không bao giờ lưu trữ cứng
7. **Xử lý lỗi** - Các kiểu lỗi tùy chỉnh như `InsufficientStockError` và `InvalidStatusTransitionError`

### Cải tiến bằng plugin {#plugin-enhancements}

Bạn có thể nâng cấp ví dụ này với:

- **Ghi nhật ký kiểm toán tự động** - Áp dụng `@kysera/audit` cho các thao tác ghi thực hiện thông qua repository.
- **Hỗ trợ xóa mềm (Soft Delete)** - Dùng plugin `@kysera/soft-delete` cho các mục giỏ hàng hoặc sản phẩm đã lưu trữ
- **Giao dịch nhận biết plugin** - Dùng `withTransaction(executor)` từ `@kysera/dal` để truyền các plugin vào giao dịch
- **Mẫu CQRS-lite** - Kết hợp Repository cho thao tác ghi với truy vấn DAL cho các phân tích phức tạp

## Các mẫu bổ sung cần cân nhắc {#additional-patterns-to-consider}

Ví dụ này có bao gồm bảng `inventory_movements` trong lược đồ nhưng hiện chưa sử dụng đến. Đối với hệ thống production, bạn có thể cân nhắc các mẫu bổ sung sau:

### Khóa bi quan với `forUpdate()` {#pessimistic-locking-with-forupdate}

**Lưu ý: Ví dụ hiện tại KHÔNG sử dụng khóa bi quan.** Tuy nhiên, trong các kịch bản tranh chấp cao khiến khóa lạc quan phải thử lại thường xuyên, bạn có thể triển khai:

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

**Đánh đổi:**

- ✅ Đảm bảo không có sửa đổi đồng thời
- ✅ Không cần logic thử lại (retry)
- ❌ Có thể gây tranh chấp khóa (lock contention) khi tải cao
- ❌ Có thể ảnh hưởng đến thông lượng
- ❌ Nguy cơ deadlock nếu không cẩn thận

### Theo dõi biến động tồn kho {#inventory-movement-tracking}

**Lưu ý: Ví dụ có định nghĩa bảng `inventory_movements` nhưng chưa sử dụng.** Để phục vụ vết kiểm toán và đối soát tồn kho, bạn có thể bổ sung:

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

Cách này sẽ cung cấp đầy đủ nhật ký kiểm toán về mọi thay đổi tồn kho để phục vụ đối soát và gỡ lỗi.

## Chạy ví dụ {#running-the-example}

Ứng dụng đầy đủ có thể chạy được nằm trong repository tại
[examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce).

Để chạy ví dụ này:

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

## Các thư viện phụ thuộc {#dependencies}

Ví dụ này sử dụng các gói sau:

**Các gói Kysera (đang được sử dụng tích cực):**

- `@kysera/core` - Các kiểu cốt lõi, kiểu `Executor` và xử lý lỗi
- `@kysera/infra` - Kiểm tra sức khỏe hệ thống qua `checkDatabaseHealth()`
- `@kysera/debug` - Ghi log truy vấn qua `withDebug()` (xem `src/db/connection.ts`)

**Các gói Kysera (được liệt kê nhưng hiện chưa sử dụng):**

- `@kysera/repository` - Chưa sử dụng (ví dụ dùng repository pattern tùy chỉnh)
- `@kysera/audit` - Chưa sử dụng (đã lên kế hoạch)
- `@kysera/timestamps` - Chưa sử dụng (đã lên kế hoạch)

**Các thư viện phụ thuộc khác:**

- `kysely` - Trình tạo truy vấn SQL
- `pg` - Trình điều khiển PostgreSQL
- `zod` - Xác thực tại thời điểm chạy

## Cấu trúc thư mục {#repository-structure}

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
