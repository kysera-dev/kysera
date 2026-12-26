---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "Riferimento API del plugin di audit logging"
slug: "/it/docs/api/audit"
locale: "it"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

Plugin di audit logging per Kysera - Traccia automaticamente tutte le modifiche al database con un audit logging completo.

## Installazione {#installation}

```bash
npm install @kysera/audit
```

## Panoramica {#overview}

| Metrica               | Valore                                                                            |
| --------------------- | --------------------------------------------------------------------------------- |
| **Dimensione bundle** | ~8 KB (minificato)                                                                |
| **Dipendenze**        | @kysera/core                                                                      |
| **Peer Dependencies** | @kysera/executor, kysely >=0.29.0, @kysera/repository (opzionale), zod (opzionale) |

## Esportazioni {#exports}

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

| Esportazione | Scopo |
| --- | --- |
| `AuditTimestamp` | Il timestamp di audit può essere un `Date` o una stringa |

## auditPlugin {#auditplugin}

Crea un'istanza del plugin di audit logging.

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

### Esempi di configurazione {#configuration-examples}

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

## Metodi del repository {#repository-methods}

Quando un repository viene esteso dal plugin di audit, vengono aggiunti i seguenti metodi:

### Interfaccia AuditRepositoryExtensions {#auditrepositoryextensions-interface}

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

Ottiene la cronologia delle modifiche per una specifica entità.

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parametri:**

- `entityId` - Chiave primaria dell'entità
- `options.limit` - Numero massimo di voci
- `options.offset` - Numero di voci da saltare

**Restituisce:** Array di voci del log di audit analizzate, dalla più recente alla meno recente. I campi `old_values`, `new_values` e `metadata` accettano testo JSON o oggetti decodificati dal driver.

**Esempio:**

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

Alias per `getAuditHistory`.

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

Ottiene una specifica voce del log di audit.

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**Parametri:**

- `auditId` - ID della voce del log di audit

**Restituisce:** La voce del log di audit o `null`

**Esempio:**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

Ottiene tutti i log di audit per la tabella con filtri opzionali.

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**Parametri:**

- `filters` - Filtri opzionali per la query

**Restituisce:** Array di voci del log di audit analizzate corrispondenti ai filtri

**Esempio:**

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

Ottiene tutte le modifiche effettuate da uno specifico utente in questa tabella.

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parametri:**

- `userId` - ID dell'utente di cui recuperare le modifiche (stringa)
- `options.limit` - Numero massimo di voci
- `options.offset` - Numero di voci da saltare

**Restituisce:** Array di voci del log di audit analizzate per l'utente

**Esempio:**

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

Ripristina un'entità a uno stato precedente a partire da una voce del log di audit.

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**Parametri:**

- `auditId` - ID della voce del log di audit da cui ripristinare

**Restituisce:** L'entità ripristinata

**Comportamento per tipo di operazione:**

