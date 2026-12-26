---
title: "E-Commerce"
description: "Komplexe Transaktionsmuster für E-Commerce"
slug: "/de/docs/examples/e-commerce"
locale: "de"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# E-Commerce-Anwendung {#e-commerce-application}

Fortgeschrittene Muster für produktive E-Commerce-Systeme mit komplexen Transaktionen.

## Funktionen {#features}

- Komplexe ACID-Transaktionen
- Bestandsverwaltung mit optimistischem Locking
- Warenkorb-Operationen
- Bestelllebenszyklus (Zustandsautomat)
- Bestandsprüfung
- Repository-Muster mit Zod-Validierung

## Datenbankschema {#database-schema}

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

## Bestell-Zustandsautomat {#order-state-machine}

Das Bestell-Repository implementiert einen Zustandsautomaten für Übergänge des Bestellstatus:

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

## Checkout-Transaktion {#checkout-transaction}

Diese PostgreSQL-Variante beansprucht Warenkorbzeilen und prüft den Bestand in derselben Transaktion wie die Bestellung. Sie nutzt die standardmäßige `pg`-Dezimaldarstellung sowie ganzzahlige Cent-Beträge für Berechnungen. Übergeben Sie die authentifizierte Benutzer-ID. Ein zweiter Checkout kann dieselben Warenkorbzeilen nicht doppelt kaufen. Um eine erfolgreiche Antwort nach einem Netzwerkfehler erneut auszuliefern, speichern Sie zusätzlich einen Idempotenzschlüssel zusammen mit der Bestellung.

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

### Alternative: Mit Plugins {#alternative-with-plugins}

Übergeben Sie `[orderAudit(userId, ip)]` als drittes Argument an `checkout`. Die Repository-Erweiterung protokolliert die Bestellerstellung, auch nach `withTransaction`. Direkte Schreibvorgänge auf Warenkorb, Bestand und Bestellpositionen laufen nicht über diese Erweiterung. Um den Bestand nachzuverfolgen, erfassen Sie Bestandsbewegungen in derselben Transaktion.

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

### Bestandsverwaltung mit optimistischem Locking {#stock-management-with-optimistic-locking}

Die Methode `decreaseStock` verwendet optimistisches Locking, um Race Conditions zu verhindern. Dies ist die tatsächliche Implementierung:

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

**Wichtige Punkte:**

- Es wird **kein explizites Locking** (`forUpdate()`) verwendet — dies ist optimistisches Locking
- Die Klausel `WHERE stock >= quantity` stellt Atomarität sicher
- Reicht der Bestand nicht aus, betrifft das `UPDATE` 0 Zeilen
- Bei unzureichendem Bestand wirft die Methode `InsufficientStockError`
- Das bedingte Update schützt diesen Schreibvorgang. Fügen Sie eine Datenbank-Check-Constraint hinzu, falls anderer Code den Bestand anpassen kann.
- Einfacher und oft performanter als pessimistisches Locking

## Bestellstatus aktualisieren {#update-order-status}

Das Bestell-Repository bietet eine Zustandsautomaten-Validierung für Statusübergänge:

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

**Verwendung aus dem Beispiel:**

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

## Warenkorb-Operationen {#shopping-cart-operations}

Das Warenkorb-Repository übernimmt das Hinzufügen, Aktualisieren und Verwalten von Warenkorbartikeln. Hier sind die zentralen Methoden:

### Artikel zum Warenkorb hinzufügen {#add-item-to-cart}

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

### Warenkorb mit Produktdetails abrufen {#get-cart-with-product-details}

Hinweis: Warenkorbpositionen speichern keinen Preis — Preise werden über einen `JOIN` mit der Produkttabelle abgerufen:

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

**Wichtige Punkte:**

- Warenkorbpositionen speichern nur `product_id` und `quantity`
- Preise werden immer per `JOIN` aus der Produkttabelle abgerufen
- Zwischensummen werden zur Abfragezeit berechnet: `products.price * cart_items.quantity`
- Dadurch spiegelt der Warenkorb stets die aktuellen Produktpreise wider

## Gezeigte zentrale Muster {#key-patterns-demonstrated}

Dieses Beispiel demonstriert die folgenden produktionsreifen Muster:

