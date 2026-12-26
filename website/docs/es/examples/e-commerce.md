---
title: "Comercio electrónico"
description: "Patrones de transacciones complejas para comercio electrónico"
slug: "/es/docs/examples/e-commerce"
locale: "es"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# Aplicación de comercio electrónico {#e-commerce-application}

Patrones avanzados para sistemas de comercio electrónico en producción con transacciones complejas.

## Características {#features}

- Transacciones ACID complejas
- Gestión de inventario con bloqueo optimista
- Operaciones del carrito de compras
- Ciclo de vida del pedido (máquina de estados)
- Validación de stock
- Patrón Repository con validación Zod

## Esquema de base de datos {#database-schema}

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

## Máquina de estados de pedidos {#order-state-machine}

El repositorio de pedidos implementa una máquina de estados para las transiciones de estado de los pedidos:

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

## Transacción de pago {#checkout-transaction}

Esta variante para PostgreSQL reclama las filas del carrito y comprueba el stock en la misma transacción que el pedido. Utiliza la representación decimal por defecto de `pg` y céntimos enteros para la aritmética. Proporciona el ID del usuario autenticado. Un segundo pago no puede comprar las mismas filas del carrito dos veces. Para reproducir una respuesta exitosa tras un fallo de red, persiste también una clave de idempotencia junto con el pedido.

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

### Alternativa: con plugins {#alternative-with-plugins}

Pasa `[orderAudit(userId, ip)]` como tercer argumento a `checkout`. La extensión del repositorio registra la creación del pedido, incluso después de `withTransaction`. Las escrituras directas en el carrito, el stock y las líneas del pedido no pasan por esa extensión. Para hacer seguimiento del inventario, registra los movimientos en la misma transacción.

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

### Gestión de inventario con bloqueo optimista {#stock-management-with-optimistic-locking}

El método `decreaseStock` utiliza bloqueo optimista para evitar condiciones de carrera. Esta es la implementación real:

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

**Puntos clave:**

- **No se usa bloqueo explícito** (`forUpdate()`) — esto es bloqueo optimista
- La cláusula `WHERE stock >= quantity` garantiza la atomicidad
- Si el stock es insuficiente, el UPDATE afecta a 0 filas
- El método lanza `InsufficientStockError` cuando el stock es insuficiente
- La actualización condicional protege esta escritura. Añade una restricción CHECK en la base de datos si otro código puede ajustar el stock.
- Más simple y a menudo más eficiente que el bloqueo pesimista

## Actualizar el estado del pedido {#update-order-status}

El repositorio de pedidos proporciona validación mediante máquina de estados para las transiciones de estado:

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

**Uso en el ejemplo:**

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

## Operaciones del carrito de compras {#shopping-cart-operations}

El repositorio del carrito gestiona la adición, actualización y administración de los artículos del carrito. Estos son los métodos clave:

### Añadir artículo al carrito {#add-item-to-cart}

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

### Obtener el carrito con detalles de los productos {#get-cart-with-product-details}

Nota: Los artículos del carrito no almacenan el precio — los precios se obtienen mediante un JOIN con la tabla de productos:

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

**Puntos clave:**

- Los artículos del carrito solo almacenan `product_id` y `quantity`
- Los precios siempre se obtienen de la tabla de productos mediante JOIN
- Los subtotales se calculan en tiempo de consulta: `products.price * cart_items.quantity`
- Esto garantiza que el carrito refleje siempre los precios actuales de los productos

## Patrones clave demostrados {#key-patterns-demonstrated}

Este ejemplo demuestra los siguientes patrones listos para producción:

1. **Bloqueo optimista** - `WHERE stock >= quantity` evita la sobreventa sin bloqueos explícitos
2. **Patrón Repository** - Separación limpia de la lógica de acceso a datos con validación Zod
3. **Máquina de estados** - Transiciones válidas explícitas para el ciclo de vida del pedido con validación
4. **Transacciones atómicas** - Proceso de pago todo o nada usando transacciones de Kysely
5. **Seguridad de tipos** - Tipos completos de TypeScript con validación en tiempo de ejecución mediante Zod
6. **Consistencia de precios** - Los precios del carrito siempre se obtienen mediante JOIN, nunca se almacenan
7. **Manejo de errores** - Tipos de error personalizados como `InsufficientStockError` e `InvalidStatusTransitionError`

### Mejoras con plugins {#plugin-enhancements}

Puedes mejorar este ejemplo con:

- **Registro de auditoría automático** - Aplica `@kysera/audit` a las escrituras realizadas a través de un repositorio.
- **Soporte de borrado lógico (Soft Delete)** - Usa el plugin `@kysera/soft-delete` para artículos del carrito o productos archivados
- **Transacciones compatibles con plugins** - Usa `withTransaction(executor)` de `@kysera/dal` para propagar los plugins
- **Patrón CQRS-lite** - Combina Repository para escrituras con consultas DAL para analíticas complejas

## Patrones adicionales a considerar {#additional-patterns-to-consider}

El ejemplo incluye la tabla `inventory_movements` en el esquema, pero actualmente no la utiliza. Para sistemas en producción, quizá quieras considerar estos patrones adicionales:

### Bloqueo pesimista con `forUpdate()` {#pessimistic-locking-with-forupdate}

**Nota: El ejemplo actual NO utiliza bloqueo pesimista.** Sin embargo, para escenarios de alta contención donde el bloqueo optimista provoca reintentos frecuentes, podrías implementar:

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

**Compromisos:**

- ✅ Garantiza que no haya modificaciones concurrentes
- ✅ No se necesita lógica de reintentos
- ❌ Puede provocar contención de bloqueos bajo carga alta
- ❌ Puede afectar al rendimiento (throughput)
- ❌ Riesgo de interbloqueos (deadlocks) si no se tiene cuidado

### Seguimiento de movimientos de inventario {#inventory-movement-tracking}

**Nota: El ejemplo define la tabla `inventory_movements` pero aún no la usa.** Para pistas de auditoría y conciliación de inventario, añadirías:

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

Esto proporcionaría una pista de auditoría completa de todos los cambios de inventario para conciliación y depuración.

## Ejecutar el ejemplo {#running-the-example}

La aplicación ejecutable completa se encuentra en el repositorio en
[examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce).

Para ejecutar este ejemplo:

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

## Dependencias {#dependencies}

Este ejemplo utiliza los siguientes paquetes:

**Paquetes de Kysera (usados activamente):**

- `@kysera/core` - Tipos principales, tipo `Executor` y manejo de errores
- `@kysera/infra` - Comprobaciones de salud mediante `checkDatabaseHealth()`
- `@kysera/debug` - Registro de consultas mediante `withDebug()` (consulta `src/db/connection.ts`)

**Paquetes de Kysera (listados pero no usados actualmente):**

- `@kysera/repository` - No usado (el ejemplo utiliza un patrón Repository personalizado)
- `@kysera/audit` - Aún no usado (planificado)
- `@kysera/timestamps` - Aún no usado (planificado)

**Otras dependencias:**

- `kysely` - Constructor de consultas SQL
- `pg` - Controlador de PostgreSQL
- `zod` - Validación en tiempo de ejecución

## Estructura del repositorio {#repository-structure}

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
