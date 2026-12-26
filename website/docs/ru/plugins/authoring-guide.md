---
title: "Руководство по созданию плагинов"
description: "Как создавать пользовательские плагины для Kysera"
slug: "/ru/docs/plugins/authoring-guide"
locale: "ru"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# Руководство по созданию плагинов {#plugin-authoring-guide}

Узнайте, как создавать пользовательские плагины для расширения функциональности Kysera с помощью единого уровня выполнения (Unified Execution Layer) **@kysera/executor**.

## Архитектура плагинов {#plugin-architecture}

Плагины Kysera работают на базе **@kysera/executor**, который предоставляет единый уровень выполнения как для паттерна Repository, так и для паттерна DAL. Архитектура объединяет:

- **Перехват запросов (Query Interception)**: изменение запросов перед выполнением (работает в обоих паттернах)
- **Переопределение методов (Method Override)**: добавление и обёртывание методов репозитория (только для Repository)
- **Хуки жизненного цикла (Lifecycle Hooks)**: инициализация плагинов через `onInit`
- **Типобезопасность**: полная поддержка TypeScript на всех этапах
- **Управление зависимостями**: автоматическая валидация, упорядочивание и обнаружение конфликтов

Плагины могут одновременно использовать и перехват запросов, и переопределение методов, обеспечивая гибкость при сохранении предсказуемости.

## Интерфейс плагина {#plugin-interface}

Обязательными являются только `name` и `version`. Указывайте `dependencies` для плагинов, которые должны загружаться первыми, и `conflictsWith` для несовместимых плагинов. Хук `onInit` получает исходный экземпляр базы данных. `extendRepository` позволяет оборачивать методы репозитория. Этот плагин подсчитывает **создание конструкторов запросов** как в Repository, так и в DAL, поэтому счётчик увеличивается даже для запроса, который вы никогда не выполните.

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

**Свойства контекста:**

- **`schema`**: задаётся, когда пользователь вызывает `executor.withSchema('schema_name')`. Используйте это свойство для доступа к указанной пользователем схеме в мультитенантных приложениях.
- **`alias` / `tableExpression`**: уточняйте условия для столбцов через `context.alias ?? context.table` — как только таблице задан псевдоним (alias), SQL предоставляет только его в качестве имени корреляции.
- **`metadata`**: канал для взаимодействия между плагинами, который также можно предзаполнить из кода приложения через `withPluginMetadata(executor, {...})`. Плагины могут учитывать *поведенческие* исключения из этого канала (видимость строк, подробность логов), но НЕ должны учитывать обходы безопасности — канал доступен любому вызывающему коду, у которого есть ссылка на executor.

### Перехватываемые методы {#intercepted-methods}

Исполнитель (executor) перехватывает следующие методы Kysely для обработки плагинами:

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

## Создание плагина {#creating-a-plugin}

### Шаг 1. Определение параметров {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### Шаг 2. Создание фабрики плагина {#step-2-create-plugin-factory}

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

### Шаг 3. Экспорт плагина {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## Паттерны плагинов {#plugin-patterns}

### 1. Перехват запросов (рекомендуется для фильтрации) {#1-query-interception-recommended-for-filtering}

Изменяйте запросы перед выполнением. Работает в **обоих паттернах — Repository и DAL**:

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