1. **Optimistisches Locking** — `WHERE stock >= quantity` verhindert Überverkäufe ohne explizite Sperren
2. **Repository-Muster** — Klare Trennung der Datenzugriffslogik mit Zod-Validierung
3. **Zustandsautomat** — Explizite gültige Übergänge für den Bestelllebenszyklus mit Validierung
4. **Atomare Transaktionen** — Alles-oder-nichts-Checkout-Prozess mit Kysely-Transaktionen
5. **Typsicherheit** — Vollständige TypeScript-Typen mit Laufzeitvalidierung über Zod
6. **Preiskonsistenz** — Warenkorbpreise werden immer per `JOIN` abgerufen und nie gespeichert
7. **Fehlerbehandlung** — Benutzerdefinierte Fehlertypen wie `InsufficientStockError` und `InvalidStatusTransitionError`

### Plugin-Erweiterungen {#plugin-enhancements}

Sie können dieses Beispiel folgendermaßen erweitern:

- **Automatisches Audit-Logging** — Wenden Sie `@kysera/audit` auf Schreibvorgänge an, die über ein Repository erfolgen.
- **Soft-Delete-Unterstützung** — Nutzen Sie das Plugin `@kysera/soft-delete` für Warenkorbpositionen oder archivierte Produkte
- **Plugin-bewusste Transaktionen** — Verwenden Sie `withTransaction(executor)` aus `@kysera/dal`, um Plugins weiterzureichen
- **CQRS-lite-Muster** — Kombinieren Sie das Repository für Schreibvorgänge mit DAL-Abfragen für komplexe Analysen

## Weitere empfehlenswerte Muster {#additional-patterns-to-consider}

Das Beispiel enthält die Tabelle `inventory_movements` im Schema, verwendet sie jedoch aktuell nicht. Für Produktivsysteme sollten Sie diese zusätzlichen Muster in Betracht ziehen:

### Pessimistisches Locking mit `forUpdate()` {#pessimistic-locking-with-forupdate}

**Hinweis: Das aktuelle Beispiel verwendet KEIN pessimistisches Locking.** Für Szenarien mit hoher Konkurrenz (High Contention), in denen optimistisches Locking zu häufigen Wiederholungsversuchen führt, könnten Sie jedoch Folgendes implementieren:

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

**Abwägungen:**

- ✅ Garantiert, dass keine gleichzeitigen Änderungen stattfinden
- ✅ Keine Wiederholungslogik erforderlich
- ❌ Kann unter hoher Last zu Lock-Contention führen
- ❌ Kann den Durchsatz beeinträchtigen
- ❌ Risiko von Deadlocks bei unvorsichtiger Verwendung

### Nachverfolgung von Bestandsbewegungen {#inventory-movement-tracking}

**Hinweis: Das Beispiel definiert die Tabelle `inventory_movements`, verwendet sie aber noch nicht.** Für Audit-Trails und Bestandsabgleiche würden Sie Folgendes ergänzen:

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

Dies würde einen vollständigen Audit-Trail aller Bestandsänderungen für Abgleich und Fehlersuche liefern.

## Beispiel ausführen {#running-the-example}

Die vollständige ausführbare Anwendung befindet sich im Repository unter
[examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce).

So führen Sie dieses Beispiel aus:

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

## Abhängigkeiten {#dependencies}

Dieses Beispiel verwendet die folgenden Pakete:

**Kysera-Pakete (aktiv verwendet):**

- `@kysera/core` — Kerntypen, `Executor`-Typ und Fehlerbehandlung
- `@kysera/infra` — Health-Checks über `checkDatabaseHealth()`
- `@kysera/debug` — Query-Logging über `withDebug()` (siehe `src/db/connection.ts`)

**Kysera-Pakete (aufgeführt, aber aktuell nicht verwendet):**

- `@kysera/repository` — Nicht verwendet (Beispiel nutzt ein eigenes Repository-Muster)
- `@kysera/audit` — Noch nicht verwendet (geplant)
- `@kysera/timestamps` — Noch nicht verwendet (geplant)

**Weitere Abhängigkeiten:**

- `kysely` — SQL-Query-Builder
- `pg` — PostgreSQL-Treiber
- `zod` — Laufzeitvalidierung

## Repository-Struktur {#repository-structure}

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
