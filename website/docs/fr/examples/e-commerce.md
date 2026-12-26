---
title: "E-commerce"
description: "Modèles de transactions complexes pour le e-commerce"
slug: "/fr/docs/examples/e-commerce"
locale: "fr"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# Application e-commerce {#e-commerce-application}

Patterns avancés pour des systèmes e-commerce en production avec des transactions complexes.

## Fonctionnalités {#features}

- Transactions ACID complexes
- Gestion des stocks avec verrouillage optimiste
- Opérations sur le panier d'achat
- Cycle de vie des commandes (machine à états)
- Validation des stocks
- Pattern Repository avec validation Zod

## Schéma de base de données {#database-schema}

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

## Machine à états des commandes {#order-state-machine}

Le repository des commandes implémente une machine à états pour les transitions de statut de commande :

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

## Transaction de passage en caisse {#checkout-transaction}

Cette variante PostgreSQL réclame les lignes du panier et vérifie le stock dans la même transaction que la commande. Elle utilise la représentation décimale par défaut de `pg` et des centimes entiers pour les calculs arithmétiques. Fournissez l'identifiant de l'utilisateur authentifié. Un second passage en caisse ne peut pas acheter deux fois les mêmes lignes du panier. Pour rejouer une réponse réussie après une défaillance réseau, persistez également une clé d'idempotence avec la commande.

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

### Alternative : avec des plugins {#alternative-with-plugins}

Passez `[orderAudit(userId, ip)]` comme troisième argument à `checkout`. L'extension du repository enregistre la création de la commande, y compris après `withTransaction`. Les écritures directes sur le panier, le stock et les lignes de commande ne passent pas par cette extension. Pour suivre les stocks, enregistrez les mouvements dans la même transaction.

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

### Gestion des stocks avec verrouillage optimiste {#stock-management-with-optimistic-locking}

La méthode `decreaseStock` utilise un verrouillage optimiste pour éviter les situations de compétition. Voici l'implémentation réelle :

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

**Points clés :**

- **Aucun verrouillage explicite** (`forUpdate()`) n'est utilisé — il s'agit d'un verrouillage optimiste
- La clause `WHERE stock >= quantity` garantit l'atomicité
- Si le stock est insuffisant, l'UPDATE affecte 0 ligne
- La méthode lève `InsufficientStockError` lorsque le stock est insuffisant
- La mise à jour conditionnelle protège cette écriture. Ajoutez une contrainte CHECK en base de données si d'autre code peut ajuster le stock.
- Plus simple et souvent plus performant que le verrouillage pessimiste

## Mise à jour du statut de commande {#update-order-status}

Le repository des commandes fournit une validation par machine à états pour les transitions de statut :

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

**Utilisation tirée de l'exemple :**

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

## Opérations sur le panier {#shopping-cart-operations}

Le repository du panier gère l'ajout, la mise à jour et l'administration des articles du panier. Voici les méthodes principales :

### Ajouter un article au panier {#add-item-to-cart}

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

### Récupérer le panier avec les détails des produits {#get-cart-with-product-details}

Remarque : les articles du panier ne stockent pas le prix — les prix sont récupérés via une jointure JOIN avec la table des produits :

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

**Points clés :**

- Les articles du panier ne stockent que `product_id` et `quantity`
- Les prix sont toujours récupérés depuis la table des produits via JOIN
- Les sous-totaux sont calculés au moment de la requête : `products.price * cart_items.quantity`
- Cela garantit que le panier reflète toujours les prix actuels des produits

## Principaux patterns illustrés {#key-patterns-demonstrated}

Cet exemple illustre les patterns suivants, prêts pour la production :

1. **Verrouillage optimiste** — `WHERE stock >= quantity` empêche la survente sans verrous explicites
2. **Pattern Repository** — Séparation claire de la logique d'accès aux données avec validation Zod
3. **Machine à états** — Transitions valides explicites pour le cycle de vie des commandes avec validation
4. **Transactions atomiques** — Processus de passage en caisse tout-ou-rien utilisant les transactions Kysely
5. **Sécurité de typage** — Types TypeScript complets avec validation à l'exécution via Zod
6. **Cohérence des prix** — Les prix du panier sont toujours récupérés via JOIN, jamais stockés
7. **Gestion des erreurs** — Types d'erreurs personnalisés tels que `InsufficientStockError` et `InvalidStatusTransitionError`

### Améliorations avec des plugins {#plugin-enhancements}

Vous pouvez enrichir cet exemple avec :

- **Journalisation d'audit automatique** — Appliquez `@kysera/audit` aux écritures effectuées via un repository.
- **Prise en charge de la suppression logique** — Utilisez le plugin `@kysera/soft-delete` pour les articles du panier ou les produits archivés
- **Transactions sensibles aux plugins** — Utilisez `withTransaction(executor)` de `@kysera/dal` pour propager les plugins
- **Pattern CQRS-lite** — Combinez le Repository pour les écritures avec des requêtes DAL pour les analyses complexes

## Patterns supplémentaires à envisager {#additional-patterns-to-consider}

L'exemple inclut la table `inventory_movements` dans le schéma mais ne l'utilise pas actuellement. Pour les systèmes en production, vous pouvez envisager les patterns supplémentaires suivants :

### Verrouillage pessimiste avec `forUpdate()` {#pessimistic-locking-with-forupdate}

**Remarque : l'exemple actuel n'utilise PAS de verrouillage pessimiste.** Toutefois, pour les scénarios à forte contention où le verrouillage optimiste entraîne des tentatives répétées fréquentes, vous pourriez implémenter :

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

**Compromis :**

- ✅ Garantit l'absence de modifications concurrentes
- ✅ Aucune logique de réessai nécessaire
- ❌ Peut provoquer une contention de verrous sous forte charge
- ❌ Peut affecter le débit
- ❌ Risque d'interblocages sans précaution

### Suivi des mouvements de stock {#inventory-movement-tracking}

**Remarque : l'exemple définit la table `inventory_movements` mais ne l'utilise pas encore.** Pour les pistes d'audit et le rapprochement des stocks, vous ajouteriez :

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

Cela fournirait une piste d'audit complète de tous les changements de stock pour le rapprochement et le débogage.

## Exécuter l'exemple {#running-the-example}

L'application exécutable complète se trouve dans le dépôt à l'adresse
[examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce).

Pour exécuter cet exemple :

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

## Dépendances {#dependencies}

Cet exemple utilise les packages suivants :

**Packages Kysera (activement utilisés) :**

- `@kysera/core` — Types de base, type `Executor` et gestion des erreurs
- `@kysera/infra` — Vérifications d'état via `checkDatabaseHealth()`
- `@kysera/debug` — Journalisation des requêtes via `withDebug()` (voir `src/db/connection.ts`)

**Packages Kysera (listés mais non utilisés actuellement) :**

- `@kysera/repository` — Non utilisé (l'exemple utilise un pattern repository personnalisé)
- `@kysera/audit` — Pas encore utilisé (prévu)
- `@kysera/timestamps` — Pas encore utilisé (prévu)

**Autres dépendances :**

- `kysely` — Constructeur de requêtes SQL
- `pg` — Pilote PostgreSQL
- `zod` — Validation à l'exécution

## Structure du dépôt {#repository-structure}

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
