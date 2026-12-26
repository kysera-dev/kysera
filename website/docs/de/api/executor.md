---
title: "@kysera/executor"
description: "API-Referenz für die einheitliche Ausführungsschicht"
slug: "/de/docs/api/executor"
locale: "de"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Einheitliche Ausführungsschicht (Unified Execution Layer) für Kysera – ein Kysely-Wrapper mit Plugin-Unterstützung, der es Plugins ermöglicht, nahtlos sowohl mit dem Repository- als auch mit dem DAL-Muster zusammenzuarbeiten.

## Installation {#installation}

```bash
npm install @kysera/executor kysely
```

## Überblick {#overview}

**Abhängigkeiten:** Keine (Peer-Abhängigkeit: kysely >=0.29.0)

`@kysera/executor` bietet ein einheitliches Plugin-System, das nahtlos sowohl mit dem Repository- als auch mit dem DAL-Muster funktioniert. Es umschließt Kysely-Instanzen mit Fähigkeiten zum Abfangen (Interception) durch Plugins und wahrt dabei die vollständige Typsicherheit sowie einen Overhead von null, wenn keine Plugins aktiv sind.

## Hauptfunktionen {#key-features}

- **Einheitliches Plugin-System** – Eine einzige Plugin-Architektur für sowohl Repository als auch DAL
- **Kein Overhead** – Keine Leistungseinbußen, wenn keine Interceptor-Plugins registriert sind
- **Typsicher** – Vollständige TypeScript-Unterstützung unter Beibehaltung der Kysely-Typen
- **Transaktionsunterstützung** – Plugins werden automatisch über Transaktionen hinweg weitergegeben
- **Plugin-Validierung** – Erkennt Konflikte, fehlende Abhängigkeiten und zirkuläre Abhängigkeiten
- **Laufzeitübergreifend** – Funktioniert mit Node.js, Bun und Deno

## Schnellstart {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**Abgefangene Methoden:**

Der Executor fängt diese Kysely-Methoden ab, um Plugins anzuwenden:

- `selectFrom(table)` – SELECT-Abfragen
- `insertInto(table)` – INSERT-Abfragen
- `updateTable(table)` – UPDATE-Abfragen
- `deleteFrom(table)` – DELETE-Abfragen
- `replaceInto(table)` – MySQL-REPLACE-Abfragen
- `mergeInto(table)` – SQL-MERGE-Abfragen (Kysely 0.28+)

**Formen von Tabellenreferenzen:**

Jede von Kysely akzeptierte String-Form wird verstanden — Plugins erhalten immer den
*Basis*-Tabellennamen, sodass Allowlists weiterhin greifen, sowie den Alias für die korrekte
Spaltenqualifizierung:

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`, `context.alias = 'u'`
- `'auth.users as u'` → ergänzt `context.schema = 'auth'`
- `['users as u', 'posts']` (Cross Join) → Plugins laufen einmal pro Eintrag
- Subquery- / Dynamic-Builder-Argumente werden ohne Interception durchgereicht

Plugins, die Spaltenbedingungen hinzufügen, müssen mit `context.alias ?? context.table` qualifizieren
(sobald eine Tabelle mit einem Alias versehen ist, stellt SQL nur noch den Alias als Korrelationsnamen bereit).
Der unverarbeitete Ausdruck steht als `context.tableExpression` zur Verfügung, und
`parseTableReference(expression)` wird für eigenes Tooling exportiert.

**Abgeleitete Instanzen (Abdeckung von kysely 0.29):**

Kysely-APIs, die abgeleitete Instanzen zurückgeben, werden erneut gewrappt, sodass die
Plugin-Interception niemals stillschweigend verloren geht:

- `withSchema()` — erneut mit Schema-Kontext geproxyt (LRU-gecacht)
- `with()` / `withRecursive()` — CTE-Callbacks erhalten einen Plugin-fähigen Creator;
  die direkte Ausdrucksform von kysely 0.29 (`with(name, query)`) wird durchgereicht
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — erneut geproxyt
- `withPlugin()` / `withoutPlugins()` behalten Kysera-Interceptoren bei. `withoutPlugins()` entfernt Kysely-Plugins, einschließlich des über `withSchema()` gesetzten Schemas. Wenden Sie diesen Scope erneut an, bevor Sie eine schemaspezifische Abfrage ausführen.
- `transaction()` — vollständige Builder-Oberfläche einschließlich `setIsolationLevel()` und
  `setAccessMode()`; der Callback erhält eine Plugin-fähige Transaktion
- `startTransaction()` — kontrollierte Transaktionen sind Plugin-fähig, einschließlich
  Transaktionen, die von `savepoint()`- / `rollbackToSavepoint()`- /
  `releaseSavepoint()`-Befehlen zurückgegeben werden
- `connection()` — der Callback erhält eine Plugin-fähige Einzelverbindungsinstanz

Alle anderen Kysely-Methoden werden unverändert durchgereicht (native `#private`-Getter
wie `db.schema`, `db.fn`, `db.dynamic` funktionieren über den Proxy korrekt).