- Voci `UPDATE` — l'entità viene aggiornata tornando ai `old_values` della voce, annullando la modifica. Funziona anche se la riga è stata eliminata con soft-delete dopo l'aggiornamento sottoposto ad audit. Il ripristino passa attraverso il metodo sottoposto ad audit `update()`, quindi viene scritta una nuova voce di audit.
- Voci `DELETE` — l'entità viene ricreata da `old_values` tramite il metodo sottoposto ad audit `create()`, che registra una nuova voce INSERT.
- Voci `INSERT` — non possono essere ripristinate (l'entità esiste già); lancia `AuditRestoreError`.

**Eccezioni:**

- `NotFoundError` — non esiste alcuna voce del log di audit con l'ID specificato
- `AuditMissingValuesError` — la voce non ha `old_values` (o non possono essere analizzati)
- `AuditRestoreError` — voci INSERT, chiave primaria mancante in `old_values`, oppure un repository privo del metodo `create`/`update` necessario

Tutte e tre le classi di errore sono esportate da `@kysera/core`.

**Esempio:**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

Struttura delle voci del log di audit.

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

`operation` è tipizzato come un semplice `string` (non esiste un tipo `AuditOperation` esportato); il plugin scrive i valori convenzionali `'INSERT'`, `'UPDATE'` e `'DELETE'`.

## AuditFilters {#auditfilters}

Filtri per interrogare i log di audit.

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

I metodi di query (`getAuditHistory`, `getAuditLogs`, `getTableAuditLogs`, `getUserChanges`) restituiscono `ParsedAuditLogEntry[]` in cui `old_values`, `new_values` e `metadata` sono oggetti o `null`, indipendentemente dal fatto che il driver abbia restituito testo JSON o oggetti decodificati.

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

**Nota** — `getAuditLog(auditId)` restituisce la riga grezza. Il tipo `AuditLogEntry` descrive le colonne di testo predefinite. I driver possono restituire oggetti per le colonne JSON native. Usa i metodi della cronologia per ottenere valori analizzati in modo coerente.

### Serializzazione di BigInt e Date {#bigint-and-date-serialization}

`old_values` e `new_values` vengono archiviati come JSON. I valori che JSON non può rappresentare nativamente vengono scritti in una forma con tag e ripristinati in modo trasparente da `restoreFromAudit()`:

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

Al momento del ripristino, le date con tag tornano come oggetti `Date` e i bigint con tag come valori `bigint` — invece di degradare a stringhe (Date) o lanciare un errore durante la serializzazione (BigInt).

## Registrazione automatica dell'audit {#automatic-audit-logging}

Il plugin registra automaticamente le modifiche per le operazioni INSERT, UPDATE e DELETE:

### Su INSERT {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### Su UPDATE {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### Su DELETE {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## Come funziona {#how-it-works}

Il plugin **non ha alcun query interceptor** — funziona interamente tramite l'hook `extendRepository()`. Quando viene creato un repository, il plugin avvolge i suoi metodi di mutazione (`create`, `update`, `delete`, le relative varianti bulk e i metodi di soft-delete quando presenti) in modo che ogni chiamata acquisisca i valori precedenti/nuovi e scriva una voce di audit:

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

Poiché il plugin avvolge i metodi del repository anziché intercettare le query, le mutazioni eseguite direttamente tramite l'executor o il DAL (`executor.updateTable(...)`, query Kysely grezze) **non** vengono sottoposte ad audit — solo i metodi del repository lo sono.

## Utilizzo con il container dei plugin {#usage-with-plugin-container}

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

## Plugin specifici per database (Deprecati) {#database-specific-plugins-deprecated}

:::warning{title="Deprecato"}
Dalla v0.8.7, `auditPlugin()` rileva automaticamente il dialetto e formatta correttamente i timestamp. Usa `auditPlugin()` per tutti i database. `auditPluginPostgreSQL`, `auditPluginMySQL` e `auditPluginSQLite` sono semplici alias che si limitano a chiamare `auditPlugin()` — non contengono alcun comportamento specifico per il dialetto.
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

## Schema del database {#database-schema}

:::info{title="Creazione automatica della tabella"}
Durante `onInit`, il plugin verifica `auditTable` (predefinito `audit_logs`). Lascia invariate le tabelle esistenti. Se una tabella manca, crea una chiave primaria intera generata (`GENERATED BY DEFAULT AS IDENTITY` su PostgreSQL, `AUTO_INCREMENT` su MySQL) e colonne `TEXT` per i campi di audit. Non crea indici secondari.

Su MySQL, inizializza il plugin sul database **prima di aprire una transazione**, oppure crea la tabella in una migrazione. Il DDL di MySQL esegue implicitamente il commit delle scritture in sospeso. L'inizializzazione all'interno di una transazione rifiuta di creare una tabella mancante e accetta solo una tabella esistente.
:::

Usa uno di questi schemi di migrazione opzionali per colonne JSON native o indici. Scegli un valore distinto per `auditTable` se la tua applicazione ha già uno schema `audit_logs` diverso.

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

## Supporto alle transazioni {#transaction-support}

I log di audit sono transaction-aware:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Voci di audit atomiche (v0.9) {#atomic-audit-entries-v09}

Dalla v0.9, le mutazioni sull'**executor root** (al di fuori di qualsiasi transazione) vengono re-inviate tramite una transazione implicita, in modo che la mutazione e la relativa voce di audit eseguano il commit o il rollback insieme. Se il repository non può essere riassociato a una transazione (ad es. forme di repository personalizzate senza `withTransaction`), il plugin ripiega su scritture sequenziali best-effort — la mutazione esegue prima il commit e la voce di audit viene scritta successivamente. All'interno di una transazione esplicita, entrambe le scritture si uniscono semplicemente ad essa e il chiamante controlla l'atomicità.

## Ottimizzazione delle operazioni bulk {#bulk-operation-optimization}

Il plugin di audit ottimizza le operazioni bulk:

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

## Tipi TypeScript {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

Il pacchetto non esporta un tipo `AuditRepository` — componi invece l'interfaccia `AuditRepositoryExtensions<T>` con il tipo del tuo repository:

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

## Best practice {#best-practices}

### 1. Escludere la tabella di audit dall'auditing {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Includere il contesto della richiesta {#2-include-request-context}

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

### 3. Partizionare tabelle di audit di grandi dimensioni {#3-partition-large-audit-tables}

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

### 4. Archiviare i vecchi log di audit {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

### 5. Usare indici per le query comuni {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## Considerazioni sulle prestazioni {#performance-considerations}

### Gestione della memoria {#memory-management}

- I valori precedenti/nuovi vengono acquisiti per ogni operazione
- Usa `captureOldValues: false` se non necessario
- Usa `captureNewValues: false` se non necessario

### Ottimizzazione delle query {#query-optimization}

- Le operazioni bulk usano singole query per i valori precedenti
- Le voci di audit vengono inserite in bulk
- Gli indici su `(table_name, entity_id)` sono essenziali

### Crescita dello storage {#storage-growth}

- I log di audit crescono a ogni modifica
- Pianifica l'archiviazione o il partizionamento
- Valuta policy TTL per le vecchie voci

## Combinazione con altri plugin {#combining-with-other-plugins}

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

### Copertura del soft-delete {#soft-delete-coverage}

Quando il plugin soft-delete è installato insieme ad audit, anche i suoi metodi vengono sottoposti ad audit:

- `softDelete()` e `restore()` (oltre a `softDeleteMany()` / `restoreMany()`) vengono registrati come voci `UPDATE` — sono transizioni di stato sulla colonna `deleted_at`
- `hardDelete()` e `hardDeleteMany()` vengono registrati come voci `DELETE`
- I valori precedenti vengono recuperati tramite un executor con scope `includeDeleted`, quindi le voci sono complete anche quando la riga di destinazione è già stata eliminata con soft-delete (ad es. un `restore()` o `hardDelete()` di una riga non visibile)

## Validazione dello schema (opzionale) {#schema-validation-optional}

Il plugin di audit fornisce schemi Zod opzionali per la validazione della configurazione. Questo è utile per strumenti CLI, parsing di file di configurazione e validazione a runtime.

:::info{title="Esportazione separata"}
Gli schemi sono esportati da `@kysera/audit/schema` per mantenere Zod come dipendenza opzionale. L'esportazione principale `@kysera/audit` funziona senza Zod installato.
:::

### AuditOptionsSchema {#auditoptionsschema}

Schema Zod per validare la configurazione `AuditOptions`.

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

### Campi dello schema {#schema-fields}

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

### Inferenza dei tipi {#type-inference}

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

## Vedi anche {#see-also}

- [Guida al plugin Audit](/it/docs/plugins/audit)
- [@kysera/repository](/it/docs/api/repository)
- [@kysera/soft-delete](/it/docs/api/soft-delete)
