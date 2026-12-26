---
title: "Audit"
description: "Audit-Logging-Plugin für Kysera"
slug: "/de/docs/plugins/audit"
locale: "de"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# Audit-Plugin {#audit-plugin}

Verfolgen Sie Datenbankänderungen automatisch mit einer umfassenden Audit-Protokollierung. Dies ist ein **Plugin auf Repository-Ebene**: Es umschließt Repository-Mutationsmethoden über `extendRepository()` und verfügt über keinen Query-Interceptor – nur Mutationen, die über Repositories ausgeführt werden, werden auditiert.

## Installation {#installation}

```bash
npm install @kysera/audit
```

## Grundlegende Verwendung {#basic-usage}

### Mit dem Repository-Muster {#with-repository-pattern}

```typescript standalone
import { createORM } from '@kysera/repository'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function auditChanges(db: Kysely<Database>, actor: () => string | null) {
  const orm = await createORM<Database>(db, [
    auditPlugin({ getUserId: actor, captureOldValues: true, captureNewValues: true })
  ])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  const users = base as typeof base & AuditRepositoryExtensions<Database['users']>
  const created = await users.create({ email: 'john@example.com', name: 'John' })
  await users.update(created.id, { name: 'John Smith' })
  await users.delete(created.id)
  return users.getAuditHistory(created.id)
}
```

### Direkte Executor-Schreibvorgänge werden NICHT auditiert {#direct-executor-writes-are-not-audited}

Das Plugin hat keinen `interceptQuery`-Hook – die Auditierung erfolgt ausschließlich in den Wrappern der Repository-Methoden. Ein direkt auf dem Executor (oder aus einer DAL-Mutation) ausgeführter Schreibvorgang läuft normal durch, erzeugt jedoch **keinen Audit-Log-Eintrag**. Dies geschieht stillschweigend: Es schlägt nichts fehl, der Datensatz erscheint lediglich nie im Audit-Trail.

```typescript
import { createExecutor } from '@kysera/executor'
import { auditPlugin } from '@kysera/audit'

const executor = await createExecutor(db, [
  auditPlugin({
    getUserId: () => currentUser?.id || null
  })
])

// Executes fine — but NO audit entry is written (silent audit-trail loss)
const user = await executor
  .insertInto('users')
  .values({ email: 'john@example.com', name: 'John' })
  .returningAll()
  .executeTakeFirst()
```

:::warning
Wenn ein vollständiger Audit-Trail wichtig ist, leiten Sie **jede Mutation** über ein Repository und beschränken Sie die direkte Executor-/DAL-Nutzung auf Lesevorgänge.
:::

## Konfiguration {#configuration}

```typescript
interface AuditOptions {
  auditTable?: string // Default: 'audit_logs'
  primaryKeyColumn?: string // Default: 'id'
  captureOldValues?: boolean // Default: true
  captureNewValues?: boolean // Default: true
  skipSystemOperations?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getUserId?: () => string | null
  getTimestamp?: () => Date | string
  metadata?: () => Record<string, unknown> // Custom metadata
  logger?: KyseraLogger
}
```

### Konfigurationsbeispiele {#configuration-examples}

```typescript standalone
import { auditPlugin } from '@kysera/audit'

interface RequestInfo { userId: string; requestId: string; ip: string; userAgent: string }

function auditOptions(current: () => RequestInfo | undefined) {
  const getUserId = () => current()?.userId ?? null
  return {
    basic: auditPlugin({ getUserId }),
    detailed: auditPlugin({
      getUserId,
      captureOldValues: true,
      captureNewValues: true,
      metadata: () => ({
        ip: current()?.ip,
        userAgent: current()?.userAgent,
        requestId: current()?.requestId
      }),
      excludeTables: ['sessions', 'audit_logs']
    }),
    uuid: auditPlugin({ primaryKeyColumn: 'uuid', getUserId })
  }
}
```

