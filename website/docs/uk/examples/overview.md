---
title: "Огляд прикладів"
description: "Готові до продакшену приклади застосунків"
slug: "/uk/docs/examples/overview"
locale: "uk"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# Приклади {#examples}

Готові до продакшену приклади застосунків, що демонструють патерни Kysera.

:::info{title="Документація та вихідний код"}
Ця документація описує **рекомендовані продакшн-патерни** з використанням повного API Kysera, включно з плагінами. Фактичні приклади застосунків у `/examples/` є **спрощеними демонстраціями**, які можуть не використовувати всі описані тут можливості. Використовуйте цю документацію як посібник для побудови продакшн-застосунків.
:::

## Доступні приклади {#available-examples}

### [Блог-застосунок](/uk/docs/examples/blog-app) {#blog-application}

Базовий приклад, що демонструє основні можливості Kysera.

**Можливості:**

- Патерн репозиторію з валідацією Zod
- М'яке видалення (soft delete) з відновленням
- Пагінація (за зміщенням і курсором)
- Інтеграція перевірок працездатності (health checks)
- Керування транзакціями

**Найкраще підходить для:** вивчення основ, простих CRUD-застосунків.

### [Застосунок електронної комерції](/uk/docs/examples/e-commerce) {#e-commerce-application}

Просунуті патерни для продакшн-систем електронної комерції.

**Можливості:**

- Складні ACID-транзакції
- Керування запасами з блокуванням
- Операції з кошиком покупок
- Життєвий цикл замовлення (скінченний автомат)
- Валідація залишків на складі

**Найкраще підходить для:** розуміння транзакцій, складної бізнес-логіки.

### [Мультитенантний SaaS](/uk/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

Корпоративні архітектурні патерни мультитенантності.

**Можливості:**

- Ізоляція тенантів (стовпець-дискримінатор)
- Автоматична фільтрація за тенантом
- Контекст на рівні запиту
- Захист від міжтенантного доступу
- Потенантне журналювання аудиту

**Найкраще підходить для:** SaaS-застосунків, корпоративних систем.

## Шлях навчання {#learning-path}

1. **Почніть із Blog App** — вивчіть патерн репозиторію, валідацію, базовий CRUD
2. **Перейдіть до E-Commerce** — розберіться в транзакціях, скінченних автоматах, блокуванні
3. **Дослідіть Multi-Tenant** — опануйте ізоляцію тенантів, RLS та керування контекстом

## Поширені патерни {#common-patterns}

### Фабрика репозиторіїв {#repository-factory}

Усі приклади використовують створений вручну патерн фабрики репозиторіїв:

```typescript example
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'
import { z } from 'zod'

// Validation schemas
export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Repository factory function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number) {
      // ... implementation
    },
    async create(input: unknown) {
      const validated = CreateUserSchema.parse(input)
      // ... implementation
    }
    // ... other methods
  }
}
```

### Використання транзакцій {#transaction-usage}

```typescript
await db.transaction().execute(async trx => {
  // Create repositories with transaction executor
  const userRepo = createUserRepository(trx)
  const postRepo = createPostRepository(trx)

  const user = await userRepo.create({
    email: 'user@example.com',
    name: 'John Doe'
  })

  await postRepo.create({
    user_id: user.id,
    title: 'My First Post',
    content: 'Hello World'
  })

  // Both succeed or both fail
})
```

### Стратегія валідації {#validation-strategy}

```typescript standalone
import { z } from 'zod'
import type { Generated, Selectable } from 'kysely'

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
type Input = z.infer<typeof CreateUserSchema>
type UsersTable = Input & { id: Generated<number>; created_at: Generated<Date> }
type User = Input & { id: number; createdAt: Date }

// Row mapper for domain types
const mapUserRow = (row: Selectable<UsersTable>): User => ({
  id: row.id,
  email: row.email,
  name: row.name,
  createdAt: row.created_at
})
```

## Запуск прикладів {#running-examples}

```bash
# Clone repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera

# Install dependencies
pnpm install

# Navigate to example
cd examples/blog-app

# Set up database
createdb blog_example
cp .env.example .env

# Run migrations
pnpm migrate

# Start example
pnpm dev
```
