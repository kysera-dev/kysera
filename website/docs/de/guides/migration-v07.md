---
title: "Migrationsleitfaden v0.6 → v0.7"
description: "Upgrade von Kysera v0.6 auf v0.7"
slug: "/de/docs/guides/migration-v07"
locale: "de"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# Migrationsleitfaden: v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

Dieser Leitfaden beschreibt die Migration von Kysera v0.6 auf v0.7. Diese Version führt den **Unified Execution Layer** ein – eine wesentliche architektonische Verbesserung, mit der Plugins nahtlos sowohl mit dem Repository- als auch mit dem DAL-Muster zusammenarbeiten.

## Überblick {#overview}

**Version 0.7** ist ein Major-Release mit folgenden Neuerungen:

- **@kysera/executor** – Neues Basispaket für die plugin-fähige Ausführung von Abfragen
- **Einheitliches Plugin-System** – Plugins funktionieren jetzt sowohl mit dem Repository- als auch mit dem DAL-Muster
- **MSSQL-Unterstützung (SQL Server)** – Vollständige Unterstützung für Microsoft SQL Server
- **Dialektbewusste Paginierung** – Optimierte Paginierung für jeden Datenbankdialekt
- **Verbesserte Plugin-Architektur** – Höhere Performance und Flexibilität

:::tip{title="Keine Breaking Changes für die meisten Nutzer"}
Wenn Sie Repository oder DAL ohne Plugins verwenden, sind **keine Codeänderungen erforderlich**. Die v0.7-API ist abwärtskompatibel. Dieser Leitfaden richtet sich an Nutzer, die die neuen Plugin-Funktionen einsetzen möchten.
:::

## Neuerungen in v0.7 {#whats-new-in-v07}

### 1. Unified Execution Layer (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

Die größte Änderung in v0.7 ist die Einführung von `@kysera/executor`, einem neuen Basispaket, das zwischen Kysely und Ihrer Datenzugriffsschicht liegt:

```mermaid
flowchart LR
    subgraph before["Before v0.7"]
        direction TB
        repoB["Repository<br/>plugins only here"]
        dalB["DAL<br/>no plugin support"]
        kyselyB["Kysely"]
        dbB[(Database)]
        repoB --> kyselyB
        dalB --> kyselyB
        kyselyB --> dbB
    end

    subgraph after["After v0.7"]
        direction TB
        repoA["Repository<br/>full plugin support"]
        dalA["DAL<br/>plugin support via executor"]
        execA["Executor<br/>plugin interception layer"]
        kyselyA["Kysely"]
        dbA[(Database)]
        repoA --> execA
        dalA --> execA
        execA --> kyselyA
        kyselyA --> dbA
    end
```

In v0.6 kommunizierte jedes Muster direkt mit Kysely, sodass Plugin-Verhalten ausschließlich im Repository-Muster stattfand. In v0.7 teilen sich beide Muster einen gemeinsamen Executor, der auf jede Abfrage dieselbe Plugin-Interzeption anwendet – unabhängig davon, welches Muster sie ausgelöst hat.

**Wichtigste Vorteile:**

- **Einheitliches Plugin-System** – Plugins einmal schreiben und sowohl mit Repository als auch mit DAL nutzen
- **Kein Overhead** – Keine Performance-Einbußen, wenn keine Plugins aktiv sind
- **Typsicherheit** – Vollständige TypeScript-Unterstützung bei vollständigem Erhalt der Kysely-Typen
- **Transaktionsweitergabe** – Plugins funktionieren automatisch innerhalb von Transaktionen

### 2. Verbesserungen am Plugin-System {#2-plugin-system-improvements}

**Plugin-Architektur in v0.6:**
- Query-Interzeptoren funktionierten nur mit dem Repository-Muster
- DAL hatte keine Plugin-Unterstützung
- Jedes Muster hatte seinen eigenen Mechanismus zum Laden von Plugins

**Plugin-Architektur in v0.7:**
- `createExecutor` bietet eine einheitliche Plugin-Interzeption
- Sowohl Repository als auch DAL können Query-Interzeptor-Plugins verwenden
- Repository unterstützt zusätzlich Erweiterungs-Plugins (restore(), softDelete() usw.)
- Konsistentes Plugin-Verhalten über alle Muster hinweg

