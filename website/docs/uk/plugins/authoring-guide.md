---
title: "Посібник зі створення плагінів"
description: "Як створювати власні плагіни для Kysera"
slug: "/uk/docs/plugins/authoring-guide"
locale: "uk"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# Посібник зі створення плагінів {#plugin-authoring-guide}

Дізнайтеся, як створювати власні плагіни для розширення функціональності Kysera за допомогою Уніфікованого рівня виконання **@kysera/executor**.

## Архітектура плагінів {#plugin-architecture}

Плагіни Kysera працюють на базі **@kysera/executor**, який забезпечує уніфікований рівень виконання як для патерну Repository, так і для DAL. Архітектура поєднує:

- **Перехоплення запитів**: модифікація запитів перед виконанням (працює в обох патернах)
- **Перевизначення методів**: додавання або обгортання методів репозиторію (лише Repository)
- **Хуки життєвого циклу**: ініціалізація плагінів за допомогою `onInit`
- **Безпека типів**: повна підтримка TypeScript на всіх етапах
- **Керування залежностями**: автоматична валідація, впорядкування та виявлення конфліктів

Плагіни можуть використовувати перехоплення та перевизначення методів одночасно, що забезпечує гнучкість за збереження передбачуваності.

## Інтерфейс плагіна {#plugin-interface}

Обов’язковими є лише `name` та `version`. Оголосіть `dependencies` для плагінів, які мають завантажитися першими, і `conflictsWith` для несумісних плагінів. `onInit` отримує необроблений екземпляр бази даних. `extendRepository` може обгортати методи репозиторію. Цей плагін підраховує **створення конструктора запитів** як у Repository, так і в DAL, тому навіть запит, який ви ніколи не виконуєте, збільшує лічильник.

```typescript standalone
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

function countQueries() {
  const counts = new Map<QueryBuilderContext['operation'], number>()
  const plugin = {
    name: 'query-counts',
    version: '1.0.0',
    priority: 10, // higher priorities run first
    onInit() {
      counts.clear()
    },
    interceptQuery<QB>(builder: QB, { operation }: QueryBuilderContext): QB {
      counts.set(operation, (counts.get(operation) ?? 0) + 1)
      return builder
    },
    onDestroy() {
      counts.clear()
    }
  } satisfies Plugin
  return { plugin, counts }
}
```

**Властивості контексту:**

- **`schema`**: встановлюється, коли користувач викликає `executor.withSchema('schema_name')`. Використовуйте її для доступу до вказаної користувачем схеми в мультитенантних застосунках.
- **`alias` / `tableExpression`**: кваліфікуйте умови для стовпців за допомогою `context.alias ?? context.table` — щойно таблиця отримує псевдонім, SQL надає доступ лише до псевдоніма як імені кореляції.
- **`metadata`**: канал взаємодії між плагінами, який також можна заповнити з коду застосунку через `withPluginMetadata(executor, {...})`. Плагіни можуть враховувати *поведінкові* відмови з нього (видимість рядків, детальність), але НЕ повинні допускати обхід обмежень безпеки — цей канал доступний будь-якому коду, що має посилання на executor.

### Перехоплювані методи {#intercepted-methods}

Executor перехоплює такі методи Kysely для обробки плагінами:

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → operation: 'select'
  'insertInto',   // INSERT queries → operation: 'insert'
  'updateTable',  // UPDATE queries → operation: 'update'
  'deleteFrom',   // DELETE queries → operation: 'delete'
  'replaceInto',  // MySQL REPLACE → operation: 'replace'
  'mergeInto'     // SQL MERGE → operation: 'merge'
] as const
```

## Створення плагіна {#creating-a-plugin}

### Крок 1: Визначте параметри {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### Крок 2: Створіть фабрику плагіна {#step-2-create-plugin-factory}

```typescript example standalone
// src/plugin.ts
import { isRepositoryLike, type Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}

