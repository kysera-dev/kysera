---
title: "E-Commerce"
description: "Pola transaksi kompleks untuk e-commerce"
slug: "/id/docs/examples/e-commerce"
locale: "id"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# Aplikasi E-Commerce {#e-commerce-application}

Pola lanjutan untuk sistem e-commerce produksi dengan transaksi yang kompleks.

## Fitur {#features}

- Transaksi ACID yang kompleks
- Manajemen inventaris dengan optimistic locking
- Operasi keranjang belanja
- Siklus hidup pesanan (state machine)
- Validasi stok
- Pola repositori dengan validasi Zod

## Skema Basis Data {#database-schema}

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

## State Machine Pesanan {#order-state-machine}

Repositori pesanan mengimplementasikan state machine untuk transisi status pesanan:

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

## Transaksi Checkout {#checkout-transaction}

Varian PostgreSQL ini mengklaim baris keranjang dan memeriksa stok dalam transaksi yang sama dengan pesanan. Varian ini menggunakan representasi desimal bawaan `pg` dan sen bilangan bulat untuk aritmetika. Sertakan ID pengguna yang terautentikasi. Checkout kedua tidak dapat membeli baris keranjang yang sama dua kali. Untuk memutar ulang respons yang berhasil setelah kegagalan jaringan, simpan juga kunci idempotensi bersama pesanan.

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

### Alternatif: Dengan Plugin {#alternative-with-plugins}

Berikan `[orderAudit(userId, ip)]` sebagai argumen ketiga ke `checkout`. Ekstensi repositori mencatat pembuatan pesanan, termasuk setelah `withTransaction`. Penulisan langsung ke keranjang, stok, dan baris pesanan tidak melewati ekstensi tersebut. Untuk melacak inventaris, catat pergerakan dalam transaksi yang sama.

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

### Manajemen Stok dengan Optimistic Locking {#stock-management-with-optimistic-locking}

Metode `decreaseStock` menggunakan optimistic locking untuk mencegah race condition. Berikut adalah implementasi sebenarnya:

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

**Poin Penting:**

- **Tidak ada penguncian eksplisit** (`forUpdate()`) yang digunakan - ini adalah optimistic locking
- Klausa `WHERE stock >= quantity` memastikan atomisitas
- Jika stok tidak mencukupi, UPDATE memengaruhi 0 baris
- Metode ini melempar `InsufficientStockError` ketika stok tidak mencukupi
- Pembaruan bersyarat melindungi penulisan ini. Tambahkan constraint pemeriksaan di basis data jika kode lain dapat menyesuaikan stok.
- Lebih sederhana dan sering kali lebih berkinerja dibandingkan pessimistic locking

## Perbarui Status Pesanan {#update-order-status}

Repositori pesanan menyediakan validasi state machine untuk transisi status:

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

**Penggunaan dari contoh:**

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

## Operasi Keranjang Belanja {#shopping-cart-operations}

Repositori keranjang menangani penambahan, pembaruan, dan pengelolaan item keranjang. Berikut adalah metode utamanya:

### Tambah Item ke Keranjang {#add-item-to-cart}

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

### Dapatkan Keranjang dengan Detail Produk {#get-cart-with-product-details}

Catatan: Item keranjang tidak menyimpan harga - harga diambil melalui JOIN dengan tabel produk:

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

**Poin Penting:**

- Item keranjang hanya menyimpan `product_id` dan `quantity`
- Harga selalu diambil dari tabel produk melalui JOIN
- Subtotal dihitung pada waktu kueri: `products.price * cart_items.quantity`
- Hal ini memastikan keranjang selalu mencerminkan harga produk terkini

## Pola Utama yang Didemonstrasikan {#key-patterns-demonstrated}

Contoh ini mendemonstrasikan pola-pola siap produksi berikut:

1. **Optimistic Locking** - `WHERE stock >= quantity` mencegah penjualan berlebih tanpa kunci eksplisit
2. **Pola Repositori** - Pemisahan logika akses data yang rapi dengan validasi Zod
3. **State Machine** - Transisi valid yang eksplisit untuk siklus hidup pesanan disertai validasi
4. **Transaksi Atomik** - Proses checkout all-or-nothing menggunakan transaksi Kysely
5. **Keamanan Tipe** - Tipe TypeScript penuh dengan validasi runtime melalui Zod
6. **Konsistensi Harga** - Harga keranjang selalu diambil melalui JOIN, tidak pernah disimpan
7. **Penanganan Kesalahan** - Tipe kesalahan kustom seperti `InsufficientStockError` dan `InvalidStatusTransitionError`

### Peningkatan dengan Plugin {#plugin-enhancements}

Anda dapat menyempurnakan contoh ini dengan:

- **Pencatatan Audit Otomatis** - Terapkan `@kysera/audit` pada penulisan yang dilakukan melalui repositori.
- **Dukungan Soft Delete** - Gunakan plugin `@kysera/soft-delete` untuk item keranjang atau produk yang diarsipkan
- **Transaksi Sadar-Plugin** - Gunakan `withTransaction(executor)` dari `@kysera/dal` untuk meneruskan plugin
- **Pola CQRS-lite** - Gabungkan Repositori untuk penulisan dengan kueri DAL untuk analitik kompleks

## Pola Tambahan untuk Dipertimbangkan {#additional-patterns-to-consider}

Contoh ini menyertakan tabel `inventory_movements` dalam skema namun belum menggunakannya saat ini. Untuk sistem produksi, Anda mungkin ingin mempertimbangkan pola tambahan berikut:

### Pessimistic Locking dengan `forUpdate()` {#pessimistic-locking-with-forupdate}

**Catatan: Contoh saat ini TIDAK menggunakan pessimistic locking.** Namun, untuk skenario dengan kontensi tinggi di mana optimistic locking menyebabkan percobaan ulang yang sering, Anda dapat mengimplementasikan:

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

**Pertimbangan:**

- ✅ Menjamin tidak ada modifikasi bersamaan
- ✅ Tidak memerlukan logika percobaan ulang
- ❌ Dapat menyebabkan kontensi kunci di bawah beban tinggi
- ❌ Dapat memengaruhi throughput
- ❌ Risiko deadlock jika tidak berhati-hati

### Pelacakan Pergerakan Inventaris {#inventory-movement-tracking}

**Catatan: Contoh mendefinisikan tabel `inventory_movements` namun belum menggunakannya.** Untuk jejak audit dan rekonsiliasi inventaris, Anda dapat menambahkan:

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

Hal ini akan menyediakan jejak audit lengkap atas seluruh perubahan inventaris untuk keperluan rekonsiliasi dan debugging.

## Menjalankan Contoh {#running-the-example}

Aplikasi lengkap yang dapat dijalankan berada di repositori pada
[examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce).

Untuk menjalankan contoh ini:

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

## Dependensi {#dependencies}

Contoh ini menggunakan paket-paket berikut:

**Paket Kysera (digunakan secara aktif):**

- `@kysera/core` - Tipe inti, tipe `Executor`, dan penanganan kesalahan
- `@kysera/infra` - Pemeriksaan kesehatan melalui `checkDatabaseHealth()`
- `@kysera/debug` - Pencatatan kueri melalui `withDebug()` (lihat `src/db/connection.ts`)

**Paket Kysera (terdaftar namun belum digunakan saat ini):**

- `@kysera/repository` - Tidak digunakan (contoh menggunakan pola repositori kustom)
- `@kysera/audit` - Belum digunakan (direncanakan)
- `@kysera/timestamps` - Belum digunakan (direncanakan)

**Dependensi lainnya:**

- `kysely` - Pembangun kueri SQL
- `pg` - Driver PostgreSQL
- `zod` - Validasi runtime

## Struktur Repositori {#repository-structure}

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
