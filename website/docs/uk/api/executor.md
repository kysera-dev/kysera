---
title: "@kysera/executor"
description: "Довідник API уніфікованого рівня виконання"
slug: "/uk/docs/api/executor"
locale: "uk"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Уніфікований рівень виконання для Kysera — обгортка над Kysely з підтримкою плагінів, яка забезпечує безперебійну роботу плагінів як із патерном Repository, так і з патерном DAL.

## Встановлення {#installation}

```bash
npm install @kysera/executor kysely
```

## Огляд {#overview}

**Залежності:** відсутні (peer: kysely >=0.29.0)

`@kysera/executor` надає уніфіковану систему плагінів, яка безперебійно працює як із патерном Repository, так і з патерном DAL. Вона обгортає екземпляри Kysely, додаючи можливості перехоплення запитів плагінами, зберігаючи водночас повну типобезпеку та нульові накладні витрати, коли плагіни не активні.

## Ключові можливості {#key-features}

- **Уніфікована система плагінів** — єдина архітектура плагінів для Repository і DAL
- **Нульові накладні витрати** — відсутність впливу на продуктивність, якщо не зареєстровано жодного плагіна-перехоплювача
- **Типобезпека** — повна підтримка TypeScript зі збереженням типів Kysely
- **Підтримка транзакцій** — плагіни автоматично поширюються на транзакції
- **Валідація плагінів** — виявлення конфліктів, відсутніх залежностей і циклічних залежностей
- **Кросплатформність** — працює в Node.js, Bun і Deno

## Швидкий старт {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**Методи, що перехоплюються:**

Виконавець перехоплює такі методи Kysely для застосування плагінів:

- `selectFrom(table)` — запити SELECT
- `insertInto(table)` — запити INSERT
- `updateTable(table)` — запити UPDATE
- `deleteFrom(table)` — запити DELETE
- `replaceInto(table)` — запити MySQL REPLACE
- `mergeInto(table)` — запити SQL MERGE (Kysely 0.28+)

**Форми посилання на таблицю:**

Підтримується будь-яка рядкова форма, яку приймає kysely — плагіни завжди отримують *базове* ім'я таблиці, щоб списки дозволених таблиць продовжували спрацьовувати, а також псевдонім для коректної кваліфікації стовпців:

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`, `context.alias = 'u'`
- `'auth.users as u'` → додає `context.schema = 'auth'`
- `['users as u', 'posts']` (перехресне з'єднання) → плагіни виконуються по одному разу для кожного елемента
- Аргументи у вигляді підзапитів або динамічних конструкторів передаються без перехоплення

Плагіни, які додають умови до стовпців, повинні кваліфікувати їх через `context.alias ?? context.table` (якщо таблиці задано псевдонім, у SQL як кореляційне ім'я доступний лише псевдонім). Початковий вираз доступний як `context.tableExpression`, а для власних інструментів експортується `parseTableReference(expression)`.

**Похідні екземпляри (покриття kysely 0.29):**

Методи API Kysely, що повертають похідні екземпляри, повторно обгортаються, тому перехоплення плагінами ніколи не втрачається непомітно:

- `withSchema()` — повторно проксіюється з контекстом схеми (кешується через LRU)
- `with()` / `withRecursive()` — функції зворотного виклику CTE отримують конструктор із підтримкою плагінів; форма прямого виразу з kysely 0.29 (`with(name, query)`) передається без змін
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — повторно проксіюються
- `withPlugin()` / `withoutPlugins()` зберігають перехоплювачі Kysera. `withoutPlugins()` видаляє плагіни Kysely, включно зі схемою, заданою через `withSchema()`. Повторно застосуйте цю область видимості перед виконанням запиту до конкретної схеми.
- `transaction()` — повний API конструктора, включно з `setIsolationLevel()` і `setAccessMode()`; функція зворотного виклику отримує транзакцію з підтримкою плагінів
- `startTransaction()` — керовані транзакції підтримують плагіни, включно з транзакціями, які повертають команди `savepoint()` / `rollbackToSavepoint()` / `releaseSavepoint()`
- `connection()` — функція зворотного виклику отримує екземпляр з одним з'єднанням і підтримкою плагінів

Усі інші методи Kysely передаються без змін (нативні `#private`-геттери, як-от `db.schema`, `db.fn`, `db.dynamic`, коректно працюють через проксі).