## Kernfunktionen {#core-functions}

### createExecutor {#createexecutor}

Erstellt einen Plugin-fähigen Executor mit asynchroner Plugin-Initialisierung.

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**Parameter:**

- `db` – Kysely-Datenbankinstanz
- `plugins` – Array der anzuwendenden Plugins (Standard: `[]`)
- `config.enabled` – Aktiviert/deaktiviert die Plugin-Interception zur Laufzeit (Standard: `true`)

**Rückgabewert:** `KyseraExecutor<DB>` – Plugin-fähiger Kysely-Wrapper

**Beispiel:**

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

**Plugin-Initialisierung:**

Plugins werden:

1. Auf Konflikte und Abhängigkeiten validiert
2. Nach Priorität und Abhängigkeiten sortiert (topologische Sortierung)
3. Über den Lifecycle-Hook `onInit` initialisiert (asynchron)
4. Für effiziente Interception gecacht

**Performance:**

- **Keine Plugins / keine Interceptoren:** Gibt einen leichtgewichtigen Proxy zurück, der die `__kysera*`-Markierungseigenschaften hinzufügt und die Abfrage-Interception vollständig überspringt (nahezu null Overhead). APIs für abgeleitete Instanzen (`transaction()`, `connection()`, `withSchema()`, `with()`) geben weiterhin erneut gewrappte Instanzen zurück, sodass Markierungen und Plugins erhalten bleiben
- **Mit Interceptoren:** Verwendet einen optimierten Proxy mit Methoden-Caching

### destroyExecutor {#destroyexecutor}

Zerstört einen Executor und ruft die Bereinigungs-Hooks für alle Plugins auf.

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**Parameter:**

- `executor` – Zu zerstörende KyseraExecutor-Instanz

**Rückgabewert:** `Promise<void>` – Wird aufgelöst, wenn alle `onDestroy`-Hooks der Plugins abgeschlossen sind

**Beispiel:**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**Anwendungsfälle:**

- Herunterfahren der Anwendung – Bereinigen von Plugin-Ressourcen (Verbindungen, Timer usw.)
- Testen – Sicherstellen eines sauberen Zustands zwischen Tests
- Hot Reloading – Zerstören des alten Executors vor dem Erstellen eines neuen
- Ressourcenverwaltung – Explizites Freigeben von Plugin-Ressourcen

**Verhalten:**

- Ruft den `onDestroy()`-Hook für jedes Plugin in umgekehrter Reihenfolge auf (Abhängigkeiten zuletzt)
- Ignoriert Plugins ohne `onDestroy`-Hook
- Fehler in `onDestroy`-Hooks werden gesammelt — jeder Hook läuft dennoch weiter, und am Ende wird ein einzelner Sammelfehler geworfen
- Mehrfaches Aufrufen löst die `onDestroy`-Hooks erneut aus — stellen Sie sicher, dass Sie die Funktion nur einmal aufrufen

### createExecutorSync {#createexecutorsync}

Synchrone Version von `createExecutor`, die die asynchrone Plugin-Initialisierung überspringt.

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**Parameter:**

- `db` – Kysely-Datenbankinstanz
- `plugins` – Array der anzuwendenden Plugins (Standard: `[]`)
- `config.enabled` – Aktiviert/deaktiviert die Plugin-Interception (Standard: `true`)

**Rückgabewert:** `KyseraExecutor<DB>` – Plugin-fähiger Kysely-Wrapper

**Beispiel:**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**Anwendungsfälle:**

