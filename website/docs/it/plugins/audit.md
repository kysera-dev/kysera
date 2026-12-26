---
title: "Audit"
description: "Plugin di audit logging per Kysera"
slug: "/it/docs/plugins/audit"
locale: "it"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# Plugin Audit {#audit-plugin}

Traccia automaticamente le modifiche al database con un audit logging completo. Questo è un **plugin a livello di repository**: funziona incapsulando i metodi di mutazione del repository tramite `extendRepository()` e non utilizza un interceptor delle query — vengono registrate nell'audit solo le mutazioni eseguite tramite i repository.

## Installazione {#installation}

```bash
npm install @kysera/audit
```

## Utilizzo di base {#basic-usage}

### Con il pattern Repository {#with-repository-pattern}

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

### Le scritture dirette sull'executor NON sono sottoposte ad audit {#direct-executor-writes-are-not-audited}

Il plugin non dispone di alcun hook `interceptQuery` — l'auditing avviene esclusivamente nei wrapper dei metodi del repository. Una scrittura eseguita direttamente sull'executor (o tramite una mutazione DAL) viene eseguita normalmente ma **non produce alcuna voce nel log di audit**. Questo avviene in modo silenzioso: nulla fallisce, la riga semplicemente non compare mai nella traccia di audit.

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
Se è fondamentale avere una traccia di audit completa, instrada **ogni mutazione** attraverso un repository e riserva l'uso diretto dell'executor o del DAL alle sole letture.
:::

## Configurazione {#configuration}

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

### Esempi di configurazione {#configuration-examples}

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

## Struttura del log di audit {#audit-log-structure}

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

## Metodi aggiunti {#added-methods}

| Metodo                                | Descrizione                                         | Restituisce              |
| ------------------------------------- | --------------------------------------------------- | ------------------------ |
| `getAuditHistory(entityId, options?)` | Ottiene la cronologia delle modifiche per un'entità | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | Alias di getAuditHistory                            | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | Ottiene una specifica voce del log di audit (grezza) | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | Esegue query sui log di audit della tabella con filtri | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | Modifiche apportate da un utente alla tabella di questo repository | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | Ripristina l'entità allo stato precedente           | `T`                      |

:::info{title="Analizzati vs Grezzi"}
I metodi di cronologia restituiscono `ParsedAuditLogEntry[]`. Accettano sia testo JSON sia oggetti decodificati dal driver del database. `restoreFromAudit()` ripristina date con tag e big integer in entrambi i formati. `getAuditLog()` restituisce la riga grezza, con stringhe per le colonne di testo predefinite o valori specifici del driver per le colonne JSON native.
:::

## Query sui log di audit {#querying-audit-logs}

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

### Query a livello di tabella {#table-wide-queries}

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

### Tracciamento dell'attività utente {#user-activity-tracking}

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

### Tipi di filtro {#filter-types}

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

## Ripristino dall'audit {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

Ciò che accade dipende dall'operazione registrata nella voce di audit:

| Operazione registrata | Comportamento del ripristino                                           |
| --------------------- | ---------------------------------------------------------------------- |
| `UPDATE`              | Riporta l'entità a `old_values` tramite un aggiornamento sottoposto ad audit. Funziona anche se la riga è stata eliminata tramite soft-delete dopo la modifica registrata — l'aggiornamento viene rieseguito tramite un executor con ambito `includeDeleted`. |
| `DELETE`              | Ricrea l'entità a partire da `old_values` tramite una creazione sottoposta ad audit. |
| `INSERT`              | Lancia `AuditRestoreError` — l'entità esiste già; non esiste uno stato precedente a cui tornare. |

Il ripristino passa attraverso il percorso di creazione/aggiornamento sottoposto ad audit, quindi produce una nuova voce di audit ed è atomico come qualsiasi altra mutazione.

## Schema del database {#database-schema}

Durante `onInit`, il plugin controlla `auditTable` (predefinito `audit_logs`). Lascia invariate le tabelle esistenti. Se la tabella manca, crea una chiave primaria intera generata (`GENERATED BY DEFAULT AS IDENTITY` su PostgreSQL, `AUTO_INCREMENT` su MySQL) e colonne `TEXT` per i campi di audit. Non crea indici secondari.

Su MySQL, inizializza il plugin sul database **prima di aprire una transazione**, oppure crea la tabella in una migrazione. Il DDL di MySQL esegue il commit implicito delle scritture in sospeso. L'inizializzazione all'interno di una transazione rifiuta di creare una tabella mancante e accetta una tabella esistente.

Creare manualmente la tabella è facoltativo — fallo quando desideri tipi nativi del database (ad es. `JSONB` su PostgreSQL) o quando il tuo sistema di migrazione deve gestire lo schema:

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

## Supporto alle transazioni {#transaction-support}

