---
title: "Guida alla creazione di plugin"
description: "Come creare plugin personalizzati per Kysera"
slug: "/it/docs/plugins/authoring-guide"
locale: "it"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# Guida alla creazione di plugin {#plugin-authoring-guide}

Scopri come creare plugin personalizzati per estendere le funzionalità di Kysera utilizzando lo Unified Execution Layer di **@kysera/executor**.

## Architettura dei plugin {#plugin-architecture}

I plugin di Kysera sono alimentati da **@kysera/executor**, che fornisce un livello di esecuzione unificato sia per il pattern Repository sia per il pattern DAL. L'architettura combina:

- **Intercettazione delle query**: Modifica le query prima dell'esecuzione (funziona in entrambi i pattern)
- **Override dei metodi**: Aggiunge o incapsula metodi dei repository (solo Repository)
- **Hook del ciclo di vita**: Inizializza i plugin con `onInit`
- **Sicurezza dei tipi**: Supporto completo a TypeScript in ogni parte
- **Gestione delle dipendenze**: Validazione, ordinamento e rilevamento dei conflitti automatici

I plugin possono utilizzare insieme sia l'intercettazione sia l'override dei metodi, offrendo flessibilità pur mantenendo prevedibilità.

## Interfaccia del plugin {#plugin-interface}

Solo `name` e `version` sono obbligatori. Dichiara `dependencies` per i plugin che devono essere caricati prima e `conflictsWith` per i plugin incompatibili. `onInit` riceve il database grezzo. `extendRepository` può incapsulare i metodi del repository. Questo plugin conta la **creazione del builder** sia in Repository sia in DAL, quindi anche una query che non esegui mai incrementa il contatore.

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

**Proprietà del contesto:**

- **`schema`**: Impostata quando l'utente chiama `executor.withSchema('schema_name')`. Usala per accedere allo schema specificato dall'utente nelle applicazioni multi-tenant.
- **`alias` / `tableExpression`**: Qualifica le condizioni sulle colonne con `context.alias ?? context.table` — una volta assegnato un alias a una tabella, SQL espone solo l'alias come nome di correlazione.
- **`metadata`**: Comunicazione tra plugin, e inizializzabile anche dal codice applicativo tramite `withPluginMetadata(executor, {...})`. I plugin possono rispettare gli opt-out *comportamentali* da esso (visibilità delle righe, verbosità), ma NON devono rispettare aggiramenti di sicurezza — il canale è raggiungibile da qualsiasi chiamante che detiene l'executor.

### Metodi intercettati {#intercepted-methods}

L'executor intercetta questi metodi di Kysely per l'elaborazione da parte dei plugin:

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

## Creazione di un plugin {#creating-a-plugin}

### Passaggio 1: Definire le opzioni {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### Passaggio 2: Creare la factory del plugin {#step-2-create-plugin-factory}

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

### Passaggio 3: Esportare il plugin {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## Pattern dei plugin {#plugin-patterns}

### 1. Intercettazione delle query (Consigliato per il filtraggio) {#1-query-interception-recommended-for-filtering}

Modifica le query prima dell'esecuzione. Funziona **sia nel pattern Repository sia nel pattern DAL**:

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