### 3. MSSQL-Unterstützung (SQL Server) {#3-mssql-sql-server-support}

Die vollständige Unterstützung für Microsoft SQL Server wurde hinzugefügt:

- MSSQL-spezifische Paginierung über `OFFSET/FETCH NEXT`
- Cursor-Paginierung mit `TOP`-Klausel-Optimierung
- Zuverlässige Dialekterkennung und SQL-Generierung
- Alle Paginierungsfunktionen akzeptieren den optionalen Parameter `dialect: 'mssql'`

### 4. Dialektbewusste Paginierung {#4-dialect-aware-pagination}

Paginierungsfunktionen sind jetzt für jede Datenbank optimiert:

| Datenbank  | Offset-Paginierung    | Cursor-Paginierung         |
| ---------- | --------------------- | -------------------------- |
| PostgreSQL | `LIMIT/OFFSET`        | Standard-WHERE-Klauseln    |
| MySQL      | `LIMIT/OFFSET`        | Standard-WHERE-Klauseln    |
| SQLite     | `LIMIT/OFFSET`        | Standard-WHERE-Klauseln    |
| MSSQL      | `OFFSET/FETCH NEXT`   | `TOP`-Klausel              |

## Breaking Changes {#breaking-changes}

:::warning{title="Breaking Changes"}
Obwohl v0.7 größtenteils abwärtskompatibel ist, gibt es einige Breaking Changes, die Sie beachten sollten.
:::

### 1. Paketabhängigkeiten {#1-package-dependencies}

`@kysera/executor` bildet nun das Fundament des Plugin-Systems:

- `@kysera/repository` und `@kysera/dal` enthalten es als **reguläre Abhängigkeit** – es wird automatisch mit ihnen installiert
- Plugin-Pakete (`@kysera/soft-delete`, `@kysera/rls` usw.) deklarieren es als **Peer Dependency**

**Erforderliche Maßnahme:** Fügen Sie `@kysera/executor` nur dann explizit hinzu, wenn Sie direkt daraus importieren (z. B. `createExecutor`) oder Ihr Paketmanager Peer Dependencies nicht automatisch installiert:

```bash
pnpm add @kysera/executor
```

### 2. Änderungen an der Plugin-Architektur {#2-plugin-architecture-changes}

**v0.6:** Plugins wurden direkt an `createORM()` oder Repository-Factories übergeben.

**v0.7:** Plugins werden zuerst über `createExecutor()` geladen, anschließend wird der Executor an `createORM()` übergeben.

**Vorher (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**Nachher (v0.7):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function createUserORM(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  // Reuse the existing executor. Passing the plugin again registers it twice.
  return createORM<Database>(executor, [])
}
```

:::tip{title="Vereinfachte API"}
Tatsächlich akzeptiert `createORM()` auch in v0.7 weiterhin Plugins als Komfortfunktion! Beide Ansätze funktionieren:

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

Verwenden Sie **Ansatz 2**, wenn Sie sowohl das Repository- als auch das DAL-Muster mit gemeinsamen Plugins nutzen.
:::

### 3. DAL-Plugin-Unterstützung {#3-dal-plugin-support}

**v0.6:** DAL-Abfragen boten **keine Plugin-Unterstützung**. Sämtliche Filterungen mussten manuell erfolgen.

**v0.7:** DAL-Abfragen unterstützen Plugins über `createExecutor()`.

**Vorher (v0.6) – Manuelle Filterung:**
```typescript
import { createQuery } from '@kysera/dal'

// Must add soft-delete filter manually
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering!
    .execute()
)

await getActiveUsers(db)
```

**Nachher (v0.7) – Automatische Filterung:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically filters soft-deleted records
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied automatically!
```

### 4. MSSQL-Paginierung erfordert ORDER BY {#4-mssql-pagination-requires-order-by}

Die `OFFSET/FETCH NEXT`-Syntax von MSSQL **erfordert** eine `ORDER BY`-Klausel:

**Vorher (v0.6) – Funktioniert eventuell ohne ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Nachher (v0.7) – MSSQL erfordert ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// MSSQL requires ORDER BY
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

