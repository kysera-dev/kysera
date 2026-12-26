---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "Référence de l'API du plugin de journalisation d'audit"
slug: "/fr/docs/api/audit"
locale: "fr"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

Plugin de journalisation d'audit pour Kysera - Suivez automatiquement toutes les modifications en base de données grâce à une journalisation d'audit complète.

## Installation {#installation}

```bash
npm install @kysera/audit
```

## Vue d'ensemble {#overview}

| Métrique                | Valeur                                                                                 |
| ----------------------- | -------------------------------------------------------------------------------------- |
| **Taille du bundle**    | ~8 Ko (minifié)                                                                        |
| **Dépendances**         | @kysera/core                                                                           |
| **Dépendances paires**  | @kysera/executor, kysely >=0.29.0, @kysera/repository (optionnel), zod (optionnel)     |

## Exports {#exports}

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

| Export | Rôle |
| --- | --- |
| `AuditTimestamp` | Un horodatage d'audit peut être un objet Date ou une chaîne de caractères |

## auditPlugin {#auditplugin}

Crée une instance du plugin de journalisation d'audit.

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

### Exemples de configuration {#configuration-examples}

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

## Méthodes du repository {#repository-methods}

Lorsqu'un repository est étendu par le plugin d'audit, les méthodes suivantes lui sont ajoutées :

### Interface AuditRepositoryExtensions {#auditrepositoryextensions-interface}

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

Récupère l'historique des modifications pour une entité spécifique.

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Paramètres :**

- `entityId` - Clé primaire de l'entité
- `options.limit` - Nombre maximal d'entrées
- `options.offset` - Nombre d'entrées à ignorer

**Retourne :** Un tableau d'entrées de journal d'audit analysées, de la plus récente à la plus ancienne. Les champs `old_values`, `new_values` et `metadata` acceptent du texte JSON ou des objets décodés par le pilote.

**Exemple :**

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

Alias de `getAuditHistory`.

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

Récupère une entrée spécifique du journal d'audit.

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**Paramètres :**

- `auditId` - Identifiant de l'entrée du journal d'audit

**Retourne :** L'entrée du journal d'audit ou `null`

**Exemple :**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

Récupère tous les journaux d'audit de la table avec des filtres optionnels.

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**Paramètres :**

- `filters` - Filtres optionnels pour la requête

**Retourne :** Un tableau d'entrées de journal d'audit analysées correspondant aux filtres

**Exemple :**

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

Récupère toutes les modifications effectuées par un utilisateur spécifique sur cette table.

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Paramètres :**

- `userId` - Identifiant de l'utilisateur dont on souhaite récupérer les modifications (`string`)
- `options.limit` - Nombre maximal d'entrées
- `options.offset` - Nombre d'entrées à ignorer

**Retourne :** Un tableau d'entrées de journal d'audit analysées pour cet utilisateur

**Exemple :**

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

Restaure une entité dans un état précédent à partir d'une entrée du journal d'audit.

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**Paramètres :**

- `auditId` - Identifiant de l'entrée du journal d'audit à partir de laquelle restaurer

**Retourne :** L'entité restaurée

**Comportement selon le type d'opération :**

