---
title: "@kysera/executor"
description: "Riferimento API del livello di esecuzione unificato"
slug: "/it/docs/api/executor"
locale: "it"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Livello di esecuzione unificato per Kysera - Wrapper per Kysely compatibile con i plugin che consente ai plugin di funzionare in modo fluido sia con il pattern Repository sia con il pattern DAL.

## Installazione {#installation}

```bash
npm install @kysera/executor kysely
```

## Panoramica {#overview}

**Dipendenze:** Nessuna (peer: kysely >=0.29.0)

`@kysera/executor` fornisce un sistema di plugin unificato che funziona in modo fluido sia con il pattern Repository sia con il pattern DAL. Incapsula le istanze di Kysely con funzionalità di intercettazione dei plugin mantenendo la piena type safety e zero overhead quando i plugin non sono attivi.

## Funzionalità principali {#key-features}

- **Sistema di plugin unificato** - Un'unica architettura di plugin sia per Repository sia per DAL
- **Zero overhead** - Nessun impatto sulle prestazioni quando non è registrato alcun plugin intercettore
- **Type Safe** - Supporto TypeScript completo con i tipi di Kysely preservati
- **Supporto alle transazioni** - I plugin si propagano automaticamente attraverso le transazioni
- **Validazione dei plugin** - Rileva conflitti, dipendenze mancanti e dipendenze circolari
- **Cross-Runtime** - Funziona con Node.js, Bun e Deno

## Avvio rapido {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**Metodi intercettati:**

L'executor intercetta questi metodi di Kysely per applicare i plugin:

- `selectFrom(table)` - Query SELECT
- `insertInto(table)` - Query INSERT
- `updateTable(table)` - Query UPDATE
- `deleteFrom(table)` - Query DELETE
- `replaceInto(table)` - Query REPLACE di MySQL
- `mergeInto(table)` - Query SQL MERGE (Kysely 0.28+)

**Forme di riferimento alle tabelle:**

Ogni forma di stringa accettata da Kysely viene interpretata: i plugin ricevono sempre il nome *base* della tabella in modo che le allowlist continuino a corrispondere, oltre all'alias per la corretta qualificazione delle colonne:

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`, `context.alias = 'u'`
- `'auth.users as u'` → aggiunge `context.schema = 'auth'`
- `['users as u', 'posts']` (cross join) → i plugin vengono eseguiti una volta per ogni voce
- Gli argomenti subquery / dynamic-builder passano oltre senza intercettazione

I plugin che aggiungono condizioni sulle colonne devono qualificarle con `context.alias ?? context.table`
(una volta assegnato un alias a una tabella, SQL espone solo l'alias come nome di correlazione).
L'espressione grezza è disponibile come `context.tableExpression` e
`parseTableReference(expression)` è esportata per strumenti personalizzati.

**Istanze derivate (copertura kysely 0.29):**

Le API di Kysely che restituiscono istanze derivate vengono nuovamente incapsulate, in modo che l'intercettazione dei plugin non vada mai persa silenziosamente:

- `withSchema()` — nuovamente sottoposta a proxy con il contesto dello schema (con cache LRU)
- `with()` / `withRecursive()` — le callback CTE ricevono un creatore compatibile con i plugin;
  la forma ad espressione diretta di kysely 0.29 (`with(name, query)`) passa oltre direttamente
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — nuovamente sottoposti a proxy
- `withPlugin()` / `withoutPlugins()` mantengono gli intercettori Kysera. `withoutPlugins()` rimuove i plugin di Kysely, incluso lo schema impostato da `withSchema()`. Riapplica tale ambito prima di eseguire una query specifica per uno schema.
- `transaction()` — superficie completa del builder inclusi `setIsolationLevel()` e
  `setAccessMode()`; la callback riceve una transazione compatibile con i plugin
- `startTransaction()` — le transazioni controllate sono compatibili con i plugin, incluse
  le transazioni restituite dai comandi `savepoint()` / `rollbackToSavepoint()` /
  `releaseSavepoint()`
- `connection()` — la callback riceve un'istanza a connessione singola compatibile con i plugin

Tutti gli altri metodi di Kysely passano invariati (i getter `#private` nativi
come `db.schema`, `db.fn`, `db.dynamic` funzionano correttamente attraverso il proxy).

## Funzioni principali {#core-functions}