**Перехватываемые методы:**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Расширение репозитория (рекомендуется для новых методов) {#2-repository-extension-recommended-for-new-methods}

Добавляйте или заменяйте методы репозитория (только для паттерна Repository):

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

### 3. Ограниченные по области видимости исключения через withPluginMetadata {#3-scoped-opt-outs-with-withpluginmetadata}

Методам расширения иногда нужно видеть строки, которые их собственный плагин обычно скрывает — например, `findWithDeleted()` должен пропускать фильтр мягкого удаления. Для этого **не** обходите executor. Создайте производный executor с областью метаданных через `withPluginMetadata` и научите ваш перехватчик учитывать этот флаг:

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

Канал метаданных изолирован по области: на ключ реагируют только те плагины, которые явно его считывают, а все остальные перехватчики продолжают выполняться. Именно так официальные плагины мягкого удаления и аудита реализуют `findWithDeleted()`, `restore()` и захват старых значений. Плагины могут учитывать *поведенческие* исключения таким образом (видимость строк, подробность логов), но никогда не должны допускать обход проверок безопасности — канал доступен любому вызывающему коду, владеющему экземпляром executor.

:::danger{title="getRawDb обходит все плагины"}
`getRawDb(executor)` возвращает исходный экземпляр Kysely с **полностью** отключённым перехватом — включая плагины безопасности. Реализация `findWithDeleted()` через `getRawDb` — это как раз тот антипаттерн, который был удалён в Kysera 0.9: в сочетании с RLS он приводил к утечке строк других тенантов. Используйте `getRawDb` исключительно для внутренней логики, действительно не требующей плагинов (например, определения диалекта), и никогда — для отключения фильтрации видимости строк.
:::

## Набор инструментов для плагинов (@kysera/core) {#plugin-toolkit-kyseracore}

`@kysera/core` экспортирует небольшой базовый набор инструментов для плагинов, на котором построены официальные плагины. Используйте его для единообразной работы с параметрами, значениями по умолчанию и фильтрацией таблиц:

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

| Экспорт | Назначение |
| ------- | ---------- |
| `BasePluginOptions` | Стандартные параметры, которые должен принимать каждый плагин: `logger`, а также поля `TableFilterConfig` (`tables`, `excludeTables`) |
| `BasePluginOptionsWithPrimaryKey` | Добавляет `primaryKeyColumn` (по умолчанию `'id'`) |
| `createPluginConfig(name, options)` | Преобразует переданные параметры в конфигурацию с применёнными значениями по умолчанию |
| `createPluginMetadata(name, version, options?)` | Формирует блок `name`/`version`/`priority`/`dependencies`/`conflictsWith` |
| `PLUGIN_PRIORITIES` | Уровни приоритетов: `CONTEXT` 1100, `SECURITY` 1000, `FILTER` 500, `TRANSFORM` 100, `AUDIT` 50, `DEFAULT` 0, `DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | Сопоставление по белому и чёрному спискам — белый список `tables` имеет приоритет над `excludeTables` |

## Типобезопасность {#type-safety}

### Определение типа расширенного репозитория {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### Экспорт схемы параметров {#export-options-schema}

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

## Тестирование плагинов {#testing-plugins}

### Модульные тесты {#unit-tests}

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

### Интеграционные тесты {#integration-tests}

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

## Лучшие практики {#best-practices}

### 1. Используйте семантическое версионирование {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. Документируйте ограничения {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. Корректно обрабатывайте ошибки {#3-handle-errors-gracefully}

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

### 4. Поддерживайте конфигурацию {#4-support-configuration}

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

### 5. Используйте логирование {#5-use-logging}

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

### 6. Объявляйте зависимости и приоритет {#6-declare-dependencies-and-priority}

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

**Разрешение порядка загрузки плагинов:**

1. Топологическая сортировка по зависимостям
2. Сортировка по приоритету (сначала более высокий)
3. В алфавитном порядке по имени (для стабильности)

**Валидация:**

- Дублирующиеся имена → `PluginValidationError`
- Отсутствующие зависимости → `PluginValidationError`
- Циклические зависимости → `PluginValidationError`
- Конфликты → `PluginValidationError`

## Полный пример: плагин кэширования с жизненным циклом {#complete-example-cache-plugin-with-lifecycle}

Этот плагин кэширует публичные строковые значения по явному ключу. Зарегистрируйте возвращённый объект с помощью `createExecutor`, а затем используйте его методы `get`, `set` и `invalidate` вокруг операций чтения и записи. Не помещайте результаты приватных запросов в этот общий кэш. `destroyExecutor` останавливает таймер очистки и удаляет записи.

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

### Лучшие практики жизненного цикла {#lifecycle-best-practices}

1. **onInit**: настройка ресурсов (подключений, интервалов, кэшей)
2. **interceptQuery/extendRepository**: реализация функциональности плагина
3. **onDestroy**: освобождение ресурсов для предотвращения утечек памяти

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
