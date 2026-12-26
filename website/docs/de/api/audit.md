---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "API-Referenz für das Audit-Logging-Plugin"
slug: "/de/docs/api/audit"
locale: "de"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

Audit-Logging-Plugin für Kysera – Verfolgen Sie automatisch alle Datenbankänderungen mit umfassendem Audit-Logging.

## Installation {#installation}

```bash
npm install @kysera/audit
```

## Übersicht {#overview}

| Kennzahl               | Wert                                                                              |
| ---------------------- | --------------------------------------------------------------------------------- |
| **Bundle-Größe**       | ~8 KB (minifiziert)                                                               |
| **Abhängigkeiten**     | @kysera/core                                                                      |
| **Peer-Abhängigkeiten** | @kysera/executor, kysely >=0.29.0, @kysera/repository (optional), zod (optional) |

## Exporte {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { auditPlugin } from './index'

// Deprecated aliases — each simply calls auditPlugin(), which auto-detects the dialect
/** @deprecated Use auditPlugin() instead */
export { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite }

// Types
export type {
  AuditOptions,
  AuditLogEntry,
  AuditFilters,
  AuditRepositoryExtensions,
  ParsedAuditLogEntry,
  AuditPaginationOptions,
  AuditTimestamp
}

// Schema (optional, requires Zod)
export { AuditOptionsSchema, type AuditOptionsSchemaType } from './schema'
```

| Export | Zweck |
| --- | --- |
| `AuditTimestamp` | Audit-Zeitstempel kann ein `Date` oder ein `string` sein |

## auditPlugin {#auditplugin}

Erstellt eine Instanz des Audit-Logging-Plugins.

<!-- doc-snippet: skip -->
```typescript
function auditPlugin(options?: AuditOptions): Plugin
```

### AuditOptions {#auditoptions}

```typescript
interface AuditOptions {
  /**
   * Name of the audit log table
   * @default 'audit_logs'
   */
  auditTable?: string

  /**
   * Name of the primary key column in tracked tables
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Capture old values on UPDATE/DELETE
   * The pre-mutation fetch reads the row via the raw db (v0.10+) and goes
   * through @kysera/core's per-operation row cache, so it is shared with
   * other plugins guarding the same call (e.g. RLS's policy fetch) — one
   * SELECT per operation instead of one per plugin
   * @default true
   */
  captureOldValues?: boolean

  /**
   * Capture new values on INSERT/UPDATE
   * @default true
   */
  captureNewValues?: boolean

  /**
   * Skip audit for system operations (migrations, seeds)
   * @default false
   */
  skipSystemOperations?: boolean

  /**
   * List of tables to audit (whitelist)
   * If not specified, all tables except excludeTables will be audited
   */
  tables?: string[]

  /**
   * List of tables to exclude from auditing (blacklist)
   */
  excludeTables?: string[]

  /**
   * Function to get the current user ID
   */
  getUserId?: () => string | null

  /**
   * Function to get the timestamp for audit entries.
   * By default the plugin stores formatTimestampForDb(new Date(), dialect) —
   * ISO 8601 for PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL.
   * A returned Date is formatted the same way; a returned string is stored as-is.
   */
  getTimestamp?: () => Date | string

