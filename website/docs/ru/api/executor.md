---
title: "@kysera/executor"
description: "Справочник API единого уровня выполнения"
slug: "/ru/docs/api/executor"
locale: "ru"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Единый уровень выполнения для Kysera — обёртка над Kysely с поддержкой плагинов, позволяющая плагинам бесшовно работать как с паттерном Repository, так и с DAL.

## Установка {#installation}

```bash
npm install @kysera/executor kysely
```

## Обзор {#overview}

**Зависимости:** нет (peer: kysely >=0.29.0)

`@kysera/executor` предоставляет единую систему плагинов, которая бесшовно работает как с паттерном Repository, так и с DAL. Она оборачивает экземпляры Kysely, добавляя перехват вызовов для плагинов при полном сохранении типобезопасности и с нулевыми накладными расходами, когда плагины не активны.

## Ключевые возможности {#key-features}

- **Единая система плагинов** — единая архитектура плагинов для Repository и DAL
- **Нулевые накладные расходы** — отсутствие снижения производительности, когда не зарегистрированы плагины-перехватчики
- **Типобезопасность** — полная поддержка TypeScript с сохранением типов Kysely
- **Поддержка транзакций** — плагины автоматически пробрасываются внутрь транзакций
- **Валидация плагинов** — выявляет конфликты, отсутствующие и циклические зависимости
- **Кросс-рантайм** — работает в Node.js, Bun и Deno

## Быстрый старт {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**Перехватываемые методы:**

Исполнитель перехватывает следующие методы Kysely для применения плагинов:

- `selectFrom(table)` — SELECT-запросы
- `insertInto(table)` — INSERT-запросы
- `updateTable(table)` — UPDATE-запросы
- `deleteFrom(table)` — DELETE-запросы
- `replaceInto(table)` — REPLACE-запросы MySQL
- `mergeInto(table)` — SQL MERGE-запросы (Kysely 0.28+)

**Формы ссылки на таблицу:**

Поддерживаются все строковые формы, принимаемые Kysely — плагины всегда получают *базовое* имя таблицы, чтобы списки разрешений продолжали срабатывать, а также псевдоним для корректной квалификации столбцов:

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`, `context.alias = 'u'`
- `'auth.users as u'` → добавляет `context.schema = 'auth'`
- `['users as u', 'posts']` (перекрёстное соединение) → плагины выполняются по одному разу для каждого элемента
- Аргументы в виде подзапросов или динамических построителей проходят без перехвата

Плагины, добавляющие условия на столбцы, должны квалифицировать их через `context.alias ?? context.table` (после назначения псевдонима таблице SQL открывает только псевдоним в качестве имени корреляции). Исходное выражение доступно в `context.tableExpression`, а для пользовательских инструментов экспортируется функция `parseTableReference(expression)`.

**Производные экземпляры (покрытие kysely 0.29):**

Методы API Kysely, возвращающие производные экземпляры, повторно оборачиваются, поэтому перехват плагинов никогда не теряется незаметно:

- `withSchema()` — повторно проксируется с контекстом схемы (кэшируется через LRU)
- `with()` / `withRecursive()` — колбэки CTE получают создателя запросов с поддержкой плагинов; прямая форма выражения в kysely 0.29 (`with(name, query)`) проходит напрямую
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — повторно проксируются
- `withPlugin()` / `withoutPlugins()` сохраняют перехватчики Kysera. `withoutPlugins()` удаляет плагины Kysely, включая схему, заданную через `withSchema()`. Повторно примените эту область видимости перед выполнением запроса к конкретной схеме.
- `transaction()` — полный интерфейс построителя, включая `setIsolationLevel()` и `setAccessMode()`; колбэк получает транзакцию с поддержкой плагинов
- `startTransaction()` — управляемые транзакции поддерживают плагины, включая транзакции, возвращаемые командами `savepoint()` / `rollbackToSavepoint()` / `releaseSavepoint()`
- `connection()` — колбэк получает экземпляр одиночного соединения с поддержкой плагинов

Все остальные методы Kysely пробрасываются без изменений (нативные `#private`-геттеры, такие как `db.schema`, `db.fn`, `db.dynamic`, корректно работают через прокси).

## Основные функции {#core-functions}

### createExecutor {#createexecutor}

Создаёт исполнителя с поддержкой плагинов и асинхронной инициализацией плагинов.

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**Параметры:**

- `db` — экземпляр базы данных Kysely
- `plugins` — массив применяемых плагинов (по умолчанию: `[]`)
- `config.enabled` — включает/отключает перехват плагинами во время выполнения (по умолчанию: `true`)

**Возвращает:** `KyseraExecutor<DB>` — обёртка Kysely с поддержкой плагинов

**Пример:**

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// With multiple plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// With config
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Use like normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

**Инициализация плагинов:**

Плагины проходят следующие этапы:

1. Проверка на конфликты и зависимости
2. Сортировка по приоритету и зависимостям (топологическая сортировка)
3. Инициализация через хук жизненного цикла `onInit` (асинхронно)
4. Кэширование для эффективного перехвата

**Производительность:**

- **Без плагинов / без перехватчиков:** возвращает лёгкий Proxy, который добавляет маркерные свойства `__kysera*` и полностью пропускает перехват запросов (практически нулевые накладные расходы). API производных экземпляров (`transaction()`, `connection()`, `withSchema()`, `with()`) по-прежнему возвращают повторно обёрнутые экземпляры, сохраняя маркеры и плагины
- **С перехватчиками:** использует оптимизированный Proxy с кэшированием методов

### destroyExecutor {#destroyexecutor}

Уничтожает исполнителя и вызывает хуки очистки для всех плагинов.

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**Параметры:**

- `executor` — экземпляр KyseraExecutor для уничтожения

