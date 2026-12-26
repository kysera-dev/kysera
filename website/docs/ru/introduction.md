---
title: "Введение"
description: "Типобезопасные репозитории, функциональные запросы и плагины для Kysely"
slug: "/ru/docs/introduction"
locale: "ru"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

Используйте репозитории для операций записи с валидацией и функциональные запросы для чтения, разделяя единый исполнитель Kysely.

## Что такое Kysera? {#what-is-kysera}

Kysera строится поверх [Kysely](https://kysely.dev). Вы описываете типы таблиц и сами выбираете, какие репозитории, запросы и плагины использовать. Отслеживание сущностей, ленивую загрузку и границы транзакций Kysera оставляет приложению.

- **Единый уровень выполнения** (`@kysera/executor`) — основа для перехвата запросов плагинами во всех паттернах работы с данными
- **Паттерн Repository** с поддержкой любой библиотеки валидации (Zod, Valibot, TypeBox или без валидации)
- **Функциональный DAL** для запросов с выводом типов и транзакций на основе контекста
- **Система плагинов** с общими перехватчиками запросов и расширениями репозиториев для мягкого удаления (soft delete), аудита, временных меток и RLS
- **Инфраструктурные утилиты** (проверки работоспособности, повторные попытки, автоматический выключатель / circuit breaker) в виде опциональных пакетов
- **Ноль внешних зависимостей** в основных пакетах
- **Полная поддержка TypeScript** в строгом режиме (`strict`)
- **Кроссплатформенная совместимость сред выполнения** — Node.js >=22.0.0, Bun >=1.0.0, Deno (экспериментально)

## Философия {#philosophy}

> «Начинайте с малого, расширяйтесь по мере необходимости, сохраняйте прозрачность».

### Основные принципы {#core-principles}

1. **Минимальное ядро, всё остальное — опционально**
   - Ядро содержит только базовые утилиты (~8 КБ): ошибки, пагинация, типы, логгер
   - Инфраструктура (проверки работоспособности, повторные попытки, корректное завершение работы) вынесена в отдельный опциональный пакет
   - Паттерн Repository не является обязательным
   - Все возможности подключаются в виде плагинов
   - Модульная ESM-архитектура с поддержкой tree-shaking

2. **Явность вместо неявности**
   - Каждая операция легко отслеживается
   - Отсутствует скрытое распространение контекста
   - Границы транзакций всегда очевидны
   - Никакого неявного автоматического поведения

3. **Независимость от библиотеки валидации**
   - Используйте любую библиотеку валидации: Zod, Valibot, TypeBox или обходитесь без неё
   - Интерфейс адаптера `ValidationSchema` для независимости от конкретной библиотеки
   - Обратная совместимость с существующими схемами Zod

4. **Двойной подход к API**
   - **Паттерн Repository**: CRUD-операции с валидацией для структурированного доступа к данным
   - **Функциональный DAL**: запросы с выводом типов и передачей контекста для сложных операций

5. **Проектирование с прицелом на продакшен**
   - Проверки работоспособности через `@kysera/infra` (опционально)
   - Поддержка корректного завершения работы (graceful shutdown)
   - Механизмы circuit breaker и повторных попыток
   - Всесторонняя обработка ошибок

## Обзор пакетов {#package-overview}

### Основные пакеты {#core-packages}

| Пакет                                         | Описание                                              | Размер |
| --------------------------------------------- | ----------------------------------------------------- | ------ |
| [@kysera/core](/ru/docs/api/core)             | Обработка ошибок, пагинация, типы, логгер             | ~8 КБ  |
| [@kysera/executor](/ru/docs/api/executor)     | Единый уровень выполнения (основа системы плагинов)   | ~9 КБ  |
| [@kysera/repository](/ru/docs/api/repository) | Паттерн Repository с адаптерами валидации             | ~22 КБ |
| [@kysera/dal](/ru/docs/api/dal)               | Функциональный слой доступа к данным (DAL)            | ~4 КБ  |

### Инфраструктурные пакеты (опционально) {#infrastructure-packages-opt-in}

| Пакет                                         | Описание                                                     | Размер |
| --------------------------------------------- | ------------------------------------------------------------ | ------ |
| [@kysera/dialects](/ru/docs/api/dialects)     | Адаптеры баз данных и интроспекция схемы                     | ~22 КБ |
| [@kysera/infra](/ru/docs/api/infra)           | Проверки работоспособности, retry, circuit breaker, shutdown | ~12 КБ |
| [@kysera/debug](/ru/docs/api/debug)           | Логирование запросов, профилирование, форматирование SQL     | ~5 КБ  |
| [@kysera/testing](/ru/docs/api/testing)       | Утилиты для тестирования (откат транзакций, фабрики)         | ~6 КБ  |
| [@kysera/migrations](/ru/docs/api/migrations) | Система миграций с поддержкой пробного запуска (dry-run)     | ~14 КБ |

### Плагины {#plugins}

| Пакет                                             | Описание                               | Размер |
| ------------------------------------------------- | -------------------------------------- | ------ |
| [@kysera/soft-delete](/ru/docs/plugins/soft-delete) | Плагин мягкого удаления (soft delete)  | ~4 КБ  |
| [@kysera/audit](/ru/docs/plugins/audit)             | Плагин журнала аудита                  | ~11 КБ |
| [@kysera/timestamps](/ru/docs/plugins/timestamps)   | Плагин автоматических временных меток  | ~4 КБ  |
| [@kysera/rls](/ru/docs/plugins/rls)                 | Плагин защиты на уровне строк (RLS)    | ~53 КБ |

## Архитектура {#architecture}

```
Layer 5: Plugins (@kysera/soft-delete, @kysera/audit, @kysera/timestamps, @kysera/rls)
         ↓
Layer 4: Data Access (@kysera/repository OR @kysera/dal - choose your style)
         ↓
Layer 3: Unified Execution (@kysera/executor - plugin interception foundation)
         ↓
Layer 2: Infrastructure (@kysera/infra, @kysera/debug, @kysera/testing - opt-in)
         ↓
Layer 1: Core Utilities (@kysera/core - minimal)
         ↓
Layer 0: Kysely Foundation (Direct usage, no wrapper)
```

## Быстрый пример {#quick-example}

### Паттерн Repository с плагинами {#repository-pattern-with-plugins}

```typescript
import { Kysely, PostgresDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

// Define schema
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}

// Create connection
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) })
})

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin(),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Keep the timestamp fields injected by the plugin during validation.
const userSchema = z.object({
  email: z.email(),
  name: z.string(),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>

// Use repository - plugins apply automatically
const user = await userRepo.create({ email: 'john@example.com', name: 'John' })
// created_at, updated_at set automatically by timestampsPlugin

await userRepo.softDelete(user.id)  // Sets deleted_at instead of hard delete
const activeUsers = await userRepo.findAll()  // Automatically excludes soft-deleted
```

### Функциональный DAL с плагинами {#functional-dal-with-plugins}

```typescript
import { createQuery, createContext, withTransaction, type DbContext } from '@kysera/dal'

// Define queries
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Create context with executor (plugins apply automatically)
const ctx = createContext(executor)

// Queries automatically filtered by soft-delete plugin
const visibleUser = await getUser(ctx, 1)  // undefined if missing or soft-deleted
const users = await listActiveUsers(ctx)  // Excludes soft-deleted records

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  const user = await getUser(txCtx, 1)
  // All queries in transaction have plugin filters
})
```

## Требования {#requirements}

- **Среда выполнения**: Node.js >=22.0.0, Bun >=1.0.0 или Deno (экспериментально)
- **TypeScript**: ^6.0.3 (рекомендуется для наилучшего вывода типов)
- **Kysely**: >=0.29.0 (peer-зависимость)
- **Валидация в репозиториях** опциональна. Используйте Zod ^4.3.6, Valibot, TypeBox или собственный адаптер. Пакет `@kysera/migrations` требует Zod ^4.3.6.
- **Система модулей**: только ESM (без CommonJS)

## Поддерживаемые базы данных {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## Следующие шаги {#next-steps}

- [Начало работы](/ru/docs/getting-started) — быстрое руководство по настройке за 5 минут
- [Основные концепции](/ru/docs/core-concepts/overview) — разберитесь в архитектуре
- [Справочник API](/ru/docs/api/overview) — обзор всех пакетов
- [CLI](/ru/docs/cli/overview) — инициализируйте проект и запустите миграции
