---
title: "E-Commerce"
description: "Padrões complexos de transação para e-commerce"
slug: "/pt-br/docs/examples/e-commerce"
locale: "pt-br"
canonicalId: "examples/e-commerce"
canonicalSha256: "00e4a852cb660534"
---

# Aplicação de E-Commerce {#e-commerce-application}

Padrões avançados para sistemas de e-commerce em produção com transações complexas.

## Recursos {#features}

- Transações ACID complexas
- Gerenciamento de estoque com bloqueio otimista (optimistic locking)
- Operações de carrinho de compras
- Ciclo de vida de pedidos (máquina de estados)
- Validação de estoque
- Padrão Repository com validação Zod

## Esquema do Banco de Dados {#database-schema}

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

## Máquina de Estados de Pedidos {#order-state-machine}

O repositório de pedidos implementa uma máquina de estados para transições de status do pedido:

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

## Transação de Checkout {#checkout-transaction}

Esta variante para PostgreSQL reivindica as linhas do carrinho e verifica o estoque na mesma transação que o pedido. Ela usa a representação decimal padrão do `pg` e centavos inteiros para aritmética. Forneça o ID do usuário autenticado. Um segundo checkout não pode comprar as mesmas linhas do carrinho duas vezes. Para reproduzir uma resposta bem-sucedida após uma falha de rede, persista também uma chave de idempotência junto ao pedido.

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

### Alternativa: Com Plugins {#alternative-with-plugins}

Passe `[orderAudit(userId, ip)]` como o terceiro argumento de `checkout`. A extensão do repositório registra a criação do pedido, inclusive após `withTransaction`. Escritas diretas no carrinho, estoque e linhas de pedido não passam por essa extensão. Para rastrear o inventário, registre as movimentações na mesma transação.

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

### Gerenciamento de Estoque com Bloqueio Otimista {#stock-management-with-optimistic-locking}

O método `decreaseStock` usa bloqueio otimista para evitar condições de corrida. Esta é a implementação real:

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

**Pontos-Chave:**

- **Nenhum bloqueio explícito** (`forUpdate()`) é usado - isto é bloqueio otimista
- A cláusula `WHERE stock >= quantity` garante atomicidade
- Se o estoque for insuficiente, o UPDATE afeta 0 linhas
- O método lança `InsufficientStockError` quando o estoque é insuficiente
- A atualização condicional protege essa escrita. Adicione uma restrição CHECK no banco de dados se outro código puder ajustar o estoque.
- Mais simples e frequentemente mais performático do que o bloqueio pessimista

## Atualizar Status do Pedido {#update-order-status}

O repositório de pedidos fornece validação de máquina de estados para transições de status:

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

**Uso a partir do exemplo:**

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

## Operações do Carrinho de Compras {#shopping-cart-operations}

O repositório do carrinho cuida da adição, atualização e gerenciamento de itens no carrinho. Aqui estão os métodos principais:

### Adicionar Item ao Carrinho {#add-item-to-cart}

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

### Obter Carrinho com Detalhes do Produto {#get-cart-with-product-details}

Observação: Os itens do carrinho não armazenam preço - os preços são buscados via JOIN com a tabela de produtos:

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

**Pontos-Chave:**

- Os itens do carrinho armazenam apenas `product_id` e `quantity`
- Os preços são sempre buscados na tabela de produtos via JOIN
- Os subtotais são calculados no momento da consulta: `products.price * cart_items.quantity`
- Isso garante que o carrinho sempre reflita os preços atuais dos produtos

## Principais Padrões Demonstrados {#key-patterns-demonstrated}

Este exemplo demonstra os seguintes padrões prontos para produção:

1. **Bloqueio Otimista** - `WHERE stock >= quantity` evita vendas acima do estoque sem bloqueios explícitos
2. **Padrão Repository** - Separação limpa da lógica de acesso a dados com validação Zod
3. **Máquina de Estados** - Transições válidas explícitas para o ciclo de vida do pedido com validação
4. **Transações Atômicas** - Processo de checkout tudo-ou-nada usando transações Kysely
5. **Segurança de Tipos** - Tipos TypeScript completos com validação em tempo de execução via Zod
6. **Consistência de Preços** - Os preços do carrinho são sempre buscados via JOIN, nunca armazenados
7. **Tratamento de Erros** - Tipos de erro personalizados como `InsufficientStockError` e `InvalidStatusTransitionError`

### Melhorias com Plugins {#plugin-enhancements}

Você pode aprimorar este exemplo com:

- **Registro Automático de Auditoria** - Aplique `@kysera/audit` às escritas feitas através de um repositório.
- **Suporte a Soft Delete** - Use o plugin `@kysera/soft-delete` para itens do carrinho ou produtos arquivados
- **Transações Cientes de Plugins** - Use `withTransaction(executor)` de `@kysera/dal` para propagar plugins
- **Padrão CQRS-lite** - Combine Repository para escritas com consultas DAL para análises complexas

## Padrões Adicionais a Considerar {#additional-patterns-to-consider}

O exemplo inclui a tabela `inventory_movements` no esquema, mas não a utiliza no momento. Para sistemas em produção, você pode querer considerar estes padrões adicionais:

### Bloqueio Pessimista com `forUpdate()` {#pessimistic-locking-with-forupdate}

**Observação: O exemplo atual NÃO usa bloqueio pessimista.** No entanto, para cenários de alta contenção em que o bloqueio otimista leva a novas tentativas frequentes, você pode implementar:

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

**Contrapartidas (Trade-offs):**

- ✅ Garante que não haja modificações concorrentes
- ✅ Nenhuma lógica de nova tentativa necessária
- ❌ Pode causar contenção de bloqueio sob alta carga
- ❌ Pode impactar a taxa de transferência (throughput)
- ❌ Risco de deadlocks se não houver cuidado

### Rastreamento de Movimentação de Estoque {#inventory-movement-tracking}

**Observação: O exemplo define a tabela `inventory_movements`, mas ainda não a utiliza.** Para trilhas de auditoria e reconciliação de estoque, você adicionaria:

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

Isso forneceria uma trilha de auditoria completa de todas as alterações de estoque para reconciliação e depuração.

## Executando o Exemplo {#running-the-example}

A aplicação completa e executável está no repositório em
[examples/e-commerce](https://github.com/kysera-dev/kysera/tree/main/examples/e-commerce).

Para executar este exemplo:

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

## Dependências {#dependencies}

Este exemplo usa os seguintes pacotes:

**Pacotes Kysera (usados ativamente):**

- `@kysera/core` - Tipos principais, tipo `Executor` e tratamento de erros
- `@kysera/infra` - Verificações de integridade via `checkDatabaseHealth()`
- `@kysera/debug` - Registro de consultas via `withDebug()` (veja `src/db/connection.ts`)

**Pacotes Kysera (listados, mas não usados atualmente):**

- `@kysera/repository` - Não utilizado (o exemplo usa um padrão repository personalizado)
- `@kysera/audit` - Ainda não utilizado (planejado)
- `@kysera/timestamps` - Ainda não utilizado (planejado)

**Outras dependências:**

- `kysely` - Construtor de consultas SQL
- `pg` - Driver PostgreSQL
- `zod` - Validação em tempo de execução

## Estrutura do Repositório {#repository-structure}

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