- Entrées `UPDATE` — l'entité est mise à jour vers les `old_values` de l'entrée, annulant ainsi la modification. Cela fonctionne même si la ligne a fait l'objet d'une suppression logique (`soft delete`) après la mise à jour auditée. La restauration passe par la méthode auditée `update()`, ce qui écrit une nouvelle entrée d'audit.
- Entrées `DELETE` — l'entité est recréée à partir de `old_values` via la méthode auditée `create()`, ce qui enregistre une nouvelle entrée INSERT.
- Entrées `INSERT` — ne peuvent pas être restaurées (l'entité existe déjà) ; lève `AuditRestoreError`.

**Exceptions levées :**

- `NotFoundError` — aucune entrée de journal d'audit n'existe avec l'identifiant fourni
- `AuditMissingValuesError` — l'entrée ne possède pas de `old_values` (ou elles ne peuvent pas être analysées)
- `AuditRestoreError` — entrées INSERT, clé primaire manquante dans `old_values`, ou repository ne disposant pas de la méthode `create`/`update` requise

Ces trois classes d'erreur sont exportées depuis `@kysera/core`.

**Exemple :**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

Structure des entrées du journal d'audit.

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

`operation` est typé comme une simple `string` (il n'y a pas de type `AuditOperation` exporté) ; le plugin écrit les valeurs conventionnelles `'INSERT'`, `'UPDATE'` et `'DELETE'`.

## AuditFilters {#auditfilters}

Filtres permettant d'interroger les journaux d'audit.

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

Les méthodes de requête (`getAuditHistory`, `getAuditLogs`, `getTableAuditLogs`, `getUserChanges`) retournent `ParsedAuditLogEntry[]`, où `old_values`, `new_values` et `metadata` sont des objets ou `null`, que le pilote ait renvoyé du texte JSON ou des objets décodés.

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

**Note** — `getAuditLog(auditId)` retourne la ligne brute. Le type `AuditLogEntry` décrit les colonnes texte par défaut. Les pilotes peuvent renvoyer des objets pour les colonnes JSON natives. Utilisez les méthodes d'historique pour obtenir systématiquement des valeurs analysées.

### Sérialisation BigInt et Date {#bigint-and-date-serialization}

`old_values` et `new_values` sont stockés au format JSON. Les valeurs que JSON ne peut pas représenter nativement sont écrites sous une forme étiquetée et restaurées de manière transparente par `restoreFromAudit()` :

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

Lors de la restauration, les dates étiquetées redeviennent des objets `Date` et les bigints étiquetés des valeurs `bigint` — au lieu de se dégrader en chaînes de caractères (`Date`) ou de lever une erreur lors de la sérialisation (`BigInt`).

## Journalisation d'audit automatique {#automatic-audit-logging}

Le plugin journalise automatiquement les modifications pour les opérations INSERT, UPDATE et DELETE :

### Lors d'un INSERT {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### Lors d'un UPDATE {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### Lors d'un DELETE {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## Fonctionnement {#how-it-works}

Le plugin ne possède **aucun intercepteur de requêtes** — il fonctionne entièrement via le hook `extendRepository()`. Lorsqu'un repository est créé, le plugin encapsule ses méthodes de mutation (`create`, `update`, `delete`, leurs variantes en masse, ainsi que les méthodes de suppression logique lorsqu'elles sont présentes) afin que chaque appel capture les anciennes/nouvelles valeurs et écrive une entrée d'audit :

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

Étant donné que le plugin encapsule les méthodes du repository plutôt que d'intercepter les requêtes, les mutations effectuées directement via l'exécuteur ou la couche DAL (`executor.updateTable(...)`, requêtes Kysely brutes) ne sont **pas** auditées — seules les méthodes du repository le sont.

## Utilisation avec le conteneur de plugins {#usage-with-plugin-container}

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

## Plugins spécifiques aux bases de données (déprécié) {#database-specific-plugins-deprecated}

:::warning{title="Déprécié"}
Depuis la v0.8.7, `auditPlugin()` détecte automatiquement le dialecte et formate les horodatages correctement. Utilisez `auditPlugin()` pour toutes les bases de données. `auditPluginPostgreSQL`, `auditPluginMySQL` et `auditPluginSQLite` sont de simples alias qui appellent `auditPlugin()` — ils ne contiennent aucun comportement spécifique à un dialecte.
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

## Schéma de base de données {#database-schema}

:::info{title="Création automatique de table"}
Lors de `onInit`, le plugin vérifie `auditTable` (par défaut `audit_logs`). Il laisse les tables existantes intactes. Si la table est manquante, il crée une clé primaire entière générée (`GENERATED BY DEFAULT AS IDENTITY` sous PostgreSQL, `AUTO_INCREMENT` sous MySQL) ainsi que des colonnes `TEXT` pour les champs d'audit. Il ne crée aucun index secondaire.

Sous MySQL, initialisez le plugin sur la base de données **avant d'ouvrir une transaction**, ou créez la table dans une migration. Le DDL MySQL valide implicitement les écritures en attente. L'initialisation à l'intérieur d'une transaction refuse de créer une table manquante et accepte une table existante.
:::

Utilisez l'un de ces schémas de migration optionnels pour disposer de colonnes JSON natives ou d'index. Choisissez un nom de `auditTable` distinct si votre application possède déjà une table `audit_logs` avec un schéma différent.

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

## Prise en charge des transactions {#transaction-support}

Les journaux d'audit prennent en charge les transactions :

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Entrées d'audit atomiques (v0.9) {#atomic-audit-entries-v09}

Depuis la v0.9, les mutations sur l'**exécuteur racine** (en dehors de toute transaction) sont réacheminées via une transaction implicite, de sorte que la mutation et son entrée d'audit soient validées ou annulées ensemble. Si le repository ne peut pas être réassocié à une transaction (par exemple, des formes de repository personnalisées sans `withTransaction`), le plugin se rabat sur des écritures séquentielles au mieux — la mutation est validée en premier et l'entrée d'audit est écrite ensuite. À l'intérieur d'une transaction explicite, les deux écritures la rejoignent simplement et l'appelant contrôle l'atomicité.

## Optimisation des opérations en masse {#bulk-operation-optimization}

Le plugin d'audit optimise les opérations en masse :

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

## Types TypeScript {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

Le paquet n'exporte pas de type `AuditRepository` — composez plutôt l'interface `AuditRepositoryExtensions<T>` avec votre type de repository :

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

## Bonnes pratiques {#best-practices}

### 1. Exclure la table d'audit de l'audit {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Inclure le contexte de la requête {#2-include-request-context}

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

### 3. Partitionner les grandes tables d'audit {#3-partition-large-audit-tables}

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

### 4. Archiver les anciens journaux d'audit {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

### 5. Utiliser des index pour les requêtes courantes {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## Considérations de performance {#performance-considerations}

### Gestion de la mémoire {#memory-management}

- Les anciennes et nouvelles valeurs sont capturées à chaque opération
- Utilisez `captureOldValues: false` si ce n'est pas nécessaire
- Utilisez `captureNewValues: false` si ce n'est pas nécessaire

### Optimisation des requêtes {#query-optimization}

- Les opérations en masse utilisent des requêtes uniques pour les anciennes valeurs
- Les entrées d'audit sont insérées en masse
- Des index sur `(table_name, entity_id)` sont essentiels

### Croissance du stockage {#storage-growth}

- Les journaux d'audit croissent à chaque modification
- Prévoyez un archivage ou un partitionnement
- Envisagez des politiques de TTL pour les anciennes entrées

## Combinaison avec d'autres plugins {#combining-with-other-plugins}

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

### Couverture du soft delete {#soft-delete-coverage}

Lorsque le plugin de suppression logique (`soft delete`) est installé conjointement avec l'audit, ses méthodes sont également auditées :

- `softDelete()` et `restore()` (ainsi que `softDeleteMany()` / `restoreMany()`) sont enregistrées comme des entrées `UPDATE` — ce sont des transitions d'état sur la colonne `deleted_at`
- `hardDelete()` et `hardDeleteMany()` sont enregistrées comme des entrées `DELETE`
- Les anciennes valeurs sont récupérées via un exécuteur configuré avec `includeDeleted`, de sorte que les entrées soient complètes même lorsque la ligne cible est déjà supprimée logiquement (par exemple, un `restore()` ou un `hardDelete()` sur une ligne invisible)

## Validation de schéma (optionnelle) {#schema-validation-optional}

Le plugin d'audit fournit des schémas Zod optionnels pour la validation de configuration. C'est utile pour les outils en ligne de commande, l'analyse de fichiers de configuration et la validation à l'exécution.

:::info{title="Export séparé"}
Les schémas sont exportés depuis `@kysera/audit/schema` afin de garder Zod comme dépendance optionnelle. L'export principal `@kysera/audit` fonctionne sans que Zod soit installé.
:::

### AuditOptionsSchema {#auditoptionsschema}

Schéma Zod pour valider la configuration `AuditOptions`.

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

### Champs du schéma {#schema-fields}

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

### Inférence de type {#type-inference}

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

## Voir aussi {#see-also}

- [Guide du plugin d'audit](/fr/docs/plugins/audit)
- [@kysera/repository](/fr/docs/api/repository)
- [@kysera/soft-delete](/fr/docs/api/soft-delete)