- Plugins ohne `onInit`-Hooks
- Leistungskritische Initialisierungspfade
- Testszenarien, in denen keine Initialisierung benötigt wird

**Einschränkungen:**

- Ruft keine `plugin.onInit()`-Hooks auf
- Plugins, die eine asynchrone Initialisierung erfordern, funktionieren nicht korrekt

### isKyseraExecutor {#iskyseraexecutor}

Type Guard zur Prüfung, ob ein Wert ein `KyseraExecutor` ist.

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**Parameter:**

- `value` – Zu prüfende Kysely- oder KyseraExecutor-Instanz

**Rückgabewert:** `true`, wenn der Wert ein KyseraExecutor ist, sonst `false`

**Beispiel:**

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

Ruft die Liste der Plugins von einem KyseraExecutor ab.

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**Parameter:**

- `executor` – KyseraExecutor-Instanz

**Rückgabewert:** Array von Plugins in Ausführungsreihenfolge

**Beispiel:**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

Ruft die rohe Kysely-Instanz aus einem Executor ab und umgeht dabei die Plugin-Interceptoren.

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**Parameter:**

- `executor` – Kysely- oder KyseraExecutor-Instanz

**Rückgabewert:** Rohe Kysely-Instanz ohne Plugin-Interception

**Beispiel:**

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

**Anwendungsfälle:**

- Plugin-interne Abfragen, die keine Interceptoren auslösen sollen
- Vermeiden von doppelter Filterung (z. B. wenn das Soft-Delete-Plugin seine eigenen Datensätze prüft)
- Admin-Operationen, die vollen Datenbankzugriff benötigen
- Leistungskritische Abfragen, bei denen Plugin-Overhead vermieden werden muss

**Sicherheit:**

Mit Vorsicht verwenden – das Umgehen von Plugins kann gelöschte Datensätze offenlegen, RLS-Richtlinien verletzen usw.
**Bevorzugen Sie `withPluginMetadata`, wenn Sie sich nur vom Verhalten EINES Plugins abmelden müssen** — `getRawDb` deaktiviert alle Plugins auf einmal.

### withPluginMetadata {#withpluginmetadata}

Leitet einen Executor ab, dessen Plugin-Kontexte mit den angegebenen Metadaten beginnen —
die sichere, bereichsbezogene Alternative zu `getRawDb`.

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**Parameter:**

- `executor` – Kysely- oder KyseraExecutor-Instanz (wird unverändert zurückgegeben, wenn es kein KyseraExecutor ist)
- `metadata` – Basis-Metadaten, die in jedes `QueryBuilderContext.metadata` zusammengeführt werden

**Beispiel:**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**Anwendungsfälle:**

- Plugin-interne Abfragen, die nur das eigene Prädikat dieses Plugins überspringen dürfen
  (Soft-Deletes `findAllWithDeleted`/`restore`/`hardDelete` verwenden genau dies)
- Übergabe von aufrufbezogenen *Verhaltens*-Flags, die ein Plugin aus `context.metadata` liest

:::danger{title="Sicherheitsvertrag für Plugin-Autoren"}
Dieser Kanal ist für jeden Aufrufer erreichbar, der den Executor besitzt, **ohne jeglichen
Authentifizierungskontext**. Plugins dürfen hier Verhaltens-Opt-outs berücksichtigen
(Sichtbarkeit von Soft-Deleted-Zeilen, Ausführlichkeit), dürfen jedoch **niemals**
Sicherheitsumgehungen (Bypasses) zulassen. `@kysera/rls` ignoriert diesen Kanal bewusst vollständig —
seine einzigen Bypasses sind kontextgebunden und auditierbar (`ctx.auth.isSystem`,
`bypassRoles`, `repo.withoutRLS()`).
:::

### wrapTransaction {#wraptransaction}

Wrappt eine Transaktion mit den Plugins eines Executors.

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**Parameter:**

- `trx` – Kysely-Transaktionsinstanz
- `plugins` – Array der anzuwendenden Plugins

**Rückgabewert:** `KyseraTransaction<DB>` – Plugin-fähige Transaktion

**Beispiel:**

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

**Hinweis:** Normalerweise nicht erforderlich – `executor.transaction()` wrappt Transaktionen automatisch.

### applyPlugins {#applyplugins}

Wendet Plugins manuell auf einen Query Builder an.

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**Parameter:**

