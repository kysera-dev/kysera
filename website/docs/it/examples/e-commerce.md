---
title: "E-Commerce"
description: "Pattern di transazioni complesse per e-commerce"
slug: "/it/docs/examples/e-commerce"
locale: "it"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# Applicazione e-commerce {#e-commerce-application}

Pattern avanzati per sistemi e-commerce di produzione con transazioni complesse.

## Funzionalità {#features}

- Transazioni ACID complesse
- Gestione dell'inventario con optimistic locking
- Operazioni sul carrello
- Ciclo di vita dell'ordine (macchina a stati)
- Validazione delle scorte
- Pattern Repository con validazione Zod

## Schema del database {#database-schema}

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

## Macchina a stati degli ordini {#order-state-machine}

Il repository degli ordini implementa una macchina a stati per le transizioni di stato dell'ordine:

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

## Transazione di checkout {#checkout-transaction}

Questa variante PostgreSQL riserva le righe del carrello e verifica le scorte nella stessa transazione dell'ordine. Utilizza la rappresentazione decimale predefinita di `pg` e centesimi interi per i calcoli aritmetici. Fornisci l'ID dell'utente autenticato. Un secondo checkout non può acquistare due volte le stesse righe del carrello. Per riprodurre una risposta riuscita dopo un errore di rete, salva anche una chiave di idempotenza insieme all'ordine.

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

### Alternativa: con i plugin {#alternative-with-plugins}

Passa `[orderAudit(userId, ip)]` come terzo argomento a `checkout`. L'estensione del repository registra la creazione dell'ordine, anche dopo `withTransaction`. Le scritture dirette su carrello, scorte e righe d'ordine non passano attraverso questa estensione. Per tracciare l'inventario, registra i movimenti nella stessa transazione.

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

### Gestione delle scorte con optimistic locking {#stock-management-with-optimistic-locking}

Il metodo `decreaseStock` usa l'optimistic locking per prevenire le race condition. Questa è l'implementazione effettiva:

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

**Punti chiave:**

- Non viene usato alcun **locking esplicito** (`forUpdate()`): questo è optimistic locking
- La clausola `WHERE stock >= quantity` garantisce l'atomicità
- Se le scorte sono insufficienti, l'UPDATE modifica 0 righe
- Il metodo lancia `InsufficientStockError` quando le scorte sono insufficienti
- L'aggiornamento condizionale protegge questa scrittura. Aggiungi un vincolo `CHECK` sul database se altro codice può modificare le scorte.
- Più semplice e spesso più performante del pessimistic locking

## Aggiornamento dello stato dell'ordine {#update-order-status}

Il repository degli ordini fornisce la validazione della macchina a stati per le transizioni di stato:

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

**Utilizzo dall'esempio:**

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

## Operazioni sul carrello {#shopping-cart-operations}

Il repository del carrello gestisce l'aggiunta, l'aggiornamento e la gestione degli articoli nel carrello. Ecco i metodi principali:

### Aggiungi articolo al carrello {#add-item-to-cart}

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

### Ottieni il carrello con i dettagli dei prodotti {#get-cart-with-product-details}

Nota: gli articoli del carrello non memorizzano il prezzo — i prezzi vengono recuperati tramite JOIN con la tabella dei prodotti:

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

**Punti chiave:**

- Gli articoli del carrello memorizzano solo `product_id` e `quantity`
- I prezzi vengono sempre recuperati dalla tabella dei prodotti tramite JOIN
- I subtotali vengono calcolati al momento della query: `products.price * cart_items.quantity`
- Ciò garantisce che il carrello rifletta sempre i prezzi attuali dei prodotti

## Pattern principali dimostrati {#key-patterns-demonstrated}

Questo esempio dimostra i seguenti pattern pronti per la produzione:

1. **Optimistic Locking** - `WHERE stock >= quantity` previene l'overselling senza lock espliciti
2. **Pattern Repository** - Separazione netta della logica di accesso ai dati con validazione Zod
3. **Macchina a stati** - Transizioni valide esplicite per il ciclo di vita dell'ordine con validazione
4. **Transazioni atomiche** - Processo di checkout tutto-o-niente tramite transazioni Kysely
5. **Type Safety** - Tipi TypeScript completi con validazione a runtime tramite Zod
6. **Coerenza dei prezzi** - I prezzi del carrello sono sempre recuperati tramite JOIN, mai memorizzati
7. **Gestione degli errori** - Tipi di errore personalizzati come `InsufficientStockError` e `InvalidStatusTransitionError`

### Miglioramenti con i plugin {#plugin-enhancements}

Puoi arricchire questo esempio con:

- **Audit logging automatico** - Applica `@kysera/audit` alle scritture effettuate tramite un repository.
- **Supporto Soft Delete** - Usa il plugin `@kysera/soft-delete` per gli articoli del carrello o i prodotti archiviati
- **Transazioni plugin-aware** - Usa `withTransaction(executor)` da `@kysera/dal` per propagare i plugin
- **Pattern CQRS-lite** - Combina Repository per le scritture con query DAL per analisi complesse

## Altri pattern da considerare {#additional-patterns-to-consider}

L'esempio include la tabella `inventory_movements` nello schema ma al momento non la utilizza. Per i sistemi di produzione, potresti valutare questi pattern aggiuntivi:

### Pessimistic locking con `forUpdate()` {#pessimistic-locking-with-forupdate}

**Nota: l'esempio attuale NON usa il pessimistic locking.** Tuttavia, per scenari ad alta contesa in cui l'optimistic locking porta a frequenti tentativi ripetuti, potresti implementare:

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

**Compromessi:**

- ✅ Garantisce nessuna modifica concorrente
- ✅ Nessuna logica di retry necessaria
- ❌ Può causare contesa sui lock sotto carico elevato
- ❌ Può influire sul throughput
- ❌ Rischio di deadlock se non gestito con attenzione

### Tracciamento dei movimenti di inventario {#inventory-movement-tracking}

**Nota: l'esempio definisce la tabella `inventory_movements` ma non la usa ancora.** Per audit trail e riconciliazione dell'inventario, potresti aggiungere:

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

Questo fornirebbe un audit trail completo di tutte le variazioni di inventario per riconciliazione e debug.

## Esecuzione dell'esempio {#running-the-example}

L'applicazione completa ed eseguibile si trova nel repository all'indirizzo
[examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce).

Per eseguire questo esempio:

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

## Dipendenze {#dependencies}

Questo esempio utilizza i seguenti pacchetti:

**Pacchetti Kysera (attivamente utilizzati):**

- `@kysera/core` - Tipi core, tipo `Executor` e gestione degli errori
- `@kysera/infra` - Health check tramite `checkDatabaseHealth()`
- `@kysera/debug` - Logging delle query tramite `withDebug()` (vedi `src/db/connection.ts`)

**Pacchetti Kysera (elencati ma al momento non utilizzati):**

- `@kysera/repository` - Non utilizzato (l'esempio usa un pattern repository personalizzato)
- `@kysera/audit` - Non ancora utilizzato (pianificato)
- `@kysera/timestamps` - Non ancora utilizzato (pianificato)

**Altre dipendenze:**

- `kysely` - Query builder SQL
- `pg` - Driver PostgreSQL
- `zod` - Validazione a runtime

## Struttura del repository {#repository-structure}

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