  /**
   * Function to get additional metadata for audit entries
   */
  metadata?: () => Record<string, unknown>

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### Konfigurationsbeispiele {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { auditPlugin } from '@kysera/audit'

// Basic setup
const plugin = auditPlugin({
  getUserId: () => currentUser?.id
})

// Full setup with metadata
const plugin = auditPlugin({
  getUserId: () => currentUser?.id,
  captureOldValues: true,
  captureNewValues: true,
  metadata: () => ({
    ip: request.ip,
    userAgent: request.headers['user-agent'],
    requestId: request.id,
    sessionId: session?.id
  }),
  excludeTables: ['sessions', 'audit_logs']
})

// UUID primary keys
const plugin = auditPlugin({
  primaryKeyColumn: 'uuid',
  getUserId: () => currentUser?.uuid
})

// Only specific tables
const plugin = auditPlugin({
  tables: ['users', 'orders', 'payments'],
  getUserId: () => currentUser?.id
})

// Custom audit table name
const plugin = auditPlugin({
  auditTable: 'change_history',
  getUserId: () => currentUser?.id
})
```

## Repository-Methoden {#repository-methods}

Wenn ein Repository durch das Audit-Plugin erweitert wird, werden die folgenden Methoden hinzugefügt:

### AuditRepositoryExtensions-Interface {#auditrepositoryextensions-interface}

```typescript
interface AuditRepositoryExtensions<T> {
  /**
   * Get change history for an entity
   * Returns parsed entries with old_values/new_values as objects
   */
  getAuditHistory(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Alias for getAuditHistory
   */
  getAuditLogs(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Get a specific audit log entry by ID (raw, unparsed)
   */
  getAuditLog(auditId: number): Promise<AuditLogEntry | null>

  /**
   * Get all audit logs for this table with optional filters
   * Returns parsed entries with old_values/new_values as objects
   */
  getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>

  /**
   * Get all changes made by a specific user
   * Returns parsed entries with old_values/new_values as objects
   */
  getUserChanges(
    userId: string,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Restore entity to a previous state from an audit log
   */
  restoreFromAudit(auditId: number): Promise<T>
}
```

### getAuditHistory {#getaudithistory}

Ruft den Änderungsverlauf für eine bestimmte Entität ab.

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parameter:**

- `entityId` – Primärschlüssel der Entität
- `options.limit` – Maximale Anzahl an Einträgen
- `options.offset` – Anzahl der zu überspringenden Einträge

**Rückgabewert:** Array von geparsten Audit-Log-Einträgen, beginnend mit dem neuesten. Die Felder `old_values`, `new_values` und `metadata` akzeptieren JSON-Text oder vom Treiber dekodierte Objekte.

**Beispiel:**

<!-- doc-snippet: skip -->
```typescript
// Get full history
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Access changes - values are already parsed (no JSON.parse needed)
history.forEach(entry => {
  console.log(`${entry.operation} by ${entry.changed_by} at ${entry.changed_at}`)
  if (entry.old_values) {
    console.log('Before:', entry.old_values) // Already an object
  }
  if (entry.new_values) {
    console.log('After:', entry.new_values) // Already an object
  }
})
```

### getAuditLogs {#getauditlogs}

Alias für `getAuditHistory`.

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

Ruft einen bestimmten Audit-Log-Eintrag ab.

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**Parameter:**

- `auditId` – ID des Audit-Log-Eintrags

**Rückgabewert:** Der Audit-Log-Eintrag oder `null`

**Beispiel:**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

Ruft alle Audit-Logs für die Tabelle mit optionalen Filtern ab.

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**Parameter:**

- `filters` – Optionale Filter für die Abfrage

**Rückgabewert:** Array von geparsten Audit-Log-Einträgen, die den Filtern entsprechen

**Beispiel:**

```typescript
// Get all audit logs for the users table
const allLogs = await userRepo.getTableAuditLogs()

// Filter by operation type
const insertLogs = await userRepo.getTableAuditLogs({
  operation: 'INSERT'
})

// Filter by date range
const recentLogs = await userRepo.getTableAuditLogs({
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-01-31')
})

// Filter by user
const userLogs = await userRepo.getTableAuditLogs({
  userId: 'user-123'
})

// Combine multiple filters with pagination
const filteredLogs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  userId: 'admin',
  limit: 50,
  offset: 0
})
```

### getUserChanges {#getuserchanges}

Ruft alle Änderungen ab, die ein bestimmter Benutzer in dieser Tabelle vorgenommen hat.

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parameter:**

- `userId` – ID des Benutzers, dessen Änderungen abgerufen werden sollen (String)
- `options.limit` – Maximale Anzahl an Einträgen
- `options.offset` – Anzahl der zu überspringenden Einträge

**Rückgabewert:** Array von geparsten Audit-Log-Einträgen für den Benutzer

**Beispiel:**

```typescript
// Get all changes made by a specific user
const userChanges = await userRepo.getUserChanges('admin-user-id')

// With pagination
const recentChanges = await userRepo.getUserChanges('admin-user-id', {
  limit: 20,
  offset: 0
})

// Review what a user changed
userChanges.forEach(entry => {
  console.log(`${entry.operation} on entity ${entry.entity_id}`)
  console.log(`At: ${entry.changed_at}`)
})
```

### restoreFromAudit {#restorefromaudit}

Stellt eine Entität aus einem Audit-Log-Eintrag in einen früheren Zustand wieder her.

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**Parameter:**

- `auditId` – ID des Audit-Log-Eintrags, aus dem wiederhergestellt werden soll

**Rückgabewert:** Die wiederhergestellte Entität

**Verhalten nach Operationstyp:**

- `UPDATE`-Einträge — Die Entität wird auf die `old_values` des Eintrags zurückgesetzt, wodurch die Änderung rückgängig gemacht wird. Dies funktioniert selbst dann, wenn der Datensatz nach dem protokollierten Update per Soft-Delete gelöscht wurde. Die Wiederherstellung läuft über das auditierte `update()`, sodass dafür ein neuer Audit-Eintrag geschrieben wird.
- `DELETE`-Einträge — Die Entität wird aus `old_values` über das auditierte `create()` neu erstellt, was einen neuen INSERT-Eintrag aufzeichnet.
- `INSERT`-Einträge — Können nicht wiederhergestellt werden (die Entität existiert bereits); wirft `AuditRestoreError`.

**Wirft:**

- `NotFoundError` — Es existiert kein Audit-Log-Eintrag mit der angegebenen ID
- `AuditMissingValuesError` — Der Eintrag enthält keine `old_values` (oder sie können nicht geparst werden)
- `AuditRestoreError` — INSERT-Einträge, ein fehlender Primärschlüssel in `old_values` oder ein Repository ohne die erforderliche `create`/`update`-Methode

Alle drei Fehlerklassen werden von `@kysera/core` exportiert.

**Beispiel:**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

Struktur von Audit-Log-Einträgen.

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: string | null // JSON string
  new_values: string | null // JSON string
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON string
}
```

`operation` ist als einfaches `string` typisiert (es gibt keinen exportierten Typ `AuditOperation`); das Plugin schreibt die konventionellen Werte `'INSERT'`, `'UPDATE'` und `'DELETE'`.

## AuditFilters {#auditfilters}

Filter für die Abfrage von Audit-Logs.

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type ('INSERT', 'UPDATE', 'DELETE') */
  operation?: string
  /** Filter by user who made the change */
  userId?: string
  /** Filter changes from this date - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter changes until this date - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of entries to return */
  limit?: number
  /** Number of entries to skip */
  offset?: number
}
```

### ParsedAuditLogEntry {#parsedauditlogentry}

Die Abfragemethoden (`getAuditHistory`, `getAuditLogs`, `getTableAuditLogs`, `getUserChanges`) geben `ParsedAuditLogEntry[]` zurück, wobei `old_values`, `new_values` und `metadata` Objekte oder `null` sind – unabhängig davon, ob der Treiber JSON-Text oder dekodierte Objekte zurückgegeben hat.

```typescript
interface ParsedAuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: Record<string, unknown> | null  // Parsed from JSON
  new_values: Record<string, unknown> | null  // Parsed from JSON
  changed_by: string | null
  changed_at: Date | string
  metadata: Record<string, unknown> | null    // Parsed from JSON
}
```

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'

async function compareValues(repo: AuditRepositoryExtensions, userId: number) {
  const history = await repo.getAuditHistory(userId)
  // Values are already parsed. Never log private row contents.
  return history.map(entry => ({ before: entry.old_values, after: entry.new_values }))
}
```