### createExecutor {#createexecutor}

Crea un executor compatibile con i plugin con inizializzazione asincrona dei plugin.

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**Parametri:**

- `db` - Istanza del database Kysely
- `plugins` - Array di plugin da applicare (predefinito: `[]`)
- `config.enabled` - Abilita/disabilita l'intercettazione dei plugin a runtime (predefinito: `true`)

**Restituisce:** `KyseraExecutor<DB>` - Wrapper Kysely compatibile con i plugin

**Esempio:**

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

**Inizializzazione dei plugin:**

I plugin vengono:

1. Validati per rilevare conflitti e dipendenze
2. Ordinati per priorità e dipendenze (ordinamento topologico)
3. Inizializzati tramite l'hook del ciclo di vita `onInit` (asincrono)
4. Inseriti in cache per un'intercettazione efficiente

**Prestazioni:**

- **Nessun plugin / nessun intercettore:** Restituisce un Proxy leggero che aggiunge le proprietà marcatrici `__kysera*` e salta completamente l'intercettazione delle query (overhead prossimo allo zero). Le API per le istanze derivate (`transaction()`, `connection()`, `withSchema()`, `with()`) restituiscono comunque istanze nuovamente incapsulate affinché marcatori e plugin siano preservati
- **Con intercettori:** Utilizza un Proxy ottimizzato con caching dei metodi

### destroyExecutor {#destroyexecutor}

Distrugge un executor e richiama gli hook di pulizia per tutti i plugin.

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**Parametri:**

- `executor` - Istanza KyseraExecutor da distruggere

**Restituisce:** `Promise<void>` - Si risolve quando tutti gli hook `onDestroy` dei plugin sono stati completati

**Esempio:**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**Casi d'uso:**

- Arresto dell'applicazione - ripulire le risorse dei plugin (connessioni, timer, ecc.)
- Testing - garantire uno stato pulito tra un test e l'altro
- Hot reloading - distruggere il vecchio executor prima di crearne uno nuovo
- Gestione delle risorse - rilasciare esplicitamente le risorse dei plugin

**Comportamento:**

- Richiama l'hook `onDestroy()` per ogni plugin in ordine inverso (le dipendenze per ultime)
- Ignora i plugin privi dell'hook `onDestroy`
- Gli errori negli hook `onDestroy` vengono raccolti: ogni hook viene comunque eseguito e alla fine viene lanciato un singolo errore aggregato
- Chiamate multiple invocheranno nuovamente gli hook `onDestroy`: assicurati di chiamarlo una sola volta

### createExecutorSync {#createexecutorsync}

Versione sincrona di `createExecutor` che salta l'inizializzazione asincrona dei plugin.

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**Parametri:**

- `db` - Istanza del database Kysely
- `plugins` - Array di plugin da applicare (predefinito: `[]`)
- `config.enabled` - Abilita/disabilita l'intercettazione dei plugin (predefinito: `true`)

**Restituisce:** `KyseraExecutor<DB>` - Wrapper Kysely compatibile con i plugin

**Esempio:**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**Casi d'uso:**

- Plugin senza hook `onInit`
- Percorsi di inizializzazione critici per le prestazioni
- Scenari di test in cui l'inizializzazione non è necessaria

**Limitazioni:**

- Non richiama gli hook `plugin.onInit()`
- I plugin che richiedono un'inizializzazione asincrona non funzioneranno correttamente

### isKyseraExecutor {#iskyseraexecutor}

Type guard per verificare se un valore è un `KyseraExecutor`.

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**Parametri:**

- `value` - Istanza Kysely o KyseraExecutor da verificare

**Restituisce:** `true` se il valore è un KyseraExecutor, `false` altrimenti

**Esempio:**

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

Ottiene la lista dei plugin da un KyseraExecutor.

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**Parametri:**

- `executor` - Istanza KyseraExecutor

**Restituisce:** Array di plugin in ordine di esecuzione

**Esempio:**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

Ottiene l'istanza Kysely grezza da un executor, aggirando gli intercettori dei plugin.

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**Parametri:**

- `executor` - Istanza Kysely o KyseraExecutor

**Restituisce:** Istanza Kysely grezza senza intercettazione dei plugin

**Esempio:**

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

**Casi d'uso:**