**Возвращает:** `Promise<void>` — разрешается после завершения всех хуков `onDestroy` плагинов

**Пример:**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**Сценарии использования:**

- Завершение работы приложения — освобождение ресурсов плагинов (соединений, таймеров и т. д.)
- Тестирование — обеспечение чистого состояния между тестами
- Горячая перезагрузка — уничтожение старого исполнителя перед созданием нового
- Управление ресурсами — явное освобождение ресурсов плагинов

**Поведение:**

- Вызывает хук `onDestroy()` для каждого плагина в обратном порядке (зависимости — последними)
- Игнорирует плагины без хука `onDestroy`
- Ошибки в хуках `onDestroy` собираются — все хуки всё равно выполняются, после чего в конце выбрасывается одно агрегированное исключение
- Повторный вызов снова запустит хуки `onDestroy` — убедитесь, что вызываете метод только один раз

### createExecutorSync {#createexecutorsync}

Синхронная версия `createExecutor`, пропускающая асинхронную инициализацию плагинов.

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**Параметры:**

- `db` — экземпляр базы данных Kysely
- `plugins` — массив применяемых плагинов (по умолчанию: `[]`)
- `config.enabled` — включает/отключает перехват плагинами (по умолчанию: `true`)

**Возвращает:** `KyseraExecutor<DB>` — обёртка Kysely с поддержкой плагинов

**Пример:**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**Сценарии использования:**

- Плагины без хуков `onInit`
- Критичные к производительности пути инициализации
- Тестовые сценарии, где инициализация не требуется

**Ограничения:**

- Не вызывает хуки `plugin.onInit()`
- Плагины, требующие асинхронной инициализации, не будут работать корректно

### isKyseraExecutor {#iskyseraexecutor}

Защитник типа (type guard) для проверки, является ли значение экземпляром `KyseraExecutor`.

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**Параметры:**

- `value` — экземпляр Kysely или KyseraExecutor для проверки

**Возвращает:** `true`, если значение является KyseraExecutor, иначе `false`

**Пример:**

```typescript
import { isKyseraExecutor, createExecutor } from '@kysera/executor'

function processDb(db: Kysely<DB> | KyseraExecutor<DB>) {
  if (isKyseraExecutor(db)) {
    const plugins = db.__plugins
    console.log(`Using ${plugins.length} plugins`)
  } else {
    console.log('Plain Kysely instance')
  }
}

const executor = await createExecutor(db, [softDeletePlugin()])
processDb(executor) // "Using 1 plugins"
processDb(db) // "Plain Kysely instance"
```

### getPlugins {#getplugins}

Получает список плагинов из KyseraExecutor.

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**Параметры:**

- `executor` — экземпляр KyseraExecutor

**Возвращает:** массив плагинов в порядке выполнения

**Пример:**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

Получает исходный экземпляр Kysely из исполнителя, минуя перехватчики плагинов.

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**Параметры:**

- `executor` — экземпляр Kysely или KyseraExecutor

**Возвращает:** исходный экземпляр Kysely без перехвата плагинами

**Пример:**

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**Сценарии использования:**

- Внутренние запросы плагинов, которые не должны вызывать перехватчики
- Предотвращение двойной фильтрации (например, при проверке собственных записей плагином мягкого удаления)
- Административные операции, требующие полного доступа к базе данных
- Критичные к производительности запросы, где необходимо избежать накладных расходов плагинов

**Безопасность:**

Используйте с осторожностью — обход плагинов может раскрыть удалённые записи, нарушить политики RLS и т. д.
**Предпочитайте `withPluginMetadata`, когда нужно отключить поведение только ОДНОГО плагина** — `getRawDb` отключает все плагины сразу.

### withPluginMetadata {#withpluginmetadata}

Создаёт производный исполнитель, в котором контексты плагинов начинаются с заданных метаданных — безопасная альтернатива `getRawDb` с ограниченной областью действия.

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**Параметры:**

- `executor` — экземпляр Kysely или KyseraExecutor (возвращается без изменений, если не является KyseraExecutor)
- `metadata` — базовые метаданные, объединяемые с каждым `QueryBuilderContext.metadata`

**Пример:**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**Сценарии использования:**

- Внутренние запросы плагинов, которые должны пропускать только собственный предикат этого плагина (именно это используют `findAllWithDeleted`/`restore`/`hardDelete` в плагине мягкого удаления)
- Передача *поведенческих* флагов для отдельного вызова, которые плагин считывает из `context.metadata`

:::danger{title="Контракт безопасности для авторов плагинов"}
Этот канал доступен любому вызывающему коду, у которого есть исполнитель, **без какого-либо контекста аутентификации**. Плагины могут учитывать здесь поведенческие исключения (видимость мягко удалённых строк, уровень подробности), но **никогда** не должны допускать обход механизмов безопасности. `@kysera/rls` намеренно полностью игнорирует этот канал — его единственные способы обхода привязаны к контексту и поддаются аудиту (`ctx.auth.isSystem`, `bypassRoles`, `repo.withoutRLS()`).
:::

### wrapTransaction {#wraptransaction}

Оборачивает транзакцию плагинами из исполнителя.

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**Параметры:**

- `trx` — экземпляр транзакции Kysely
- `plugins` — массив применяемых плагинов

**Возвращает:** `KyseraTransaction<DB>` — транзакция с поддержкой плагинов

**Пример:**

```typescript
import { wrapTransaction, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

await db.transaction().execute(async trx => {
  // Wrap transaction with same plugins as executor
  const wrappedTrx = wrapTransaction(trx, getPlugins(executor))

  // Plugins applied within transaction
  const users = await wrappedTrx.selectFrom('users').selectAll().execute()
})
```