## Struktur des Audit-Logs {#audit-log-structure}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: 'INSERT' | 'UPDATE' | 'DELETE'
  old_values: string | null // JSON
  new_values: string | null // JSON
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON
}
```

## Hinzugefügte Methoden {#added-methods}

| Methode                               | Beschreibung                                               | Rückgabewert             |
| ------------------------------------- | ---------------------------------------------------------- | ------------------------ |
| `getAuditHistory(entityId, options?)` | Änderungshistorie für eine Entität abrufen                 | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | Alias für `getAuditHistory`                                | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | Bestimmten Audit-Log-Eintrag abrufen (roh)                 | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | Audit-Logs tabellenweit mit Filtern abfragen               | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | Änderungen eines Benutzers an der Tabelle dieses Repositories | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | Entität auf einen früheren Zustand wiederherstellen        | `T`                      |

:::info{title="Geparst vs. Rohdaten"}
Verlaufsmethoden geben `ParsedAuditLogEntry[]` zurück. Sie akzeptieren sowohl JSON-Text als auch vom Datenbanktreiber dekodierte Objekte. `restoreFromAudit()` stellt markierte Datumsangaben und Big-Integer-Werte in beiden Formaten wieder her. `getAuditLog()` gibt die Rohzeile zurück, mit Strings für die Standard-Textspalten oder treiberspezifischen Werten für native JSON-Spalten.
:::

## Audit-Logs abfragen {#querying-audit-logs}

<!-- doc-snippet: skip -->
```typescript
// Get history for specific entity
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Get specific audit entry
const entry = await userRepo.getAuditLog(auditLogId)

// Values are already parsed from JSON -- no JSON.parse needed
console.log(history[0].old_values) // Record<string, unknown> | null
console.log(history[0].new_values) // Record<string, unknown> | null
```

### Tabellenweite Abfragen {#table-wide-queries}

```typescript
// Query audit logs across the entire table with filters
const logs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  startDate: new Date('2025-01-01'),
  endDate: new Date('2025-01-31'),
  limit: 100
})

// Filter by specific operations
const deletions = await userRepo.getTableAuditLogs({
  operation: 'DELETE',
  limit: 50
})
```

### Verfolgung von Benutzeraktivitäten {#user-activity-tracking}

```typescript
// Get changes made by a specific user to THIS repository's table
// (scoped with WHERE table_name = 'users' — query each repo for cross-table activity)
const userActivity = await userRepo.getUserChanges('admin-123', {
  limit: 100,
  offset: 0
})

// Track what a user modified
for (const change of userActivity) {
  console.log(`${change.operation} on ${change.entity_id} at ${change.changed_at}`)
}
```

### Filtertypen {#filter-types}

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type */
  operation?: 'INSERT' | 'UPDATE' | 'DELETE'
  /** Filter by user ID (changed_by field) */
  userId?: string
  /** Filter by start date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter by end date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of records to return */
  limit?: number
  /** Number of records to skip */
  offset?: number
}
```

## Wiederherstellung aus dem Audit {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

Was passiert, hängt von der im Audit-Eintrag protokollierten Operation ab:

| Operation im Eintrag | Wiederherstellungsverhalten                                            |
| -------------------- | ---------------------------------------------------------------------- |
| `UPDATE`             | Setzt die Entität über ein auditiertes Update auf `old_values` zurück. Funktioniert auch dann, wenn der Datensatz nach der auditierten Änderung per Soft-Delete gelöscht wurde – das Update wird über einen Executor mit `includeDeleted`-Scope erneut ausgeführt. |
| `DELETE`             | Erstellt die Entität über ein auditiertes Create aus `old_values` neu. |
| `INSERT`             | Wirft `AuditRestoreError` – die Entität existiert bereits; es gibt keinen vorherigen Zustand, zu dem zurückgekehrt werden könnte. |

Die Wiederherstellung läuft über den auditierten Create-/Update-Pfad, erzeugt also einen neuen Audit-Eintrag und ist wie jede andere Mutation atomar.

## Datenbankschema {#database-schema}

Während `onInit` prüft das Plugin `auditTable` (Standardwert `audit_logs`). Bestehende Tabellen lässt es unverändert. Fehlt die Tabelle, legt es einen generierten Integer-Primärschlüssel (`GENERATED BY DEFAULT AS IDENTITY` unter PostgreSQL, `AUTO_INCREMENT` unter MySQL) sowie `TEXT`-Spalten für die Audit-Felder an. Sekundäre Indizes werden nicht erstellt.

Initialisieren Sie das Plugin unter MySQL auf der Datenbank, **bevor Sie eine Transaktion öffnen**, oder legen Sie die Tabelle in einer Migration an. MySQL-DDL führt implizit ein Commit für ausstehende Schreibvorgänge durch. Eine Initialisierung innerhalb einer Transaktion verweigert das Anlegen einer fehlenden Tabelle und akzeptiert nur eine bereits vorhandene.

