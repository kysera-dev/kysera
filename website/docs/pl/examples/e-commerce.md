---
title: "Aplikacja e-commerce"
description: "Złożone wzorce transakcji dla systemów e-commerce"
slug: "/pl/docs/examples/e-commerce"
locale: "pl"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# Aplikacja e-commerce {#e-commerce-application}

Zaawansowane wzorce dla produkcyjnych systemów e-commerce ze złożonymi transakcjami.

## Funkcjonalności {#features}

- Złożone transakcje ACID
- Zarządzanie stanami magazynowymi z optymistycznym blokowaniem
- Operacje na koszyku zakupowym
- Cykl życia zamówienia (maszyna stanów)
- Walidacja stanów magazynowych
- Wzorzec repozytorium z walidacją Zod

## Schemat bazy danych {#database-schema}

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

## Maszyna stanów zamówienia {#order-state-machine}

Repozytorium zamówień implementuje maszynę stanów dla przejść statusów zamówienia:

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

## Transakcja finalizacji zamówienia (checkout) {#checkout-transaction}

Ten wariant dla PostgreSQL rezerwuje wiersze koszyka i sprawdza stan magazynowy w tej samej transakcji co zamówienie. Wykorzystuje domyślną reprezentację dziesiętną `pg` oraz całkowite liczby groszy/centów do obliczeń arytmetycznych. Przekaż uwierzytelnione ID użytkownika. Kolejna próba finalizacji nie może zakupić tych samych wierszy koszyka po raz drugi. Aby móc ponowić poprawną odpowiedź po błędzie sieciowym, zapisz wraz z zamówieniem także klucz idempotencji.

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

### Alternatywa: z wtyczkami {#alternative-with-plugins}

Przekaż `[orderAudit(userId, ip)]` jako trzeci argument do `checkout`. Rozszerzenie repozytorium rejestruje utworzenie zamówienia, w tym również po `withTransaction`. Bezpośrednie zapisy do koszyka, stanów magazynowych oraz pozycji zamówienia nie przechodzą przez to rozszerzenie. Aby śledzić stany magazynowe, zapisuj ruchy magazynowe w tej samej transakcji.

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

### Zarządzanie stanami magazynowymi z optymistycznym blokowaniem {#stock-management-with-optimistic-locking}

Metoda `decreaseStock` używa optymistycznego blokowania, aby zapobiegać sytuacjom wyścigu. Oto faktyczna implementacja:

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

**Kluczowe punkty:**

- **Brak jawnego blokowania** (`forUpdate()`) — jest to blokowanie optymistyczne
- Klauzula `WHERE stock >= quantity` zapewnia atomowość
- Jeśli stan magazynowy jest niewystarczający, UPDATE modyfikuje 0 wierszy
- Metoda rzuca `InsufficientStockError`, gdy stan magazynowy jest niewystarczający
- Warunkowa aktualizacja chroni ten zapis. Dodaj ograniczenie `CHECK` w bazie danych, jeśli inny kod może modyfikować stany magazynowe.
- Prostsze i często bardziej wydajne niż blokowanie pesymistyczne

## Aktualizacja statusu zamówienia {#update-order-status}

Repozytorium zamówień zapewnia walidację maszyny stanów dla przejść między statusami:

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

**Użycie z przykładu:**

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

## Operacje na koszyku zakupowym {#shopping-cart-operations}

Repozytorium koszyka obsługuje dodawanie, aktualizowanie i zarządzanie elementami koszyka. Oto kluczowe metody:

### Dodawanie produktu do koszyka {#add-item-to-cart}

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

### Pobieranie koszyka ze szczegółami produktów {#get-cart-with-product-details}

Uwaga: elementy koszyka nie przechowują ceny — ceny są pobierane poprzez JOIN z tabelą produktów:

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

**Kluczowe punkty:**

- Elementy koszyka przechowują wyłącznie `product_id` oraz `quantity`
- Ceny są zawsze pobierane z tabeli produktów za pomocą JOIN
- Sumy częściowe są obliczane w czasie zapytania: `products.price * cart_items.quantity`
- Zapewnia to, że koszyk zawsze odzwierciedla aktualne ceny produktów

## Zademonstrowane kluczowe wzorce {#key-patterns-demonstrated}