- `qb` – Query-Builder-Instanz
- `plugins` – Array der anzuwendenden Plugins
- `context` – Abfragekontext (operation, table, metadata)

**Rückgabewert:** Modifizierter Query Builder

**Beispiel:**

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

**Anwendungsfälle:**

- Dynamischer Query-Aufbau, bei dem automatische Interception nicht greift
- Benutzerdefinierte Query-Builder-Muster
- Isoliertes Testen des Plugin-Verhaltens

### validatePlugins {#validateplugins}

Validiert Plugins auf Konflikte, Abhängigkeiten und zirkuläre Abhängigkeiten.

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**Parameter:**

- `plugins` – Array der zu validierenden Plugins

**Wirft:** `PluginValidationError`, wenn die Validierung fehlschlägt

**Beispiel:**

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

**Validierungsprüfungen:**

1. **Doppelte Namen** – Jedes Plugin muss einen eindeutigen Namen haben
2. **Fehlende Abhängigkeiten** – Alle Abhängigkeiten müssen registriert sein
3. **Konflikte** – Konfliktbehaftete Plugins können nicht zusammen geladen werden
4. **Zirkuläre Abhängigkeiten** – Der Abhängigkeitsgraph muss azyklisch sein

**Fehlertypen:**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

Löst die Plugin-Ausführungsreihenfolge mithilfe einer topologischen Sortierung mit Priorität auf.

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**Parameter:**

- `plugins` – Array der zu sortierenden Plugins

**Rückgabewert:** Sortiertes Array der Plugins in Ausführungsreihenfolge

**Beispiel:**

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

**Sortieralgorithmus:**

1. **Topologische Sortierung** – Plugins mit Abhängigkeiten laufen nach ihren Abhängigkeiten
2. **Priorität** – Auf derselben Ebene läuft eine höhere Priorität zuerst (Standard: 0)
3. **Tie-Breaking** – Alphabetisch nach Namen für Stabilität

**Prioritätsrichtlinien:**

- **1100**: Schema-/Kontext-Plugins – richten den Kontext ein, bevor etwas anderes läuft
- **1000**: Sicherheits-Plugins (RLS) – müssen filtern, bevor andere Plugins Daten sehen
- **500**: Filter-Plugins (Soft-Delete) – Zeilensichtbarkeit
- **100**: Transformations-Plugins (Timestamps) – ändern Werte
- **50**: Audit-Plugins – erfassen den Endzustand
- **0**: Standard-Plugins (Vorgabe)

### parseTableReference {#parsetablereference}

Parst einen Tabellenausdruck-String exakt so, wie Kysely es tut. Nützlich für eigene
Plugins und Tooling, die Basis-Tabellennamen aus Ausdrücken auflösen müssen.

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

**Beispiele:**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

Entsprechend Kyselys eigener Grammatik (`parseAliasedTable`) ist das Alias-Trennzeichen
der literale **kleingeschriebene** String `' as '` — `'users AS u'` wird nicht getrennt — und
das Schema-Trennzeichen ist `.`.
## Typen {#types}

### Plugin {#plugin}

Plugin-Interface zur Erweiterung der Funktionalität von Kysera.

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

**Fehler-Wrapping in interceptQuery:**

Wirft `interceptQuery` eines Plugins einen Fehler, verpackt der Executor ihn in einen generischen `Error` mit Kontextinformationen; der ursprüngliche Fehler bleibt als `error.cause` erhalten:

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

Dies gilt sowohl für das automatische Abfangen (über den Proxy) als auch für manuelle Aufrufe von `applyPlugins()`. Aufgrund des Wrappings müssen `instanceof`-Prüfungen gegen die eigene Fehlerklasse des Plugins auf `error.cause` erfolgen, nicht auf dem abgefangenen Fehler selbst. (Fehler, die in `onInit` geworfen werden, werden anders verpackt — in einem `PluginValidationError` vom Typ `INITIALIZATION_FAILED`.)

**Plugin-Hooks:**

