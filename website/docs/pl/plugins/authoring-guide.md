---
title: "Przewodnik tworzenia wtyczek"
description: "Jak tworzyć własne wtyczki dla Kysera"
slug: "/pl/docs/plugins/authoring-guide"
locale: "pl"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# Przewodnik tworzenia wtyczek {#plugin-authoring-guide}

Dowiedz się, jak tworzyć własne wtyczki rozszerzające możliwości Kysera z wykorzystaniem warstwy Unified Execution Layer z pakietu **@kysera/executor**.

## Architektura wtyczek {#plugin-architecture}

Wtyczki Kysera działają w oparciu o **@kysera/executor**, który dostarcza ujednoliconą warstwę wykonawczą zarówno dla wzorca Repository, jak i DAL. Architektura ta łączy:

- **Przechwytywanie zapytań (Query Interception)**: modyfikowanie zapytań przed wykonaniem (działa w obu wzorcach)
- **Nadpisywanie metod (Method Override)**: dodawanie/opakowywanie metod repozytorium (tylko Repository)
- **Hooki cyklu życia (Lifecycle Hooks)**: inicjalizacja wtyczek za pomocą `onInit`
- **Bezpieczeństwo typów**: pełne wsparcie TypeScript w całym ekosystemie
- **Zarządzanie zależnościami**: automatyczna walidacja, ustalanie kolejności i wykrywanie konfliktów

Wtyczki mogą używać jednocześnie przechwytywania zapytań i nadpisywania metod, co zapewnia elastyczność przy zachowaniu przewidywalności.

## Interfejs wtyczki {#plugin-interface}

Wymagane są wyłącznie pola `name` i `version`. Zadeklaruj `dependencies` dla wtyczek, które muszą zostać załadowane jako pierwsze, oraz `conflictsWith` dla niekompatybilnych wtyczek. Funkcja `onInit` otrzymuje surową instancję bazy danych. Metoda `extendRepository` może opakowywać metody repozytorium. Ta wtyczka zlicza **tworzenie builderów** zarówno w Repository, jak i w DAL, więc nawet zapytanie, którego nigdy nie wykonasz, zwiększy licznik.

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

**Właściwości kontekstu:**

- **`schema`**: ustawiana, gdy użytkownik wywoła `executor.withSchema('schema_name')`. Użyj jej, aby uzyskać dostęp do schematu wskazanego przez użytkownika w aplikacjach wielodostępnych (multi-tenant).
- **`alias` / `tableExpression`**: kwalifikuj warunki kolumn za pomocą `context.alias ?? context.table` — po nadaniu tabeli aliasu SQL udostępnia jako nazwę korelacji wyłącznie ten alias.
- **`metadata`**: kanał komunikacji między wtyczkami, który można także zasilić z kodu aplikacji za pomocą `withPluginMetadata(executor, {...})`. Wtyczki mogą respektować *behawioralne* wyłączenia z tego kanału (widoczność wierszy, szczegółowość logów), ale NIE mogą respektować obejść zabezpieczeń — kanał jest dostępny dla każdego wywołującego posiadającego executor.

### Przechwytywane metody {#intercepted-methods}

Executor przechwytuje następujące metody Kysely do przetwarzania przez wtyczki:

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

## Tworzenie wtyczki {#creating-a-plugin}

### Krok 1: Zdefiniuj opcje {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### Krok 2: Utwórz fabrykę wtyczki {#step-2-create-plugin-factory}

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

### Krok 3: Wyeksportuj wtyczkę {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## Wzorce wtyczek {#plugin-patterns}

### 1. Przechwytywanie zapytań (zalecane do filtrowania) {#1-query-interception-recommended-for-filtering}

Modyfikuj zapytania przed ich wykonaniem. Działa w **obu wzorcach: Repository i DAL**:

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