- Query interne dei plugin che non devono attivare intercettori
- Evitare il doppio filtraggio (ad es., il plugin soft-delete che controlla i propri record)
- Operazioni amministrative che richiedono l'accesso completo al database
- Query critiche per le prestazioni in cui l'overhead dei plugin deve essere evitato

**Sicurezza:**

Usare con cautela: aggirare i plugin può esporre record eliminati, violare le policy RLS, ecc.
**Preferisci `withPluginMetadata` quando devi disattivare solo il comportamento di UN singolo plugin**:
`getRawDb` disabilita tutti i plugin contemporaneamente.

### withPluginMetadata {#withpluginmetadata}

Deriva un executor i cui contesti dei plugin iniziano con i metadati specificati:
l'alternativa sicura e circoscritta a `getRawDb`.

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**Parametri:**

- `executor` - Istanza Kysely o KyseraExecutor (restituita invariata se non è un KyseraExecutor)
- `metadata` - Metadati di base uniti in ogni `QueryBuilderContext.metadata`

**Esempio:**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**Casi d'uso:**

- Query interne ai plugin che devono saltare soltanto il predicato del plugin stesso
  (`findAllWithDeleted`/`restore`/`hardDelete` di soft-delete usano esattamente questo meccanismo)
- Passaggio di flag *comportamentali* per singola chiamata che un plugin legge da `context.metadata`

:::danger{title="Contratto di sicurezza per gli autori di plugin"}
Questo canale è raggiungibile da qualsiasi chiamante in possesso dell'executor, **senza alcun
contesto di autenticazione**. I plugin possono rispettare qui le esclusioni comportamentali
(visibilità delle righe soft-deleted, verbosità), ma non devono **mai** consentire
aggiramenti di sicurezza. `@kysera/rls` ignora deliberatamente questo canale nella sua interezza:
i suoi unici bypass sono legati al contesto e verificabili (`ctx.auth.isSystem`,
`bypassRoles`, `repo.withoutRLS()`).
:::

### wrapTransaction {#wraptransaction}

Incapsula una transazione con i plugin di un executor.

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**Parametri:**

- `trx` - Istanza di transazione Kysely
- `plugins` - Array di plugin da applicare

**Restituisce:** `KyseraTransaction<DB>` - Transazione compatibile con i plugin

**Esempio:**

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

**Nota:** Di solito non è necessario: `executor.transaction()` incapsula automaticamente le transazioni.

### applyPlugins {#applyplugins}

Applica manualmente i plugin a un query builder.

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**Parametri:**

- `qb` - Istanza del query builder
- `plugins` - Array di plugin da applicare
- `context` - Contesto della query (operazione, tabella, metadati)

**Restituisce:** Query builder modificato

**Esempio:**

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

**Casi d'uso:**

- Costruzione dinamica di query in cui l'intercettazione automatica non funziona
- Pattern di query builder personalizzati
- Test del comportamento dei plugin in isolamento

### validatePlugins {#validateplugins}

Valida i plugin per rilevare conflitti, dipendenze e dipendenze circolari.

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**Parametri:**

- `plugins` - Array di plugin da validare

**Lancia:** `PluginValidationError` se la validazione fallisce

**Esempio:**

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

**Controlli di validazione:**

1. **Nomi duplicati** - Ogni plugin deve avere un nome univoco
2. **Dipendenze mancanti** - Tutte le dipendenze devono essere registrate
3. **Conflitti** - I plugin in conflitto non possono essere caricati insieme
4. **Dipendenze circolari** - Il grafo delle dipendenze deve essere aciclico

**Tipi di errore:**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

Risolve l'ordine di esecuzione dei plugin utilizzando l'ordinamento topologico con priorità.

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**Parametri:**

- `plugins` - Array di plugin da ordinare

**Restituisce:** Array ordinato di plugin in ordine di esecuzione

**Esempio:**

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

**Algoritmo di ordinamento:**

1. **Ordinamento topologico** - I plugin con dipendenze vengono eseguiti dopo le loro dipendenze
2. **Priorità** - All'interno dello stesso livello, la priorità più alta viene eseguita per prima (predefinita: 0)
3. **Risoluzione dei pareggi** - Ordine alfabetico per nome per garantire stabilità

**Linee guida per la priorità:**