| Hook               | Zeitpunkt des Aufrufs                          | Anwendungsfall                              |
| ------------------ | ---------------------------------------------- | ------------------------------------------- |
| `onInit`           | Einmalig während `createExecutor`              | Einrichtung, Validierung, Schema-Prüfungen  |
| `onDestroy`        | Bei der Bereinigung (manuell oder beim Beenden)| Verbindungen schließen, Ressourcen freigeben |
| `interceptQuery`   | Vor der Query-Ausführung                       | WHERE-Klauseln hinzufügen, Queries anpassen |
| `extendRepository` | Repository-Erstellung (nur Repository-Pattern) | Benutzerdefinierte Methoden hinzufügen      |

**Beispiel:**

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

Kontext, der an `interceptQuery`-Hooks übergeben wird.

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

**Schema-Kontext:**

Wenn `executor.withSchema()` verwendet wird, enthält die Eigenschaft `schema` den aktuellen Schemanamen. Dadurch können Plugins ihr Verhalten abhängig vom Schema-Kontext anpassen:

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

**Beispiel:**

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

**Verwendung von Metadata:**

Das `metadata`-Objekt erfüllt zwei Zwecke: Plugins können Werte schreiben, die andere Plugins in der Kette lesen, und Anwendungscode kann es über `withPluginMetadata(executor, {...})` mit Initialwerten belegen, um das Verhalten eines bestimmten Plugins gezielt zu deaktivieren (z. B. `{ includeDeleted: true }` für Soft-Delete).

:::note{title="Sicherheitsvertrag"}
Der Metadata-Kanal ist für jeden Aufrufer zugänglich, der über den Executor verfügt, ohne
Authentifizierungskontext. Plugins dürfen darüber *verhaltensbezogene* Opt-outs berücksichtigen
(Zeilensichtbarkeit, Ausführlichkeit, ...), dürfen jedoch KEINE Sicherheitsumgehungen zulassen —
`@kysera/rls` ignoriert diesen Kanal bewusst vollständig.
:::

Plugins können `context.metadata` zur Kommunikation nutzen:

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

Plugin-fähiger Wrapper-Typ für Kysely.

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**Eigenschaften:**

- `__kysera` - Typ-Marker (immer `true`)
- `__plugins` - Registrierte Plugins in Ausführungsreihenfolge
- `__rawDb` - Rohe Kysely-Instanz unter Umgehung der Interceptoren
- `__schema` - Aktueller Schema-Kontext (wenn `withSchema()` verwendet wird)

**Beispiel:**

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

Plugin-fähiger Wrapper-Typ für Transaction.

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

Transaktionen, die über `KyseraExecutor` erstellt werden, erben automatisch alle Plugins:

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

Konfiguration für die Erstellung eines Executors.

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**Beispiel:**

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

Fehler, der geworfen wird, wenn die Plugin-Validierung fehlschlägt.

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

**Beispiel:**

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

Basis-Interface für Repository-ähnliche Objekte, die durch Plugins erweitert werden können.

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

Dieses Interface definiert den minimalen Vertrag, den ein Repository-ähnliches Objekt erfüllen muss, um von Plugins erweitert zu werden. Es ist sowohl für das `@kysera/repository`-Pattern als auch für benutzerdefinierte Repository-Implementierungen ausgelegt.

### isRepositoryLike {#isrepositorylike}

Type-Guard zur Prüfung, ob ein Objekt Repository-ähnlich ist.

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**Parameter:**

- `obj` - Das zu prüfende Objekt

**Rückgabewert:** `true`, wenn das Objekt Repository-ähnlich ist, andernfalls `false`

**Beispiel:**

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

## Abgefangene Methoden {#intercepted-methods}

Der Executor fängt diese Kysely-Methoden ab, um Plugins anzuwenden:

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

Die Zuordnung von Methode zu Operation erfolgt intern:

| Methode       | Operation   |
| ------------- | ----------- |
| `selectFrom`  | `'select'`  |
| `insertInto`  | `'insert'`  |
| `updateTable` | `'update'`  |
| `deleteFrom`  | `'delete'`  |
| `replaceInto` | `'replace'` |
| `mergeInto`   | `'merge'`   |

**Methoden-Interception:**

| Kysely-Methode             | Operationstyp | Plugins angewendet                      |
| -------------------------- | ------------- | --------------------------------------- |
| `selectFrom(table)`        | `'select'`    | ✅ Ja                                   |
| `insertInto(table)`        | `'insert'`    | ✅ Ja                                   |
| `updateTable(table)`       | `'update'`    | ✅ Ja                                   |
| `deleteFrom(table)`        | `'delete'`    | ✅ Ja                                   |
| `replaceInto(table)`       | `'replace'`   | ✅ Ja                                   |
| `mergeInto(table)`         | `'merge'`     | ✅ Ja                                   |
| Nicht aufgeführte Methoden | k. A.         | ❌ Durchgereicht (an das Ziel gebunden) |

