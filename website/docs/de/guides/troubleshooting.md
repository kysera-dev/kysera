---
title: "Fehlerbehebung & FAQ"
description: "Häufige Probleme, Lösungen und oft gestellte Fragen zu Kysera"
slug: "/de/docs/guides/troubleshooting"
locale: "de"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# Fehlerbehebung & FAQ {#troubleshooting-faq}

Dieser Leitfaden behandelt häufige Probleme bei der Verwendung von Kysera und bietet Lösungen sowie Workarounds.

## Fehlerbehebung {#troubleshooting}

### Häufige Fehler {#common-errors}

#### "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**Ursache:** Microsoft SQL Server erfordert eine `ORDER BY`-Klausel bei Verwendung von Offset-Paginierung.

**Lösung:** Füge immer `.orderBy()` hinzu, bevor du Paginierungsmethoden aufrufst:

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

Bei Verwendung von Paginierungs-Hilfsfunktionen:

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### Fehler „Invalid pagination cursor“ {#invalid-pagination-cursor-errors}

**Ursache:** Der Cursor stammt aus einer anderen Abfrage oder wurde beschädigt bzw. manipuliert.

**Lösung:** Stelle sicher, dass der Cursor zu den in `orderBy` angegebenen Spalten passt:

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**Wichtig:** Cursor sind abfragespezifisch und können nicht über verschiedene Abfragen oder Spaltenreihenfolgen hinweg wiederverwendet werden.

---

#### "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**Ursache:** Fehlende Abhängigkeit. Das Executor-Paket wird für die Plugin-Funktionalität benötigt.

**Lösung:** Installiere das Executor-Paket:

```bash
pnpm add @kysera/executor
```

Stelle sicher, dass alle Pakete aktualisiert sind:

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### Plugin fängt Abfragen nicht ab {#plugin-not-intercepting-queries}

**Ursache:** Es wird direkt die rohe Kysely-Instanz statt des Executors verwendet.

**Lösung:** Erstelle und verwende einen Executor mit deinen Plugins:

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

Für das Repository-Muster:

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

Für das DAL-Muster:

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### Typfehler bei dialektspezifischem Code {#type-errors-with-dialect-specific-code}

**Ursache:** Die Handhabung von Booleans und Datentypen unterscheidet sich zwischen Datenbanken.

**Lösung:** Verwende dialektspezifische Werte oder Hilfsfunktionen:

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### Verbindungs-Timeout bei MSSQL {#connection-timeout-with-mssql}

**Ursache:** Die Datenbank existiert nicht, der Verbindungsstring ist fehlerhaft oder es liegen Netzwerkprobleme vor.

**Lösung:** Überprüfe deine Tedious-Konfiguration und ob die Datenbank existiert:

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

Erstelle die Datenbank, falls sie noch nicht existiert:

```sql
CREATE DATABASE kysera_test;
```

---

### Performance-Probleme {#performance-issues}

#### Langsame Offset-Paginierung bei großen Datenmengen {#slow-offset-pagination-on-large-datasets}

**Problem:** Offset-Paginierung wird mit zunehmendem Offset langsamer, da die Datenbank Zeilen durchsuchen und überspringen muss.

**Lösung:** Verwende für große Datenmengen Cursor-basierte Paginierung:

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**Benchmark:** Cursor-Paginierung hält unabhängig von der Position eine Abfragezeit von ca. 1–2 ms, während Offset-Paginierung bei großen Offsets auf über 100 ms abfallen kann.

---

#### Speicherprobleme bei großen Ergebnismengen {#memory-issues-with-large-result-sets}

**Problem:** Das Laden tausender Zeilen in den Arbeitsspeicher führt zu Out-of-Memory-Fehlern.

**Lösung:** Nutze das native Streaming von Kysely oder begrenze die Seitengrößen:

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**Hinweis:** Kysera bietet keine separate `executeStream`-Hilfsfunktion. Verwende für das Streaming großer Datenmengen direkt Kyselys integrierte `.stream()`-Methode.