Ten przykład demonstruje następujące wzorce gotowe do użycia produkcyjnego:

1. **Optymistyczne blokowanie** — `WHERE stock >= quantity` zapobiega nadmiernej sprzedaży bez jawnych blokad
2. **Wzorzec repozytorium** — przejrzysty podział logiki dostępu do danych z walidacją Zod
3. **Maszyna stanów** — jawne dozwolone przejścia w cyklu życia zamówienia wraz z walidacją
4. **Atomowe transakcje** — proces finalizacji zamówienia typu „wszystko albo nic” z użyciem transakcji Kysely
5. **Bezpieczeństwo typów** — pełne typy TypeScript z walidacją w czasie wykonywania przez Zod
6. **Spójność cen** — ceny w koszyku są zawsze pobierane przez JOIN, nigdy przechowywane lokalnie
7. **Obsługa błędów** — niestandardowe typy błędów, takie jak `InsufficientStockError` i `InvalidStatusTransitionError`

### Rozszerzenia za pomocą wtyczek {#plugin-enhancements}

Możesz wzbogacić ten przykład o:

- **Automatyczne rejestrowanie audytu** — zastosuj `@kysera/audit` do zapisów wykonywanych przez repozytorium.
- **Obsługa miękkiego usuwania (soft delete)** — użyj wtyczki `@kysera/soft-delete` dla elementów koszyka lub zarchiwizowanych produktów
- **Transakcje świadome wtyczek** — użyj `withTransaction(executor)` z `@kysera/dal`, aby propagować wtyczki
- **Wzorzec CQRS-lite** — połącz repozytorium do zapisów z zapytaniami DAL do złożonej analityki

## Dodatkowe wzorce warte rozważenia {#additional-patterns-to-consider}

Przykład zawiera w schemacie tabelę `inventory_movements`, ale obecnie z niej nie korzysta. W systemach produkcyjnych warto rozważyć następujące dodatkowe wzorce:

### Pesymistyczne blokowanie za pomocą `forUpdate()` {#pessimistic-locking-with-forupdate}

**Uwaga: obecny przykład NIE używa blokowania pesymistycznego.** Jednak w scenariuszach o wysokim współbieżnym obciążeniu, gdzie optymistyczne blokowanie prowadzi do częstych ponowień, możesz zaimplementować:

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

**Kompromisy:**

- ✅ Gwarantuje brak równoczesnych modyfikacji
- ✅ Brak konieczności implementacji logiki ponowień
- ❌ Może powodować rywalizację o blokady przy dużym obciążeniu
- ❌ Może obniżać przepustowość
- ❌ Ryzyko zakleszczeń (deadlocków) przy braku ostrożności

### Śledzenie ruchów magazynowych {#inventory-movement-tracking}

**Uwaga: przykład definiuje tabelę `inventory_movements`, ale jeszcze z niej nie korzysta.** Aby uzyskać ścieżki audytu i możliwość uzgadniania stanów magazynowych, warto dodać:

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

Zapewniłoby to pełną ścieżkę audytu wszystkich zmian stanów magazynowych na potrzeby uzgodnień i debugowania.

## Uruchamianie przykładu {#running-the-example}

Pełna działająca aplikacja znajduje się w repozytorium pod adresem
[examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce).

Aby uruchomić ten przykład:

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

## Zależności {#dependencies}

Ten przykład korzysta z następujących pakietów:

**Pakiety Kysera (aktywnie używane):**

- `@kysera/core` — podstawowe typy, typ `Executor` oraz obsługa błędów
- `@kysera/infra` — sprawdzanie kondycji (health checks) za pomocą `checkDatabaseHealth()`
- `@kysera/debug` — logowanie zapytań przez `withDebug()` (zobacz `src/db/connection.ts`)

**Pakiety Kysera (wymienione, ale obecnie nieużywane):**

- `@kysera/repository` — nieużywany (przykład stosuje własny wzorzec repozytorium)
- `@kysera/audit` — jeszcze nieużywany (planowany)
- `@kysera/timestamps` — jeszcze nieużywany (planowany)

**Pozostałe zależności:**

- `kysely` — kreator zapytań SQL
- `pg` — sterownik PostgreSQL
- `zod` — walidacja w czasie wykonywania

## Struktura repozytorium {#repository-structure}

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