:::tip{title="Angabe des Dialekts"}
Der Parameter `dialect` wird **nicht** automatisch erkannt – `paginate` und `paginateCursor` erzeugen standardmäßiges `LIMIT/OFFSET`-SQL, sofern Sie ihn nicht angeben. PostgreSQL, MySQL und SQLite funktionieren auch ohne diesen Parameter; unter MSSQL müssen Sie jedoch `dialect: 'mssql'` übergeben. Um den Dialekt zur Laufzeit zu ermitteln, verwenden Sie `detectDialect(db)` aus `@kysera/core`.
:::

## Migrationsschritte {#migration-steps}

### Schritt 1: Abhängigkeiten aktualisieren {#step-1-update-dependencies}

Aktualisieren Sie alle Kysera-Pakete auf v0.7.x:

```bash
# Update all packages
pnpm add @kysera/core@^0.7.3 \
         @kysera/executor@^0.7.3 \
         @kysera/repository@^0.7.3 \
         @kysera/dal@^0.7.3 \
         @kysera/soft-delete@^0.7.3 \
         @kysera/rls@^0.7.3 \
         @kysera/audit@^0.7.3 \
         @kysera/timestamps@^0.7.3
```

**Neu in v0.7:**
- `@kysera/executor` ist jetzt erforderlich, wenn Plugins verwendet werden

### Schritt 2: Importe aktualisieren {#step-2-update-imports}

Für die grundlegende Nutzung sind keine Änderungen an den Importen erforderlich. Wenn Sie Plugins verwenden, sollten Sie gegebenenfalls `createExecutor` importieren:

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### Schritt 3: Repository-Muster aktualisieren (bei Verwendung von Plugins) {#step-3-update-repository-pattern-if-using-plugins}

Wenn Sie das Repository-Muster mit Plugins verwenden:

**Vorher (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Nachher (v0.7) – Option 1 (Abwärtskompatibel):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// No changes needed! Still works in v0.7
const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods still available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Nachher (v0.7) – Option 2 (Empfohlen für DAL + Repository):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      await users.softDelete(targetId)
      return users.restore(targetId)
    })
}
```

**Warum Option 2?** Wenn Sie sowohl das Repository- als auch das DAL-Muster nutzen, ermöglicht Option 2 das **Teilen desselben Executors und derselben Plugins** über beide Muster hinweg.

### Schritt 4: DAL-Muster aktualisieren (NEUE Plugin-Unterstützung) {#step-4-update-dal-pattern-new-plugin-support}

Das DAL-Muster unterstützt Plugins jetzt über `createExecutor`:

**Vorher (v0.6) – Keine Plugins:**
```typescript
import { createQuery } from '@kysera/dal'

// Manual soft-delete filtering
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filter
    .execute()
)

await getUsers(db)
```

**Nachher (v0.7) – Mit Plugins:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically applies soft-delete filter
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied!
```

**Transaktionen funktionieren ebenfalls:**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### Schritt 5: Paginierung für MSSQL aktualisieren (falls zutreffend) {#step-5-update-pagination-for-mssql-if-applicable}

Wenn Sie MSSQL verwenden, stellen Sie sicher, dass alle Offset-Paginierungsabfragen eine `ORDER BY`-Klausel enthalten:

**Vorher (v0.6):**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Nachher (v0.7) – MSSQL erfordert ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
  // dialect must be set explicitly - it is not auto-detected
)
```

**Cursor-Paginierung (für MSSQL optimiert):**
```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql' // Makes cursor pagination use the TOP clause
  }
)
```

### Schritt 6: Tests aktualisieren {#step-6-update-tests}

Wenn Sie mit Plugins testen, aktualisieren Sie Ihr Test-Setup:

**Vorher (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

describe('User Repository', () => {
  it('soft deletes users', async () => {
    const orm = await createORM(db, [softDeletePlugin()])
    const userRepo = orm.createRepository(createUserRepository)

    await userRepo.softDelete(1)
    const user = await userRepo.findById(1)
    expect(user).toBeNull()
  })
})
```