- **1100**: Plugin di schema/contesto - stabiliscono il contesto prima che qualsiasi altra cosa venga eseguita
- **1000**: Plugin di sicurezza (RLS) - devono filtrare prima che altri plugin vedano i dati
- **500**: Plugin di filtro (soft-delete) - visibilità delle righe
- **100**: Plugin di trasformazione (timestamp) - modificano i valori
- **50**: Plugin di audit - acquisiscono lo stato finale
- **0**: Plugin standard (predefinito)

### parseTableReference {#parsetablereference}

Analizza una stringa di espressione di tabella esattamente come fa Kysely. Utile per plugin
personalizzati e strumenti che devono risolvere i nomi base delle tabelle dalle espressioni.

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

**Esempi:**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

Rispecchiando la grammatica stessa di Kysely (`parseAliasedTable`), il separatore di alias è
la stringa letterale **minuscola** `' as '` — `'users AS u'` non viene suddivisa — e
il separatore dello schema è `.`.
## Tipi {#types}

### Plugin {#plugin}

Interfaccia dei plugin per estendere le funzionalità di Kysera.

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

**Wrapping degli errori in interceptQuery:**

Se `interceptQuery` di un plugin lancia un errore, l'executor lo avvolge in un `Error` generico con informazioni di contesto; l'errore originale viene preservato come `error.cause`:

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

Questo vale sia per l'intercettazione automatica (tramite il proxy) sia per le chiamate manuali a `applyPlugins()`. A causa del wrapping, i controlli `instanceof` sulla classe di errore specifica del plugin devono essere eseguiti su `error.cause`, non sull'errore catturato direttamente. (Gli errori lanciati da `onInit` vengono avvolti in modo diverso: in un `PluginValidationError` di tipo `INITIALIZATION_FAILED`.)

**Hook dei plugin:**

| Hook               | Quando viene chiamato                              | Caso d'uso                                        |
| ------------------ | -------------------------------------------------- | ------------------------------------------------- |
| `onInit`           | Una volta durante `createExecutor`                 | Setup, validazione, controlli dello schema        |
| `onDestroy`        | Durante la pulizia (manuale o allo spegnimento)    | Chiusura delle connessioni, rilascio delle risorse |
| `interceptQuery`   | Prima dell'esecuzione della query                  | Aggiunta di clausole WHERE, modifica delle query  |
| `extendRepository` | Creazione del repository (solo pattern Repository) | Aggiunta di metodi personalizzati                 |

**Esempio:**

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

Contesto passato agli hook `interceptQuery`.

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

**Contesto dello schema:**

Quando si utilizza `executor.withSchema()`, la proprietà `schema` contiene il nome dello schema corrente. Questo consente ai plugin di adattare il proprio comportamento in base al contesto dello schema:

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

**Esempio:**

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

**Utilizzo dei metadati:**

L'oggetto `metadata` ha due scopi: i plugin possono scrivervi valori letti da altri plugin nella catena, e il codice applicativo può popolarlo tramite `withPluginMetadata(executor, {...})` per disattivare selettivamente il comportamento di un plugin specifico (ad es. `{ includeDeleted: true }` per il soft-delete).

:::note{title="Contratto di sicurezza"}
Il canale dei metadati è raggiungibile da qualsiasi chiamante in possesso dell'executor, senza
alcun contesto di autenticazione. I plugin possono rispettare gli opt-out *comportamentali* da esso
(visibilità delle righe, verbosità, ...) ma NON devono consentire bypass di sicurezza —
`@kysera/rls` ignora deliberatamente del tutto questo canale.
:::

I plugin possono usare `context.metadata` per comunicare:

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

Tipo wrapper di Kysely compatibile con i plugin.

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**Proprietà:**

- `__kysera` - Marcatore di tipo (sempre `true`)
- `__plugins` - Plugin registrati nell'ordine di esecuzione
- `__rawDb` - Istanza Kysely grezza che bypassa gli intercettori
- `__schema` - Contesto dello schema corrente (quando si usa `withSchema()`)

**Esempio:**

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

Tipo wrapper di Transaction compatibile con i plugin.

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

Le transazioni create da `KyseraExecutor` ereditano automaticamente i plugin:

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

Configurazione per la creazione dell'executor.

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**Esempio:**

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

Errore lanciato quando la validazione dei plugin fallisce.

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

**Esempio:**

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