## Основні функції {#core-functions}

### createExecutor {#createexecutor}

Створює виконавець із підтримкою плагінів та асинхронною ініціалізацією плагінів.

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**Параметри:**

- `db` — екземпляр бази даних Kysely
- `plugins` — масив плагінів для застосування (за замовчуванням: `[]`)
- `config.enabled` — увімкнути або вимкнути перехоплення плагінами під час виконання (за замовчуванням: `true`)

**Повертає:** `KyseraExecutor<DB>` — обгортка над Kysely з підтримкою плагінів

**Приклад:**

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

**Ініціалізація плагінів:**

Плагіни проходять такі етапи:

1. Валідація на наявність конфліктів і залежностей
2. Сортування за пріоритетом і залежностями (топологічне сортування)
3. Ініціалізація через хук життєвого циклу `onInit` (асинхронно)
4. Кешування для ефективного перехоплення

**Продуктивність:**

- **Без плагінів / без перехоплювачів:** повертає легковаговий Proxy, який додає маркерні властивості `__kysera*` і повністю пропускає перехоплення запитів (майже нульові накладні витрати). Методи API похідних екземплярів (`transaction()`, `connection()`, `withSchema()`, `with()`) все одно повертають повторно обгорнуті екземпляри, тому маркери та плагіни зберігаються
- **З перехоплювачами:** використовує оптимізований Proxy із кешуванням методів

### destroyExecutor {#destroyexecutor}

Знищує виконавець і викликає хуки очищення для всіх плагінів.

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**Параметри:**

- `executor` — екземпляр KyseraExecutor, який потрібно знищити

**Повертає:** `Promise<void>` — розв'язується, коли завершаться всі хуки `onDestroy` плагінів

**Приклад:**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**Сценарії використання:**

