---
title: "Audit"
description: "Plugin de journalisation d'audit pour Kysera"
slug: "/fr/docs/plugins/audit"
locale: "fr"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# Plugin d'audit {#audit-plugin}

Suivez automatiquement les modifications de la base de données grâce à une journalisation d'audit complète. Il s'agit d'un **plugin au niveau des dépôts** : il fonctionne en encapsulant les méthodes de mutation des dépôts via `extendRepository()` et ne possède pas d'intercepteur de requêtes — seules les mutations effectuées via les dépôts sont auditées.

## Installation {#installation}

```bash
npm install @kysera/audit
```

## Utilisation de base {#basic-usage}

### Avec le pattern Repository {#with-repository-pattern}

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

### Les écritures directes sur l'exécuteur ne sont PAS auditées {#direct-executor-writes-are-not-audited}

Le plugin ne dispose d'aucun hook `interceptQuery` — l'audit s'effectue uniquement dans les wrappers des méthodes de dépôt. Une écriture exécutée directement sur l'exécuteur (ou depuis une mutation DAL) s'exécute normalement mais ne produit **aucune entrée de journal d'audit**. Ce comportement est silencieux : rien n'échoue, la ligne n'apparaît tout simplement jamais dans la piste d'audit.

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
Si une piste d'audit complète est indispensable, faites transiter **chaque mutation** par un dépôt et réservez l'utilisation directe de l'exécuteur ou du DAL aux lectures.
:::

## Configuration {#configuration}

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

### Exemples de configuration {#configuration-examples}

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

## Structure du journal d'audit {#audit-log-structure}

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

## Méthodes ajoutées {#added-methods}

| Méthode                               | Description                                                             | Retour                   |
| ------------------------------------- | ----------------------------------------------------------------------- | ------------------------ |
| `getAuditHistory(entityId, options?)` | Récupère l'historique des modifications d'une entité                    | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | Alias de getAuditHistory                                                | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | Récupère une entrée spécifique du journal d'audit (brut)                | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | Interroge les journaux d'audit de la table avec des filtres             | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | Modifications effectuées par un utilisateur sur la table de ce dépôt    | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | Restaure l'entité à son état précédent                                  | `T`                      |

:::info{title="Analysé vs Brut"}
Les méthodes d'historique retournent `ParsedAuditLogEntry[]`. Elles acceptent aussi bien du texte JSON que des objets décodés par le pilote de base de données. `restoreFromAudit()` restaure les dates étiquetées et les grands entiers dans l'un ou l'autre format. `getAuditLog()` retourne la ligne brute, avec des chaînes de caractères pour les colonnes texte par défaut ou des valeurs spécifiques au pilote pour les colonnes JSON natives.
:::

## Interrogation des journaux d'audit {#querying-audit-logs}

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

### Requêtes à l'échelle de la table {#table-wide-queries}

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

### Suivi de l'activité utilisateur {#user-activity-tracking}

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

### Types de filtres {#filter-types}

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

## Restauration depuis l'audit {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

Le comportement dépend de l'opération enregistrée dans l'entrée d'audit :

| Opération de l'entrée | Comportement de restauration                                           |
| --------------------- | ---------------------------------------------------------------------- |
| `UPDATE`              | Ramène l'entité à `old_values` via une mise à jour auditée. Fonctionne même si la ligne a été supprimée logiquement après la modification auditée — la mise à jour est réacheminée via un exécuteur de portée `includeDeleted`. |
| `DELETE`              | Recrée l'entité à partir de `old_values` via une création auditée.     |
| `INSERT`              | Lève `AuditRestoreError` — l'entité existe déjà ; il n'y a aucun état précédent vers lequel revenir. |

La restauration passe par le chemin audité de création ou de mise à jour : elle produit donc une nouvelle entrée d'audit et est atomique comme toute autre mutation.

## Schéma de base de données {#database-schema}

Lors de `onInit`, le plugin vérifie `auditTable` (`audit_logs` par défaut). Il laisse les tables existantes inchangées. Si la table est absente, il crée une clé primaire entière générée (`GENERATED BY DEFAULT AS IDENTITY` sur PostgreSQL, `AUTO_INCREMENT` sur MySQL) ainsi que des colonnes `TEXT` pour les champs d'audit. Il ne crée aucun index secondaire.

Sur MySQL, initialisez le plugin sur la base de données **avant d'ouvrir une transaction**, ou créez la table dans une migration. Le DDL MySQL valide implicitement les écritures en attente. Une initialisation à l'intérieur d'une transaction refuse de créer une table manquante et accepte une table existante.

La création manuelle de la table est facultative — faites-le lorsque vous souhaitez des types natifs de la base de données (par ex. `JSONB` sur PostgreSQL) ou lorsque votre système de migration doit gérer le schéma :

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

### Atomicité hors des transactions explicites {#atomicity-outside-explicit-transactions}

Lorsqu'une mutation s'exécute sur l'**exécuteur racine** (aucune transaction ouverte), le plugin la réachemine dans une transaction implicite avec la chaîne complète des plugins réappliquée, afin que la mutation et son entrée d'audit soient validées ou annulées **ensemble**.

- **Dans une transaction explicite** : l'appelant contrôle déjà l'atomicité — la mutation et l'entrée d'audit sont écrites dans la même transaction.
- **Transaction implicite indisponible** (par ex. le dépôt ne peut pas être reconstruit sur une transaction) : le plugin se rabat sur une journalisation séquentielle au mieux — la mutation d'abord, puis l'entrée d'audit ensuite.

## Optimisation des opérations en masse {#bulk-operation-optimization}