Interfaccia base per oggetti di tipo repository che possono essere estesi dai plugin.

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

Questa interfaccia rappresenta il contratto minimo che un oggetto di tipo repository deve soddisfare per poter essere esteso dai plugin. È progettata per funzionare sia con il pattern `@kysera/repository` sia con implementazioni di repository personalizzate.

### isRepositoryLike {#isrepositorylike}

Type guard per verificare se un oggetto è di tipo repository.

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**Parametri:**

- `obj` - L'oggetto da verificare

**Restituisce:** `true` se l'oggetto è di tipo repository, `false` altrimenti

**Esempio:**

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

## Metodi intercettati {#intercepted-methods}

L'executor intercetta questi metodi di Kysely per applicare i plugin:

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

La mappatura da metodo a operazione viene gestita internamente:

| Metodo           | Operazione  |
| ---------------- | ----------- |
| `selectFrom`     | `'select'`  |
| `insertInto`     | `'insert'`  |
| `updateTable`    | `'update'`  |
| `deleteFrom`     | `'delete'`  |
| `replaceInto`    | `'replace'` |
| `mergeInto`      | `'merge'`   |

**Intercettazione dei metodi:**

| Metodo Kysely            | Tipo di operazione | Plugin applicati                         |
| ------------------------ | ------------------ | ---------------------------------------- |
| `selectFrom(table)`      | `'select'`         | ✅ Sì                                    |
| `insertInto(table)`      | `'insert'`         | ✅ Sì                                    |
| `updateTable(table)`     | `'update'`         | ✅ Sì                                    |
| `deleteFrom(table)`      | `'delete'`         | ✅ Sì                                    |
| `replaceInto(table)`     | `'replace'`        | ✅ Sì                                    |
| `mergeInto(table)`       | `'merge'`          | ✅ Sì                                    |
| Metodi non elencati sopra | N/D               | ❌ Pass-through (associati al target)    |

**Cosa significa:**

