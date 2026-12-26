---
title: "Обзор плагинов"
description: "Обзор системы плагинов Kysera"
slug: "/ru/docs/plugins/overview"
locale: "ru"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# Система плагинов {#plugin-system}

Система плагинов Kysera позволяет расширять функциональность репозиториев без изменения основного кода. Все плагины работают через единый слой выполнения **@kysera/executor**, обеспечивая согласованное поведение как для паттерна Repository, так и для паттерна DAL.

## Доступные плагины {#available-plugins}

| Плагин                                      | Пакет                 | Описание                                       |
| ------------------------------------------- | --------------------- | ---------------------------------------------- |
| [Soft Delete](/ru/docs/plugins/soft-delete) | `@kysera/soft-delete` | Помечает записи как удалённые без удаления     |
| [Audit](/ru/docs/plugins/audit)             | `@kysera/audit`       | Отслеживает все изменения БД с историей        |
| [Timestamps](/ru/docs/plugins/timestamps)   | `@kysera/timestamps`  | Автоматические поля created_at/updated_at      |
| [RLS](/ru/docs/plugins/rls)                 | `@kysera/rls`         | Безопасность на уровне строк для мультитенанта |

## Использование плагинов {#using-plugins}

### Базовая настройка с паттерном Repository {#basic-setup-with-repository-pattern}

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

### Базовая настройка с паттерном DAL {#basic-setup-with-dal-pattern}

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

## Архитектура плагинов {#plugin-architecture}

Система плагинов Kysera построена на базе **@kysera/executor**, который предоставляет единый слой выполнения как для паттерна Repository, так и для паттерна DAL. Плагины валидируются, сортируются по зависимостям и приоритету и могут расширять функциональность несколькими способами:

### 1. Перехват запросов {#1-query-interception}

Изменение конструкторов запросов перед выполнением. Работает **как в паттерне Repository, так и в паттерне DAL**:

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

**Перехватываемые операции:**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE, Kysely 0.28+)

### 2. Расширение репозитория (только для Repository) {#2-repository-extension-repository-only}

Добавление новых методов в репозитории:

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

### Жизненный цикл плагина {#plugin-lifecycle}

Плагины проходят полный жизненный цикл, управляемый исполнителем:

1. **Валидация**: плагины проверяются на зависимости, конфликты и циклические ссылки
2. **Упорядочивание**: порядок плагинов определяется топологической сортировкой с учётом приоритета
3. **Инициализация**: для каждого плагина по порядку вызывается `onInit()`
4. **Выполнение**: применяются перехват запросов и расширения репозитория
5. **Очистка**: при уничтожении исполнителя вызывается `onDestroy()` (если реализован)

### Как это работает {#how-it-works}

1. **createORM** или **createExecutor** валидирует и инициализирует плагины
2. **Executor** оборачивает Kysely в `Proxy`, перехватывающий методы построения запросов
3. **Перехват запросов** применяется к: `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`, `mergeInto`
4. **Расширения репозитория** добавляют методы через `extendRepository()`
5. **Обёртка транзакций** сохраняет поведение плагинов внутри транзакций
6. **Очистка** выполняется через `onDestroy()` при уничтожении исполнителя

**Перехватываемые методы:**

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

## Интерфейс плагина {#plugin-interface}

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

:::note{title="Таблицы с псевдонимами"}
При добавлении условий по столбцам в `interceptQuery` квалифицируйте их через `context.alias ?? context.table` — когда таблице назначен псевдоним, SQL предоставляет только этот псевдоним в качестве имени корреляции.
:::

## Порядок выполнения плагинов {#plugin-order}

Порядок плагинов определяется алгоритмом `resolvePluginOrder`:

1. **Топологическая сортировка**: плагины с зависимостями ДОЛЖНЫ выполняться после своих зависимостей
2. **Приоритет**: на одном уровне плагин с более высоким `priority` выполняется первым (по умолчанию: 0)
3. **Разрешение равенства**: по алфавиту по имени для стабильности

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

:::tip{title="Рекомендации по приоритетам"}

- **1100**: Контекстные плагины (маршрутизация схем, привязка контекста запроса) — выполняются до плагинов безопасности, чтобы те могли прочитать разрешённый контекст; здесь выполняется встроенный `schemaPlugin` из `@kysera/executor`
- **1000**: Плагины безопасности (RLS) — должны обеспечивать соблюдение политик доступа раньше всего остального
- **500**: Плагины фильтрации (soft-delete) — фильтруют записи после проверки безопасности
- **100**: Плагины преобразования (timestamps) — изменяют данные
- **50**: Плагины аудита — фиксируют итоговое состояние после всех преобразований
- **0**: Приоритет по умолчанию
- **-100**: Отладочные плагины — логирование, профилирование (выполняются последними)

Эти уровни экспортируются как `PLUGIN_PRIORITIES` (`CONTEXT`, `SECURITY`, `FILTER`, `TRANSFORM`, `AUDIT`, `DEFAULT`, `DEBUG`) из `@kysera/core`.
:::

## Валидация плагинов {#plugin-validation}

Пакет **@kysera/executor** валидирует плагины при инициализации для обеспечения корректности:

**Проверки при валидации:**

- ✅ Отсутствие дублирующихся имён плагинов
- ✅ Наличие всех зависимостей
- ✅ Отсутствие циклических зависимостей (обнаруживаются с помощью DFS)
- ✅ Отсутствие конфликтующих плагинов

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

**Валидация выполняется автоматически:**

- При вызове `createORM(db, plugins)` (через `createExecutor`)
- При прямом вызове `createExecutor(db, plugins)`

Если `onInit()` плагина выбрасывает исключение во время создания исполнителя, сбой проявляется как `PluginValidationError` с типом `'INITIALIZATION_FAILED'`.

## Создание собственных плагинов {#creating-custom-plugins}

Подробные инструкции по созданию собственных плагинов см. в [Руководстве по разработке плагинов](/ru/docs/plugins/authoring-guide).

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
