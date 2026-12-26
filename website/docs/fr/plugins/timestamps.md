---
title: "Horodatage"
description: "Plugin de gestion automatique de l'horodatage pour Kysera"
slug: "/fr/docs/plugins/timestamps"
locale: "fr"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Plugin d'horodatage {#timestamps-plugin}

Gérez automatiquement les horodatages `created_at` et `updated_at` sur vos entités. Il s'agit d'un **plugin au niveau du repository** : il fonctionne en encapsulant les méthodes d'écriture du repository via `extendRepository()` et ne possède pas d'intercepteur de requêtes — les écritures effectuées directement sur l'exécuteur ou via des requêtes DAL ne sont **pas** horodatées.

## Installation {#installation}

```bash
npm install @kysera/timestamps
```

## Utilisation de base {#basic-usage}

### Avec le pattern Repository {#with-repository-pattern}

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

### Les écritures via l'exécuteur et le DAL ne sont PAS horodatées {#executor-and-dal-writes-are-not-timestamped}

Le plugin ne dispose d'aucun hook `interceptQuery` — il étend uniquement les repositories. Une insertion exécutée directement sur l'exécuteur (ou depuis une requête DAL) passe sans modification :

```typescript
import { createExecutor } from '@kysera/executor'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [timestampsPlugin()])

// NOT timestamped — the plugin never sees this query
const post = await executor
  .insertInto('posts')
  .values({ title: 'Hello World', content: 'My first post' })
  .returningAll()
  .executeTakeFirst()
// post.created_at is NULL (or whatever your schema default provides)
```

Faites passer vos écritures par un repository pour bénéficier de l'horodatage automatique :

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

Pour les écritures via l'exécuteur ou le DAL, définissez les colonnes vous-même ou appuyez-vous sur les valeurs par défaut de la base de données (`DEFAULT CURRENT_TIMESTAMP`).

## Configuration {#configuration}

```typescript
interface TimestampsOptions {
  createdAtColumn?: string // Default: 'created_at'
  updatedAtColumn?: string // Default: 'updated_at'
  setUpdatedAtOnInsert?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getTimestamp?: () => Date | string | number
  dateFormat?: 'iso' | 'unix' | 'date' // Default: 'iso'
  primaryKeyColumn?: string // Default: 'id' (touch, touchMany, updateMany, createMany fallback)
  logger?: KyseraLogger
}
```

### Prise en charge de la colonne de clé primaire {#primary-key-column-support}

Toutes les méthodes utilisant un filtrage par identifiant respectent l'option de configuration `primaryKeyColumn` :

| Méthode           | Utilise `primaryKeyColumn` ? | Notes                                                       |
| ----------------- | ---------------------------- | ----------------------------------------------------------- |
| `create()`        | N/A                          | Aucun filtrage par identifiant                              |
| `update()`        | N/A                          | Aucun filtrage par identifiant                              |
| `touch(id)`       | ✅ Oui                       | Utilise la clé primaire configurée                          |
| `updateMany(ids)` | ✅ Oui                       | Utilise la clé primaire configurée                          |
| `touchMany(ids)`  | ✅ Oui                       | Utilise la clé primaire configurée                          |
| `createMany()`    | ✅ Sur MySQL/MSSQL           | Le mécanisme de repli récupère les lignes insérées par clé primaire |

:::tip{title="Clés primaires UUID"}
Pour les tables dotées de clés primaires UUID ou personnalisées, configurez `primaryKeyColumn` :

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### Exemples de configuration {#configuration-examples}

```typescript
// Custom column names
timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps
timestampsPlugin({
  dateFormat: 'unix',
  getTimestamp: () => Date.now()
})

// Only specific tables
timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Custom timestamp source
timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Custom primary key (affects all ID-based operations)
timestampsPlugin({
  primaryKeyColumn: 'user_id' // touch(), updateMany(), touchMany() will all use user_id
})
```

## Méthodes ajoutées {#added-methods}

