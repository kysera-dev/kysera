---
title: "Leitfaden zur Plugin-Entwicklung"
description: "So erstellen Sie benutzerdefinierte Plugins für Kysera"
slug: "/de/docs/plugins/authoring-guide"
locale: "de"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# Leitfaden zur Plugin-Entwicklung {#plugin-authoring-guide}

Erfahren Sie, wie Sie benutzerdefinierte Plugins erstellen, um die Funktionalität von Kysera mithilfe des Unified Execution Layer von **@kysera/executor** zu erweitern.

## Plugin-Architektur {#plugin-architecture}

Kysera-Plugins basieren auf **@kysera/executor**, der einen einheitlichen Execution Layer sowohl für das Repository- als auch für das DAL-Muster bereitstellt. Die Architektur kombiniert:

- **Query-Interception**: Abfragen vor der Ausführung modifizieren (funktioniert in beiden Mustern)
- **Methoden-Überschreibung**: Repository-Methoden hinzufügen oder umschließen (nur Repository)
- **Lifecycle-Hooks**: Plugins mit `onInit` initialisieren
- **Typsicherheit**: Durchgehende TypeScript-Unterstützung
- **Abhängigkeitsverwaltung**: Automatische Validierung, Sortierung und Konflikterkennung

Plugins können sowohl Interception als auch Methoden-Überschreibung gemeinsam nutzen und bieten so Flexibilität bei gleichzeitiger Vorhersagbarkeit.

## Plugin-Schnittstelle {#plugin-interface}

Nur `name` und `version` sind erforderlich. Deklarieren Sie `dependencies` für Plugins, die zuerst geladen werden müssen, und `conflictsWith` für inkompatible Plugins. `onInit` erhält die rohe Datenbankinstanz. `extendRepository` kann Repository-Methoden umschließen. Dieses Plugin zählt die **Builder-Erstellung** sowohl im Repository- als auch im DAL-Muster, sodass selbst eine Abfrage, die Sie nie ausführen, den Zähler erhöht.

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

**Kontexteigenschaften:**

- **`schema`**: Wird gesetzt, wenn der Benutzer `executor.withSchema('schema_name')` aufruft. Verwenden Sie dies, um in mandantenfähigen Anwendungen auf das benutzerdefinierte Schema zuzugreifen.
- **`alias` / `tableExpression`**: Qualifizieren Sie Spaltenbedingungen mit `context.alias ?? context.table` – sobald eine Tabelle einen Alias erhält, stellt SQL nur noch den Alias als Korrelationsnamen bereit.
- **`metadata`**: Kommunikation zwischen Plugins, die auch aus Anwendungscode über `withPluginMetadata(executor, {...})` befüllt werden kann. Plugins dürfen darüber *Verhaltens*-Opt-outs berücksichtigen (Zeilensichtbarkeit, Ausführlichkeit), dürfen jedoch KEINE Sicherheitsumgehungen zulassen – der Kanal ist für jeden Aufrufer erreichbar, der den Executor besitzt.

### Abgefangene Methoden {#intercepted-methods}

Der Executor fängt diese Kysely-Methoden für die Plugin-Verarbeitung ab:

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

## Ein Plugin erstellen {#creating-a-plugin}

### Schritt 1: Optionen definieren {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### Schritt 2: Plugin-Factory erstellen {#step-2-create-plugin-factory}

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

### Schritt 3: Plugin exportieren {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## Plugin-Muster {#plugin-patterns}

### 1. Query-Interception (Empfohlen für Filterung) {#1-query-interception-recommended-for-filtering}

Modifizieren Sie Abfragen vor der Ausführung. Funktioniert **sowohl im Repository- als auch im DAL-Muster**:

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