**Nachher (v0.7):**
```typescript standalone
import { expect, it } from 'vitest'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

// Register against a fixture with one active user at id 1.
function testSoftDelete(db: Kysely<Database>) {
  it('hides deleted users', async () => {
    const executor = await createExecutor(db, [softDeletePlugin()])
    try {
      await testInTransaction<Database, void>(executor, async trx => {
        const orm = await createORM<Database>(trx, [])
        const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
        const users = base as typeof base & SoftDeleteMethods<User>
        expect(await users.findById(1)).not.toBeNull()
        await users.softDelete(1)
        expect(await users.findById(1)).toBeNull()
      })
    } finally {
      await destroyExecutor(executor)
    }
  })
}
```

:::tip{title="Ressourcenbereinigung"}
Rufen Sie in Tests oder beim Herunterfahren der Anwendung immer `destroyExecutor(executor)` auf, um Plugin-Ressourcen (Verbindungen, Timer usw.) freizugeben. `executor.destroy()` beendet lediglich die zugrunde liegende Kysely-Instanz – `onDestroy`-Hooks von Plugins werden dabei **nicht** ausgeführt.
:::

## Neue Funktionen in v0.7 {#new-features-in-v07}

### 1. CQRS-lite-Muster (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

Sie können nun sowohl das Repository- als auch das DAL-Muster in derselben Anwendung mit **gemeinsamen Plugins** verwenden:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create ORM using executor
const orm = await createORM(executor, [])

// Repository for writes (CRUD operations with full plugin support)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports with same plugin filtering)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([
      sql<number>`count(*)`.as('total'),
      sql<number>`count(distinct date)`.as('activeDays')
    ])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction). userRepo itself stays bound to
  // the base executor - calling it directly would write OUTSIDE the
  // transaction.
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  // Repository for writes (plugins + extension methods)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

**Vorteile:**
- Repository für Schreibvorgänge (mit Erweiterungsmethoden wie `softDelete()`, `restore()`)
- DAL für komplexe Lesevorgänge (bessere Typinferenz, geringerer Overhead)
- Gemeinsame Plugins über beide Muster hinweg
- Eine einzige Transaktion über beide Muster hinweg

### 2. Executor-Konfiguration {#2-executor-configuration}

Konfigurieren Sie das Plugin-Verhalten zur Laufzeit:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'

// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.rlsEnabled
})
```

### 3. Plugin-Lifecycle-Hooks {#3-plugin-lifecycle-hooks}

Plugins unterstützen jetzt die Lifecycle-Hooks `onInit` und `onDestroy`:

```typescript
import type { Plugin } from '@kysera/executor'

const myPlugin = (): Plugin => ({
  name: '@myapp/custom-plugin',
  version: '1.0.0',

  async onInit(db) {
    // Called once during createExecutor
    console.log('Plugin initialized')
    // Validate schema, setup resources, etc.
  },

  async onDestroy() {
    // Called during cleanup
    console.log('Plugin destroyed')
    // Close connections, clear timers, etc.
  },

  interceptQuery(qb, context) {
    // Intercept and modify queries
    return qb
  }
})

const executor = await createExecutor(db, [myPlugin()])
// ... use executor ...
await destroyExecutor(executor) // Calls onDestroy for all plugins
await db.destroy() // Then destroy the underlying Kysely instance
```

### 4. Plugin-Validierung {#4-plugin-validation}

Die automatische Plugin-Validierung erkennt Konflikte und fehlende Abhängigkeiten:

```typescript
import { createExecutor, PluginValidationError } from '@kysera/executor'