---

#### Langsame Abfragen mit Plugins {#slow-queries-with-plugins}

**Problem:** Mehrere verkettete Plugins verlangsamen Abfragen.

**Lösung:** Die Ausführungsreihenfolge der Plugins ist über `priority` festgelegt (höhere Priorität läuft zuerst: RLS 1000 → Soft-Delete 500 → Timestamps 100 → Audit 50) – die Reihenfolge im übergebenen Array spielt keine Rolle. Optimiere durch:

1. Datenbankindizes auf Spalten, die von Plugins gefiltert werden
2. Profiling mit `withDebug` aus `@kysera/debug`

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## FAQ {#faq}

### Allgemeine Fragen {#general-questions}

#### F: Kann ich Kysera ohne den Executor verwenden? {#q-can-i-use-kysera-without-the-executor}

**A:** Ja, allerdings fangen Plugins dann keine Abfragen ab. Die Kern-Hilfsfunktionen (Paginierung, Fehler-Parsing, Logging) funktionieren auch mit rohem Kysely:

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

Für die volle Plugin-Funktionalität (Soft-Delete, RLS, Audit usw.) verwende `createExecutor()`.

---

#### F: Welche Datenbanken werden unterstützt? {#q-which-databases-are-supported}

**A:** Kysera unterstützt alle Datenbanken, die auch Kysely unterstützt:

| Datenbank          | Getestet | Hinweise                           |
| ------------------ | -------- | ---------------------------------- |
| PostgreSQL         | ✅       | Primäres Entwicklungsziel          |
| MySQL              | ✅       | Vollständige Unterstützung         |
| SQLite             | ✅       | Boolean-Werte verwenden 1/0        |
| MSSQL (SQL Server) | ✅       | Erfordert ORDER BY für OFFSET      |
| PlanetScale        | ⚠️       | MySQL-kompatibel                   |
| CockroachDB        | ⚠️       | PostgreSQL-kompatibel              |
| Oracle             | ❓       | Ungetestet, sollte über Kysely funktionieren |

---

#### F: Wie gehe ich mit unterschiedlichen Boolean-Typen zwischen Datenbanken um? {#q-how-do-i-handle-different-boolean-types-across-databases}

**A:** Verwende dialektspezifische Werte oder erstelle Abstraktions-Hilfsfunktionen:

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### F: Kann ich mehrere Plugins zusammen verwenden? {#q-can-i-use-multiple-plugins-together}

**A:** Ja, übergib ein Array an `createExecutor()`:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

Beachte, dass `timestampsPlugin` und `auditPlugin` ausschließlich über `extendRepository` funktionieren – bei direkten Executor- oder DAL-Abfragen haben sie keine Wirkung. Um automatische Timestamps und Audit-Logging zu erhalten, verwende `createORM()` sowie Repositories, die mit `orm.createRepository()` erstellt wurden.

Die Reihenfolge im Array spielt keine Rolle: Die Ausführungsreihenfolge wird anhand der `priority` jedes Plugins aufgelöst (RLS 1000 → Soft-Delete 500 → Timestamps 100 → Audit 50).

---

#### F: Wie führe ich Tests gegen mehrere Datenbanken aus? {#q-how-do-i-run-tests-against-multiple-databases}

Führe diese Befehle im Stammverzeichnis des Kysera-Checkouts mit einer lokalen Docker-Engine und Compose aus. Die Vorschau listet die Schritte auf, ohne Docker zu kontaktieren.

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