function myPlugin(options: MyPluginOptions = {}): Plugin {
  const { enabled = true, customField = 'queryCount', logger = silentLogger } = options
  const counts = new Map<string, number>()
  let interval: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() {
      if (!enabled || interval !== undefined) return
      interval = setInterval(() => {
        logger.debug('Builder counts', Object.fromEntries(counts))
        counts.clear()
      }, 60000)
    },
    interceptQuery(qb, context) {
      // A builder may never execute. Count constructions, not database requests.
      if (enabled) {
        const count = (counts.get(context.table) ?? 0) + 1
        counts.set(context.table, count)
        context.metadata[customField] = count
      }
      return qb
    },
    extendRepository(repo) {
      if (!enabled || !isRepositoryLike(repo)) return repo
      const table = repo.tableName
      return { ...repo, builderCount: () => counts.get(table) ?? 0 }
    },
    onDestroy() {
      if (interval !== undefined) clearInterval(interval)
      interval = undefined
      counts.clear()
    }
  }
}
```

### Крок 3: Експортуйте плагін {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## Патерни плагінів {#plugin-patterns}

### 1. Перехоплення запитів (рекомендовано для фільтрації) {#1-query-interception-recommended-for-filtering}

Модифікуйте запити перед виконанням. Працює **як у патерні Repository, так і в DAL**:

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Delegate alias handling and scoped opt-outs to the existing filter.
// Register this plugin once, in place of a separate softDeletePlugin instance.
function loggedFilter(): Plugin {
  const visibility = softDeletePlugin({ tables: ['users'] })
  const apply = visibility.interceptQuery
  if (!apply) throw new Error('Missing visibility filter')

  return {
    ...visibility,
    interceptQuery(qb, context) {
      if (context.operation === 'insert') console.debug('Insert into', context.table)
      // QB is generic. Only the filter needs to know which builders support where().
      return apply(qb, context)
    }
  }
}
```

**Перехоплювані методи:**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Розширення репозиторію (рекомендовано для нових методів) {#2-repository-extension-recommended-for-new-methods}

Додавайте або замінюйте методи репозиторію (лише для патерну Repository):

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

// Wrap findAll so that the original mapping and query filters still run.
const listMetrics: Plugin = {
  name: '@myorg/list-metrics',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo) || !repo.findAll) return repo
    const list = repo.findAll.bind(repo)
    let lastCount = 0
    return {
      ...repo,
      async findAll() {
        const rows = await list()
        lastCount = rows.length
        return rows
      },
      lastListSize: () => lastCount
    }
  }
}
```

### 3. Обмежені відмови за допомогою withPluginMetadata {#3-scoped-opt-outs-with-withpluginmetadata}

Методам розширення іноді потрібно бачити рядки, які зазвичай приховує їхній власний плагін — наприклад, `findWithDeleted()` має пропускати фільтр м’якого видалення. **Не** обходьте executor для цього. Створіть похідний executor із метаданими через `withPluginMetadata` та змусьте ваш перехоплювач враховувати відповідний прапорець:

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
}

// Bind the supplied executor to both soft-delete and RLS at startup.
function userVisibility(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst(),
    findActive: (id: number) =>
      executor.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
  }
}
```

Канал метаданих є ізольованим: на ключ реагують лише ті плагіни, які явно його читають, а всі інші перехоплювачі продовжують працювати. Саме так офіційні плагіни soft-delete та audit реалізують `findWithDeleted()`, `restore()` і захоплення старих значень. Плагіни можуть враховувати *поведінкові* відмови у такий спосіб (видимість рядків, детальність), але ніколи не повинні допускати обхід обмежень безпеки — цей канал доступний будь-якому коду, що має посилання на executor.

:::danger{title="getRawDb обходить кожен плагін"}
`getRawDb(executor)` повертає необроблений екземпляр Kysely з **повністю** вимкненим перехопленням — включно з плагінами безпеки. Реалізація `findWithDeleted()` через `getRawDb` є саме тим антипатерном, який було видалено в Kysera 0.9: у поєднанні з RLS це призводило до витоку рядків інших тенантів. Залиште `getRawDb` для справді незалежних від плагінів внутрішніх операцій (наприклад, визначення діалекту), і ніколи не використовуйте його для відмови від фільтрації видимості рядків.
:::

## Інструментарій плагінів (@kysera/core) {#plugin-toolkit-kyseracore}

`@kysera/core` експортує невеликий базовий інструментарій для плагінів, на якому побудовано офіційні плагіни. Використовуйте його для отримання узгоджених параметрів, значень за замовчуванням і фільтрації таблиць:

