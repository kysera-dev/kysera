---
title: "Panoramica dei plugin"
description: "Panoramica del sistema di plugin di Kysera"
slug: "/it/docs/plugins/overview"
locale: "it"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# Sistema di plugin {#plugin-system}

Il sistema di plugin di Kysera consente di estendere le funzionalità dei repository senza modificare il codice core. Tutti i plugin operano attraverso il livello di esecuzione unificato di **@kysera/executor**, garantendo un comportamento coerente sia con il pattern Repository sia con il pattern DAL.

## Plugin disponibili {#available-plugins}

| Plugin                                      | Pacchetto             | Descrizione                                             |
| ------------------------------------------- | --------------------- | ------------------------------------------------------- |
| [Soft Delete](/it/docs/plugins/soft-delete) | `@kysera/soft-delete` | Contrassegna i record come eliminati senza rimuoverli   |
| [Audit](/it/docs/plugins/audit)             | `@kysera/audit`       | Traccia tutte le modifiche al database con cronologia   |
| [Timestamps](/it/docs/plugins/timestamps)   | `@kysera/timestamps`  | Gestione automatica di created_at/updated_at            |
| [RLS](/it/docs/plugins/rls)                 | `@kysera/rls`         | Sicurezza a livello di riga per app multi-tenant        |

## Utilizzo dei plugin {#using-plugins}

### Configurazione di base con il pattern Repository {#basic-setup-with-repository-pattern}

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

### Configurazione di base con il pattern DAL {#basic-setup-with-dal-pattern}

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

## Architettura dei plugin {#plugin-architecture}

Il sistema di plugin di Kysera è basato su **@kysera/executor**, che fornisce un livello di esecuzione unificato sia per il pattern Repository sia per il pattern DAL. I plugin vengono validati, ordinati per dipendenze e priorità, e possono estendere le funzionalità in diversi modi:

### 1. Intercettazione delle query {#1-query-interception}

Modifica i query builder prima dell'esecuzione. Funziona **sia nel pattern Repository sia nel pattern DAL**:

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

**Operazioni intercettate:**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (REPLACE di MySQL)
- `mergeInto` → `'merge'` (MERGE SQL, Kysely 0.28+)

### 2. Estensione del repository (solo Repository) {#2-repository-extension-repository-only}

Aggiunge nuovi metodi ai repository:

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

### Ciclo di vita dei plugin {#plugin-lifecycle}

I plugin attraversano un ciclo di vita completo gestito dall'executor:

1. **Validazione**: i plugin vengono controllati per verificare dipendenze, conflitti e riferimenti circolari
2. **Ordinamento**: l'ordine dei plugin viene risolto tramite ordinamento topologico con priorità
3. **Inizializzazione**: `onInit()` viene chiamato in ordine per ciascun plugin
4. **Esecuzione**: vengono applicate l'intercettazione delle query e le estensioni del repository
5. **Pulizia**: `onDestroy()` viene chiamato quando l'executor viene distrutto (se implementato)

### Come funziona {#how-it-works}

1. **createORM** o **createExecutor** valida e inizializza i plugin
2. **Executor** avvolge Kysely con un Proxy che intercetta i metodi di costruzione delle query
3. **L'intercettazione delle query** si applica a: `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`, `mergeInto`
4. **Le estensioni del repository** aggiungono metodi tramite `extendRepository()`
5. **Il wrapping delle transazioni** preserva il comportamento dei plugin all'interno delle transazioni
6. **La pulizia** avviene tramite `onDestroy()` alla distruzione dell'executor

**Metodi intercettati:**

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

## Interfaccia dei plugin {#plugin-interface}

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

:::note{title="Tabelle con alias"}
Quando aggiungi condizioni sulle colonne in `interceptQuery`, qualificane il nome con `context.alias ?? context.table` — una volta assegnato un alias a una tabella, SQL espone solo l'alias come nome di correlazione.
:::

## Ordine dei plugin {#plugin-order}

L'ordine dei plugin è determinato dall'algoritmo `resolvePluginOrder`:

1. **Ordinamento topologico**: i plugin con dipendenze DEVONO essere eseguiti dopo le relative dipendenze
2. **Priorità**: allo stesso livello, la `priority` più alta viene eseguita per prima (predefinita: 0)
3. **Spareggio**: ordine alfabetico per nome per garantire stabilità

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

:::tip{title="Linee guida sulle priorità"}

- **1100**: Plugin di contesto (routing dello schema, scoping della richiesta) - vengono eseguiti prima della sicurezza in modo che i plugin di sicurezza possano leggere il contesto risolto; qui viene eseguito il plugin integrato `schemaPlugin` di `@kysera/executor`
- **1000**: Plugin di sicurezza (RLS) - devono applicare le policy di accesso prima di tutto il resto
- **500**: Plugin di filtro (soft-delete) - filtrano i record dopo la sicurezza
- **100**: Plugin di trasformazione (timestamps) - modificano i dati
- **50**: Plugin di audit - acquisiscono lo stato finale dopo tutte le trasformazioni
- **0**: Priorità predefinita
- **-100**: Plugin di debug - logging, profiling (vengono eseguiti per ultimi)

Questi livelli sono esportati come `PLUGIN_PRIORITIES` (`CONTEXT`, `SECURITY`, `FILTER`, `TRANSFORM`, `AUDIT`, `DEFAULT`, `DEBUG`) da `@kysera/core`.
:::

## Validazione dei plugin {#plugin-validation}

Il pacchetto **@kysera/executor** valida i plugin durante l'inizializzazione per garantirne la correttezza:

**Controlli di validazione:**

- ✅ Nessun nome di plugin duplicato
- ✅ Tutte le dipendenze sono presenti
- ✅ Nessuna dipendenza circolare (rilevata tramite DFS)
- ✅ Nessun plugin in conflitto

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

**La validazione avviene automaticamente:**

- Quando si chiama `createORM(db, plugins)` (tramite `createExecutor`)
- Quando si chiama direttamente `createExecutor(db, plugins)`

Se `onInit()` di un plugin genera un'eccezione durante la creazione dell'executor, l'errore viene esposto come `PluginValidationError` con tipo `'INITIALIZATION_FAILED'`.

## Creare plugin personalizzati {#creating-custom-plugins}

Consulta la [Guida alla creazione di plugin](/it/docs/plugins/authoring-guide) per istruzioni dettagliate su come creare i tuoi plugin.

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