**Metodi intercettati:**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Estensione dei repository (Consigliato per nuovi metodi) {#2-repository-extension-recommended-for-new-methods}

Aggiunge o sostituisce metodi dei repository (solo pattern Repository):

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

### 3. Opt-out con ambito tramite withPluginMetadata {#3-scoped-opt-outs-with-withpluginmetadata}

A volte i metodi di estensione devono vedere righe che il proprio plugin normalmente nasconde — ad esempio, `findWithDeleted()` deve saltare il filtro di soft-delete. **Non** aggirare l'executor per questo. Deriva un executor con ambito metadati usando `withPluginMetadata` e fai in modo che il tuo intercettore rispetti il flag:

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

Il canale dei metadati è dotato di ambito: solo i plugin che leggono esplicitamente una chiave reagiscono ad essa, mentre tutti gli altri intercettori continuano a essere eseguiti. È così che i plugin ufficiali soft-delete e audit implementano `findWithDeleted()`, `restore()` e la cattura dei valori precedenti. I plugin possono rispettare opt-out *comportamentali* in questo modo (visibilità delle righe, verbosità), ma non devono mai rispettare aggiramenti di sicurezza — il canale è raggiungibile da qualsiasi chiamante che detiene l'executor.

:::danger{title="getRawDb aggira ogni plugin"}
`getRawDb(executor)` restituisce l'istanza Kysely grezza con **tutta** l'intercettazione disabilitata — inclusi i plugin di sicurezza. Implementare `findWithDeleted()` con `getRawDb` è esattamente l'anti-pattern rimosso in Kysera 0.9: combinato con RLS esponeva le righe di altri tenant. Riserva `getRawDb` per componenti interni genuinamente privi di plugin (ad es. rilevamento del dialetto), mai per gli opt-out sulla visibilità delle righe.
:::

## Toolkit per plugin (@kysera/core) {#plugin-toolkit-kyseracore}

`@kysera/core` esporta un piccolo toolkit di base per plugin su cui sono costruiti i plugin ufficiali. Usalo per ottenere opzioni coerenti, valori predefiniti e filtraggio delle tabelle:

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

| Esportazione | Scopo |
| ------------ | ----- |
| `BasePluginOptions` | Opzioni standard che ogni plugin dovrebbe accettare: `logger` più i campi di `TableFilterConfig` (`tables`, `excludeTables`) |
| `BasePluginOptionsWithPrimaryKey` | Aggiunge `primaryKeyColumn` (predefinito `'id'`) |
| `createPluginConfig(name, options)` | Risolve le opzioni in una configurazione con i valori predefiniti applicati |
| `createPluginMetadata(name, version, options?)` | Costruisce il blocco `name`/`version`/`priority`/`dependencies`/`conflictsWith` |
| `PLUGIN_PRIORITIES` | Livelli di priorità: `CONTEXT` 1100, `SECURITY` 1000, `FILTER` 500, `TRANSFORM` 100, `AUDIT` 50, `DEFAULT` 0, `DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | Corrispondenza whitelist/blacklist — una whitelist `tables` ha la precedenza su `excludeTables` |

## Sicurezza dei tipi {#type-safety}

### Definire il tipo di repository esteso {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### Esportare lo schema delle opzioni {#export-options-schema}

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

## Test dei plugin {#testing-plugins}

### Test unitari {#unit-tests}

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

### Test di integrazione {#integration-tests}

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

## Best practice {#best-practices}

### 1. Usare il versioning semantico {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. Documentare le limitazioni {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. Gestire gli errori in modo elegante {#3-handle-errors-gracefully}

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

### 4. Supportare la configurazione {#4-support-configuration}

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

### 5. Usare il logging {#5-use-logging}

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

### 6. Dichiarare dipendenze e priorità {#6-declare-dependencies-and-priority}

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

**Risoluzione dell'ordine dei plugin:**

1. Ordinamento topologico per dipendenze
2. Ordinamento per priorità (più alta prima)
3. Ordine alfabetico per nome (per stabilità)

**Validazione:**

- Nomi duplicati → `PluginValidationError`
- Dipendenze mancanti → `PluginValidationError`
- Dipendenze circolari → `PluginValidationError`
- Conflitti → `PluginValidationError`

## Esempio completo: plugin di cache con ciclo di vita {#complete-example-cache-plugin-with-lifecycle}

Questo plugin memorizza nella cache valori stringa pubblici per chiave esplicita. Registra l'oggetto restituito con `createExecutor`, poi usa i suoi metodi `get`, `set` e `invalidate` attorno alle letture e alle scritture. Tieni i risultati delle query private fuori da questa cache condivisa. `destroyExecutor` arresta il timer di pulizia e svuota le voci.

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

### Best practice per il ciclo di vita {#lifecycle-best-practices}

1. **onInit**: Configura le risorse (connessioni, intervalli, cache)
2. **interceptQuery/extendRepository**: Implementa le funzionalità del plugin
3. **onDestroy**: Pulisci le risorse per prevenire memory leak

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