**Hinweis** — `getAuditLog(auditId)` gibt die unverarbeitete Zeile zurück. Der Typ `AuditLogEntry` beschreibt die standardmäßigen Textspalten. Treiber können für native JSON-Spalten Objekte zurückgeben. Verwenden Sie die Verlaufsmethoden für konsistent geparste Werte.

### BigInt- und Date-Serialisierung {#bigint-and-date-serialization}

`old_values` und `new_values` werden als JSON gespeichert. Werte, die JSON nicht nativ darstellen kann, werden in einer getaggten Form geschrieben und von `restoreFromAudit()` transparent wiederhergestellt:

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

Bei der Wiederherstellung kommen getaggte Datumsangaben als `Date`-Objekte und getaggte BigInts als `bigint`-Werte zurück – anstatt zu Strings zu degradieren (`Date`) oder bei der Serialisierung einen Fehler zu werfen (`BigInt`).

## Automatisches Audit-Logging {#automatic-audit-logging}

Das Plugin protokolliert Änderungen für INSERT-, UPDATE- und DELETE-Operationen automatisch:

### Bei INSERT {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### Bei UPDATE {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### Bei DELETE {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## Funktionsweise {#how-it-works}

Das Plugin hat **keinen Query-Interceptor** — es arbeitet vollständig über den Hook `extendRepository()`. Wenn ein Repository erstellt wird, umschließt das Plugin dessen Mutationsmethoden (`create`, `update`, `delete`, deren Bulk-Varianten sowie die Soft-Delete-Methoden, falls vorhanden), sodass jeder Aufruf alte/neue Werte erfasst und einen Audit-Eintrag schreibt:

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async update(id, input) {
      const oldValues = await repo.findById(id) // capture old values
      const result = await originalUpdate(id, input)
      await insertAuditEntry({
        operation: 'UPDATE',
        old_values: oldValues,
        new_values: result
      })
      return result
    }
    // create/delete/bulk methods are wrapped the same way
  }
}
```

Da das Plugin Repository-Methoden umschließt, statt Abfragen abzufangen, werden Mutationen, die direkt über den Executor oder den DAL ausgeführt werden (`executor.updateTable(...)`, rohe Kysely-Abfragen), **nicht** auditiert — nur Repository-Methoden werden erfasst.

## Verwendung mit dem Plugin-Container {#usage-with-plugin-container}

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

## Datenbankspezifische Plugins (Veraltet) {#database-specific-plugins-deprecated}

:::warning{title="Veraltet"}
Seit v0.8.7 erkennt `auditPlugin()` den Dialekt automatisch und formatiert Zeitstempel korrekt. Verwenden Sie `auditPlugin()` für alle Datenbanken. `auditPluginPostgreSQL`, `auditPluginMySQL` und `auditPluginSQLite` sind dünne Aliase, die lediglich `auditPlugin()` aufrufen – sie enthalten kein eigenes dialektspezifisches Verhalten.
:::

```typescript
// Recommended: works with all databases
import { auditPlugin } from '@kysera/audit'

