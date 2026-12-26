---
title: "Огляд плагінів"
description: "Огляд системи плагінів Kysera"
slug: "/uk/docs/plugins/overview"
locale: "uk"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# Система плагінів {#plugin-system}

Система плагінів Kysera дозволяє розширювати функціональність репозиторіїв без зміни основного коду. Усі плагіни працюють через єдиний рівень виконання пакету **@kysera/executor**, забезпечуючи узгоджену поведінку як для патерну Repository, так і для DAL.

## Доступні плагіни {#available-plugins}

| Плагін                                       | Пакет                 | Опис                                          |
| -------------------------------------------- | --------------------- | --------------------------------------------- |
| [Soft Delete](/uk/docs/plugins/soft-delete)  | `@kysera/soft-delete` | Позначення записів як видалених без вилучення |
| [Audit](/uk/docs/plugins/audit)              | `@kysera/audit`       | Відстеження всіх змін у БД з історією         |
| [Timestamps](/uk/docs/plugins/timestamps)    | `@kysera/timestamps`  | Автоматичні поля created_at/updated_at        |
| [RLS](/uk/docs/plugins/rls)                  | `@kysera/rls`         | Безпека на рівні рядків для мультитенантності |

## Використання плагінів {#using-plugins}

### Базове налаштування з патерном Repository {#basic-setup-with-repository-pattern}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { timestampsPlugin, type TimestampMethods } from '@kysera/timestamps'
import type { Kysely } from 'kysely'

interface User {
  id: number
  email: string
  created_at: Date
  updated_at: Date | null
  deleted_at: Date | null
}
interface Database { users: User }

async function userTools(db: Kysely<Database>, getUserId: () => string | null) {
  const orm = await createORM(db, [softDeletePlugin(), auditPlugin({ getUserId }), timestampsPlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User> &
    AuditRepositoryExtensions<User> & TimestampMethods<User>
  return {
    archive: (id: number) => users.softDelete(id),
    history: (id: number) => users.getAuditHistory(id),
    recent: () => users.findRecentlyCreated()
  }
}
```

### Базове налаштування з патерном DAL {#basic-setup-with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, createContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin()
])

// DAL queries automatically get plugin behavior
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

const ctx = createContext(executor)
const users = await getActiveUsers(ctx) // Soft-delete filter applied automatically!
```

## Архітектура плагінів {#plugin-architecture}

Система плагінів Kysera побудована на базі **@kysera/executor**, який забезпечує єдиний рівень виконання для патернів Repository та DAL. Плагіни проходять валідацію, сортуються за залежностями й пріоритетом і можуть розширювати функціональність кількома способами:

### 1. Перехоплення запитів {#1-query-interception}

Модифікація конструкторів запитів перед виконанням. Працює в **обох патернах — Repository та DAL**:

<!-- doc-snippet: skip -->
```typescript
interceptQuery(qb, context) {
  if (context.operation === 'select') {
    // Automatically filter soft-deleted records
    return qb.where('deleted_at', 'is', null)
  }
  return qb
}
```

**Перехоплювані операції:**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE, Kysely 0.28+)

### 2. Розширення репозиторіїв (лише для Repository) {#2-repository-extension-repository-only}

Додавання нових методів до репозиторіїв:

<!-- doc-snippet: skip -->
```typescript
extendRepository(repo) {
  return {
    ...repo,
    async softDelete(id) { /* ... */ },
    async restore(id) { /* ... */ }
  }
}
```

### Життєвий цикл плагіна {#plugin-lifecycle}

Плагіни проходять повний життєвий цикл під керуванням виконавця:

1. **Валідація**: плагіни перевіряються на залежності, конфлікти та циклічні посилання
2. **Впорядкування**: порядок плагінів визначається топологічним сортуванням із урахуванням пріоритету
3. **Ініціалізація**: для кожного плагіна по черзі викликається `onInit()`
4. **Виконання**: застосовується перехоплення запитів і розширення репозиторіїв
5. **Очищення**: викликається `onDestroy()` при знищенні виконавця (якщо реалізовано)

### Як це працює {#how-it-works}

1. **createORM** або **createExecutor** валідує та ініціалізує плагіни
2. **Виконавець** обгортає Kysely за допомогою Proxy, який перехоплює методи побудови запитів
3. **Перехоплення запитів** застосовується до: `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`, `mergeInto`
4. **Розширення репозиторіїв** додають методи через `extendRepository()`
5. **Обгортка транзакцій** зберігає поведінку плагінів усередині транзакцій
6. **Очищення** відбувається через `onDestroy()` під час знищення виконавця

**Перехоплювані методи:**

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → 'select'
  'insertInto',   // INSERT queries → 'insert'
  'updateTable',  // UPDATE queries → 'update'
  'deleteFrom',   // DELETE queries → 'delete'
  'replaceInto',  // MySQL REPLACE  → 'replace'
  'mergeInto'     // SQL MERGE      → 'merge'
] as const
```

## Інтерфейс плагіна {#plugin-interface}

```typescript
interface Plugin {
  /** Unique plugin name (e.g., '@kysera/soft-delete') */
  readonly name: string

  /** Plugin version (semantic versioning) */
  readonly version: string

  /** Plugins this depends on (must be loaded first) */
  readonly dependencies?: readonly string[]

