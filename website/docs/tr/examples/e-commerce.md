---
title: "E-Ticaret"
description: "E-ticaret için karmaşık işlem desenleri"
slug: "/tr/docs/examples/e-commerce"
locale: "tr"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# E-Ticaret Uygulaması {#e-commerce-application}

Karmaşık işlemlere (transaction) sahip canlı ortam e-ticaret sistemleri için gelişmiş desenler.

## Özellikler {#features}

- Karmaşık ACID işlemleri (transactions)
- İyimser kilitleme (optimistic locking) ile stok yönetimi
- Alışveriş sepeti işlemleri
- Sipariş yaşam döngüsü (durum makinesi)
- Stok doğrulaması
- Zod doğrulamalı repository deseni

## Veritabanı Şeması {#database-schema}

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

## Sipariş Durum Makinesi {#order-state-machine}

Sipariş repository'si, sipariş durumu geçişleri için bir durum makinesi uygular:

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

## Ödeme İşlemi (Checkout Transaction) {#checkout-transaction}

Bu PostgreSQL varyantı, sepet satırlarını sahiplenir ve stok kontrolünü siparişle aynı işlem (transaction) içinde yapar. Aritmetik için varsayılan `pg` ondalık gösterimini ve tam sayı sent değerlerini kullanır. Kimliği doğrulanmış kullanıcı kimliğini (user ID) sağlayın. İkinci bir ödeme işlemi aynı sepet satırlarını iki kez satın alamaz. Bir ağ hatasından sonra başarılı bir yanıtı yeniden oynatmak için siparişle birlikte bir idempotency anahtarı da saklayın.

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

### Alternatif: Eklentilerle {#alternative-with-plugins}

`checkout` işlevine üçüncü argüman olarak `[orderAudit(userId, ip)]` geçin. Repository uzantısı, `withTransaction` sonrası da dahil olmak üzere sipariş oluşturmayı kaydeder. Sepete, stoğa ve sipariş satırlarına yapılan doğrudan yazma işlemleri bu uzantıdan geçmez. Stoğu takip etmek için hareketleri aynı işlem içinde kaydedin.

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

### İyimser Kilitleme ile Stok Yönetimi {#stock-management-with-optimistic-locking}

`decreaseStock` yöntemi, yarış koşullarını (race condition) önlemek için iyimser kilitleme kullanır. Gerçek uygulama şu şekildedir:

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

**Temel Noktalar:**

- **Açık kilitleme** (`forUpdate()`) kullanılmaz — bu iyimser kilitlemedir
- `WHERE stock >= quantity` koşulu atomikliği sağlar
- Stok yetersizse UPDATE 0 satırı etkiler
- Stok yetersiz olduğunda yöntem `InsufficientStockError` fırlatır
- Koşullu güncelleme bu yazma işlemini korur. Başka kodlar da stoğu değiştirebiliyorsa veritabanı düzeyinde bir check kısıtlaması (constraint) ekleyin.
- Kötümser kilitlemeye göre daha basittir ve genellikle daha yüksek performanslıdır

## Sipariş Durumunu Güncelleme {#update-order-status}

Sipariş repository'si, durum geçişleri için durum makinesi doğrulaması sağlar:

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

**Örnekten kullanım:**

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

## Alışveriş Sepeti İşlemleri {#shopping-cart-operations}

Sepet repository'si sepet öğelerini ekleme, güncelleme ve yönetme işlemlerini yürütür. Temel yöntemler şunlardır:

### Sepete Ürün Ekleme {#add-item-to-cart}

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

### Ürün Detaylarıyla Sepeti Getirme {#get-cart-with-product-details}

Not: Sepet öğeleri fiyat bilgisi saklamaz — fiyatlar `products` tablosuyla JOIN yapılarak getirilir:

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

**Temel Noktalar:**

- Sepet öğeleri yalnızca `product_id` ve `quantity` saklar
- Fiyatlar her zaman JOIN aracılığıyla `products` tablosundan getirilir
- Ara toplamlar sorgu anında hesaplanır: `products.price * cart_items.quantity`
- Bu sayede sepet her zaman güncel ürün fiyatlarını yansıtır

## Gösterilen Temel Desenler {#key-patterns-demonstrated}

Bu örnek, canlı ortama hazır aşağıdaki desenleri gösterir:

1. **İyimser Kilitleme** - `WHERE stock >= quantity` açık kilitler olmadan fazla satışı önler
2. **Repository Deseni** - Zod doğrulamasıyla veri erişim mantığının temiz bir şekilde ayrılması
3. **Durum Makinesi** - Doğrulamayla birlikte sipariş yaşam döngüsü için açık geçerli geçişler
4. **Atomik İşlemler (Transactions)** - Kysely işlemleri kullanılarak ya hep ya hiç ödeme süreci
5. **Tip Güvenliği** - Zod aracılığıyla çalışma zamanı doğrulamasıyla tam TypeScript tipleri
6. **Fiyat Tutarlılığı** - Sepet fiyatları asla saklanmaz, her zaman JOIN ile getirilir
7. **Hata Yönetimi** - `InsufficientStockError` ve `InvalidStatusTransitionError` gibi özel hata tipleri

### Eklenti İyileştirmeleri {#plugin-enhancements}

Bu örneği şunlarla geliştirebilirsiniz:

- **Otomatik Denetim Günlüğü (Audit Logging)** - Bir repository üzerinden yapılan yazma işlemlerine `@kysera/audit` uygulayın.
- **Geçici Silme (Soft Delete) Desteği** - Sepet öğeleri veya arşivlenmiş ürünler için `@kysera/soft-delete` eklentisini kullanın
- **Eklenti Farkındalıklı İşlemler** - Eklentileri yaymak için `@kysera/dal` içinden `withTransaction(executor)` kullanın
- **CQRS-lite Deseni** - Yazma işlemleri için Repository'yi karmaşık analitikler için DAL sorgularıyla birleştirin

## Göz Önünde Bulundurulabilecek Ek Desenler {#additional-patterns-to-consider}

Örnek, şemada `inventory_movements` tablosunu içerir ancak şu anda kullanmaz. Canlı sistemler için şu ek desenleri göz önünde bulundurmak isteyebilirsiniz:

### `forUpdate()` ile Kötümser Kilitleme {#pessimistic-locking-with-forupdate}

**Not: Mevcut örnek kötümser kilitleme KULLANMAZ.** Ancak iyimser kilitlemenin sık yeniden denemelere yol açtığı yüksek çekişmeli senaryolarda şunu uygulayabilirsiniz:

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

**Ödünleşimler (Trade-offs):**

- ✅ Eşzamanlı değişiklik olmamasını garanti eder
- ✅ Yeniden deneme mantığı gerekmez
- ❌ Yüksek yük altında kilit çekişmesine neden olabilir
- ❌ İşlem hacmini (throughput) etkileyebilir
- ❌ Dikkat edilmezse kilitlenme (deadlock) riski taşır

### Stok Hareketi Takibi {#inventory-movement-tracking}

**Not: Örnek `inventory_movements` tablosunu tanımlar ancak henüz kullanmaz.** Denetim izleri ve stok mutabakatı için şunu ekleyebilirsiniz:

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

Bu, mutabakat ve hata ayıklama için tüm stok değişikliklerinin eksiksiz bir denetim izini sağlar.

## Örneği Çalıştırma {#running-the-example}

Çalıştırılabilir tam uygulama depoda [examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce) konumunda yer alır.

Bu örneği çalıştırmak için:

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

## Bağımlılıklar {#dependencies}

Bu örnek aşağıdaki paketleri kullanır:

**Kysera paketleri (aktif olarak kullanılan):**

- `@kysera/core` - Temel tipler, `Executor` tipi ve hata yönetimi
- `@kysera/infra` - `checkDatabaseHealth()` aracılığıyla sağlık kontrolleri
- `@kysera/debug` - `withDebug()` aracılığıyla sorgu günlüğü (`src/db/connection.ts` dosyasına bakın)

**Kysera paketleri (listelenmiş ancak şu anda kullanılmayan):**

- `@kysera/repository` - Kullanılmıyor (örnek özel repository deseni kullanır)
- `@kysera/audit` - Henüz kullanılmıyor (planlandı)
- `@kysera/timestamps` - Henüz kullanılmıyor (planlandı)

**Diğer bağımlılıklar:**

- `kysely` - SQL sorgu oluşturucu
- `pg` - PostgreSQL sürücüsü
- `zod` - Çalışma zamanı doğrulaması

## Depo Yapısı {#repository-structure}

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