- Завершення роботи застосунку — очищення ресурсів плагінів (з'єднань, таймерів тощо)
- Тестування — забезпечення чистого стану між тестами
- Гаряче перезавантаження — знищення старого виконавця перед створенням нового
- Керування ресурсами — явне звільнення ресурсів плагінів

**Поведінка:**

- Викликає хук `onDestroy()` для кожного плагіна у зворотному порядку (залежності останніми)
- Ігнорує плагіни без хука `onDestroy`
- Помилки в хуках `onDestroy` збираються — кожен хук усе одно виконується, а наприкінці викидається одна агрегована помилка
- Повторний виклик призведе до повторного запуску хуків `onDestroy` — переконайтеся, що викликаєте функцію лише один раз

### createExecutorSync {#createexecutorsync}

Синхронна версія `createExecutor`, яка пропускає асинхронну ініціалізацію плагінів.

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**Параметри:**

- `db` — екземпляр бази даних Kysely
- `plugins` — масив плагінів для застосування (за замовчуванням: `[]`)
- `config.enabled` — увімкнути або вимкнути перехоплення плагінами (за замовчуванням: `true`)

**Повертає:** `KyseraExecutor<DB>` — обгортка над Kysely з підтримкою плагінів

**Приклад:**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**Сценарії використання:**

- Плагіни без хуків `onInit`
- Критичні до продуктивності шляхи ініціалізації
- Сценарії тестування, де ініціалізація не потрібна

**Обмеження:**

- Не викликає хуки `plugin.onInit()`
- Плагіни, які потребують асинхронної ініціалізації, працюватимуть некоректно

### isKyseraExecutor {#iskyseraexecutor}

Захисник типу (type guard) для перевірки, чи є значення екземпляром `KyseraExecutor`.

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**Параметри:**

- `value` — екземпляр Kysely або KyseraExecutor для перевірки

**Повертає:** `true`, якщо значення є KyseraExecutor, інакше `false`

**Приклад:**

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

Отримує список плагінів із KyseraExecutor.

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**Параметри:**

- `executor` — екземпляр KyseraExecutor

**Повертає:** масив плагінів у порядку виконання

**Приклад:**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

Отримує необроблений екземпляр Kysely з виконавця, оминаючи перехоплювачі плагінів.

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**Параметри:**

- `executor` — екземпляр Kysely або KyseraExecutor

**Повертає:** необроблений екземпляр Kysely без перехоплення плагінами

**Приклад:**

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

**Сценарії використання:**

- Внутрішні запити плагінів, які не повинні запускати перехоплювачі
- Уникнення подвійної фільтрації (наприклад, плагін м'якого видалення перевіряє власні записи)
- Адміністративні операції, які потребують повного доступу до бази даних
- Критичні до продуктивності запити, де потрібно уникнути накладних витрат плагінів

**Безпека:**

Використовуйте з обережністю — обхід плагінів може розкрити видалені записи, порушити політики RLS тощо.
**Надавайте перевагу `withPluginMetadata`, коли потрібно відмовитися від поведінки лише ОДНОГО плагіна** — `getRawDb` вимикає всі плагіни одночасно.

### withPluginMetadata {#withpluginmetadata}

Створює похідний виконавець, у якому контексти плагінів починаються із заданих метаданих — безпечна альтернатива `getRawDb` з обмеженою областю дії.

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**Параметри:**

- `executor` — екземпляр Kysely або KyseraExecutor (повертається без змін, якщо не є KyseraExecutor)
- `metadata` — базові метадані, що об'єднуються з кожним `QueryBuilderContext.metadata`

**Приклад:**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**Сценарії використання:**

- Внутрішні запити плагіна, які мають пропускати лише власний предикат цього плагіна (саме це використовують методи `findAllWithDeleted`/`restore`/`hardDelete` плагіна м'якого видалення)
- Передача *поведінкових* прапорців для окремого виклику, які плагін зчитує з `context.metadata`

:::danger{title="Контракт безпеки для авторів плагінів"}
Цей канал доступний будь-якому викликачу, що має посилання на виконавець, **без жодного контексту автентифікації**. Плагіни можуть враховувати тут поведінкові опції відмови (видимість м'яко видалених рядків, деталізація логів), але **ніколи** не повинні дозволяти обхід перевірок безпеки. `@kysera/rls` навмисно повністю ігнорує цей канал — його єдині механізми обходу прив'язані до контексту й підлягають аудиту (`ctx.auth.isSystem`, `bypassRoles`, `repo.withoutRLS()`).
:::

### wrapTransaction {#wraptransaction}

Обгортає транзакцію плагінами з виконавця.

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**Параметри:**

- `trx` — екземпляр транзакції Kysely
- `plugins` — масив плагінів для застосування

**Повертає:** `KyseraTransaction<DB>` — транзакція з підтримкою плагінів

**Приклад:**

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

**Примітка:** зазвичай не потрібно — `executor.transaction()` автоматично обгортає транзакції.

### applyPlugins {#applyplugins}

Застосовує плагіни до конструктора запитів вручну.

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**Параметри:**

- `qb` — екземпляр конструктора запитів
- `plugins` — масив плагінів для застосування
- `context` — контекст запиту (операція, таблиця, метадані)

**Повертає:** модифікований конструктор запитів

**Приклад:**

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

**Сценарії використання:**

- Динамічне формування запитів, де автоматичне перехоплення не працює
- Власні патерни конструкторів запитів
- Ізольоване тестування поведінки плагіна

### validatePlugins {#validateplugins}

Перевіряє плагіни на конфлікти, залежності та циклічні залежності.

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**Параметри:**

- `plugins` — масив плагінів для валідації

**Викидає:** `PluginValidationError`, якщо валідація не пройдена

**Приклад:**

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

**Перевірки валідації:**

1. **Дублікати імен** — кожен плагін повинен мати унікальне ім'я
2. **Відсутні залежності** — усі залежності мають бути зареєстровані
3. **Конфлікти** — конфліктні плагіни не можна завантажувати разом
4. **Циклічні залежності** — граф залежностей має бути ациклічним

**Типи помилок:**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

Визначає порядок виконання плагінів за допомогою топологічного сортування з урахуванням пріоритету.

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**Параметри:**

- `plugins` — масив плагінів для сортування

**Повертає:** відсортований масив плагінів у порядку виконання

**Приклад:**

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

**Алгоритм упорядкування:**

1. **Топологічне сортування** — плагіни із залежностями виконуються після своїх залежностей
2. **Пріоритет** — на одному рівні плагіни з вищим пріоритетом виконуються першими (за замовчуванням: 0)
3. **Розв'язання збігів** — за алфавітом за іменем для стабільності

**Рекомендації щодо пріоритету:**

- **1100**: плагіни схеми/контексту — встановлюють контекст до запуску всього іншого
- **1000**: плагіни безпеки (RLS) — повинні фільтрувати дані до того, як їх побачать інші плагіни
- **500**: плагіни фільтрації (soft-delete) — видимість рядків
- **100**: плагіни трансформації (timestamps) — зміна значень
- **50**: плагіни аудиту — фіксація фінального стану
- **0**: стандартні плагіни (за замовчуванням)

### parseTableReference {#parsetablereference}

Розбирає рядок виразу таблиці точно так само, як це робить Kysely. Корисно для власних плагінів та інструментів, яким потрібно визначати базові імена таблиць із виразів.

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

**Приклади:**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

Відтворюючи власну граматику Kysely (`parseAliasedTable`), роздільником псевдоніма є буквальний рядок **у нижньому регістрі** `' as '` — `'users AS u'` не розділяється — а роздільником схеми є `.`.
## Типи {#types}

### Plugin {#plugin}

Інтерфейс плагіна для розширення функціональності Kysera.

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

**Обгортання помилок у interceptQuery:**

Якщо `interceptQuery` плагіна викидає помилку, виконавець (executor) обгортає її у звичайний `Error` з контекстною інформацією; вихідна помилка зберігається в `error.cause`:

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

Це стосується як автоматичного перехоплення (через проксі), так і ручних викликів `applyPlugins()`. Через таке обгортання перевірки `instanceof` для власного класу помилок плагіна потрібно виконувати щодо `error.cause`, а не самої перехопленої помилки. (Помилки, викинуті з `onInit`, обгортаються інакше — у `PluginValidationError` типу `INITIALIZATION_FAILED`.)

**Хуки плагіна:**

| Хук                | Коли викликається                                   | Сценарій використання                        |
| ------------------ | --------------------------------------------------- | -------------------------------------------- |
| `onInit`           | Один раз під час `createExecutor`                   | Налаштування, валідація, перевірки схеми     |
| `onDestroy`        | Під час очищення (вручну або при завершенні роботи) | Закриття з'єднань, звільнення ресурсів       |
| `interceptQuery`   | Перед виконанням запиту                             | Додавання умов WHERE, модифікація запитів    |
| `extendRepository` | Створення репозиторію (лише для патерну Repository) | Додавання власних методів                    |

**Приклад:**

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

Контекст, що передається в хуки `interceptQuery`.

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

**Контекст схеми:**

Коли використовується `executor.withSchema()`, властивість `schema` містить назву поточної схеми. Це дозволяє плагінам коригувати свою поведінку залежно від контексту схеми:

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

**Приклад:**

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

**Використання метаданих:**

Об'єкт `metadata` виконує дві функції: плагіни можуть записувати значення, які читають інші плагіни в ланцюжку, а код застосунку може ініціалізувати його через `withPluginMetadata(executor, {...})`, щоб відмовитися від поведінки конкретного плагіна (наприклад, `{ includeDeleted: true }` для soft-delete).

:::note{title="Контракт безпеки"}
Канал метаданих доступний будь-якому абоненту, що має екземпляр виконавця, без
жодного контексту автентифікації. Плагіни можуть враховувати *поведінкові* винятки з нього
(видимість рядків, деталізація логування, ...), але НЕ повинні допускати обхід безпеки —
`@kysera/rls` навмисно повністю ігнорує цей канал.
:::

Плагіни можуть використовувати `context.metadata` для взаємодії:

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

Тип обгортки Kysely з підтримкою плагінів.

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**Властивості:**

- `__kysera` — маркер типу (завжди `true`)
- `__plugins` — зареєстровані плагіни в порядку виконання
- `__rawDb` — необроблений екземпляр Kysely в обхід перехоплювачів
- `__schema` — поточний контекст схеми (коли використовується `withSchema()`)

**Приклад:**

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

Тип обгортки транзакції з підтримкою плагінів.

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

Транзакції, створені з `KyseraExecutor`, автоматично успадковують плагіни:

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

Конфігурація для створення виконавця.

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**Приклад:**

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

Помилка, що викидається в разі невдалої валідації плагіна.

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

**Приклад:**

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

Базовий інтерфейс для репозиторієподібних об'єктів, які можуть розширюватися плагінами.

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

Цей інтерфейс визначає мінімальний контракт, якому має відповідати репозиторієподібний об'єкт, щоб його могли розширювати плагіни. Він розроблений для роботи як із патерном `@kysera/repository`, так і з власними реалізаціями репозиторіїв.

### isRepositoryLike {#isrepositorylike}

Захисник типу (type guard) для перевірки, чи є об'єкт репозиторієподібним.

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**Параметри:**

- `obj` — об'єкт для перевірки

**Повертає:** `true`, якщо об'єкт є репозиторієподібним, інакше `false`

**Приклад:**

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

## Перехоплювані методи {#intercepted-methods}

Виконавець перехоплює такі методи Kysely для застосування плагінів:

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

Зіставлення методу з операцією обробляється всередині:

| Метод            | Операція    |
| ---------------- | ----------- |
| `selectFrom`     | `'select'`  |
| `insertInto`     | `'insert'`  |
| `updateTable`    | `'update'`  |
| `deleteFrom`     | `'delete'`  |
| `replaceInto`    | `'replace'` |
| `mergeInto`      | `'merge'`   |

**Перехоплення методів:**

| Метод Kysely             | Тип операції   | Плагіни застосовуються |
| ------------------------ | -------------- | ---------------------- |
| `selectFrom(table)`      | `'select'`     | ✅ Так                 |
| `insertInto(table)`      | `'insert'`     | ✅ Так                 |
| `updateTable(table)`     | `'update'`     | ✅ Так                 |
| `deleteFrom(table)`      | `'delete'`     | ✅ Так                 |
| `replaceInto(table)`     | `'replace'`    | ✅ Так                 |
| `mergeInto(table)`       | `'merge'`      | ✅ Так                 |
| Методи, не перелічені вище | Н/Д          | ❌ Пропускаються напряму (прив'язані до цільового об'єкта) |

**Що це означає:**

- Лише методи, які починають запит до таблиці, запускають перехоплення плагінами
- Методи конструктора запитів (`.where()`, `.select()`, `.join()` тощо) передаються без змін
- Методи виконання (`.execute()`, `.executeTakeFirst()`) передаються без змін
- Методи схеми (`.schema`, `.introspection`) передаються без змін
- Методи похідних екземплярів (`withSchema()`, `transaction()`, `with()`, ...) повторно обгортаються, щоб перехоплення ніколи не втрачалося непомітно — див. список похідних екземплярів у розділі [Швидкий старт](#quick-start)

**Приклад:**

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

## Обмеження {#limitations}

Хоча виконавець надає потужні можливості роботи з плагінами, слід враховувати кілька обмежень:

### 1. Шаблонні рядки SQL {#1-sql-template-strings-sql}

Сирі шаблонні рядки SQL повністю обходять перехоплення плагінами:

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

**Обхідне рішення:** Використовуйте методи конструктора запитів Kysely замість сирого SQL, коли потрібні плагіни.

### 2. CTE (узагальнені табличні вирази) {#2-ctes-common-table-expressions}

CTE, що використовують `.with()` і `.withRecursive()`, **перехоплюються**. Виконавець обгортає функцію зворотного виклику так, щоб запити всередині визначення CTE проходили через проксі плагінів, а результат `.with()` також був обгорнутий:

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

### 3. Динамічна побудова запитів {#3-dynamic-query-building}

Запити, побудовані поза контекстом виконавця, не перехоплюються плагінами:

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

**Обхідне рішення:** Завжди починайте запити від виконавця, а не від необробленого екземпляра бази даних.

### 4. Підзапити {#4-subqueries}

Підзапити, створені за допомогою `.selectFrom()` всередині виразів, не викликають перехоплення:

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

**Обхідне рішення:** Використовуйте з'єднання (`join`) замість підзапитів або застосовуйте фільтри плагінів вручну.

### 5. Інтроспекція схеми {#5-schema-introspection}

Методи інтроспекції схеми Kysely обходять плагіни:

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**Примітка:** Це очікувана поведінка — інтроспекція стосується лише метаданих і не повинна фільтруватися.

## Патерни використання {#usage-patterns}

### З патерном Repository {#with-repository-pattern}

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

### З патерном DAL {#with-dal-pattern}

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

### Поширення транзакцій {#transaction-propagation}

Плагіни автоматично поширюються на транзакції:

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

### Обхід плагінів {#bypassing-plugins}

Використовуйте `getRawDb`, щоб обійти перехоплювачі плагінів:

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

### Приклад власного плагіна {#custom-plugin-example}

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

## Архітектура {#architecture}

### Як це працює {#how-it-works}

Виконавець використовує різні стратегії залежно від конфігурації плагінів:

**1. Шлях лише з маркерами** (плагінів немає, або жоден плагін не має `interceptQuery`):

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

Екземпляр ніколи не змінюється через `Object.assign` — Kysely покладається на
приватні поля `#private`, і мутація екземпляра абонента призвела б до витоку
маркерів на нього. `__plugins` завжди відображає передані вами плагіни (вони все ще
можуть надавати `extendRepository` або хуки життєвого циклу навіть без перехоплювачів).

Навіть на цьому шляху не все перенаправляється напряму: API похідних екземплярів
(`transaction()`, `connection()`, `withSchema()`, `with()`, ...) все одно повертають
повторно обгорнуті екземпляри, щоб маркери й плагіни зберігалися при створенні похідних. Звичайні
методи запитів прив'язуються до базового екземпляра Kysely та передаються напряму.

**2. Шлях через проксі** (з перехоплювачами):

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

### Перехоплювані методи {#intercepted-methods-1}

Ці методи запускають перехоплення плагінами:

| Метод                | Операція    | Контекст                        |
| -------------------- | ----------- | ------------------------------- |
| `selectFrom(table)`  | `'select'`  | Конструктор запитів для SELECT  |
| `insertInto(table)`  | `'insert'`  | Конструктор запитів для INSERT  |
| `updateTable(table)` | `'update'`  | Конструктор запитів для UPDATE  |
| `deleteFrom(table)`  | `'delete'`  | Конструктор запитів для DELETE  |
| `replaceInto(table)` | `'replace'` | Конструктор запитів для REPLACE |
| `mergeInto(table)`   | `'merge'`   | Конструктор запитів для MERGE   |

Методи, не перелічені вище, проходять напряму без перехоплення (прив'язані до цільового об'єкта); методи похідних екземплярів (`withSchema()`, `transaction()`, `with()`, ...) повертають повторно обгорнуті екземпляри, щоб плагіни ніколи не втрачалися непомітно.

:::note{title="Перехоплення всередині узагальнених табличних виразів"}
У `with()` і `withRecursive()` функція зворотного виклику отримує конструктор запитів із підтримкою плагінів. Читання фізичної таблиці, наприклад `qb.selectFrom('users')`, усередині цього зворотного виклику запускає перехоплювачі запитів. Подальше некваліфіковане читання за назвою CTE пропускає їх, тому виконавець ніколи не додає зайвий фільтр до результату CTE.

Фізична таблиця з указаною схемою або ціль запису все одно перехоплюється, навіть якщо існує CTE з такою самою назвою. Попередньо побудований вираз, переданий безпосередньо в `with()`, зберігає правила конструктора, який його створив. Створюйте його через виконавець, щоб застосувати фільтри Kysera.
:::

### Життєвий цикл плагіна {#plugin-lifecycle}

1. **Валідація** — `validatePlugins()` перевіряє наявність конфліктів, залежностей і циклічних залежностей
2. **Упорядкування** — `resolvePluginOrder()` виконує топологічне сортування з урахуванням пріоритету
3. **Ініціалізація** — `onInit()` кожного плагіна викликається по черзі (асинхронно)
4. **Фільтрація** — лише плагіни з `interceptQuery` кешуються як перехоплювачі
5. **Виконання** — перехоплювачі застосовуються під час кожного виклику перехоплюваного методу

### Робота з транзакціями {#transaction-handling}

Транзакції автоматично успадковують плагіни:

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

Також підтримується ручне обгортання через `wrapTransaction(trx, plugins)`.

Зверніть увагу, що обгорнуті конструктори транзакцій і з'єднань структурно
сумісні з конструкторами Kysely, але **не** є `instanceof` для них; коли
бібліотека вимагає нативні класи, запасним виходом є `__rawDb`. Їхні
типи експортуються як `WrappedTransactionBuilder<DB>` (із
`executor.transaction()`, з `setAccessMode` / `setIsolationLevel` /
`execute`) та `WrappedControlledTransactionBuilder<DB>` (із
`executor.startTransaction()`) для використання у ваших власних сигнатурах.

## Продуктивність {#performance}

### Швидкі шляхи з нульовими накладними витратами {#zero-overhead-fast-paths}

Виконавець використовує кілька стратегій оптимізації:

1. **Без плагінів / без перехоплювачів:** повертає Proxy лише з маркерами (майже нульові накладні витрати)
2. **З перехоплювачами:** використовує оптимізований Proxy з такими можливостями:
   - Кешування методів (уникнення повторних викликів `.bind()`)
   - Пошук на основі Set (O(1) замість O(n))
   - Кешовані перехоплювані методи
   - Кешована обгортка транзакції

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
## Плагін Schema {#schema-plugin}

Пакет виконавця містить вбудований плагін Schema для уніфікованого керування схемами в усіх запитах.

### schemaPlugin {#schemaplugin}

Створює плагін керування схемами з можливостями валідації та визначення схеми.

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

### Приклади використання {#usage-examples}

**Базове використання зі схемою за замовчуванням:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="Лише валідація та метадані — без переписування запитів"}
`schemaPlugin` **не** переписує запити до іншої схеми. Його `interceptQuery` лише валідує схему (відповідно до `allowedSchemas`) і записує визначену схему в `context.metadata.__resolvedSchema` для наступних плагінів у ланцюжку. Щоб фактично спрямувати запити до певної схеми, використовуйте `executor.withSchema('...')` — як у мультитенантному прикладі нижче.
:::

**З білим списком дозволених схем:**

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

**Мультитенантність із білим списком схем:**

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

**Динамічне визначення схеми (метадані для кожного запиту):**

Використовуйте `resolveSchema`, щоб обчислювати *визначену схему* для кожного запиту — для валідації та подальшого використання наступними плагінами. Це не змінює схему, у якій виконується SQL:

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

Визначене значення валідується відповідно до `allowedSchemas` (із викиданням помилки або поверненням до резервного значення залежно від `strictValidation`) та зберігається в `context.metadata.__resolvedSchema`, звідки плагіни безпеки чи фільтрації можуть прочитати його через `getResolvedSchema()`. Для фактичної маршрутизації за схемами поєднуйте це з `executor.withSchema()`.

**З валідацією схеми:**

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

Допоміжна функція для отримання визначеної схеми з метаданих контексту запиту.

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

Використовується іншими плагінами для доступу до визначеної схеми:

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

Помилка, що викидається у разі невдалої валідації схеми.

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

**Приклад:**

Коли помилка викидається з `interceptQuery`, виконавець обгортає її у звичайний `Error`, де вихідна помилка доступна як `error.cause` (див. [Обгортання помилок в interceptQuery](#plugin)) — тому перевіряйте `error.cause`:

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

Під час `createExecutor()` (тобто коли помилка викидається з `onInit`, наприклад через недійсний `defaultSchema`), замість цього вона спливає як `PluginValidationError` типу `INITIALIZATION_FAILED`.

### Деталі плагіна {#plugin-details}

- **Назва:** `@kysera/schema`
- **Версія:** `1.0.0`
- **Пріоритет:** `1100` (рівень CONTEXT — навмисно вище за SECURITY/RLS із пріоритетом 1000)

Пріоритет рівня CONTEXT гарантує, що контекст схеми буде визначено до того, як плагіни безпеки, як-от RLS (пріоритет 1000), та плагіни фільтрації, як-от м'яке видалення (пріоритет 500), оброблять запит, тож вони зможуть прочитати `metadata.__resolvedSchema`.

## Див. також {#see-also}

- [Repository API](/uk/docs/api/repository) - довідник із патерну Repository
- [DAL API](/uk/docs/api/dal) - довідник із функціонального шару доступу до даних (DAL)
- [Огляд плагінів](/uk/docs/plugins/overview) - огляд системи плагінів
- [Посібник зі створення плагінів](/uk/docs/plugins/authoring-guide) - створення власних плагінів
- [Плагін Soft Delete](/uk/docs/api/soft-delete) - функціональність м'якого видалення
- [Плагін RLS](/uk/docs/api/rls) - захист на рівні рядків (Row-Level Security)