// @deprecated — aliases of auditPlugin(), kept for backwards compatibility
import { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite } from '@kysera/audit'

const orm = await createORM(db, [
  auditPluginPostgreSQL({
    getUserId: () => currentUser?.id
  })
])
```

## Datenbankschema {#database-schema}

:::info{title="Automatische Tabellenerstellung"}
Während `onInit` prüft das Plugin `auditTable` (Standardwert `audit_logs`). Bestehende Tabellen lässt es unverändert. Für eine fehlende Tabelle erstellt es einen generierten Integer-Primärschlüssel (`GENERATED BY DEFAULT AS IDENTITY` unter PostgreSQL, `AUTO_INCREMENT` unter MySQL) und `TEXT`-Spalten für die Audit-Felder. Es erstellt keine sekundären Indizes.

Initialisieren Sie das Plugin unter MySQL auf der Datenbank, **bevor Sie eine Transaktion öffnen**, oder erstellen Sie die Tabelle in einer Migration. DDL-Anweisungen in MySQL schließen ausstehende Schreibvorgänge implizit ab (Commit). Eine Initialisierung innerhalb einer Transaktion verweigert das Erstellen einer fehlenden Tabelle und akzeptiert eine bestehende.
:::

Verwenden Sie eines dieser optionalen Migrationsschemata für native JSON-Spalten oder Indizes. Wählen Sie einen abweichenden Namen für `auditTable`, falls Ihre Anwendung bereits über ein anderes `audit_logs`-Schema verfügt.

```sql
-- PostgreSQL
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