Das manuelle Anlegen der Tabelle ist optional – nutzen Sie es, wenn Sie datenbankspezifische Typen (z. B. `JSONB` unter PostgreSQL) verwenden möchten oder Ihr Migrationssystem das Schema verwalten soll:

```sql
CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSONB,
  new_values JSONB,
  changed_by VARCHAR(255),
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSONB
);

-- Indexes for common queries
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at);
```

## Transaktionsunterstützung {#transaction-support}

Audit-Logs sind transaktionsbewusst:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Atomarität außerhalb expliziter Transaktionen {#atomicity-outside-explicit-transactions}

Wenn eine Mutation auf dem **Root-Executor** ausgeführt wird (keine Transaktion geöffnet), führt das Plugin sie erneut innerhalb einer impliziten Transaktion mit der vollständigen Plugin-Kette aus, sodass die Mutation und ihr Audit-Eintrag **gemeinsam** per Commit festgeschrieben oder zurückgerollt werden.

- **Innerhalb einer expliziten Transaktion**: Der Aufrufer steuert die Atomarität bereits selbst – Mutation und Audit-Eintrag werden in derselben Transaktion geschrieben.
- **Implizite Transaktion nicht verfügbar** (z. B. wenn das Repository nicht auf einer Transaktion neu aufgebaut werden kann): Das Plugin greift auf eine sequenzielle Best-Effort-Protokollierung zurück – zuerst die Mutation, danach der Audit-Eintrag.

## Optimierung von Bulk-Operationen {#bulk-operation-optimization}

:::tip{title="Performance-Optimierungen (v0.7.3)"}
Das Audit-Plugin enthält erhebliche Performance-Optimierungen für Batch-Operationen und erreicht bei großen Batches eine **~100-fach schnellere** Ausführung im Vergleich zu naiven Implementierungen.
:::

Das Audit-Plugin optimiert Bulk-Operationen mithilfe eines Batch-INSERT für alle Audit-Einträge:

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])
// 1 query to fetch old values
// 1 query to update
// 1 query to insert audit logs (batch INSERT)
```

### Performance-Vergleich {#performance-comparison}

| Ansatz          | 100 Datensätze       | Anzahl der Abfragen    |
| --------------- | -------------------- | ---------------------- |
| **Alt (N+1)**   | 100 INSERT-Abfragen  | ~102 Abfragen          |
| **Neu (Batch)** | 1 Batch-INSERT       | ~3 Abfragen            |
| **Verbesserung** | **~100x schneller** | **~97 % weniger Abfragen** |

### Optimierte Methoden {#optimized-methods}

Das Audit-Plugin umschließt die Bulk-Methoden des Basis-Repositories mit einer Batch-Audit-Protokollierung:

- `bulkCreate(inputs)` - Ein einzelnes Batch-INSERT für Audit-Einträge
- `bulkUpdate(updates)` - Batch-Abruf der alten Werte, Batch-Audit-INSERT
- `bulkDelete(ids)` - Batch-Prüfung vor dem Löschen (erfasst ebenfalls alte Werte), Batch-Audit-INSERT

:::warning{title="createMany / updateMany werden NICHT auditiert"}
`createMany()` und `updateMany()` werden vom **Timestamps-Plugin** hinzugefügt und schreiben direkt über den Executor – sie durchlaufen niemals die Audit-Wrapper und erzeugen daher keine Audit-Einträge. Verwenden Sie für auditierte Bulk-Schreibvorgänge `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`.
:::

### Gemeinsamer Zeilenabruf mit anderen Plugins (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

Der Abruf der alten Werte für `update()`, `delete()` und `bulkUpdate()` läuft
über den **Pro-Operation-Zeilencache** in `@kysera/core` und liest die Zeile
über die rohe Datenbank (Plugin-Interception umgangen). In Kombination mit `@kysera/rls`
setzt eine geschützte Mutation nun ein einziges gemeinsames Pre-Fetch-SELECT ab –
die Erfassung der `old_values` durch Audit und die Wert-Policy-Prüfung durch RLS
verwenden dieselbe Zeile wieder – statt eines SELECT pro Plugin. Der Cache ist exakt
auf einen Repository-Aufruf begrenzt und wird niemals über Aufrufe hinweg wiederverwendet.

Da Audit-Einträge nur geschrieben werden, wenn die Mutation tatsächlich erfolgreich war
(eine erfolgreiche Zeile hat zum Mutationszeitpunkt alle SQL-Einschränkungen – RLS-Filter,
Soft-Delete-Prädikat – erfüllt), ändert die Umstellung des Abrufs auf die rohe Datenbank
nicht, welche Einträge geschrieben werden. In Check-then-act-Race-Fenstern sind die
erfassten `old_values` nun das echte Vorabbild der Zeile statt `null`-bei-Filterung.

### Abdeckung von Soft-Delete-Operationen {#soft-delete-operation-coverage}

Wenn das Soft-Delete-Plugin dasselbe Repository erweitert (es läuft zuerst – höhere Priorität), umschließt das Audit-Plugin auch dessen Methoden:

| Methode                                  | Auditiert als |
| ---------------------------------------- | ------------- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`      |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`      |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`      |