```typescript example
import {
  createPluginConfig,
  createPluginMetadata,
  shouldApplyToTable,
  PLUGIN_PRIORITIES,
  type BasePluginOptionsWithPrimaryKey
} from '@kysera/core'
import type { Plugin } from '@kysera/executor'

// Extend the base options: logger + tables/excludeTables (+ primaryKeyColumn)
export interface MyPluginOptions extends BasePluginOptionsWithPrimaryKey {
  myColumn?: string
}

export const myPlugin = (options: MyPluginOptions = {}): Plugin => {
  // Resolve defaults once: logger → silentLogger, primaryKeyColumn → 'id', ...
  const config = createPluginConfig('my-plugin', options)

  return {
    ...createPluginMetadata('@myorg/my-plugin', '1.0.0', {
      priority: PLUGIN_PRIORITIES.FILTER // 500
    }),

    interceptQuery(qb, context) {
      // Consistent whitelist/blacklist filtering across the ecosystem
      if (!shouldApplyToTable(context.table, config)) {
        return qb
      }
      // ... plugin logic
      return qb
    }
  }
}
```

| Експорт | Призначення |
| ------ | ------- |
| `BasePluginOptions` | Стандартні параметри, які має приймати кожен плагін: `logger`, а також поля `TableFilterConfig` (`tables`, `excludeTables`) |
| `BasePluginOptionsWithPrimaryKey` | Додає `primaryKeyColumn` (за замовчуванням `'id'`) |
| `createPluginConfig(name, options)` | Перетворює параметри на конфігурацію із застосуванням значень за замовчуванням |
| `createPluginMetadata(name, version, options?)` | Формує блок `name`/`version`/`priority`/`dependencies`/`conflictsWith` |
| `PLUGIN_PRIORITIES` | Рівні пріоритетів: `CONTEXT` 1100, `SECURITY` 1000, `FILTER` 500, `TRANSFORM` 100, `AUDIT` 50, `DEFAULT` 0, `DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | Зіставлення за білим/чорним списком — білий список `tables` має пріоритет над `excludeTables` |

## Безпека типів {#type-safety}

### Визначте розширений тип репозиторію {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### Експортуйте схему параметрів {#export-options-schema}

```typescript example standalone
import { z } from 'zod'

export const SoftDeleteOptionsSchema = z.object({
  deletedAtColumn: z.string().default('deleted_at'),
  includeDeleted: z.boolean().default(false),
  tables: z.array(z.string()).optional(),
  primaryKeyColumn: z.string().default('id')
})

export type SoftDeleteOptions = z.infer<typeof SoftDeleteOptionsSchema>
```

## Тестування плагінів {#testing-plugins}

### Модульні тести {#unit-tests}

```typescript
import { describe, it, expect } from 'vitest'
import { myPlugin } from '../src'

describe('MyPlugin', () => {
  it('should create plugin with default options', () => {
    const plugin = myPlugin()

    expect(plugin.name).toBe('@myorg/my-plugin')
    expect(plugin.version).toBe('1.0.0')
  })

  it('should extend repository', () => {
    const plugin = myPlugin()

    const repo = {
      tableName: 'users',
      executor: {} as any,
      findAll: async () => []
    }

    const extended = plugin.extendRepository!(repo)

    expect(extended).toHaveProperty('myCustomMethod')
  })
})
```

### Інтеграційні тести {#integration-tests}

```typescript
import { createORM } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { myPlugin } from '../src'

describe('MyPlugin Integration', () => {
  it('should work with createORM', async () => {
    const orm = await createORM(db, [myPlugin()])

    const repo = orm.createRepository(createUserRepository)

    const result = await repo.myCustomMethod()
    expect(result).toBe('result')
  })

  it('should work with executor directly', async () => {
    const executor = await createExecutor(db, [myPlugin()])

    // Query interception works with executor
    const users = await executor.selectFrom('users').selectAll().execute()

    // Plugin filtering applied automatically
    expect(users.every(u => u.is_active === true)).toBe(true)
  })
})
```

## Найкращі практики {#best-practices}

### 1. Використовуйте семантичне версіонування {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. Документуйте обмеження {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. Коректно обробляйте помилки {#3-handle-errors-gracefully}

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

const descriptions: Plugin = {
  name: '@myorg/descriptions',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo)) return repo
    return { ...repo, describeTable: () => repo.tableName }
  }
}
```

### 4. Підтримуйте конфігурацію {#4-support-configuration}

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface MyPluginOptions { enabled?: boolean }