**Примечание:** обычно не требуется — `executor.transaction()` автоматически оборачивает транзакции.

### applyPlugins {#applyplugins}

Вручную применяет плагины к построителю запросов.

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**Параметры:**

- `qb` — экземпляр построителя запросов
- `plugins` — массив применяемых плагинов
- `context` — контекст запроса (operation, table, metadata)

**Возвращает:** модифицированный построитель запросов

**Пример:**

```typescript
import { applyPlugins, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

// Manual plugin application for complex queries
let query = db.selectFrom('users').selectAll()

query = applyPlugins(query, getPlugins(executor), {
  operation: 'select',
  table: 'users',
  metadata: {}
})

const users = await query.execute()
```

**Сценарии использования:**

- Динамическое построение запросов, где автоматический перехват не работает
- Пользовательские паттерны построителя запросов
- Изолированное тестирование поведения плагинов

### validatePlugins {#validateplugins}

Проверяет плагины на наличие конфликтов, зависимостей и циклических зависимостей.

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**Параметры:**

- `plugins` — массив плагинов для проверки

**Выбрасывает:** `PluginValidationError` при неудачной проверке

**Пример:**

```typescript standalone
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([
    { name: 'plugin-a', version: '1.0.0', dependencies: ['plugin-b'] },
    { name: 'plugin-b', version: '1.0.0', dependencies: ['plugin-a'] }
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'CIRCULAR_DEPENDENCY'
    console.log(error.details) // { pluginName: 'plugin-a', cycle: [...] }
  }
}
```

**Проверки валидации:**

1. **Дублирующиеся имена** — каждый плагин должен иметь уникальное имя
2. **Отсутствующие зависимости** — все зависимости должны быть зарегистрированы
3. **Конфликты** — конфликтующие плагины не могут загружаться вместе
4. **Циклические зависимости** — граф зависимостей должен быть ациклическим

**Типы ошибок:**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

Определяет порядок выполнения плагинов с помощью топологической сортировки с учётом приоритета.

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**Параметры:**

- `plugins` — массив плагинов для сортировки

**Возвращает:** отсортированный массив плагинов в порядке выполнения

**Пример:**

```typescript standalone
import { resolvePluginOrder } from '@kysera/executor'

const sorted = resolvePluginOrder([
  { name: 'audit', version: '1.0.0', priority: 0 },
  { name: 'rls', version: '1.0.0', priority: 1000 },
  { name: 'soft-delete', version: '1.0.0', priority: 0 }
])

console.log(sorted.map(p => p.name))
// ['rls', 'audit', 'soft-delete']
// (rls first due to priority 1000 (SECURITY), then alphabetical)
```

**Алгоритм упорядочивания:**

1. **Топологическая сортировка** — плагины с зависимостями выполняются после своих зависимостей
2. **Приоритет** — на одном уровне плагин с более высоким приоритетом выполняется раньше (по умолчанию: 0)
3. **Разрешение совпадений** — в алфавитном порядке по имени для стабильности

**Рекомендации по приоритетам:**

- **1100**: плагины схем/контекста — устанавливают контекст до запуска всего остального
- **1000**: плагины безопасности (RLS) — должны выполнять фильтрацию до того, как другие плагины увидят данные
- **500**: плагины фильтрации (мягкое удаление) — видимость строк
- **100**: плагины преобразования (временные метки) — изменение значений
- **50**: плагины аудита — фиксация итогового состояния
- **0**: стандартные плагины (по умолчанию)

### parseTableReference {#parsetablereference}

Разбирает строку выражения таблицы точно так же, как это делает Kysely. Полезно для пользовательских плагинов и инструментов, которым требуется извлекать базовые имена таблиц из выражений.

<!-- doc-snippet: skip -->
```typescript
function parseTableReference(expression: string): ParsedTableReference

interface ParsedTableReference {
  /** Base table name without schema qualifier or alias */
  readonly table: string
  /** Schema qualifier when present ('public.users' → 'public') */
  readonly schema?: string
  /** Alias when present ('users as u' → 'u') */
  readonly alias?: string
}
```

**Примеры:**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

В точности повторяя собственную грамматику Kysely (`parseAliasedTable`), разделителем псевдонима выступает буквальная строка в **нижнем регистре** `' as '` — `'users AS u'` не разбивается — а разделителем схемы является `.`.
## Типы {#types}

### Plugin {#plugin}

Интерфейс плагина для расширения функциональности Kysera.

```typescript
interface Plugin {
  /** Unique plugin name */
  readonly name: string
  /** Plugin version */
  readonly version: string
  /** Plugin dependencies (must be loaded first) */
  readonly dependencies?: readonly string[]
  /** Higher priority = runs first (default: 0) */
  readonly priority?: number
  /** Plugins that conflict with this one */
  readonly conflictsWith?: readonly string[]

  /** Lifecycle: Called once when plugin is initialized */
  onInit?<DB>(db: Kysely<DB>): Promise<void> | void

  /** Lifecycle: Called when plugin is destroyed (cleanup) */
  onDestroy?(): Promise<void> | void

  /** Query interception: Modify query builder before execution */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /** Repository extensions: Add methods to repositories (Repository pattern only) */
  extendRepository?<T extends object>(repo: T): T
}
```

**Обёртывание ошибок в interceptQuery:**

Если хук `interceptQuery` плагина выбрасывает ошибку, исполнитель оборачивает её в общий объект `Error` с контекстной информацией; исходная ошибка сохраняется в `error.cause`:

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

Это относится как к автоматическому перехвату (через прокси), так и к ручным вызовам `applyPlugins()`. Из-за этого обёртывания проверки `instanceof` для собственного класса ошибок плагина должны выполняться для `error.cause`, а не для самой перехваченной ошибки. (Ошибки, выброшенные из `onInit`, оборачиваются иначе — в `PluginValidationError` с типом `INITIALIZATION_FAILED`.)