Alte Werte für diese Einträge werden über einen Executor mit `includeDeleted`-Scope erfasst, sodass durch den Soft-Delete-Filter verborgene Zeilen (ein `restore`- oder `hardDelete`-Ziel) für den Audit-Eintrag weiterhin gelesen werden können – jedes andere Plugin (RLS, …) bleibt aktiv. Bei `softDelete(id)` und `restore(id)` läuft dieser Abruf ebenfalls über den Pro-Operation-Zeilencache: Die eigene Existenzprüfung von `restore()` beim Soft-Delete hat eine identische Sichtbarkeit und verwendet ihn wieder (ein gemeinsames SELECT statt zwei).

## Datenbankspezifische Plugins {#database-specific-plugins}

Für optimale Kompatibilität verwenden Sie das datenbankspezifische Audit-Plugin:

:::info{title="Automatische Dialekterkennung"}
Seit v0.8.7 erkennt `auditPlugin()` den Datenbankdialekt automatisch über `detectDialect()` aus `@kysera/core` und formatiert Zeitstempel für jede Datenbank passend. Die dialektspezifischen Varianten sind veraltet (deprecated).
:::

| Datenbank  | Plugin                       | Hinweise                                           |
| ---------- | ---------------------------- | -------------------------------------------------- |
| Alle       | `auditPlugin()`              | Erkennt Dialekt automatisch, formatiert Zeitstempel korrekt |
| PostgreSQL | ~~`auditPluginPostgreSQL()`~~ | **Veraltet** – verwenden Sie `auditPlugin()`      |
| MySQL      | ~~`auditPluginMySQL()`~~      | **Veraltet** – verwenden Sie `auditPlugin()`      |
| SQLite     | ~~`auditPluginSQLite()`~~     | **Veraltet** – verwenden Sie `auditPlugin()`      |

### Empfohlene Verwendung (Alle Datenbanken) {#recommended-usage-all-databases}

```typescript
import { auditPlugin } from '@kysera/audit'

// Works with PostgreSQL, MySQL, SQLite — dialect auto-detected
const plugins = [
  auditPlugin({
    getUserId: () => getCurrentUserId()
  })
]

const executor = await createExecutor(db, plugins)
```

### Veraltete datenbankspezifische Varianten {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
Alle datenbankspezifischen Plugins verwenden derzeit dieselbe Kernimplementierung mit datenbankgerechter Zeitstempelformatierung. Das generische `auditPlugin()` funktioniert ebenfalls über alle Datenbanken hinweg. Die datenbankspezifischen Varianten werden für zukünftige Optimierungen und explizite Typklarheit bereitgestellt.
:::

## Best Practices {#best-practices}

### 1. Audit-Tabelle von der Auditierung ausschließen {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Anfragekontext einbeziehen {#2-include-request-context}

```typescript
auditPlugin({
  getUserId: () => currentUser?.id,
  metadata: () => ({
    ip: request.ip,
    sessionId: session.id,
    userAgent: request.headers['user-agent']
  })
})
```

### 3. Große Audit-Tabellen partitionieren {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');
```

### 4. Alte Audit-Logs archivieren {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

## Siehe auch {#see-also}

- [@kysera/audit API-Referenz](/de/docs/api/audit)
- [Leitfaden zum Timestamps-Plugin](/de/docs/plugins/timestamps)