- Solo i metodi che avviano operazioni su tabella attivano l'intercettazione dei plugin
- I metodi del builder (`.where()`, `.select()`, `.join()`, ecc.) passano attraverso invariati
- I metodi di esecuzione (`.execute()`, `.executeTakeFirst()`) passano attraverso invariati
- I metodi dello schema (`.schema`, `.introspection`) passano attraverso invariati
- I metodi che restituiscono istanze derivate (`withSchema()`, `transaction()`, `with()`, ...) vengono nuovamente avvolti affinché l'intercettazione non vada mai persa silenziosamente — consulta l'elenco delle istanze derivate in [Avvio rapido](#quick-start)

**Esempio:**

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

## Limitazioni {#limitations}

Sebbene l'executor offra potenti funzionalità per i plugin, ci sono alcune limitazioni da tenere presenti:

### 1. Template string SQL {#1-sql-template-strings-sql}

Le template string SQL grezze bypassano completamente l'intercettazione dei plugin:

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

**Soluzione alternativa:** Quando sono necessari i plugin, utilizza i metodi del query builder di Kysely invece dell'SQL grezzo.

### 2. CTE (Common Table Expressions) {#2-ctes-common-table-expressions}

Le CTE che usano `.with()` e `.withRecursive()` **vengono** intercettate. L'executor avvolge la callback in modo che le query all'interno della definizione della CTE passino attraverso il proxy dei plugin, e anche il risultato di `.with()` viene avvolto:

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

### 3. Costruzione dinamica delle query {#3-dynamic-query-building}

Le query costruite al di fuori del contesto dell'executor non ricevono l'intercettazione dei plugin:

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

**Soluzione alternativa:** Avvia sempre le query dall'executor, non dall'istanza grezza del database.

### 4. Subquery {#4-subqueries}

Le subquery create con `.selectFrom()` all'interno di espressioni non attivano l'intercettazione:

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

**Soluzione alternativa:** Usa i join al posto delle subquery, oppure applica manualmente i filtri dei plugin.

### 5. Introspezione dello schema {#5-schema-introspection}

I metodi di introspezione dello schema di Kysely bypassano i plugin:

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**Nota:** Questo è il comportamento atteso — l'introspezione riguarda solo i metadati e non deve essere filtrata.

## Pattern di utilizzo {#usage-patterns}

### Con il pattern Repository {#with-repository-pattern}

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

### Con il pattern DAL {#with-dal-pattern}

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

### Propagazione delle transazioni {#transaction-propagation}

I plugin si propagano automaticamente attraverso le transazioni:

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

### Bypassare i plugin {#bypassing-plugins}

Usa `getRawDb` per bypassare gli intercettori dei plugin:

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

### Esempio di plugin personalizzato {#custom-plugin-example}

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

## Architettura {#architecture}

### Come funziona {#how-it-works}

L'executor utilizza strategie diverse in base alla configurazione dei plugin:

**1. Percorso solo marcatori** (nessun plugin, o nessun plugin dispone di `interceptQuery`):

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

L'istanza non viene mai mutata con `Object.assign` — Kysely si basa su
campi `#private` e mutare l'istanza del chiamante farebbe trapelare i marcatori
su di essa. `__plugins` riflette sempre i plugin passati (possono comunque
fornire `extendRepository` o hook del ciclo di vita anche senza intercettori).

Anche su questo percorso, non tutto viene inoltrato in forma grezza: le API che restituiscono istanze derivate
(`transaction()`, `connection()`, `withSchema()`, `with()`, ...) restituiscono comunque
istanze nuovamente avvolte in modo che i marcatori e i plugin sopravvivano alla derivazione. I semplici
metodi di query vengono associati all'istanza Kysely sottostante e inoltrati direttamente.

**2. Percorso con Proxy** (con intercettori):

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

### Metodi intercettati {#intercepted-methods-1}

Questi metodi attivano l'intercettazione dei plugin:

| Metodo               | Operazione  | Contesto                   |
| -------------------- | ----------- | -------------------------- |
| `selectFrom(table)`  | `'select'`  | Query builder per SELECT   |
| `insertInto(table)`  | `'insert'`  | Query builder per INSERT   |
| `updateTable(table)` | `'update'`  | Query builder per UPDATE   |
| `deleteFrom(table)`  | `'delete'`  | Query builder per DELETE   |
| `replaceInto(table)` | `'replace'` | Query builder per REPLACE  |
| `mergeInto(table)`   | `'merge'`   | Query builder per MERGE    |

I metodi non elencati sopra passano attraverso senza intercettazione (associati al target); i metodi che restituiscono istanze derivate (`withSchema()`, `transaction()`, `with()`, ...) restituiscono istanze nuovamente avvolte in modo che i plugin non vadano mai persi silenziosamente.

:::note{title="Intercettazione all'interno delle common table expression"}
In `with()` e `withRecursive()`, la callback riceve un creatore di query compatibile con i plugin. Una lettura di una tabella fisica come `qb.selectFrom('users')` all'interno di quella callback esegue gli intercettori di query. Una successiva lettura non qualificata del nome della CTE li salta, così l'executor non aggiunge mai un filtro extra al risultato della CTE.

Una tabella fisica qualificata con lo schema o un target di scrittura riceve comunque l'intercettazione anche se una CTE ha lo stesso nome. Un'espressione pre-costruita passata direttamente a `with()` mantiene le regole del builder che l'ha creata. Costruiscila tramite l'executor per applicare i filtri di Kysera.
:::

### Ciclo di vita dei plugin {#plugin-lifecycle}

1. **Validazione** - `validatePlugins()` verifica conflitti, dipendenze e dipendenze circolari
2. **Ordinamento** - `resolvePluginOrder()` esegue un ordinamento topologico con priorità
3. **Inizializzazione** - Il metodo `onInit()` di ciascun plugin viene chiamato in ordine (asincrono)
4. **Filtraggio** - Solo i plugin con `interceptQuery` vengono memorizzati nella cache come intercettori
5. **Esecuzione** - Gli intercettori vengono applicati a ogni chiamata di metodo intercettato

### Gestione delle transazioni {#transaction-handling}

Le transazioni ereditano automaticamente i plugin:

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

È supportato anche il wrapping manuale tramite `wrapTransaction(trx, plugins)`.

Nota che i builder di transazione e connessione avvolti sono strutturalmente
compatibili con i builder di Kysely, ma **non** sono `instanceof` di essi; quando una
libreria richiede espressamente le classi native, `__rawDb` rappresenta la via di fuga. I loro
tipi sono esportati come `WrappedTransactionBuilder<DB>` (da
`executor.transaction()`, con `setAccessMode` / `setIsolationLevel` /
`execute`) e `WrappedControlledTransactionBuilder<DB>` (da
`executor.startTransaction()`) per l'uso nelle proprie firme.

## Prestazioni {#performance}

### Percorsi rapidi a zero overhead {#zero-overhead-fast-paths}

L'executor utilizza diverse strategie di ottimizzazione:

1. **Nessun plugin / nessun intercettore:** Restituisce un Proxy solo marcatori (overhead quasi nullo)
2. **Con intercettori:** Utilizza un Proxy ottimizzato con:
   - Caching dei metodi (evita chiamate `.bind()` ripetute)
   - Ricerche basate su `Set` (O(1) invece di O(n))
   - Metodi intercettati memorizzati in cache
   - Wrapper delle transazioni memorizzato in cache

### Benchmark {#benchmarks}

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
## Plugin Schema {#schema-plugin}

Il pacchetto executor include un plugin Schema integrato per la gestione unificata degli schemi su tutte le query.

### schemaPlugin {#schemaplugin}

Crea un plugin di gestione degli schemi con funzionalità di validazione e risoluzione.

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

### Esempi d'uso {#usage-examples}

**Utilizzo base con schema predefinito:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="Solo validazione e metadati — nessuna riscrittura delle query"}
`schemaPlugin` **non** riscrive le query verso un altro schema. Il suo `interceptQuery` si limita a validare lo schema (rispetto ad `allowedSchemas`) e a registrare lo schema risolto in `context.metadata.__resolvedSchema` per i plugin a valle. Per instradare effettivamente le query verso uno schema, usa `executor.withSchema('...')` — come nell'esempio multi-tenant seguente.
:::