**Хуки плагина:**

| Хук                | Когда вызывается                                         | Сценарий использования                         |
| ------------------ | -------------------------------------------------------- | ---------------------------------------------- |
| `onInit`           | Однократно во время `createExecutor`                     | Настройка, валидация, проверка схемы           |
| `onDestroy`        | При очистке (вручную или при завершении работы)          | Закрытие соединений, освобождение ресурсов     |
| `interceptQuery`   | Перед выполнением запроса                                | Добавление условий WHERE, модификация запросов |
| `extendRepository` | При создании репозитория (только для паттерна Repository) | Добавление пользовательских методов            |

**Пример:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const loggingPlugin: Plugin = {
  name: '@myapp/logging',
  version: '1.0.0',
  priority: -10, // Run after other plugins

  onInit: async db => {
    console.log('Plugin initialized')
  },

  interceptQuery: (qb, context) => {
    console.log(`Query: ${context.operation} on ${context.table}`)
    return qb
  }
}
```

### QueryBuilderContext {#querybuildercontext}

Контекст, передаваемый в хуки `interceptQuery`.

```typescript
interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  /** Base table name (alias and schema stripped) */
  readonly table: string
  /** Table alias, if the reference used one ('users as u' → 'u') */
  readonly alias?: string
  /** Original table expression as written ('auth.users as u') */
  readonly tableExpression?: string
  /** Current schema context (if withSchema was called) */
  readonly schema?: string
  /** Additional metadata (shared across plugin chain) */
  readonly metadata: Record<string, unknown>
}
```

**Контекст схемы:**

При использовании `executor.withSchema()` свойство `schema` содержит имя текущей схемы. Это позволяет плагинам корректировать своё поведение в зависимости от контекста схемы:

```typescript standalone
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Plugin } from '@kysera/executor'

function schemaVisibility(): Plugin {
  const plugin = softDeletePlugin()
  const filter = plugin.interceptQuery
  if (!filter) throw new Error('Missing soft-delete interceptor')
  return {
    ...plugin,
    interceptQuery(qb, context) {
      if (context.schema === 'system') return qb
      return filter(qb, context)
    }
  }
}
```

**Пример:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const operations: Plugin = {
  name: '@example/operations',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      context.metadata['visibleSource'] = context.alias ?? context.table
    } else {
      context.metadata['processed_by_my_plugin'] = true
    }
    return qb
  }
}
```

**Использование метаданных:**

Объект `metadata` служит двум целям: плагины могут записывать значения, которые читают другие плагины в цепочке, а код приложения может предварительно заполнять его через `withPluginMetadata(executor, {...})` для отключения поведения конкретного плагина (например, `{ includeDeleted: true }` для мягкого удаления).

:::note{title="Контракт безопасности"}
Канал метаданных доступен любому вызывающему коду, у которого есть ссылка на исполнителя,
без какого-либо контекста аутентификации. Плагины могут учитывать *поведенческие* исключения из него
(видимость строк, детализация и т. д.), но НЕ должны допускать обход механизмов безопасности —
`@kysera/rls` намеренно полностью игнорирует этот канал.
:::

Плагины могут использовать `context.metadata` для взаимодействия:

```typescript standalone
import type { Plugin } from '@kysera/executor'

// Tag internal reads so the next plugin can avoid duplicate logging.
const pluginA: Plugin = {
  name: 'plugin-a',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.table === 'audit_logs') context.metadata['skip_logging'] = true
    return qb
  }
}

const pluginB: Plugin = {
  name: 'plugin-b',
  version: '1.0.0',
  dependencies: ['plugin-a'],
  interceptQuery(qb, context) {
    if (!context.metadata['skip_logging']) console.log(context.operation, context.table)
    return qb
  }
}
```

### KyseraExecutor {#kyseraexecutor-1}

Тип обёртки Kysely с поддержкой плагинов.

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**Свойства:**

- `__kysera` - Маркер типа (всегда `true`)
- `__plugins` - Зарегистрированные плагины в порядке выполнения
- `__rawDb` - Исходный экземпляр Kysely в обход перехватчиков
- `__schema` - Текущий контекст схемы (при использовании `withSchema()`)

**Пример:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// Access marker properties
console.log(executor.__kysera) // true
console.log(executor.__plugins.length) // 1
console.log(executor.__rawDb === db) // true

// Use as normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

### KyseraTransaction {#kyseratransaction}

Тип обёртки транзакции с поддержкой плагинов.

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

Транзакции, созданные из `KyseraExecutor`, автоматически наследуют плагины:

```typescript standalone
import { createExecutor, isKyseraExecutor, getPlugins } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function readActiveUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    // Kysely types the callback parameter as Transaction. Narrow it before inspecting plugins.
    if (!isKyseraExecutor<Database>(trx)) throw new Error('Missing transaction plugins')
    const plugins = getPlugins<Database>(trx).map(plugin => plugin.name)
    const users = await trx.selectFrom('users').selectAll().execute()
    return { plugins, users }
  })
}
```

### ExecutorConfig {#executorconfig}

Конфигурация для создания исполнителя.

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**Пример:**

<!-- doc-snippet: skip -->
```typescript
// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.pluginsEnabled
})
```

### PluginValidationError {#pluginvalidationerror}

Ошибка, выбрасываемая при сбое валидации плагинов.

<!-- doc-snippet: skip -->
```typescript
class PluginValidationError extends Error {
  constructor(
    message: string,
    public readonly type: PluginValidationErrorType,
    public readonly details: PluginValidationDetails
  );
}

type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED';

interface PluginValidationDetails {
  readonly pluginName: string;
  readonly missingDependency?: string;
  readonly conflictingPlugin?: string;
  readonly cycle?: readonly string[];
}
```