function myPlugin({ enabled = true }: MyPluginOptions = {}): Plugin {
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    interceptQuery(qb, context) {
      if (enabled) context.metadata['tracked'] = true
      return qb
    }
  }
}
```

### 5. Використовуйте логування {#5-use-logging}

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

function myPlugin(options: { logger?: KyseraLogger } = {}): Plugin {
  const logger = options.logger ?? silentLogger
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() { logger.debug('Plugin ready') },
    onDestroy() { logger.debug('Plugin stopped') }
  }
}
```

### 6. Оголошуйте залежності та пріоритет {#6-declare-dependencies-and-priority}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  // Dependencies: Must load after these plugins
  dependencies: ['@kysera/soft-delete'],

  // Conflicts: Cannot be used with these plugins
  conflictsWith: ['@other/similar-plugin'],

  // Priority: Higher runs first (default: 0)
  // 1100: Schema/context plugins
  // 1000: Security plugins (RLS)
  //  500: Filter plugins (soft-delete)
  //  100: Transform plugins (timestamps)
  //   50: Audit plugins
  //    0: Standard plugins (default)
  priority: 100
})
```

**Визначення порядку плагінів:**

1. Топологічне сортування за залежностями
2. Сортування за пріоритетом (вищий — спочатку)
3. За алфавітом за назвою (для стабільності)

**Валідація:**

- Дубльовані назви → `PluginValidationError`
- Відсутні залежності → `PluginValidationError`
- Циклічні залежності → `PluginValidationError`
- Конфлікти → `PluginValidationError`

## Повний приклад: плагін кешування з життєвим циклом {#complete-example-cache-plugin-with-lifecycle}

Цей плагін кешує публічні рядкові значення за явним ключем. Зареєструйте повернутий об’єкт за допомогою `createExecutor`, а потім використовуйте його методи `get`, `set` та `invalidate` навколо операцій читання й запису. Не зберігайте приватні результати запитів у цьому спільному кеші. `destroyExecutor` зупиняє таймер очищення та видаляє записи.

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { z } from 'zod'

export const CachePluginOptionsSchema = z.object({
  ttl: z.number().int().positive().default(60000),
  maxSize: z.number().int().positive().default(100),
  enabled: z.boolean().default(true)
})

type CachePluginOptions = z.input<typeof CachePluginOptionsSchema>

function cachePlugin(options: CachePluginOptions = {}) {
  const { ttl, maxSize, enabled } = CachePluginOptionsSchema.parse(options)
  const cache = new Map<string, { value: string; expires: number }>()
  let timer: ReturnType<typeof setInterval> | undefined

  function get(key: string): string | undefined {
    const entry = cache.get(key)
    if (!entry) return undefined
    if (entry.expires > Date.now()) return entry.value
    cache.delete(key)
    return undefined
  }

  const plugin = {
    name: '@kysera/cache',
    version: '1.0.0',
    onInit() {
      if (!enabled || timer !== undefined) return
      timer = setInterval(() => {
        for (const key of cache.keys()) get(key)
      }, 60000)
    },
    onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      cache.clear()
    }
  } satisfies Plugin

  return {
    ...plugin,
    get,
    set(key: string, value: string) {
      if (timer === undefined) return
      cache.delete(key)
      if (cache.size >= maxSize) {
        const oldest = cache.keys().next()
        if (!oldest.done) cache.delete(oldest.value)
      }
      cache.set(key, { value, expires: Date.now() + ttl })
    },
    invalidate(key: string) {
      cache.delete(key)
    }
  }
}
```

### Найкращі практики життєвого циклу {#lifecycle-best-practices}

1. **onInit**: налаштування ресурсів (з’єднань, інтервалів, кешів)
2. **interceptQuery/extendRepository**: реалізація функціональності плагіна
3. **onDestroy**: звільнення ресурсів для запобігання витокам пам’яті

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface Resource {
  cleanup(): void
  close(): Promise<void>
}

// Inject an application-owned factory and close only what the plugin opens.
function myPlugin(open: () => Promise<Resource>): Plugin {
  let resource: Resource | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    async onInit() {
      resource = await open()
      timer = setInterval(() => resource?.cleanup(), 60000)
    },
    async onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      await resource?.close()
      resource = undefined
    }
  }
}
```