try {
  const executor = await createExecutor(db, [
    pluginA(), // depends on pluginB
    // pluginB missing!
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'MISSING_DEPENDENCY'
    console.log(error.details) // { pluginName: 'pluginA', missingDependency: 'pluginB' }
  }
}
```

**Validierungsprüfungen:**
- Doppelte Plugin-Namen
- Fehlende Abhängigkeiten
- Konkurrierende Plugins
- Zirkuläre Abhängigkeiten

### 5. Direkter Datenbankzugriff {#5-raw-database-access}

Umgehen Sie Plugin-Interzeptoren bei Bedarf:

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
- Administrator-Operationen, die vollen Datenbankzugriff erfordern
- Interne Plugin-Abfragen (Vermeidung doppelter Filterung)
- Performance-kritische Abfragen

### 6. Multi-Datenbank-Tests {#6-multi-database-testing}

Wenn Sie eine Migration gegen den aktuellen Kysera-Checkout prüfen, führen Sie die Multi-Datenbank-Testsuite auf Wegwerf-Diensten aus. Der Root-Befehl delegiert an `xec test-docker`. Docker Compose stellt dabei PostgreSQL und MySQL bereit.

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

Falls die CI bereits dedizierte Testdienste bereitstellt, konfigurieren Sie Hosts und Ports, warten Sie auf deren Bereitschaft und führen Sie die Suite direkt aus.

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## Hinweise zu Veraltungen (Deprecations) {#deprecation-notices}

### 1. Direkte Kysely-Instanz mit Plugins (Soft Deprecation) {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**Was ist veraltet:**
Die Übergabe roher Kysely-Instanzen an Repository oder DAL bei Verwendung von Plugins.

**Aktuelles Verhalten (v0.7):**
Funktioniert weiterhin, jedoch fangen Plugins keine Abfragen im DAL ab.

**Empfohlener Ansatz:**
Verwenden Sie `createExecutor()` für Plugin-Unterstützung:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**Zeitplan:**
- v0.7: Soft Deprecation (Hinweis in der Dokumentation)
- v0.8: Deprecation-Warnung in der Konsole
- v1.0: Executor für Plugins möglicherweise zwingend erforderlich

### 2. Hilfsfunktionen in @kysera/dialects (Soft Deprecation) {#2-helper-functions-in-kyseradialects-soft-deprecation}

**Was ist veraltet:**
Hilfsfunktionen wie `tableExists(db, table, dialect)`.

**Empfohlener Ansatz:**
Verwenden Sie das Adapter-Muster:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works)
import { tableExists } from '@kysera/dialects'
const exists = await tableExists(db, 'users', 'postgres')

// Recommended (better performance, type safety)
import { getAdapter } from '@kysera/dialects'
const adapter = getAdapter('postgres')
const exists = await adapter.tableExists(db, 'users')
```

**Zeitplan:**
- v0.7: Soft Deprecation (Empfehlung in der Dokumentation)
- Zukünftige Versionen: Werden möglicherweise zugunsten des Adapter-Musters entfernt

## Fehlerbehebung {#troubleshooting}

### Problem: "Cannot find module '@kysera/executor'" {#issue-cannot-find-module-kyseraexecutor}

**Ursache:** Fehlende Peer Dependency.

**Lösung:** Installieren Sie `@kysera/executor`:

```bash
pnpm add @kysera/executor
```

### Problem: "MSSQL requires ORDER BY for offset pagination" {#issue-mssql-requires-order-by-for-offset-pagination}

**Ursache:** Die `OFFSET/FETCH NEXT`-Syntax von MSSQL erfordert eine ORDER BY-Klausel.

**Lösung:** Fügen Sie Ihrer Abfrage `.orderBy()` hinzu:

<!-- doc-snippet: skip -->
```typescript
// Before (fails on MSSQL)
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)

// After (works on all databases)
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)
```

### Problem: Plugins werden bei DAL-Abfragen nicht angewendet {#issue-plugins-not-applying-in-dal-queries}

**Ursache:** Übergabe einer rohen Kysely-Instanz statt eines Executors.

**Lösung:** Erstellen Sie einen Executor und übergeben Sie ihn an die DAL-Abfragen:

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### Problem: Speicherleck in Tests {#issue-memory-leak-in-tests}

**Ursache:** Der Executor wird nach den Tests nicht beendet.

**Lösung:** Rufen Sie `destroyExecutor(executor)` beim Bereinigen auf:

```typescript
describe('Tests', () => {
  let executor: KyseraExecutor<Database>

  beforeEach(async () => {
    executor = await createExecutor(db, [myPlugin()])
  })

  afterEach(async () => {
    await destroyExecutor(executor) // Runs plugin onDestroy hooks
  })

  it('works', async () => {
    // Test code
  })
})
```

### Problem: Typfehler nach dem Upgrade {#issue-type-errors-after-upgrade}

**Ursache:** Veraltete Typdefinitionen.

**Lösung:** Leeren Sie die Caches und erstellen Sie das Projekt neu:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```
## Performance-Überlegungen {#performance-considerations}

### Kein Overhead ohne Plugins {#zero-overhead-when-no-plugins}

Der Executor verursacht **keinerlei Overhead**, wenn keine Plugins registriert sind oder wenn Plugins keine Interceptors verwenden:

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### Overhead durch Plugin-Interception {#plugin-interception-overhead}

Benchmark-Ergebnisse (relativ zu reinem Kysely):

| Szenario                     | Overhead |
| ---------------------------- | -------- |
| Reines Kysely                | 1.0x     |
| Executor ohne Plugins        | ~1.0x    |
| Executor mit 1 Plugin        | ~1.1x    |
| Executor mit 3 Plugins       | ~1.2x    |
| Executor mit 5 Plugins       | ~1.3x    |

**Optimierung:** Verwende bestimmte Plugins nur dort, wo sie benötigt werden, und nicht global.

### Performance von Transaktionen {#transaction-performance}

Transaktionen übernehmen Plugins mit minimalem Overhead:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## Neuerungen beim Testen {#testing-updates}

### Tests mit mehreren Datenbanken {#multi-database-testing}

Um im aktuellen Kysera-Checkout neben PostgreSQL und MySQL auch experimentellen SQL Server einzubinden, verwende dasselbe [Docker-Setup](/de/docs/guides/multi-database#docker-setup) mit `--mssql`. Xec übernimmt Start, Testausführung und Bereinigung.

```bash
pnpm test:docker --mssql
```

### Test-Hilfsprogramme {#test-utilities}

Neue Test-Hilfsprogramme in v0.7:

```typescript standalone
import { beforeEach, afterEach, it, expect } from 'vitest'
import { createExecutor, destroyExecutor, type KyseraExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { testInTransaction } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

function registerTests(db: Kysely<Database>) {
  let executor: KyseraExecutor<Database>
  beforeEach(async () => {
    executor = await createExecutor(db, [softDeletePlugin()])
  })
  afterEach(async () => {
    await destroyExecutor(executor)
  })
  it('creates a user inside a rolled-back transaction', async () => {
    await testInTransaction<Database, void>(executor, async trx => {
      const orm = await createORM<Database>(trx, [])
      const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const user = await users.create({ email: 'test@example.com' })
      expect(user.id).toBeDefined()
    })
  })
}
```

## Nächste Schritte {#next-steps}

Nach der Migration auf v0.7:

1. **Executor-Dokumentation lesen:** [API-Referenz](/de/docs/api/executor)
2. **Plugin-Funktionen erkunden:** [Plugin-Übersicht](/de/docs/plugins/overview)
3. **Best Practices prüfen:** [Best-Practices-Leitfaden](/de/docs/guides/best-practices)
4. **CQRS-lite-Pattern ausprobieren:** [Leitfaden Repository vs. DAL](/de/docs/guides/dal-vs-repository)
5. **MSSQL-Unterstützung prüfen:** [Dialects-API](/de/docs/api/dialects)

## Hilfe erhalten {#getting-help}

Wenn während der Migration Probleme auftreten:

- **Dokumentation:** Sieh in der [API-Referenz](/de/docs/api/overview) nach
- **GitHub Issues:** [Fehler melden oder eine Frage stellen](https://github.com/kysera-dev/kysera/issues)

## Siehe auch {#see-also}

- [Executor-API](/de/docs/api/executor) - Vollständige Executor-Referenz
- [Repository-API](/de/docs/api/repository) - Referenz für das Repository-Pattern
- [DAL-API](/de/docs/api/dal) - Referenz für den funktionalen DAL
- [Best Practices](/de/docs/guides/best-practices) - Produktionsmuster
- [Repository vs. DAL](/de/docs/guides/dal-vs-repository) - Pattern-Vergleich
- [Paginierungs-Leitfaden](/de/docs/guides/pagination) - MSSQL-Unterstützung für Paginierung
- [Dialects-API](/de/docs/api/dialects) - Unterstützung mehrerer Datenbanken
