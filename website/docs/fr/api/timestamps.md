---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "Référence API du plugin de gestion automatique des horodatages"
slug: "/fr/docs/api/timestamps"
locale: "fr"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Plugin de gestion automatique des horodatages pour Kysera : gérez automatiquement les horodatages `created_at` et `updated_at` sur vos entités.

## Installation {#installation}

```bash
npm install @kysera/timestamps
```

## Vue d'ensemble {#overview}

| Métrique               | Valeur                                                                            |
| ---------------------- | --------------------------------------------------------------------------------- |
| **Taille du bundle**   | ~4 Ko (minifié)                                                                   |
| **Dépendances**        | @kysera/core                                                                      |
| **Dépendances paires** | @kysera/executor, kysely >=0.29.0, @kysera/repository (optionnel), zod (optionnel) |

## Exports {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { timestampsPlugin } from './index'

// Types
export type { TimestampsOptions, TimestampMethods, TimestampsRepository }

// Schema (optional, requires Zod)
export { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from './schema'
```

## timestampsPlugin {#timestampsplugin}

Crée une instance du plugin d'horodatage.

<!-- doc-snippet: skip -->
```typescript
function timestampsPlugin(options?: TimestampsOptions): Plugin
```

### TimestampsOptions {#timestampsoptions}

```typescript
interface TimestampsOptions {
  /**
   * Name of the created_at column
   * @default 'created_at'
   */
  createdAtColumn?: string

  /**
   * Name of the updated_at column
   * @default 'updated_at'
   */
  updatedAtColumn?: string

  /**
   * Whether to set updated_at on insert operations
   * @default false
   */
  setUpdatedAtOnInsert?: boolean

  /**
   * List of tables to apply timestamps to (whitelist)
   * If not specified, all tables will have timestamps
   */
  tables?: string[]

  /**
   * List of tables to exclude from timestamps (blacklist)
   */
  excludeTables?: string[]

  /**
   * Custom timestamp generator function.
   * When not provided, the plugin derives the value from dateFormat:
   * a dialect-formatted string by default ('iso'), a number for 'unix',
   * or a Date object for 'date'.
   */
  getTimestamp?: () => Date | string | number

  /**
   * Date format for timestamps
   * - 'iso': dialect-appropriate string (default) — ISO 8601 for
   *   PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL
   *   (their DATETIME columns reject the 'T' separator and 'Z' suffix)
   * - 'unix': Unix timestamp in seconds
   * - 'date': JavaScript Date object
   * @default 'iso'
   */
  dateFormat?: 'iso' | 'unix' | 'date'

  /**
   * Name of the primary key column
   * Used by touch(), updateMany(), and touchMany() methods
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### Exemples de configuration {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { timestampsPlugin } from '@kysera/timestamps'

// Default configuration (zero config)
const plugin = timestampsPlugin()

// Custom column names
const plugin = timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps (seconds since epoch)
const plugin = timestampsPlugin({
  dateFormat: 'unix'
})

// Only specific tables
const plugin = timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Exclude specific tables
const plugin = timestampsPlugin({
  excludeTables: ['audit_logs', 'migrations']
})

// Custom timestamp source
const plugin = timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Set updated_at on insert
const plugin = timestampsPlugin({
  setUpdatedAtOnInsert: true
})

// Custom primary key (affects touch(), updateMany(), touchMany(), createMany())
const plugin = timestampsPlugin({
  primaryKeyColumn: 'user_id'
})
```

## Méthodes du repository {#repository-methods}

Lorsqu'un repository est étendu par le plugin d'horodatage, les méthodes suivantes lui sont ajoutées :

### Interface TimestampMethods {#timestampmethods-interface}

```typescript
interface TimestampMethods<T> {
  // Date range queries
  findCreatedAfter(date: Date | string): Promise<T[]>
  findCreatedBefore(date: Date | string): Promise<T[]>
  findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
  findUpdatedAfter(date: Date | string): Promise<T[]>

  // Recent records
  findRecentlyCreated(limit?: number): Promise<T[]>
  findRecentlyUpdated(limit?: number): Promise<T[]>

  // Batch operations
  createMany(inputs: unknown[]): Promise<T[]>
  updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
  touchMany(ids: (number | string)[]): Promise<void>

  // Utilities
  touch(id: number): Promise<void>
  createWithoutTimestamps(input: unknown): Promise<T>
  updateWithoutTimestamp(id: number, input: unknown): Promise<T>
  getTimestampColumns(): { createdAt: string; updatedAt: string }
}
```

### Requêtes par plage de dates {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

Recherche les enregistrements créés après une date donnée.

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**Paramètres :**

- `date` - Objet Date ou chaîne ISO

**Exemple :**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

Recherche les enregistrements créés avant une date donnée.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**Exemple :**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

Recherche les enregistrements créés dans une plage de dates.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**Exemple :**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

Recherche les enregistrements mis à jour après une date donnée.

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**Exemple :**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Enregistrements récents {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

Récupère les enregistrements créés le plus récemment.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**Paramètres :**

- `limit` - Nombre maximal d'enregistrements (par défaut : 10)

**Exemple :**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

Récupère les enregistrements mis à jour le plus récemment.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**Exemple :**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Opérations par lots {#batch-operations}

:::info{title="bulkCreate / bulkUpdate sont également encapsulés"}
Lorsque le repository de base fournit `bulkCreate()` et `bulkUpdate()`, le plugin les surcharge également : les écritures en masse reçoivent les mêmes horodatages que les opérations sur une seule ligne, sans appel supplémentaire nécessaire.
:::

#### createMany {#createmany}

Crée plusieurs enregistrements avec des horodatages automatiques.

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**Exemple :**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

Met à jour plusieurs enregistrements avec un `updated_at` automatique. Utilise la colonne `primaryKeyColumn` configurée pour la clause WHERE.

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**Retourne :** Tableau des enregistrements mis à jour.

**Exemple :**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

Met à jour uniquement les horodatages pour plusieurs enregistrements. Utilise la colonne `primaryKeyColumn` configurée pour la clause WHERE.

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**Exemple :**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Utilitaires {#utilities}

#### touch {#touch}

Met à jour uniquement l'horodatage `updated_at` d'un enregistrement. Utilise la colonne `primaryKeyColumn` configurée pour la clause WHERE.

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**Paramètres :**

- `id` - Clé primaire de l'enregistrement (numérique)

**Retourne :** void (met à jour l'enregistrement sur place)

**Exemple :**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

Crée un enregistrement en contournant la définition automatique des horodatages.

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**Exemple :**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

Met à jour un enregistrement sans modifier `updated_at`.

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**Exemple :**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

Récupère les noms des colonnes configurées.

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**Exemple :**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## Définition automatique des horodatages {#automatic-timestamp-setting}

### À la création {#on-create}

Le plugin définit automatiquement `created_at` lors de l'insertion d'enregistrements :

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### À la mise à jour {#on-update}

Le plugin définit automatiquement `updated_at` lors de la mise à jour d'enregistrements :

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## Fonctionnement {#how-it-works}

Le plugin ne possède **aucun intercepteur de requêtes** — il fonctionne entièrement via le hook `extendRepository()`. Lorsqu'un repository est créé, le plugin surcharge ses méthodes d'écriture afin que les horodatages soient injectés dans les données d'entrée avant l'exécution de la méthode d'origine :

- `create()`, `createMany()` et `bulkCreate()` définissent `created_at` (et `updated_at` lorsque `setUpdatedAtOnInsert` vaut true)
- `update()`, `updateMany()` et `bulkUpdate()` définissent `updated_at`

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalCreate = repo.create.bind(repo)
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async create(input) {
      const timestamp = getTimestamp(options, dialect)
      // Explicitly provided values win over the generated timestamp
      return await originalCreate({ ...input, [createdAtColumn]: input[createdAtColumn] ?? timestamp })
    },
    async update(id, input) {
      const timestamp = getTimestamp(options, dialect)
      return await originalUpdate(id, { ...input, [updatedAtColumn]: input[updatedAtColumn] ?? timestamp })
    }
    // bulkCreate/bulkUpdate are wrapped the same way
  }
}
```

Comme le plugin encapsule les méthodes du repository plutôt que d'intercepter les requêtes, les écritures effectuées directement via l'exécuteur ou la DAL (`executor.insertInto(...)`, requêtes Kysely brutes) ne reçoivent **pas** d'horodatage — seules les méthodes du repository sont concernées.

## Utilisation avec le conteneur de plugins {#usage-with-plugin-container}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

interface Database {
  posts: { id: number; title: string; content: string; created_at: Date; updated_at: Date | null }
}

const input = z.object({ title: z.string().min(1), content: z.string() })

async function publish(db: Kysely<Database>, data: unknown) {
  const orm = await createORM(db, [timestampsPlugin()])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  // Parse client fields before the plugin adds its own timestamp columns.
  const post = await posts.create(input.parse(data))
  const updated = await posts.update(post.id, { title: 'Updated title' })
  return { createdAt: post.created_at, updatedAt: updated.updated_at }
}
```

## Schéma de base de données {#database-schema}

```sql
-- PostgreSQL
ALTER TABLE posts ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TIMESTAMP;
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);

-- MySQL
ALTER TABLE posts ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at DATETIME;

-- SQLite
ALTER TABLE posts ADD COLUMN created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TEXT;
```

## Types TypeScript {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### Type de schéma de base de données {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## Performances {#performance}

Le plugin d'horodatage n'ajoute qu'un surcoût minimal :

| Opération           | Surcoût                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------- |
| create              | +0,1 ms                                                                                   |
| update              | +0,1 ms                                                                                   |
| findRecentlyCreated | +0,2 ms                                                                                   |
| createMany          | Un seul INSERT en masse sur PostgreSQL/SQLite ; repli ligne par ligne sur MySQL/MSSQL |

`createMany()` exécute un seul `INSERT ... RETURNING` en masse sur PostgreSQL et SQLite. MySQL et MSSQL ne prenant pas en charge `RETURNING`, il se rabat sur une insertion ligne par ligne puis récupère chaque enregistrement par sa clé primaire — soit deux requêtes par enregistrement, le coût augmentant donc linéairement avec le nombre d'éléments.

## Prise en charge de la colonne de clé primaire {#primary-key-column-support}

L'option `primaryKeyColumn` est utilisée par toutes les méthodes basées sur un identifiant :

| Méthode           | Respecte `primaryKeyColumn` ? |
| ----------------- | ----------------------------- |
| `create()`        | N/A                           |
| `update()`        | N/A                           |
| `touch(id)`       | ✅ Oui                        |
| `updateMany(ids)` | ✅ Oui                        |
| `touchMany(ids)`  | ✅ Oui                        |
| `createMany()`    | ✅ Oui (pour le repli MySQL)  |

## Bonnes pratiques {#best-practices}

### 1. Indexer les colonnes d'horodatage {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Utiliser pour le suivi d'activité {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Combiner avec d'autres plugins {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

### 4. Exclure les tables système {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## Validation de schéma (optionnelle) {#schema-validation-optional}

Le plugin d'horodatage fournit des schémas Zod optionnels pour la validation de la configuration. Cela s'avère utile pour les outils CLI, l'analyse des fichiers de configuration et la validation à l'exécution.

:::info{title="Export séparé"}
Les schémas sont exportés depuis `@kysera/timestamps/schema` afin de conserver Zod comme dépendance optionnelle. L'export principal `@kysera/timestamps` fonctionne sans que Zod soit installé.
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

Schéma Zod pour valider la configuration `TimestampsOptions`.

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

// Validate configuration
const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true,
  dateFormat: 'iso'
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Champs du schéma {#schema-fields}

```typescript
const TimestampsOptionsSchema = z.object({
  createdAtColumn: z.string().optional(),
  updatedAtColumn: z.string().optional(),
  setUpdatedAtOnInsert: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getTimestamp: z.function().optional(),
  dateFormat: z.enum(['iso', 'unix', 'date']).optional(),
  primaryKeyColumn: z.string().optional()
})
```

### Inférence de types {#type-inference}

```typescript standalone
import { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from '@kysera/timestamps/schema'

// Type inferred from schema
type Options = TimestampsOptionsSchemaType

// Same as TimestampsOptions interface
const config: Options = {
  createdAtColumn: 'created',
  updatedAtColumn: 'modified',
  dateFormat: 'iso'
}
```

## Voir aussi {#see-also}

- [Guide du plugin Timestamps](/fr/docs/plugins/timestamps)
- [@kysera/repository](/fr/docs/api/repository)
- [@kysera/soft-delete](/fr/docs/api/soft-delete)