En plus des méthodes ci-dessous, le plugin encapsule de manière transparente les méthodes `create()`, `update()`, `bulkCreate()` et `bulkUpdate()` du repository de base (lorsqu'elles existent), afin que les écritures unitaires et en masse reçoivent toutes la même injection d'horodatage — aucun appel séparé n'est nécessaire.

### Requêtes par plage de dates {#date-range-queries}

| Méthode                          | Description                                      |
| -------------------------------- | ------------------------------------------------ |
| `findCreatedAfter(date)`         | Enregistrements créés après la date              |
| `findCreatedBefore(date)`        | Enregistrements créés avant la date              |
| `findCreatedBetween(start, end)` | Enregistrements créés dans la plage              |
| `findUpdatedAfter(date)`         | Enregistrements mis à jour après la date         |

### Enregistrements récents {#recent-records}

| Méthode                       | Description                                         |
| ----------------------------- | --------------------------------------------------- |
| `findRecentlyCreated(limit?)` | Créés le plus récemment (par défaut : 10)           |
| `findRecentlyUpdated(limit?)` | Mis à jour le plus récemment (par défaut : 10)      |

### Opérations par lots {#batch-operations}

| Méthode                  | Description                                 | Retour |
| ------------------------ | ------------------------------------------- | ------ |
| `createMany(inputs)`     | Créer avec horodatage automatique           | `T[]`  |
| `updateMany(ids, input)` | Mettre à jour avec horodatage automatique   | `T[]`  |
| `touchMany(ids)`         | Mettre à jour uniquement les horodatages    | `void` |

### Utilitaires {#utilities}

| Méthode                             | Description                          | Retour                                     |
| ----------------------------------- | ------------------------------------ | ------------------------------------------ |
| `touch(id)`                         | Met à jour uniquement updated_at     | `void`                                     |
| `createWithoutTimestamps(input)`    | Créer en contournant le plugin       | `T`                                        |
| `updateWithoutTimestamp(id, input)` | Mettre à jour en contournant le plugin | `T`                                      |
| `getTimestampColumns()`             | Obtenir les noms des colonnes        | `{ createdAt: string; updatedAt: string }` |

## Exemples d'utilisation {#usage-examples}

### Enregistrements récents {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Requêtes par plage de dates {#date-range-queries-1}

```typescript
// Posts from last week
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)

// Posts in date range
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')

// Recently modified posts
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Touch (suivi de la dernière activité) {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### Opérations par lots {#batch-operations-1}

```typescript
// Create many with automatic timestamps
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])

// Update many - respects primaryKeyColumn configuration, returns updated records
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })

// Touch many - respects primaryKeyColumn configuration
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Contourner l'horodatage {#bypassing-timestamps}

```typescript
// Create without automatic timestamps
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})

// Update without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

## Compatibilité avec les bases de données {#database-compatibility}

Le plugin d'horodatage gère les différences propres à chaque base de données dans la façon dont les enregistrements sont retournés après une opération INSERT :

### Prise en charge de la clause RETURNING {#returning-clause-support}

| Base de données | Prise en charge RETURNING | Comportement                                                                          |
| --------------- | ------------------------- | ------------------------------------------------------------------------------------- |
| PostgreSQL      | ✅ Prise en charge complète | Un seul `INSERT ... RETURNING *`                                                    |
| SQLite          | ✅ 3.35+                  | Un seul `INSERT ... RETURNING *`                                                      |
| MySQL           | ❌ Non pris en charge     | Repli avec insertion puis récupération ligne par ligne                                |
| MSSQL           | ❌ Non utilisé            | Repli avec insertion puis récupération ligne par ligne (le plugin n'utilise pas la clause OUTPUT) |

### Fonctionnement du mécanisme de repli {#how-the-fallback-works}

Sur les dialectes ne prenant pas en charge `RETURNING` (MySQL, MSSQL), `createMany()` se replie sur une insertion des lignes **une par une** et récupère chaque ligne insérée par sa clé primaire :

```typescript
// PostgreSQL/SQLite: single bulk query with RETURNING
const rows = await db.insertInto('posts').values(allRows).returningAll().execute()

// MySQL/MSSQL fallback: two queries PER ROW (2N total)
for (const item of allRows) {
  const result = await db.insertInto('posts').values(item).executeTakeFirst()
  // Fetch by insertId (auto-increment PKs) or by the PK value from the input
  const row = await db
    .selectFrom('posts')
    .selectAll()
    .where('id', '=', Number(result.insertId))
    .executeTakeFirst()
}
```

**Implications sur les performances :**
- MySQL/MSSQL : `createMany()` exécute 2 requêtes par ligne (insertion + récupération) — soit 2N allers-retours pour N lignes
- PostgreSQL/SQLite : `createMany()` effectue un seul INSERT en masse avec `RETURNING`
- Envisagez d'utiliser les valeurs par défaut de la base de données pour les horodatages dans les scénarios MySQL/MSSQL à fort débit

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

## Performances {#performance}

Le plugin d'horodatage n'ajoute qu'un surcoût minime :

| Opération                      | Surcoût                                             |
| ------------------------------ | --------------------------------------------------- |
| create                         | +0.1ms                                              |
| update                         | +0.1ms                                              |
| findRecentlyCreated            | +0.2ms                                              |
| createMany (PostgreSQL/SQLite) | Un seul INSERT en masse avec RETURNING              |
| createMany (MySQL/MSSQL)       | 2 requêtes par ligne (insertion + récupération par clé primaire) |

## Validation de schéma (optionnel) {#schema-validation-optional}

La configuration du plugin peut être validée avec Zod via le sous-chemin `/schema` :

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
Le package principal `@kysera/timestamps` fonctionne sans que Zod soit installé. N'importez depuis `/schema` que si vous avez besoin d'une validation à l'exécution.
:::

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

## Voir aussi {#see-also}

- [Référence API de @kysera/timestamps](/fr/docs/api/timestamps)
- [Guide du plugin Audit](/fr/docs/plugins/audit)