Das Skript `test:docker` ruft `xec test-docker` auf. Es startet ein temporäres PostgreSQL- und MySQL-Projekt, wartet auf die Einsatzbereitschaft, führt die serialisierte Testsuite aus und räumt anschließend auf. Die Option `--mssql` fügt experimentellen SQL Server hinzu. Weitere Details findest du unter [Docker-Setup](/de/docs/guides/multi-database#docker-setup).

Für bestehende dedizierte Testdienste lege zuerst deren Hosts und Ports fest. Verwende `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db`, um PostgreSQL auszuwählen und die Erkennung der anderen Netzwerkdienste zu deaktivieren. Ein nicht gesetztes Flag kann eine lokale Port-Prüfung auslösen.

Verwende in einer separaten Anwendungs-Testsuite explizite Opt-in-Flags für jeden Dienst.

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### F: Wie groß ist die maximale Seitengröße? {#q-whats-the-maximum-page-size}

**A:** Das Maximum liegt bei **10.000 Einträgen pro Seite**. Höhere Limits werden intern begrenzt – das Limit ist modulprivat und kann daher nicht importiert oder konfiguriert werden:

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**Warum dieses Limit?**

- Verhindert versehentliche Speicherprobleme
- Schützt die Datenbank vor teuren Abfragen
- Fördert Cursor-Paginierung bei großen Datenmengen

**Zum Überschreiben (nicht empfohlen):**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Fragen zu Repository & DAL {#repository--dal-questions}

#### F: Sollte ich Repository oder DAL verwenden? {#q-should-i-use-repository-or-dal}

**A:** Verwende beide zusammen (CQRS-Lite-Muster):

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**Verwende Repository für:**
- CRUD-Operationen
- Erforderliche Zod-Validierung
- Typsichere Mutationen
- Arbeit mit einzelnen Entitäten

**Verwende DAL für:**
- Komplexe Joins
- Aggregationen
- Benutzerdefinierte Abfragen
- Reine Leseoperationen

---

#### F: Wie teile ich Plugins zwischen Repository und DAL? {#q-how-do-i-share-plugins-between-repository-and-dal}

**A:** Der Executor ermöglicht das Teilen von Plugins:

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### F: Kann ich Plugins für bestimmte Abfragen deaktivieren? {#q-can-i-disable-plugins-for-specific-queries}

**A:** Ja – umgehe alle Plugins mit der rohen Kysely-Instanz oder deaktiviere das Verhalten eines einzelnen Plugins über abfragespezifische Metadaten:

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

Alternativ kannst du abfragespezifische Plugin-Metadaten verwenden – Soft-Delete überspringt seinen Filter, wenn `includeDeleted` gesetzt ist:

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### Fragen zu Plugins {#plugin-questions}

#### F: Wie erstelle ich eigene Plugins? {#q-how-do-i-create-custom-plugins}

**A:** Implementiere das `Plugin`-Interface aus `@kysera/executor`:

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

Kysera-Plugins fangen **Query Builder** (`interceptQuery`) ab, nicht Query-ASTs. Ein `transformQuery`-Hook gehört zur eigenen `KyselyPlugin`-API von Kysely – wenn du Transformationen auf AST-Ebene benötigst, schreibe ein Kysely-Plugin und binde es mit `db.withPlugin()` ein.

Beispiele findest du in den vorhandenen Plugins:
- `@kysera/soft-delete` – Einfache WHERE-Klausel-Injektion
- `@kysera/rls` – Mandantenbasierte Filterung
- `@kysera/audit` – Repository-Erweiterungsmethoden (Audit-Logging + Wiederherstellung)

---

#### F: Funktionieren Plugins mit Transaktionen? {#q-do-plugins-work-with-transactions}

**A:** Ja, Plugins bleiben in Transaktionen erhalten:

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

Für Repository:

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## Weitere Ressourcen {#additional-resources}

- [Kernkonzepte](/de/docs/core-concepts/overview)
- [Paginierungs-Leitfaden](/de/docs/guides/pagination)
- [Leitfaden zur Fehlerbehandlung](/de/docs/core-concepts/error-handling)
- [Plugin-Entwicklung](/de/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**Immer noch Probleme?** [Erstelle ein Issue auf GitHub](https://github.com/kysera-dev/kysera/issues/new) mit:
- Kysera-Version (`@kysera/core`, `@kysera/executor` usw.)
- Datenbanktyp und -version
- Minimalem Reproduktionscode
- Fehlermeldungen und Stack-Traces