**Пример:**

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins(plugins)
} catch (error) {
  if (error instanceof PluginValidationError) {
    switch (error.type) {
      case 'DUPLICATE_NAME':
        console.error(`Duplicate plugin: ${error.details.pluginName}`)
        break
      case 'MISSING_DEPENDENCY':
        console.error(
          `Plugin "${error.details.pluginName}" requires "${error.details.missingDependency}"`
        )
        break
      case 'CONFLICT':
        console.error(
          `Plugin "${error.details.pluginName}" conflicts with "${error.details.conflictingPlugin}"`
        )
        break
      case 'CIRCULAR_DEPENDENCY':
        console.error(`Circular dependency: ${error.details.cycle?.join(' -> ')}`)
        break
    }
  }
}
```

### BaseRepositoryLike {#baserepositorylike}

Базовый интерфейс для репозиториеподобных объектов, которые могут быть расширены плагинами.

```typescript
interface BaseRepositoryLike<DB = unknown> {
  /** The name of the database table this repository manages */
  readonly tableName: string
  /** The Kysely executor (database or transaction) */
  readonly executor: Kysely<DB>
  /** Find a record by its primary key */
  findById?: (id: unknown) => Promise<unknown>
  /** Find all records in the table */
  findAll?: () => Promise<unknown[]>
  /** Create a new record */
  create?: (data: unknown) => Promise<unknown>
  /** Update an existing record by primary key */
  update?: (id: unknown, data: unknown) => Promise<unknown>
  /** Delete a record by primary key (returns deleted record or boolean) */
  delete?: (id: unknown) => Promise<unknown>
}
```

Этот интерфейс представляет минимальный контракт, которому должен соответствовать репозиториеподобный объект для расширения плагинами. Он разработан для работы как с паттерном `@kysera/repository`, так и с пользовательскими реализациями репозиториев.

### isRepositoryLike {#isrepositorylike}

Защитник типа (type guard) для проверки, является ли объект репозиториеподобным.

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**Параметры:**

- `obj` - Проверяемый объект

**Возвращает:** `true`, если объект является репозиториеподобным, иначе `false`

**Пример:**

<!-- doc-snippet: skip -->
```typescript
import { isRepositoryLike } from '@kysera/executor'

// In a plugin's extendRepository method:
extendRepository<T extends object>(repo: T): T {
  if (!isRepositoryLike(repo)) {
    return repo // Not a repository, skip extension
  }

  // Now we can safely access repo.tableName and repo.executor
  const { tableName, executor } = repo
  // ... extend the repository
}
```

## Перехватываемые методы {#intercepted-methods}

Исполнитель перехватывает следующие методы Kysely для применения плагинов:

```typescript
const INTERCEPTED_METHODS = [
  'selectFrom',
  'insertInto',
  'updateTable',
  'deleteFrom',
  'replaceInto', // MySQL REPLACE
  'mergeInto'    // SQL MERGE (Kysely 0.28+)
] as const

type InterceptedMethod = (typeof INTERCEPTED_METHODS)[number]
```

Сопоставление методов и операций выполняется внутренне:

| Метод            | Операция    |
| ---------------- | ----------- |
| `selectFrom`     | `'select'`  |
| `insertInto`     | `'insert'`  |
| `updateTable`    | `'update'`  |
| `deleteFrom`     | `'delete'`  |
| `replaceInto`    | `'replace'` |
| `mergeInto`      | `'merge'`   |

**Перехват методов:**

| Метод Kysely         | Тип операции   | Применение плагинов |
| -------------------- | -------------- | ------------------- |
| `selectFrom(table)`  | `'select'`     | ✅ Да               |
| `insertInto(table)`  | `'insert'`     | ✅ Да               |
| `updateTable(table)` | `'update'`     | ✅ Да               |
| `deleteFrom(table)`  | `'delete'`     | ✅ Да               |
| `replaceInto(table)` | `'replace'`    | ✅ Да               |
| `mergeInto(table)`   | `'merge'`      | ✅ Да               |
| Методы, не указанные выше | Н/П       | ❌ Проходят напрямую (привязаны к целевому объекту) |

**Что это означает:**

- Перехват плагинов запускают только методы, начинающие запрос с указания таблицы
- Методы построителя (`.where()`, `.select()`, `.join()` и т. д.) проходят без изменений
- Методы выполнения (`.execute()`, `.executeTakeFirst()`) проходят без изменений
- Методы схемы (`.schema`, `.introspection`) проходят без изменений
- Методы производных экземпляров (`withSchema()`, `transaction()`, `with()`, ...) повторно оборачиваются, чтобы перехват никогда не терялся незаметно — см. список производных экземпляров в разделе [Быстрый старт](#quick-start)

**Пример:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin intercepted (selectFrom triggers interception)
const users = await executor.selectFrom('users').selectAll().execute()
// WHERE deleted_at IS NULL is added

// ✅ Plugin intercepted inside CTE (.with() is intercepted)
const result = await executor
  .with('active_users', qb => qb.selectFrom('users').selectAll())
  .selectFrom('active_users')
  .selectAll()
  .execute()
// soft-delete filter applied inside CTE definition
```

## Ограничения {#limitations}

Хотя исполнитель предоставляет мощные возможности для работы с плагинами, следует учитывать некоторые ограничения:

### 1. Шаблонные строки SQL {#1-sql-template-strings-sql}

Необработанные шаблонные строки SQL полностью обходят перехват плагинами:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql } from 'kysely'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ NO plugin filtering - raw SQL bypasses interception
const { rows: rawUsers } = await sql<User>`SELECT * FROM users`.execute(executor)
// Returns ALL users including deleted ones