**Przechwytywane metody:**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Rozszerzanie repozytorium (zalecane dla nowych metod) {#2-repository-extension-recommended-for-new-methods}

Dodawaj lub zastępuj metody repozytorium (tylko wzorzec Repository):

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

### 3. Zakresowe wyłączenia z withPluginMetadata {#3-scoped-opt-outs-with-withpluginmetadata}

Metody rozszerzające muszą czasem widzieć wiersze, które ich własna wtyczka normalnie ukrywa — na przykład `findWithDeleted()` musi pominąć filtr miękkiego usuwania (soft-delete). **Nie** omijaj w tym celu executora. Utwórz executor z zakresem metadanych za pomocą `withPluginMetadata` i spraw, aby Twój interceptor respektował tę flagę:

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

Kanał metadanych ma ograniczony zakres: reagują na niego wyłącznie wtyczki, które jawnie odczytują dany klucz, a każdy inny interceptor nadal działa. W ten sposób oficjalne wtyczki soft-delete i audit implementują `findWithDeleted()`, `restore()` oraz przechwytywanie starych wartości. Wtyczki mogą w ten sposób respektować *behawioralne* wyłączenia (widoczność wierszy, szczegółowość), ale nigdy nie mogą respektować obejść zabezpieczeń — kanał jest dostępny dla każdego wywołującego posiadającego executor.

:::danger{title="getRawDb omija wszystkie wtyczki"}
`getRawDb(executor)` zwraca surową instancję Kysely z wyłączonym **całym** przechwytywaniem — w tym wtyczkami bezpieczeństwa. Implementowanie `findWithDeleted()` za pomocą `getRawDb` to dokładnie ten antywzorzec, który usunięto w Kysera 0.9: w połączeniu z RLS powodował wyciek wierszy innych najemców. Zarezerwuj `getRawDb` wyłącznie do operacji wewnętrznych naprawdę niewymagających wtyczek (np. wykrywanie dialektu), nigdy do wyłączania widoczności wierszy.
:::

## Zestaw narzędzi dla wtyczek (@kysera/core) {#plugin-toolkit-kyseracore}

`@kysera/core` eksportuje niewielki zestaw narzędzi bazowych dla wtyczek, na których zbudowano oficjalne wtyczki. Użyj go, aby uzyskać spójne opcje, wartości domyślne i filtrowanie tabel:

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

| Eksport | Przeznaczenie |
| ------ | ------- |
| `BasePluginOptions` | Standardowe opcje, które powinna przyjmować każda wtyczka: `logger` oraz pola `TableFilterConfig` (`tables`, `excludeTables`) |
| `BasePluginOptionsWithPrimaryKey` | Dodaje `primaryKeyColumn` (domyślnie `'id'`) |
| `createPluginConfig(name, options)` | Rozwiązuje opcje do konfiguracji z zastosowanymi wartościami domyślnymi |
| `createPluginMetadata(name, version, options?)` | Buduje blok `name`/`version`/`priority`/`dependencies`/`conflictsWith` |
| `PLUGIN_PRIORITIES` | Poziomy priorytetów: `CONTEXT` 1100, `SECURITY` 1000, `FILTER` 500, `TRANSFORM` 100, `AUDIT` 50, `DEFAULT` 0, `DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | Dopasowanie białej/czarnej listy — biała lista `tables` ma pierwszeństwo przed `excludeTables` |

## Bezpieczeństwo typów {#type-safety}

### Zdefiniuj rozszerzony typ repozytorium {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### Wyeksportuj schemat opcji {#export-options-schema}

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

## Testowanie wtyczek {#testing-plugins}

### Testy jednostkowe {#unit-tests}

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

### Testy integracyjne {#integration-tests}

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

## Dobre praktyki {#best-practices}

### 1. Stosuj wersjonowanie semantyczne {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. Dokumentuj ograniczenia {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. Obsługuj błędy w kontrolowany sposób {#3-handle-errors-gracefully}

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

### 4. Wspieraj konfigurację {#4-support-configuration}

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

### 5. Korzystaj z logowania {#5-use-logging}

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

### 6. Deklaruj zależności i priorytet {#6-declare-dependencies-and-priority}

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

**Rozwiązywanie kolejności wtyczek:**

1. Sortowanie topologiczne według zależności
2. Sortowanie według priorytetu (wyższy najpierw)
3. Alfabetycznie według nazwy (dla stabilności)

**Walidacja:**

- Zduplikowane nazwy → `PluginValidationError`
- Brakujące zależności → `PluginValidationError`
- Cykliczne zależności → `PluginValidationError`
- Konflikty → `PluginValidationError`

## Kompletny przykład: wtyczka cache z cyklem życia {#complete-example-cache-plugin-with-lifecycle}

Ta wtyczka buforuje publiczne wartości tekstowe pod jawnym kluczem. Zarejestruj zwrócony obiekt w `createExecutor`, a następnie użyj jego metod `get`, `set` oraz `invalidate` wokół operacji odczytu i zapisu. Nie umieszczaj prywatnych wyników zapytań w tym współdzielonym cache'u. `destroyExecutor` zatrzymuje timer czyszczący i usuwa wpisy.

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

### Dobre praktyki cyklu życia {#lifecycle-best-practices}

1. **onInit**: skonfiguruj zasoby (połączenia, interwały, cache)
2. **interceptQuery/extendRepository**: zaimplementuj funkcjonalność wtyczki
3. **onDestroy**: posprzątaj zasoby, aby zapobiec wyciekom pamięci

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
