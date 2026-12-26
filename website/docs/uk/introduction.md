---
title: "Вступ"
description: "Типобезпечні репозиторії, функціональні запити та плагіни для Kysely"
slug: "/uk/docs/introduction"
locale: "uk"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

Використовуйте репозиторії для валідованого запису та функціональні запити для читання, спільно використовуючи один екзекутор Kysely.

## Що таке Kysera? {#what-is-kysera}

Kysera побудована на базі [Kysely](https://kysely.dev). Ви описуєте типи таблиць і самі обираєте, які репозиторії, запити та плагіни використовувати. Kysera залишає відстеження сутностей, ліниве завантаження та межі транзакцій на розсуд застосунку.

- **Єдиний шар виконання** (`@kysera/executor`) — основа для перехоплення запитів плагінами в усіх шаблонах доступу до даних
- **Патерн Repository** із дизайном, незалежним від бібліотеки валідації (Zod, Valibot, TypeBox або нативна валідація)
- **Функціональний DAL** для запитів із виведенням типів і транзакцій на основі контексту
- **Система плагінів** зі спільними перехоплювачами запитів і розширеннями для репозиторіїв: м'яке видалення, аудит, часові мітки та RLS
- **Інфраструктурні утиліти** (перевірки справності, повторні спроби, запобіжник) як опціональні пакети
- **Нуль зовнішніх залежностей** у базових пакетах
- **Повна підтримка TypeScript** із суворим режимом
- **Кросплатформна сумісність середовищ виконання** — Node.js >=22.0.0, Bun >=1.0.0, Deno (експериментальна підтримка)

## Філософія {#philosophy}

> «Починайте з мінімуму, розширюйтесь за потреби, залишайтеся прозорими.»

### Основні принципи {#core-principles}

1. **Мінімальне ядро, усе інше — опціональне**
   - Ядро містить лише необхідні утиліти (~8 КБ): помилки, пагінація, типи, логер
   - Інфраструктура (перевірки справності, повторні спроби, завершення роботи) винесена в окремий опціональний пакет
   - Патерн Repository є опціональним
   - Усі можливості підключаються як опціональні плагіни
   - ESM-архітектура з підтримкою tree-shaking

2. **Явне краще за неявне**
   - Кожна операція відстежується
   - Жодного прихованого поширення контексту
   - Чіткі межі транзакцій
   - Жодної автоматичної поведінки за замовчуванням

3. **Дизайн, незалежний від бібліотеки валідації**
   - Використовуйте будь-яку бібліотеку валідації: Zod, Valibot, TypeBox або жодної
   - Інтерфейс адаптера `ValidationSchema` для незалежності від бібліотек
   - Зворотна сумісність із наявними схемами Zod

4. **Підхід із подвійним API**
   - **Патерн Repository**: CRUD-операції з валідацією для структурованого доступу
   - **Функціональний DAL**: запити з виведенням типів і передачею контексту для складних операцій

5. **Орієнтація на продакшен**
   - Перевірки справності через `@kysera/infra` (опціонально)
   - Підтримка коректного завершення роботи (graceful shutdown)
   - Логіка запобіжника (circuit breaker) та повторних спроб
   - Комплексна обробка помилок

## Огляд пакетів {#package-overview}

### Основні пакети {#core-packages}

| Пакет                                         | Опис                                                  | Розмір |
| --------------------------------------------- | ----------------------------------------------------- | ------ |
| [@kysera/core](/uk/docs/api/core)             | Обробка помилок, пагінація, типи, логер               | ~8 КБ  |
| [@kysera/executor](/uk/docs/api/executor)     | Єдиний шар виконання (основа для плагінів)            | ~9 КБ  |
| [@kysera/repository](/uk/docs/api/repository) | Патерн Repository з адаптерами валідації              | ~22 КБ |
| [@kysera/dal](/uk/docs/api/dal)               | Функціональний шар доступу до даних (DAL)             | ~4 КБ  |

### Інфраструктурні пакети (опціональні) {#infrastructure-packages-opt-in}

| Пакет                                         | Опис                                                           | Розмір |
| --------------------------------------------- | -------------------------------------------------------------- | ------ |
| [@kysera/dialects](/uk/docs/api/dialects)     | Адаптери баз даних та інтроспекція схеми                       | ~22 КБ |
| [@kysera/infra](/uk/docs/api/infra)           | Перевірки справності, повторні спроби, запобіжник, завершення  | ~12 КБ |
| [@kysera/debug](/uk/docs/api/debug)           | Логування запитів, профілювання, форматування SQL              | ~5 КБ  |
| [@kysera/testing](/uk/docs/api/testing)       | Утиліти тестування (відкіт транзакцій, фабрики)                | ~6 КБ  |
| [@kysera/migrations](/uk/docs/api/migrations) | Система міграцій із підтримкою пробного запуску (dry-run)      | ~14 КБ |

### Плагіни {#plugins}

| Пакет                                               | Опис                              | Розмір |
| --------------------------------------------------- | --------------------------------- | ------ |
| [@kysera/soft-delete](/uk/docs/plugins/soft-delete) | Плагін м'якого видалення          | ~4 КБ  |
| [@kysera/audit](/uk/docs/plugins/audit)             | Плагін журналювання аудиту        | ~11 КБ |
| [@kysera/timestamps](/uk/docs/plugins/timestamps)   | Плагін автоматичних часових міток | ~4 КБ  |
| [@kysera/rls](/uk/docs/plugins/rls)                 | Плагін безпеки на рівні рядків    | ~53 КБ |

## Архітектура {#architecture}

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

## Швидкий приклад {#quick-example}

### Патерн Repository з плагінами {#repository-pattern-with-plugins}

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

### Функціональний DAL з плагінами {#functional-dal-with-plugins}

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

## Вимоги {#requirements}

- **Середовище виконання**: Node.js >=22.0.0, Bun >=1.0.0 або Deno (експериментальна підтримка)
- **TypeScript**: ^6.0.3 (рекомендовано для найкращого виведення типів)
- **Kysely**: >=0.29.0 (peer-залежність)
- **Валідація в репозиторіях** опціональна. Використовуйте Zod ^4.3.6, Valibot, TypeBox або власний адаптер. `@kysera/migrations` вимагає Zod ^4.3.6.
- **Система модулів**: лише ESM (без CommonJS)

## Підтримка баз даних {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## Наступні кроки {#next-steps}

- [Швидкий старт](/uk/docs/getting-started) — короткий посібник із налаштування за 5 хвилин
- [Основні концепції](/uk/docs/core-concepts/overview) — розуміння архітектури
- [Довідник API](/uk/docs/api/overview) — огляд усіх пакетів
- [CLI](/uk/docs/cli/overview) — ініціалізація проєкту та запуск міграцій