// ✅ Use query builder instead
const users = await executor.selectFrom('users').selectAll().execute()
// Soft-delete filter applied correctly
```

**Обходной путь:** используйте методы построителя запросов Kysely вместо сырого SQL, когда требуется работа плагинов.

### 2. CTE (обобщённые табличные выражения) {#2-ctes-common-table-expressions}

CTE с использованием `.with()` и `.withRecursive()` **перехватываются**. Исполнитель оборачивает колбэк так, чтобы запросы внутри определения CTE проходили через прокси плагинов, а результат `.with()` также оборачивается:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin filtering applied inside CTE
const result = await executor
  .with('active_users', qb =>
    qb.selectFrom('users').selectAll() // soft-delete filter applied here
  )
  .selectFrom('active_users')
  .selectAll()
  .execute()

// ✅ Recursive CTEs also intercepted
const visible = await executor
  .withRecursive('visible_posts', qb => qb.selectFrom('posts').selectAll())
  .selectFrom('visible_posts')
  .selectAll()
  .execute()
```

### 3. Динамическое построение запросов {#3-dynamic-query-building}

Запросы, построенные вне контекста исполнителя, не перехватываются плагинами:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ Building query before passing to executor
const baseQuery = db.selectFrom('users').selectAll()
const unfiltered = await baseQuery.execute() // No Kysera interceptors

// ✅ Build query through executor
const users = await executor.selectFrom('users').selectAll().execute()
```

**Обходной путь:** всегда начинайте запросы от исполнителя, а не от исходного экземпляра базы данных.

### 4. Подзапросы {#4-subqueries}

Подзапросы, созданные с помощью `.selectFrom()` внутри выражений, не вызывают перехват:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ⚠️ Outer query gets filtering, subquery doesn't
const posts = await executor
  .selectFrom('posts')
  .select([
    'posts.id',
    'posts.title',
    eb =>
      eb
        .selectFrom('users') // Subquery - no soft-delete filter!
        .select('name')
        .whereRef('users.id', '=', 'posts.user_id')
        .as('author_name')
  ])
  .execute()

// Filter the joined table explicitly.
const visiblePosts = await executor
  .selectFrom('posts')
  .innerJoin('users', 'users.id', 'posts.user_id')
  .where('users.deleted_at', 'is', null) // Manual filter for join
  .select(['posts.id', 'posts.title', 'users.name as author_name'])
  .execute()
```

**Обходной путь:** используйте соединения (join) вместо подзапросов или применяйте фильтры плагинов вручную.

### 5. Интроспекция схемы {#5-schema-introspection}

Методы интроспекции схемы Kysely обходят плагины:

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**Примечание:** это ожидаемое поведение — интроспекция работает только с метаданными и не должна фильтроваться.

## Паттерны использования {#usage-patterns}

### С паттерном Repository {#with-repository-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  return users.softDelete(userId)
}
```

### С паттерном DAL {#with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Create DAL queries
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Plugins applied automatically
const users = await getUsers(executor)

// Plugins work in transactions
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  return user
})
```

### Распространение транзакций {#transaction-propagation}

Плагины автоматически распространяются на транзакции:

```typescript
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

await executor.transaction().execute(async trx => {
  // trx inherits all plugins from executor
  const users = await trx.selectFrom('users').selectAll().execute()
  // ✅ Soft-delete filter applied
  // ✅ RLS filter applied

  await trx.insertInto('posts').values({ title: 'Post', user_id: 1 }).execute()
  // ✅ RLS context applied
})
```

### Обход плагинов {#bypassing-plugins}

Используйте `getRawDb` для обхода перехватчиков плагинов:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

### Пример пользовательского плагина {#custom-plugin-example}

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor, type Plugin } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database { users: { id: number; tenant_id: string } }

// Delegate the security boundary to the policy engine.
// Do not attach an unrestricted getRawDb() method to a tenant-facing repository.
const tenantPlugin = (): Plugin => {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  return rlsPlugin({ schema })
}

async function userReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [tenantPlugin()])
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, () =>
      executor.selectFrom('users').selectAll().execute()
    )
}
```

## Архитектура {#architecture}

### Принцип работы {#how-it-works}

Исполнитель использует различные стратегии в зависимости от конфигурации плагинов:

**1. Путь только с маркерами** (плагинов нет или ни у одного плагина нет `interceptQuery`):

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

Экземпляр никогда не мутируется с помощью `Object.assign` — Kysely полагается на
приватные поля `#private`, и мутация экземпляра вызывающего кода привела бы к утечке
маркеров в него. `__plugins` всегда отражает переданные вами плагины (они всё равно могут
предоставлять `extendRepository` или хуки жизненного цикла даже без перехватчиков).

Даже на этом пути не всё передаётся напрямую: API производных экземпляров
(`transaction()`, `connection()`, `withSchema()`, `with()`, ...) по-прежнему возвращают
повторно обёрнутые экземпляры, чтобы маркеры и плагины сохранялись при создании производных. Обычные
методы запросов привязываются к базовому экземпляру Kysely и проходят напрямую.

**2. Путь с прокси** (с перехватчиками):

<!-- doc-snippet: skip -->
```typescript
// Creates Proxy to intercept method calls
return new Proxy(db, {
  get(target, prop) {
    if (prop === 'selectFrom') {
      return table => {
        let qb = target.selectFrom(table)
        const context = { operation: 'select', table, metadata: {} }
        for (const plugin of interceptors) {
          qb = plugin.interceptQuery(qb, context)
        }
        return qb
      }
    }
    // ... similar for insertInto, updateTable, deleteFrom
  }
})
```

### Перехватываемые методы {#intercepted-methods-1}