**Was das bedeutet:**

- Nur Methoden, die eine Query auf einer Tabelle starten, lösen das Abfangen durch Plugins aus
- Builder-Methoden (`.where()`, `.select()`, `.join()` usw.) werden unverändert durchgereicht
- Ausführungsmethoden (`.execute()`, `.executeTakeFirst()`) werden unverändert durchgereicht
- Schema-Methoden (`.schema`, `.introspection`) werden unverändert durchgereicht
- Methoden für abgeleitete Instanzen (`withSchema()`, `transaction()`, `with()`, ...) werden erneut verpackt, sodass das Abfangen niemals stillschweigend verloren geht — siehe die Liste abgeleiteter Instanzen unter [Schnellstart](#quick-start)

**Beispiel:**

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

## Einschränkungen {#limitations}

Obwohl der Executor leistungsstarke Plugin-Funktionen bietet, gibt es einige Einschränkungen zu beachten:

### 1. SQL-Template-Strings {#1-sql-template-strings-sql}

Rohe SQL-Template-Strings umgehen das Abfangen durch Plugins vollständig:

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

**Workaround:** Verwenden Sie die Query-Builder-Methoden von Kysely anstelle von rohem SQL, wenn Plugins benötigt werden.

### 2. CTEs (Common Table Expressions) {#2-ctes-common-table-expressions}

CTEs, die `.with()` und `.withRecursive()` verwenden, **werden** abgefangen. Der Executor verpackt den Callback so, dass Queries innerhalb der CTE-Definition über den Plugin-Proxy laufen, und auch das Ergebnis von `.with()` wird verpackt:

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

### 3. Dynamischer Query-Aufbau {#3-dynamic-query-building}

Queries, die außerhalb des Executor-Kontexts aufgebaut werden, erhalten keine Plugin-Interception:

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

**Workaround:** Starten Sie Queries immer über den Executor, nicht über die rohe Datenbankinstanz.

### 4. Subqueries {#4-subqueries}

Subqueries, die mit `.selectFrom()` innerhalb von Ausdrücken erstellt werden, lösen kein Abfangen aus:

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

**Workaround:** Verwenden Sie Joins anstelle von Subqueries oder wenden Sie Plugin-Filter manuell an.

### 5. Schema-Introspektion {#5-schema-introspection}

Die Schema-Introspektionsmethoden von Kysely umgehen Plugins:

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**Hinweis:** Dies ist das erwartete Verhalten — Introspektion betrifft ausschließlich Metadaten und sollte nicht gefiltert werden.

## Verwendungsmuster {#usage-patterns}

### Mit Repository-Pattern {#with-repository-pattern}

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

### Mit DAL-Pattern {#with-dal-pattern}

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

### Transaktionsweitergabe {#transaction-propagation}

Plugins werden automatisch über Transaktionen hinweg weitergegeben:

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

### Plugins umgehen {#bypassing-plugins}

Verwenden Sie `getRawDb`, um Plugin-Interceptoren zu umgehen:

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

### Beispiel für ein benutzerdefiniertes Plugin {#custom-plugin-example}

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

## Architektur {#architecture}

### Funktionsweise {#how-it-works}

Der Executor verwendet je nach Plugin-Konfiguration unterschiedliche Strategien:

**1. Marker-Only-Pfad** (keine Plugins oder kein Plugin hat `interceptQuery`):

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

Die Instanz wird niemals mit `Object.assign` mutiert — Kysely stützt sich auf
`#private`-Felder, und eine Mutation der Instanz des Aufrufers würde die Marker
auf diese durchsickern lassen. `__plugins` spiegelt stets die übergebenen Plugins wider (sie können auch ohne Interceptoren weiterhin `extendRepository` oder Lifecycle-Hooks bereitstellen).

Selbst auf diesem Pfad wird nicht alles roh weitergeleitet: APIs für abgeleitete Instanzen
(`transaction()`, `connection()`, `withSchema()`, `with()`, ...) geben weiterhin
erneut verpackte Instanzen zurück, sodass Marker und Plugins die Ableitung überstehen. Einfache
Query-Methoden werden an die zugrunde liegende Kysely-Instanz gebunden und durchgereicht.

**2. Proxy-Pfad** (mit Interceptoren):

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

### Abgefangene Methoden {#intercepted-methods-1}

Diese Methoden lösen das Abfangen durch Plugins aus:

| Methode              | Operation   | Kontext                   |
| -------------------- | ----------- | ------------------------- |
| `selectFrom(table)`  | `'select'`  | Query-Builder für SELECT  |
| `insertInto(table)`  | `'insert'`  | Query-Builder für INSERT  |
| `updateTable(table)` | `'update'`  | Query-Builder für UPDATE  |
| `deleteFrom(table)`  | `'delete'`  | Query-Builder für DELETE  |
| `replaceInto(table)` | `'replace'` | Query-Builder für REPLACE |
| `mergeInto(table)`   | `'merge'`   | Query-Builder für MERGE   |

Methoden, die oben nicht aufgeführt sind, werden ohne Abfangen durchgereicht (an das Ziel gebunden); Methoden für abgeleitete Instanzen (`withSchema()`, `transaction()`, `with()`, ...) geben erneut verpackte Instanzen zurück, sodass Plugins niemals stillschweigend verloren gehen.

:::note{title="Abfangen innerhalb von Common Table Expressions"}
In `with()` und `withRecursive()` erhält der Callback einen Plugin-fähigen Query-Creator. Ein Zugriff auf eine physische Tabelle wie `qb.selectFrom('users')` innerhalb dieses Callbacks führt die Query-Interceptoren aus. Ein nachfolgendes unqualifiziertes Lesen des CTE-Namens überspringt sie, sodass der Executor niemals einen zusätzlichen Filter zum CTE-Ergebnis hinzufügt.

Eine schema-qualifizierte physische Tabelle oder ein Schreibziel wird auch dann abgefangen, wenn eine CTE denselben Namen trägt. Ein vorgefertigter Ausdruck, der direkt an `with()` übergeben wird, behält die Regeln des Builders bei, der ihn erstellt hat. Erstellen Sie ihn über den Executor, um Kysera-Filter anzuwenden.
:::

### Plugin-Lebenszyklus {#plugin-lifecycle}

1. **Validierung** - `validatePlugins()` prüft auf Konflikte, Abhängigkeiten und zirkuläre Abhängigkeiten
2. **Reihenfolge** - `resolvePluginOrder()` führt eine topologische Sortierung mit Priorität durch
3. **Initialisierung** - `onInit()` jedes Plugins wird der Reihe nach aufgerufen (asynchron)
4. **Filterung** - Nur Plugins mit `interceptQuery` werden als Interceptoren zwischengespeichert
5. **Ausführung** - Interceptoren werden bei jedem Aufruf einer abgefangenen Methode angewendet

### Transaktionsbehandlung {#transaction-handling}

Transaktionen erben Plugins automatisch:

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

Manuelles Wrapping wird ebenfalls über `wrapTransaction(trx, plugins)` unterstützt.

Beachten Sie, dass die verpackten Transaction- und Connection-Builder strukturell
mit den Buildern von Kysely kompatibel sind, aber **nicht** `instanceof` dieser Klassen sind; wenn eine
Bibliothek auf den nativen Klassen besteht, dient `__rawDb` als Ausweg. Ihre
Typen werden als `WrappedTransactionBuilder<DB>` (von
`executor.transaction()`, mit `setAccessMode` / `setIsolationLevel` /
`execute`) und `WrappedControlledTransactionBuilder<DB>` (von
`executor.startTransaction()`) für die Verwendung in eigenen Signaturen exportiert.

## Performance {#performance}

### Fast Paths ohne Overhead {#zero-overhead-fast-paths}

Der Executor nutzt mehrere Optimierungsstrategien:

1. **Keine Plugins / keine Interceptoren:** Gibt einen Marker-Only-Proxy zurück (nahezu null Overhead)
2. **Mit Interceptoren:** Verwendet einen optimierten Proxy mit:
   - Methoden-Caching (vermeidet wiederholte `.bind()`-Aufrufe)
   - Set-basierten Lookups (O(1) statt O(n))
   - Zwischengespeicherten abgefangenen Methoden
   - Zwischengespeichertem Transaktions-Wrapper

### Benchmarks {#benchmarks}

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
## Schema-Plugin {#schema-plugin}

Das Executor-Paket enthält ein integriertes Schema-Plugin für eine einheitliche Schema-Verwaltung über alle Abfragen hinweg.

### schemaPlugin {#schemaplugin}

Erstellt ein Schema-Verwaltungs-Plugin mit Validierungs- und Auflösungsfunktionen.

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

### Anwendungsbeispiele {#usage-examples}

**Grundlegende Verwendung mit Standard-Schema:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="Nur Validierung und Metadaten — keine Abfrageumschreibung"}
`schemaPlugin` schreibt Abfragen **nicht** auf ein anderes Schema um. Seine Methode `interceptQuery` validiert lediglich das Schema (anhand von `allowedSchemas`) und speichert das aufgelöste Schema in `context.metadata.__resolvedSchema` für nachgelagerte Plugins. Um Abfragen tatsächlich an ein Schema weiterzuleiten, verwenden Sie `executor.withSchema('...')` — wie im Multi-Tenant-Beispiel unten.
:::