-- MySQL
CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSON,
  new_values JSON,
  changed_by VARCHAR(255),
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSON
);

-- SQLite
CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  old_values TEXT,
  new_values TEXT,
  changed_by TEXT,
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata TEXT
);
```

## Transaktionsunterstützung {#transaction-support}

Audit-Logs berücksichtigen Transaktionen:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Atomare Audit-Einträge (v0.9) {#atomic-audit-entries-v09}

Seit v0.9 werden Mutationen auf dem **Root-Executor** (außerhalb einer Transaktion) über eine implizite Transaktion neu verteilt, sodass die Mutation und ihr Audit-Eintrag gemeinsam committed oder zurückgerollt werden. Kann das Repository nicht erneut an eine Transaktion gebunden werden (z. B. benutzerdefinierte Repository-Formen ohne `withTransaction`), greift das Plugin auf sequenzielle Best-Effort-Schreibvorgänge zurück — die Mutation wird zuerst committed und der Audit-Eintrag danach geschrieben. Innerhalb einer expliziten Transaktion nehmen einfach beide Schreibvorgänge daran teil, und der Aufrufer steuert die Atomizität.

## Optimierung von Bulk-Operationen {#bulk-operation-optimization}

Das Audit-Plugin optimiert Bulk-Operationen:

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])

// Execution:
// 1 query to fetch old values (SELECT ... WHERE id IN (1, 2, 3))
// 1 query to update
// 1 query to insert audit logs (bulk insert)
```

## TypeScript-Typen {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