Эти методы вызывают перехват плагинами:

| Метод                | Операция    | Контекст                           |
| -------------------- | ----------- | ---------------------------------- |
| `selectFrom(table)`  | `'select'`  | Построитель запросов для SELECT    |
| `insertInto(table)`  | `'insert'`  | Построитель запросов для INSERT    |
| `updateTable(table)` | `'update'`  | Построитель запросов для UPDATE    |
| `deleteFrom(table)`  | `'delete'`  | Построитель запросов для DELETE    |
| `replaceInto(table)` | `'replace'` | Построитель запросов для REPLACE   |
| `mergeInto(table)`   | `'merge'`   | Построитель запросов для MERGE     |

Методы, не перечисленные выше, проходят без перехвата (привязанные к целевому объекту); методы производных экземпляров (`withSchema()`, `transaction()`, `with()`, ...) возвращают повторно обёрнутые экземпляры, чтобы плагины никогда не терялись незаметно.

:::note{title="Перехват внутри обобщённых табличных выражений"}
В `with()` и `withRecursive()` колбэк получает создатель запросов с поддержкой плагинов. Чтение физической таблицы, такое как `qb.selectFrom('users')` внутри этого колбэка, запускает перехватчики запросов. Последующее неквалифицированное чтение по имени CTE пропускает их, поэтому исполнитель никогда не добавляет лишний фильтр к результату CTE.

Квалифицированная схемой физическая таблица или цель записи всё равно перехватывается, даже если у CTE такое же имя. Предварительно построенное выражение, переданное напрямую в `with()`, сохраняет правила создавшего его построителя. Создавайте его через исполнителя, чтобы применялись фильтры Kysera.
:::

### Жизненный цикл плагинов {#plugin-lifecycle}

1. **Валидация** — `validatePlugins()` проверяет наличие конфликтов, зависимостей и циклических зависимостей
2. **Упорядочивание** — `resolvePluginOrder()` выполняет топологическую сортировку с учётом приоритета
3. **Инициализация** — для каждого плагина по порядку вызывается `onInit()` (асинхронно)
4. **Фильтрация** — в качестве перехватчиков кэшируются только плагины с `interceptQuery`
5. **Выполнение** — перехватчики применяются при каждом вызове перехватываемого метода

### Обработка транзакций {#transaction-handling}

Транзакции наследуют плагины автоматически:

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

Также поддерживается ручное обёртывание с помощью `wrapTransaction(trx, plugins)`.

Обратите внимание, что обёрнутые построители транзакций и соединений структурно
совместимы с построителями Kysely, но **не** являются их экземплярами (`instanceof`); если
библиотека требует нативные классы, используйте `__rawDb` в качестве запасного выхода. Их
типы экспортируются как `WrappedTransactionBuilder<DB>` (из
`executor.transaction()`, с `setAccessMode` / `setIsolationLevel` /
`execute`) и `WrappedControlledTransactionBuilder<DB>` (из
`executor.startTransaction()`) для использования в ваших собственных сигнатурах.

## Производительность {#performance}

### Быстрые пути с нулевыми накладными расходами {#zero-overhead-fast-paths}

Исполнитель использует несколько стратегий оптимизации:

1. **Без плагинов / без перехватчиков:** возвращает Proxy только с маркерами (накладные расходы близки к нулю)
2. **С перехватчиками:** использует оптимизированный Proxy с:
   - кэшированием методов (во избежание повторных вызовов `.bind()`)
   - поиском на основе Set (сложность O(1) вместо O(n))
   - кэшированными перехватываемыми методами
   - кэшированной обёрткой транзакций

### Бенчмарки {#benchmarks}

<!-- doc-snippet: skip -->
```typescript
// Plain Kysely
const db = new Kysely({ ... });
const users = await db.selectFrom('users').selectAll().execute();
// Baseline: 1.0x

// Executor with no plugins
const executor = await createExecutor(db, []);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (negligible overhead)

// Executor with non-interceptor plugins
const executor = await createExecutor(db, [auditPlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (no interception, minimal overhead)

// Executor with interceptor plugins
const executor = await createExecutor(db, [softDeletePlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.1x (Proxy overhead + plugin execution)
```
## Плагин Schema {#schema-plugin}

Пакет executor включает встроенный плагин Schema для унифицированного управления схемами во всех запросах.

### schemaPlugin {#schemaplugin}

Создаёт плагин управления схемами с возможностью валидации и разрешения схемы.

<!-- doc-snippet: skip -->
```typescript
import { schemaPlugin, getResolvedSchema } from '@kysera/executor'

function schemaPlugin(options?: SchemaPluginOptions): Plugin
```

### SchemaPluginOptions {#schemapluginoptions}

```typescript
interface SchemaPluginOptions {
  /** Default schema for all queries. Default: 'public' */
  defaultSchema?: string
  /** Dynamic schema resolver called per-query */
  resolveSchema?: (context: QueryBuilderContext) => string | undefined
  /** Async function to validate schema exists during onInit() */
  validateSchema?: (schema: string) => boolean | Promise<boolean>
  /** Whitelist of permitted schemas */
  allowedSchemas?: string[]
  /** If true, throws error for invalid schema; if false, falls back to default. Default: true */
  strictValidation?: boolean
}
```

### Примеры использования {#usage-examples}

**Базовое использование со схемой по умолчанию:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="Только валидация и метаданные — без переписывания запросов"}
`schemaPlugin` **не** переписывает запросы для выполнения в другой схеме. Его `interceptQuery` только валидирует схему (по `allowedSchemas`) и записывает разрешённую схему в `context.metadata.__resolvedSchema` для последующих плагинов. Чтобы действительно направлять запросы в нужную схему, используйте `executor.withSchema('...')` — как в мультитенантном примере ниже.
:::