**Mit einer Positivliste (Whitelist) zulässiger Schemas:**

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

**Multi-Tenant mit Schema-Positivliste:**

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

**Dynamische Schema-Auflösung (Metadaten pro Abfrage):**

Verwenden Sie `resolveSchema`, um das *aufgelöste Schema* pro Abfrage zu berechnen — zur Validierung und zur Verwendung durch nachgelagerte Plugins. Es ändert nicht, gegen welches Schema das SQL ausgeführt wird:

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

Der aufgelöste Wert wird anhand von `allowedSchemas` validiert (je nach `strictValidation` wird ein Fehler geworfen oder auf den Fallback zurückgegriffen) und in `context.metadata.__resolvedSchema` gespeichert, wo Sicherheits- oder Filter-Plugins ihn über `getResolvedSchema()` auslesen können. Für ein tatsächliches Schema-Routing kombinieren Sie dies mit `executor.withSchema()`.

**Mit Schema-Validierung:**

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

Hilfsfunktion zum Abrufen des aufgelösten Schemas aus den Metadaten des Abfragekontexts.

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

Wird von anderen Plugins verwendet, um auf das aufgelöste Schema zuzugreifen:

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

Fehler, der geworfen wird, wenn die Schema-Validierung fehlschlägt.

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

**Beispiel:**