Das Paket exportiert keinen Typ `AuditRepository` — kombinieren Sie stattdessen das Interface `AuditRepositoryExtensions<T>` mit Ihrem Repository-Typ:

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'
import type { Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

type User = Database['users']
type AuditedUserRepo = Repository<User, Database> & AuditRepositoryExtensions<User>

function getHistory(users: AuditedUserRepo, id: number) {
  return users.getAuditHistory(id)
}
```

### AuditLogEntry {#auditlogentry-1}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string // 'INSERT' | 'UPDATE' | 'DELETE' by convention
  old_values: string | null
  new_values: string | null
  changed_by: string | null
  changed_at: string
  metadata: string | null
}
```

## Best Practices {#best-practices}

### 1. Audit-Tabelle vom Auditing ausschließen {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Request-Kontext einbeziehen {#2-include-request-context}

```typescript
auditPlugin({
  getUserId: () => currentUser?.id,
  metadata: () => ({
    ip: request.ip,
    sessionId: session.id,
    userAgent: request.headers['user-agent'],
    requestId: request.id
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

CREATE TABLE audit_logs_2024_q2 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-04-01') TO ('2024-07-01');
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

### 5. Indizes für häufige Abfragen verwenden {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## Performance-Aspekte {#performance-considerations}

### Speicherverwaltung {#memory-management}

- Alte/neue Werte werden pro Operation erfasst
- Verwenden Sie `captureOldValues: false`, wenn diese nicht benötigt werden
- Verwenden Sie `captureNewValues: false`, wenn diese nicht benötigt werden

### Abfrageoptimierung {#query-optimization}

- Bulk-Operationen verwenden einzelne Abfragen für alte Werte
- Audit-Einträge werden per Bulk-Insert eingefügt
- Indizes auf `(table_name, entity_id)` sind unerlässlich

### Speicherwachstum {#storage-growth}

- Audit-Logs wachsen mit jeder Änderung
- Planen Sie eine Archivierung oder Partitionierung ein
- Ziehen Sie TTL-Richtlinien für alte Einträge in Betracht

## Kombination mit anderen Plugins {#combining-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Auto timestamps
  softDeletePlugin(), // Soft delete (audited)
  auditPlugin({
    // Comprehensive audit
    getUserId: () => currentUser?.id,
    excludeTables: ['audit_logs']
  })
])

// All plugins work together:
// - Soft delete creates audit entry
// - Timestamps are included in audit values
```

### Abdeckung von Soft-Delete {#soft-delete-coverage}

Wenn das Soft-Delete-Plugin zusammen mit Audit installiert ist, werden dessen Methoden ebenfalls auditiert:

- `softDelete()` und `restore()` (sowie `softDeleteMany()` / `restoreMany()`) werden als `UPDATE`-Einträge aufgezeichnet — sie sind Zustandsübergänge in der Spalte `deleted_at`
- `hardDelete()` und `hardDeleteMany()` werden als `DELETE`-Einträge aufgezeichnet
- Alte Werte werden über einen mit `includeDeleted` gescopeten Executor abgerufen, sodass Einträge selbst dann vollständig sind, wenn die Zielzeile bereits per Soft-Delete gelöscht wurde (z. B. bei einem `restore()` oder `hardDelete()` einer nicht sichtbaren Zeile)

## Schema-Validierung (Optional) {#schema-validation-optional}

Das Audit-Plugin bietet optionale Zod-Schemas zur Konfigurationsvalidierung. Dies ist nützlich für CLI-Tools, das Parsen von Konfigurationsdateien und die Validierung zur Laufzeit.

:::info{title="Separater Export"}
Schemas werden über `@kysera/audit/schema` exportiert, um Zod als optionale Abhängigkeit zu belassen. Der Hauptexport `@kysera/audit` funktioniert auch ohne installiertes Zod.
:::

### AuditOptionsSchema {#auditoptionsschema}

Zod-Schema zur Validierung der Konfiguration `AuditOptions`.

```typescript standalone
import { AuditOptionsSchema } from '@kysera/audit/schema'

// Validate configuration
const result = AuditOptionsSchema.safeParse({
  auditTable: 'audit_logs',
  captureOldValues: true,
  captureNewValues: true,
  excludeTables: ['migrations', 'sessions']
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Schema-Felder {#schema-fields}

```typescript
const AuditOptionsSchema = z.object({
  auditTable: z.string().optional(),
  primaryKeyColumn: z.string().optional(),
  captureOldValues: z.boolean().optional(),
  captureNewValues: z.boolean().optional(),
  skipSystemOperations: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getUserId: z.function().optional(),
  getTimestamp: z.function().optional(),
  metadata: z.function().optional()
})
```

### Typinferenz {#type-inference}

```typescript standalone
import { AuditOptionsSchema, type AuditOptionsSchemaType } from '@kysera/audit/schema'

// Type inferred from schema
type Options = AuditOptionsSchemaType

// Same as AuditOptions interface
const config: Options = {
  auditTable: 'change_history',
  captureOldValues: true
}
```

## Siehe auch {#see-also}

- [Leitfaden zum Audit-Plugin](/de/docs/plugins/audit)
- [@kysera/repository](/de/docs/api/repository)
- [@kysera/soft-delete](/de/docs/api/soft-delete)