**Со списком разрешённых схем:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'auth', 'admin'],
    strictValidation: true // throws on invalid schema
  })
])

// Works - schema is in whitelist
const users = await executor.withSchema('auth').selectFrom('users').selectAll().execute()

// Throws SchemaValidationError - 'private' not in whitelist
const data = await executor.withSchema('private').selectFrom('data').selectAll().execute()
```

**Мультитенантность со списком разрешённых схем:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b', 'tenant_c'],
    strictValidation: true // throws SchemaValidationError for unknown schemas
  })
])

// Per-request: use withSchema() to set tenant context
app.use((req, res, next) => {
  const tenantSchema = `tenant_${req.tenantId}`
  req.db = executor.withSchema(tenantSchema)
  next()
})

// In route handlers - automatically uses tenant schema
app.get('/users', async (req, res) => {
  const users = await req.db.selectFrom('users').selectAll().execute()
  res.json(users)
})
```

**Динамическое разрешение схемы (метаданные на уровне запроса):**

Используйте `resolveSchema` для вычисления *разрешённой схемы* для каждого запроса — для валидации и передачи последующим плагинам. Это не изменяет схему, в которой выполняется SQL:

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    resolveSchema: (context) => {
      // Classify tables into logical schemas
      if (context.table.startsWith('auth_')) return 'auth'
      if (context.table.startsWith('admin_')) return 'admin'
      // Use schema from withSchema() if set, otherwise default
      return context.schema
    }
  })
])

// metadata.__resolvedSchema = 'auth' (query SQL unchanged)
await executor.selectFrom('auth_users').selectAll().execute()

// metadata.__resolvedSchema = 'admin' (query SQL unchanged)
await executor.selectFrom('admin_settings').selectAll().execute()

// metadata.__resolvedSchema = 'public' (default)
await executor.selectFrom('users').selectAll().execute()
```

Вычисленное значение валидируется по `allowedSchemas` (выбрасывает ошибку или использует запасной вариант в соответствии со `strictValidation`) и сохраняется в `context.metadata.__resolvedSchema`, откуда плагины безопасности или фильтрации могут прочитать его через `getResolvedSchema()`. Для фактической маршрутизации схем сочетайте с `executor.withSchema()`.

**С валидацией схемы:**

```typescript standalone
import type { Kysely } from 'kysely'
import { createPostgresAdapter } from '@kysera/dialects'
import { createExecutor, schemaPlugin } from '@kysera/executor'

function createTenantExecutor<DB>(db: Kysely<DB>) {
  const postgres = createPostgresAdapter()
  return createExecutor<DB>(db, [
    schemaPlugin({
      defaultSchema: 'tenant_123',
      validateSchema: schema => postgres.schemaExists(db, schema)
    })
  ])
}
```

### getResolvedSchema {#getresolvedschema}

Вспомогательная функция для получения разрешённой схемы из метаданных контекста запроса.

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

Используется другими плагинами для доступа к разрешённой схеме:

```typescript
const myPlugin: Plugin = {
  name: 'my-plugin',
  version: '1.0.0',
  dependencies: ['@kysera/schema'], // Ensure schema plugin runs first

  interceptQuery: (qb, context) => {
    const schema = getResolvedSchema(context)
    console.log(`Query running in schema: ${schema}`)
    return qb
  }
}
```

### SchemaValidationError {#schemavalidationerror}

Ошибка, выбрасываемая при сбое валидации схемы.

<!-- doc-snippet: skip -->
```typescript
class SchemaValidationError extends Error {
  constructor(
    message: string,
    readonly schema: string,
    readonly allowedSchemas?: string[]
  )
}
```

**Пример:**

При выбрасывании из `interceptQuery` исполнитель оборачивает ошибку в обычный `Error`, а исходная ошибка доступна в `error.cause` (см. [Оборачивание ошибок в interceptQuery](#plugin)) — поэтому проверяйте `error.cause`:

```typescript
import { SchemaValidationError } from '@kysera/executor'

try {
  await executor.withSchema('invalid').selectFrom('users').execute()
} catch (error) {
  if (error instanceof Error && error.cause instanceof SchemaValidationError) {
    console.log(`Invalid schema: ${error.cause.schema}`)
    console.log(`Allowed schemas: ${error.cause.allowedSchemas?.join(', ')}`)
  }
}
```

При вызове `createExecutor()` (то есть при выбрасывании из `onInit`, например из-за некорректного `defaultSchema`) ошибка проявляется как `PluginValidationError` с типом `INITIALIZATION_FAILED`.

### Детали плагина {#plugin-details}

- **Имя:** `@kysera/schema`
- **Версия:** `1.0.0`
- **Приоритет:** `1100` (уровень CONTEXT — намеренно выше уровня SECURITY/RLS с приоритетом 1000)

Приоритет уровня CONTEXT гарантирует, что контекст схемы будет разрешён до того, как запрос обработают плагины безопасности вроде RLS (приоритет 1000) и плагины фильтрации вроде soft-delete (приоритет 500), чтобы они могли прочитать `metadata.__resolvedSchema`.

## Смотрите также {#see-also}

- [Repository API](/ru/docs/api/repository) - Справочник по паттерну Repository
- [DAL API](/ru/docs/api/dal) - Справочник по функциональному уровню доступа к данным (DAL)
- [Обзор плагинов](/ru/docs/plugins/overview) - Обзор системы плагинов
- [Руководство по созданию плагинов](/ru/docs/plugins/authoring-guide) - Создание пользовательских плагинов
- [Плагин Soft Delete](/ru/docs/api/soft-delete) - Функциональность мягкого удаления
- [Плагин RLS](/ru/docs/api/rls) - Защита на уровне строк (Row-Level Security)