Wenn dieser Fehler aus `interceptQuery` geworfen wird, verpackt der Executor ihn in einen generischen `Error`, wobei der ursprüngliche Fehler als `error.cause` verfügbar ist (siehe [Fehler-Wrapping in interceptQuery](#plugin)) — prüfen Sie daher `error.cause`:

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

Während `createExecutor()` (d. h. wenn er aus `onInit` geworfen wird, z. B. bei einem ungültigen `defaultSchema`) tritt der Fehler stattdessen als `PluginValidationError` vom Typ `INITIALIZATION_FAILED` auf.

### Plugin-Details {#plugin-details}

- **Name:** `@kysera/schema`
- **Version:** `1.0.0`
- **Priorität:** `1100` (CONTEXT-Ebene — bewusst über SECURITY/RLS bei 1000)

Die Priorität auf der CONTEXT-Ebene stellt sicher, dass der Schema-Kontext aufgelöst wird, bevor Sicherheits-Plugins wie RLS (Priorität 1000) und Filter-Plugins wie Soft-Delete (Priorität 500) die Abfrage verarbeiten, sodass diese `metadata.__resolvedSchema` lesen können.

## Siehe auch {#see-also}

- [Repository-API](/de/docs/api/repository) – Referenz für das Repository-Pattern
- [DAL-API](/de/docs/api/dal) – Referenz für den funktionalen Data Access Layer
- [Plugin-Übersicht](/de/docs/plugins/overview) – Überblick über das Plugin-System
- [Leitfaden zur Plugin-Entwicklung](/de/docs/plugins/authoring-guide) – Eigene Plugins erstellen
- [Soft-Delete-Plugin](/de/docs/api/soft-delete) – Soft-Delete-Funktionalität
- [RLS-Plugin](/de/docs/api/rls) – Row-Level Security