I log di audit sono consapevoli delle transazioni:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Atomicità al di fuori delle transazioni esplicite {#atomicity-outside-explicit-transactions}

Quando una mutazione viene eseguita sull'**executor radice** (nessuna transazione aperta), il plugin la re-invia all'interno di una transazione implicita riapplicando l'intera catena di plugin, in modo che la mutazione e la relativa voce di audit eseguano il commit o il rollback **insieme**.

- **All'interno di una transazione esplicita**: il chiamante controlla già l'atomicità — la mutazione e la voce di audit vengono scritte nella stessa transazione.
- **Transazione implicita non disponibile** (ad es. il repository non può essere ricostruito su una transazione): il plugin ricorre al logging sequenziale best-effort — prima la mutazione, poi la voce di audit.

## Ottimizzazione delle operazioni bulk {#bulk-operation-optimization}

:::tip{title="Ottimizzazioni delle prestazioni (v0.7.3)"}
Il plugin di audit include significative ottimizzazioni delle prestazioni per le operazioni batch, raggiungendo un'esecuzione **~100x più veloce** per batch di grandi dimensioni rispetto alle implementazioni naive.
:::

Il plugin di audit ottimizza le operazioni bulk utilizzando un INSERT batch per tutte le voci di audit:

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

### Confronto delle prestazioni {#performance-comparison}

| Approccio | 100 record | Numero di query |
| --------- | ---------- | --------------- |
| **Vecchio (N+1)** | 100 query INSERT | ~102 query |
| **Nuovo (batch)** | 1 INSERT batch | ~3 query |
| **Miglioramento** | **~100x più veloce** | **~97% di query in meno** |

### Metodi ottimizzati {#optimized-methods}

Il plugin di audit incapsula i metodi bulk del repository base con il logging di audit batch:

- `bulkCreate(inputs)` - Singolo INSERT batch per le voci di audit
- `bulkUpdate(updates)` - Recupero batch dei vecchi valori, INSERT batch per l'audit
- `bulkDelete(ids)` - Verifica batch pre-eliminazione (acquisisce anche i vecchi valori), INSERT batch per l'audit

:::warning{title="createMany / updateMany NON sono sottoposti ad audit"}
`createMany()` e `updateMany()` sono aggiunti dal **plugin timestamps** e scrivono direttamente tramite l'executor — non passano mai attraverso i wrapper di audit, quindi non producono voci di audit. Per scritture bulk sottoposte ad audit, usa `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`.
:::

### Recupero condiviso della riga con altri plugin (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

Il recupero dei vecchi valori per `update()`, `delete()` e `bulkUpdate()` passa
attraverso la **cache di riga per singola operazione** in `@kysera/core` e legge la riga
tramite il db grezzo (intercettazione dei plugin bypassata). Impilato con `@kysera/rls`,
una mutazione protetta ora emette una singola SELECT di pre-lettura condivisa — l'acquisizione
dei vecchi valori dell'audit e il controllo della policy sui valori di RLS riutilizzano la stessa riga — invece
di una SELECT per plugin. La cache ha visibilità limitata a esattamente una chiamata al repository
e non viene mai riutilizzata tra chiamate diverse.

Poiché le voci di audit vengono scritte solo quando la mutazione ha effettivamente avuto successo
(una riga che ha avuto successo soddisfaceva ogni restrizione a livello SQL — filtri RLS,
predicato soft-delete — al momento della mutazione), spostare la lettura sul db grezzo
non modifica quali voci vengono scritte. Nelle finestre di race condition check-then-act, i
valori `old_values` acquisiti rappresentano ora la vera pre-immagine della riga anziché
`null` quando filtrati.

### Copertura delle operazioni di soft-delete {#soft-delete-operation-coverage}

Quando il plugin soft-delete estende lo stesso repository (viene eseguito per primo — priorità più alta), il plugin di audit incapsula anche i suoi metodi:

| Metodo                                   | Registrato come |
| ---------------------------------------- | --------------- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`        |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`        |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`        |

I vecchi valori per queste voci vengono acquisiti tramite un executor con ambito `includeDeleted`, in modo che le righe nascoste dal filtro soft-delete (destinatarie di un ripristino o di un'eliminazione definitiva) possano comunque essere lette per la voce di audit — ogni altro plugin (RLS, ...) rimane attivo. Per `softDelete(id)` e `restore(id)` questa lettura passa anche attraverso la cache di riga per singola operazione: la sonda di esistenza di `restore()` del plugin soft-delete ha visibilità identica e la riutilizza (una SELECT condivisa invece di due).

## Plugin specifici per database {#database-specific-plugins}

Per una compatibilità ottimale, utilizza il plugin di audit specifico per il database:

:::info{title="Rilevamento automatico del dialetto"}
Dalla v0.8.7, `auditPlugin()` rileva automaticamente il dialetto del database tramite `detectDialect()` da `@kysera/core` e formatta i timestamp in modo appropriato per ciascun database. Le varianti specifiche per dialetto sono deprecate.
:::

| Database   | Plugin                         | Note                                                     |
| ---------- | ------------------------------ | -------------------------------------------------------- |
| Tutti      | `auditPlugin()`                | Rileva automaticamente il dialetto, formatta correttamente i timestamp |
| PostgreSQL | ~~`auditPluginPostgreSQL()`~~ | **Deprecato** — usa `auditPlugin()`                      |
| MySQL      | ~~`auditPluginMySQL()`~~      | **Deprecato** — usa `auditPlugin()`                      |
| SQLite     | ~~`auditPluginSQLite()`~~     | **Deprecato** — usa `auditPlugin()`                      |

### Utilizzo consigliato (tutti i database) {#recommended-usage-all-databases}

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

### Varianti specifiche per database deprecate {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
Tutti i plugin specifici per database utilizzano attualmente la stessa implementazione di base con una formattazione dei timestamp adatta al database. Anche il generico `auditPlugin()` funziona su tutti i database. Le varianti specifiche per database sono fornite per future ottimizzazioni e chiarezza esplicita dei tipi.
:::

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
    userAgent: request.headers['user-agent']
  })
})
```

### 3. Partizionare le tabelle di audit di grandi dimensioni {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');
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

## Vedi anche {#see-also}

- [Riferimento API @kysera/audit](/it/docs/api/audit)
- [Guida al plugin Timestamps](/it/docs/plugins/timestamps)