**Abgefangene Methoden:**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Repository-Erweiterung (Empfohlen für neue Methoden) {#2-repository-extension-recommended-for-new-methods}

Repository-Methoden hinzufügen oder ersetzen (nur Repository-Muster):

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

### 3. Bereichsbezogene Opt-outs mit withPluginMetadata {#3-scoped-opt-outs-with-withpluginmetadata}

Erweiterungsmethoden müssen manchmal Zeilen sehen, die ihr eigenes Plugin normalerweise verbirgt – `findWithDeleted()` muss beispielsweise den Soft-Delete-Filter überspringen. Umgehen Sie dafür **nicht** den Executor. Leiten Sie mit `withPluginMetadata` einen Metadata-gebundenen Executor ab und sorgen Sie dafür, dass Ihr Interceptor das Flag berücksichtigt:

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

Der Metadata-Kanal ist bereichsbezogen: Nur Plugins, die einen Schlüssel explizit auslesen, reagieren darauf, und jeder andere Interceptor läuft weiterhin normal. So implementieren die First-Party-Plugins für Soft-Delete und Audit `findWithDeleted()`, `restore()` und die Erfassung alter Werte. Plugins dürfen auf diese Weise *Verhaltens*-Opt-outs berücksichtigen (Zeilensichtbarkeit, Ausführlichkeit), dürfen jedoch niemals Sicherheitsumgehungen zulassen – der Kanal ist für jeden Aufrufer erreichbar, der den Executor besitzt.

:::danger{title="getRawDb umgeht jedes Plugin"}
`getRawDb(executor)` gibt die rohe Kysely-Instanz zurück, bei der **jede** Interception deaktiviert ist – einschließlich Sicherheits-Plugins. `findWithDeleted()` mit `getRawDb` zu implementieren ist genau das Anti-Pattern, das in Kysera 0.9 entfernt wurde: In Kombination mit RLS wurden dadurch Zeilen anderer Mandanten offengelegt. Reservieren Sie `getRawDb` für wirklich pluginfreie Interna (z. B. Dialekterkennung), niemals für Opt-outs bei der Zeilensichtbarkeit.
:::

## Plugin-Toolkit (@kysera/core) {#plugin-toolkit-kyseracore}

`@kysera/core` exportiert ein kleines Plugin-Basis-Toolkit, auf dem die First-Party-Plugins aufbauen. Nutzen Sie es für konsistente Optionen, Standardwerte und Tabellenfilterung:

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

| Export | Zweck |
| ------ | ----- |
| `BasePluginOptions` | Standardoptionen, die jedes Plugin akzeptieren sollte: `logger` sowie die Felder von `TableFilterConfig` (`tables`, `excludeTables`) |
| `BasePluginOptionsWithPrimaryKey` | Fügt `primaryKeyColumn` hinzu (Standard `'id'`) |
| `createPluginConfig(name, options)` | Löst Optionen in eine Konfiguration mit angewendeten Standardwerten auf |
| `createPluginMetadata(name, version, options?)` | Erstellt den Block `name`/`version`/`priority`/`dependencies`/`conflictsWith` |
| `PLUGIN_PRIORITIES` | Prioritätsstufen: `CONTEXT` 1100, `SECURITY` 1000, `FILTER` 500, `TRANSFORM` 100, `AUDIT` 50, `DEFAULT` 0, `DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | Whitelist-/Blacklist-Abgleich – eine `tables`-Whitelist hat Vorrang vor `excludeTables` |

## Typsicherheit {#type-safety}

### Erweiterten Repository-Typ definieren {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### Optionsschema exportieren {#export-options-schema}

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

## Plugins testen {#testing-plugins}

### Unit-Tests {#unit-tests}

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

### Integrationstests {#integration-tests}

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

## Best Practices {#best-practices}

### 1. Semantische Versionierung verwenden {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. Einschränkungen dokumentieren {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. Fehler sauber behandeln {#3-handle-errors-gracefully}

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

### 4. Konfiguration unterstützen {#4-support-configuration}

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

### 5. Logging verwenden {#5-use-logging}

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

### 6. Abhängigkeiten und Priorität deklarieren {#6-declare-dependencies-and-priority}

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

**Auflösung der Plugin-Reihenfolge:**

1. Topologische Sortierung nach Abhängigkeiten
2. Sortierung nach Priorität (höhere zuerst)
3. Alphabetisch nach Namen (für Stabilität)

**Validierung:**

- Doppelte Namen → `PluginValidationError`
- Fehlende Abhängigkeiten → `PluginValidationError`
- Zirkuläre Abhängigkeiten → `PluginValidationError`
- Konflikte → `PluginValidationError`

## Vollständiges Beispiel: Cache-Plugin mit Lifecycle {#complete-example-cache-plugin-with-lifecycle}

Dieses Plugin cacht öffentliche String-Werte unter einem expliziten Schlüssel. Registrieren Sie das zurückgegebene Objekt mit `createExecutor` und verwenden Sie anschließend dessen Methoden `get`, `set` und `invalidate` rund um Lese- und Schreibvorgänge. Halten Sie private Abfrageergebnisse aus diesem gemeinsamen Cache fern. `destroyExecutor` stoppt den Bereinigungs-Timer und leert die Einträge.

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

### Lifecycle Best Practices {#lifecycle-best-practices}

1. **onInit**: Ressourcen einrichten (Verbindungen, Intervalle, Caches)
2. **interceptQuery/extendRepository**: Plugin-Funktionalität implementieren
3. **onDestroy**: Ressourcen bereinigen, um Speicherlecks zu vermeiden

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