**Con whitelist degli schemi consentiti:**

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

**Multi-tenant con whitelist degli schemi:**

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

**Risoluzione dinamica dello schema (metadati per singola query):**

Usa `resolveSchema` per calcolare lo *schema risolto* per ogni query — ai fini della validazione e dell'utilizzo da parte dei plugin a valle. Non modifica lo schema su cui viene eseguito l'SQL:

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

Il valore risolto viene validato rispetto ad `allowedSchemas` (generando un errore o ricorrendo al fallback in base a `strictValidation`) e memorizzato in `context.metadata.__resolvedSchema`, dove i plugin di sicurezza o filtraggio possono leggerlo tramite `getResolvedSchema()`. Per un effettivo instradamento dello schema, combinalo con `executor.withSchema()`.

**Con validazione dello schema:**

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

Funzione di utilità per recuperare lo schema risolto dai metadati del contesto della query.

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

Utilizzata da altri plugin per accedere allo schema risolto:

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

Errore generato quando la validazione dello schema fallisce.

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

**Esempio:**

Quando viene generato da `interceptQuery`, l'executor incapsula l'errore in un `Error` generico con l'errore originale disponibile in `error.cause` (vedi [Incapsulamento degli errori in interceptQuery](#plugin)) — quindi controlla `error.cause`:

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

Durante `createExecutor()` (ossia generato da `onInit`, ad esempio per un `defaultSchema` non valido), l'errore emerge invece come `PluginValidationError` di tipo `INITIALIZATION_FAILED`.

### Dettagli del plugin {#plugin-details}

- **Nome:** `@kysera/schema`
- **Versione:** `1.0.0`
- **Priorità:** `1100` (livello CONTEXT — intenzionalmente superiore a SECURITY/RLS a 1000)

La priorità di livello CONTEXT garantisce che il contesto dello schema venga risolto prima che i plugin di sicurezza come RLS (priorità 1000) e i plugin di filtro come soft-delete (priorità 500) elaborino la query, così che possano leggere `metadata.__resolvedSchema`.

## Vedi anche {#see-also}

- [Repository API](/it/docs/api/repository) - Riferimento per il pattern Repository
- [DAL API](/it/docs/api/dal) - Riferimento per il Data Access Layer funzionale
- [Panoramica dei plugin](/it/docs/plugins/overview) - Panoramica del sistema di plugin
- [Guida alla creazione di plugin](/it/docs/plugins/authoring-guide) - Creazione di plugin personalizzati
- [Plugin Soft Delete](/it/docs/api/soft-delete) - Funzionalità di soft delete
- [Plugin RLS](/it/docs/api/rls) - Row-Level Security