  /** Higher priority = runs first (default: 0) */
  readonly priority?: number

  /** Incompatible plugins */
  readonly conflictsWith?: readonly string[]

  /**
   * Lifecycle: Called once when plugin is initialized
   * Use for setup, validation, or checking database schema
   */
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void

  /**
   * Query interception: Modify query builder before execution
   * Works in both Repository and DAL patterns
   * Applied to: selectFrom, insertInto, updateTable, deleteFrom, replaceInto, mergeInto
   */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /**
   * Repository extensions: Add methods to repositories
   * Repository pattern only (not available in DAL)
   */
  extendRepository?<T extends object>(repo: T): T

  /**
   * Lifecycle: Called when plugin is destroyed/cleaned up
   * Use for cleanup tasks (close connections, clear intervals, etc.)
   */
  onDestroy?(): Promise<void> | void
}

interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'

  /**
   * Base table name without schema qualifier or alias.
   * For selectFrom('public.users as u') this is 'users'.
   */
  readonly table: string

  /** Table alias when the reference was aliased ('users as u' → 'u') */
  readonly alias?: string

  /** Original table expression as written (e.g. 'public.users as u') */
  readonly tableExpression?: string

  /**
   * Current schema context (from withSchema(), or an explicit qualifier
   * in the table expression, which takes precedence).
   * undefined means default schema is being used.
   */
  readonly schema?: string

  /** Metadata shared across plugin chain */
  readonly metadata: Record<string, unknown>
}
```

:::note{title="Таблиці з псевдонімами"}
Додаючи умови до стовпців у `interceptQuery`, уточнюйте їх через `context.alias ?? context.table` — щойно таблиці надано псевдонім, SQL відкриває як ім'я кореляції лише цей псевдонім.
:::

## Порядок виконання плагінів {#plugin-order}

Порядок плагінів визначається алгоритмом `resolvePluginOrder`:

1. **Топологічне сортування**: плагіни із залежностями ПОВИННІ виконуватися після своїх залежностей
2. **Пріоритет**: у межах одного рівня першим виконується плагін із вищим `priority` (за замовчуванням: 0)
3. **Розв'язання збігів**: за алфавітом за назвою для стабільності

```typescript
// Plugins are automatically sorted by priority (higher = runs first)
const orm = await createORM(db, [
  auditPlugin(),        // priority: 50  (AUDIT)
  softDeletePlugin(),   // priority: 500 (FILTER)
  rlsPlugin({ schema }),// priority: 1000 (SECURITY - runs first!)
  timestampsPlugin()    // priority: 100 (TRANSFORM)
])

// Actual execution order (highest priority first):
// 1. RLS        (1000) - Security: enforce access policies
// 2. Soft-delete (500) - Filter: exclude deleted records
// 3. Timestamps  (100) - Transform: inject timestamps
// 4. Audit        (50) - Audit: log final state of operations
```

:::tip{title="Рекомендації щодо пріоритетів"}

- **1100**: плагіни контексту (маршрутизація схем, обмеження запиту) — виконуються перед безпекою, щоб плагіни безпеки могли зчитати визначений контекст; тут працює вбудований `schemaPlugin` з `@kysera/executor`
- **1000**: плагіни безпеки (RLS) — мають застосовувати політики доступу раніше за все інше
- **500**: плагіни фільтрації (soft-delete) — фільтрують записи після перевірки безпеки
- **100**: плагіни трансформації (timestamps) — змінюють дані
- **50**: плагіни аудиту — фіксують остаточний стан після всіх трансформацій
- **0**: пріоритет за замовчуванням
- **-100**: плагіни налагодження — журналювання, профілювання (виконуються останніми)

Ці рівні експортуються як `PLUGIN_PRIORITIES` (`CONTEXT`, `SECURITY`, `FILTER`, `TRANSFORM`, `AUDIT`, `DEFAULT`, `DEBUG`) з `@kysera/core`.
:::

## Валідація плагінів {#plugin-validation}

Пакет **@kysera/executor** валідує плагіни під час ініціалізації для гарантування коректності:

**Перевірки валідації:**

- ✅ Відсутність дублікатів імен плагінів
- ✅ Наявність усіх залежностей
- ✅ Відсутність циклічних залежностей (виявляється за допомогою DFS)
- ✅ Відсутність конфліктних плагінів

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([pluginA, pluginB])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'DUPLICATE_NAME' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'CONFLICT' | 'INITIALIZATION_FAILED'
    console.log(error.details) // { pluginName, missingDependency?, conflictingPlugin?, cycle? }
  }
}
```

**Валідація відбувається автоматично:**

- Під час виклику `createORM(db, plugins)` (через `createExecutor`)
- Під час прямого виклику `createExecutor(db, plugins)`

Якщо `onInit()` плагіна викидає виняток під час створення виконавця, помилка проявляється як `PluginValidationError` із типом `'INITIALIZATION_FAILED'`.

## Створення власних плагінів {#creating-custom-plugins}

Докладні інструкції щодо створення власних плагінів дивіться у [Посібнику зі створення плагінів](/uk/docs/plugins/authoring-guide).

```typescript
const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  extendRepository(repo) {
    return {
      ...repo,
      async myCustomMethod() {
        // Custom logic
      }
    }
  }
})
```