:::tip{title="Optimisations de performance (v0.7.3)"}
Le plugin d'audit inclut d'importantes optimisations de performance pour les opérations par lots, atteignant une exécution **~100x plus rapide** sur les grands lots par rapport aux implémentations naïves.
:::

Le plugin d'audit optimise les opérations en masse en utilisant un INSERT par lot pour toutes les entrées d'audit :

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

### Comparaison des performances {#performance-comparison}

| Approche | 100 enregistrements | Nombre de requêtes |
| -------- | ------------------- | ------------------ |
| **Ancienne (N+1)** | 100 requêtes INSERT | ~102 requêtes |
| **Nouvelle (par lot)** | 1 INSERT par lot | ~3 requêtes |
| **Amélioration** | **~100x plus rapide** | **~97% de requêtes en moins** |

### Méthodes optimisées {#optimized-methods}

Le plugin d'audit encapsule les méthodes en masse du dépôt de base avec une journalisation d'audit par lot :

- `bulkCreate(inputs)` - Un seul INSERT par lot pour les entrées d'audit
- `bulkUpdate(updates)` - Récupération par lot des anciennes valeurs, INSERT d'audit par lot
- `bulkDelete(ids)` - Sonde par lot avant suppression (capture également les anciennes valeurs), INSERT d'audit par lot

:::warning{title="createMany / updateMany ne sont PAS auditées"}
`createMany()` et `updateMany()` sont ajoutées par le **plugin timestamps** et écrivent directement via l'exécuteur — elles ne passent jamais par les wrappers d'audit et ne produisent donc aucune entrée d'audit. Pour des écritures en masse auditées, utilisez `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`.
:::

### Récupération de ligne partagée avec d'autres plugins (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

La récupération des anciennes valeurs pour `update()`, `delete()` et `bulkUpdate()` passe par le **cache de ligne par opération** de `@kysera/core` et lit la ligne via la base de données brute (interception des plugins contournée). Empilée avec `@kysera/rls`, une mutation protégée n'émet désormais qu'un seul SELECT de pré-récupération partagé — la capture des anciennes valeurs par l'audit et la vérification de politique de valeurs par RLS réutilisent la même ligne — au lieu d'un SELECT par plugin. Le cache est limité à un seul appel de dépôt et n'est jamais réutilisé d'un appel à l'autre.

Comme les entrées d'audit ne sont écrites que lorsque la mutation a réellement réussi (une ligne ayant réussi satisfaisait chaque restriction au niveau SQL — filtres RLS, prédicat de suppression logique — au moment de la mutation), le passage à une lecture sur la base brute ne modifie pas les entrées écrites. Dans les fenêtres de compétition de type check-then-act, les `old_values` capturées correspondent désormais à la véritable pré-image de la ligne plutôt qu'à `null` lorsqu'elles étaient filtrées.

### Couverture des opérations de suppression logique {#soft-delete-operation-coverage}

Lorsque le plugin de suppression logique étend le même dépôt (il s'exécute en premier — priorité plus élevée), le plugin d'audit encapsule également ses méthodes :

| Méthode                                  | Auditée en tant que |
| ---------------------------------------- | ------------------- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`            |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`            |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`            |

Les anciennes valeurs de ces entrées sont capturées via un exécuteur de portée `includeDeleted`, de sorte que les lignes masquées par le filtre de suppression logique (une cible de restauration ou de suppression définitive) peuvent tout de même être lues pour l'entrée d'audit — tous les autres plugins (RLS, ...) restent actifs. Pour `softDelete(id)` et `restore(id)`, cette récupération passe également par le cache de ligne par opération : la sonde d'existence de `restore()` propre au plugin de suppression logique a une visibilité identique et la réutilise (un seul SELECT partagé au lieu de deux).

## Plugins spécifiques aux bases de données {#database-specific-plugins}

Pour une compatibilité optimale, utilisez le plugin d'audit spécifique à votre base de données :

:::info{title="Détection automatique du dialecte"}
Depuis la v0.8.7, `auditPlugin()` détecte automatiquement le dialecte de base de données via `detectDialect()` de `@kysera/core` et formate les horodatages de manière appropriée pour chaque base de données. Les variantes spécifiques au dialecte sont obsolètes.
:::

| Base de données | Plugin                       | Notes                                                                        |
| --------------- | ---------------------------- | ---------------------------------------------------------------------------- |
| Toutes          | `auditPlugin()`              | Détecte automatiquement le dialecte, formate correctement les horodatages    |
| PostgreSQL      | ~~`auditPluginPostgreSQL()`~~ | **Obsolète** — utilisez `auditPlugin()`                                      |
| MySQL           | ~~`auditPluginMySQL()`~~      | **Obsolète** — utilisez `auditPlugin()`                                      |
| SQLite          | ~~`auditPluginSQLite()`~~     | **Obsolète** — utilisez `auditPlugin()`                                      |

### Utilisation recommandée (toutes bases de données) {#recommended-usage-all-databases}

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

### Variantes obsolètes spécifiques aux bases de données {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
Tous les plugins spécifiques aux bases de données utilisent actuellement la même implémentation de base avec un formatage d'horodatage adapté à chaque base de données. Le plugin générique `auditPlugin()` fonctionne également sur toutes les bases de données. Les variantes spécifiques sont fournies pour de futures optimisations et une clarté de typage explicite.
:::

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
    userAgent: request.headers['user-agent']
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

## Voir aussi {#see-also}

- [Référence API de @kysera/audit](/fr/docs/api/audit)
- [Guide du plugin Timestamps](/fr/docs/plugins/timestamps)
