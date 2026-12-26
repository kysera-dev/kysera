---
title: "Обзор примеров"
description: "Примеры приложений, готовых к продакшену"
slug: "/ru/docs/examples/overview"
locale: "ru"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# Примеры {#examples}

Готовые к продакшену примеры приложений, демонстрирующие паттерны Kysera.

:::info{title="Документация и исходный код"}
Эта документация показывает **рекомендуемые продакшен-паттерны** с использованием полного API Kysera, включая плагины. Фактические примеры приложений в `/examples/` представляют собой **упрощённые демонстрации**, которые могут использовать не все показанные здесь возможности. Используйте эту документацию как руководство при создании продакшен-приложений.
:::

## Доступные примеры {#available-examples}

### [Блог-приложение](/ru/docs/examples/blog-app) {#blog-application}

Базовый пример, демонстрирующий основные возможности Kysera.

**Возможности:**

- Паттерн репозитория с валидацией Zod
- Мягкое удаление с восстановлением
- Пагинация (по смещению и курсорная)
- Интеграция проверок работоспособности (health checks)
- Управление транзакциями

**Лучше всего подходит для:** изучения основ, простых CRUD-приложений.

### [Приложение электронной коммерции](/ru/docs/examples/e-commerce) {#e-commerce-application}

Продвинутые паттерны для продакшен-систем электронной коммерции.

**Возможности:**

- Сложные ACID-транзакции
- Управление запасами с блокировками
- Операции с корзиной покупок
- Жизненный цикл заказа (конечный автомат)
- Проверка остатков на складе

**Лучше всего подходит для:** понимания транзакций и сложной бизнес-логики.

### [Мультитенантный SaaS](/ru/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

Паттерны корпоративной мультитенантной архитектуры.

**Возможности:**

- Изоляция тенантов (дискриминаторный столбец)
- Автоматическая фильтрация по тенанту
- Контекст с областью видимости запроса (request-scoped)
- Защита от межтенантного доступа
- Журналирование аудита для каждого тенанта

**Лучше всего подходит для:** SaaS-приложений, корпоративных систем.

## Порядок изучения {#learning-path}

1. **Начните с Blog App** — изучите паттерн репозитория, валидацию и базовый CRUD
2. **Перейдите к E-Commerce** — разберитесь с транзакциями, конечными автоматами и блокировками
3. **Изучите Multi-Tenant** — освойте изоляцию тенантов, RLS и управление контекстом

## Общие паттерны {#common-patterns}

### Фабрика репозиториев {#repository-factory}

Во всех примерах используется написанный вручную паттерн фабрики репозиториев:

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

### Использование транзакций {#transaction-usage}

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

### Стратегия валидации {#validation-strategy}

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

## Запуск примеров {#running-examples}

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
