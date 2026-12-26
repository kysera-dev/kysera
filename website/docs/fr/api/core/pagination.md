---
title: "Pagination"
description: "Référence de l'API des utilitaires de pagination"
slug: "/fr/docs/api/core/pagination"
locale: "fr"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# Pagination {#pagination}

Utilitaires de pagination par décalage (offset) et par curseur.

## paginate {#paginate}

Pagination par décalage pour les requêtes.

<!-- doc-snippet: skip -->
```typescript
async function paginate<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

### PaginationOptions {#paginationoptions}

```typescript
interface PaginationOptions {
  page?: number // Page number (default: 1, max: 1,000,000)
  limit?: number // Items per page (default: 20, max: 10,000)
  cursor?: string // Cursor string for cursor-based pagination
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  count?: 'exact' | 'none' | 'estimated' // Total-count strategy (default: 'exact')
}
```

### Stratégies de comptage {#count-strategies}

Sur de grandes tables, le `COUNT(*)` servant à calculer `total` peut coûter plus cher que la récupération de la page elle-même. L'option `count` choisit la stratégie :

| Mode | Comportement |
| --- | --- |
| `'exact'` (par défaut) | Exécute `COUNT(*)`. Comportement historique inchangé. |
| `'none'` | Ignore entièrement le comptage. `total`/`totalPages` sont omis ; `hasNext` est déduit en récupérant `limit + 1` lignes. |
| `'estimated'` | PostgreSQL uniquement : lit les statistiques du planificateur (`pg_class.reltuples`) pour la table de base de la requête au lieu de compter. Bascule sur `'exact'` sur les autres dialectes, pour les clauses FROM impliquant plusieurs tables, pour les tables jamais analysées (`reltuples = -1`), ou si la requête d'estimation échoue. `hasNext` provient toujours d'une sonde `limit + 1`. |

Lorsque `count` est fourni, la stratégie ayant effectivement produit le résultat est
indiquée dans `pagination.countMode` (une demande `'estimated'` qui a basculé
indique `'exact'`).

:::caution{title="Les comptages estimés sont des statistiques sur l'ensemble de la table"}
`'estimated'` reflète le nombre de lignes de la table de base tel qu'observé lors du dernier
ANALYZE/autovacuum — il ignore vos clauses `WHERE`/`JOIN` et peut être obsolète.
Utilisez-le pour des indications d'interface (« ~12 400 résultats »), jamais pour une logique
sensible à l'exactitude. Notez que ces statistiques portent sur toute la table ; ainsi, avec la sécurité au niveau des lignes (RLS),
l'estimation n'est pas restreinte aux lignes visibles par l'appelant.
:::

```typescript
// Skip the COUNT on an infinite-scroll feed
const feed = await paginate(query, { page: 1, limit: 50, count: 'none' })
feed.pagination.hasNext // derived from limit + 1 probe
feed.pagination.total // undefined

// Planner-statistics estimate on PostgreSQL
const approx = await paginate(query, {
  page: 1,
  limit: 50,
  dialect: 'postgres',
  count: 'estimated'
})
approx.pagination.countMode // 'estimated' (or 'exact' if it fell back)
```

### PaginatedResult {#paginatedresult}

```typescript
interface PaginatedResult<T> {
  data: T[]
  pagination: {
    page?: number
    limit?: number
    total?: number
    totalPages?: number
    hasNext: boolean
    hasPrev?: boolean
    nextCursor?: string
    prevCursor?: string
    countMode?: 'exact' | 'none' | 'estimated' // Present when `count` was passed
  }
}
```

### Exemple {#example}

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(db.selectFrom('users').selectAll().where('status', '=', 'active'), {
  page: 1,
  limit: 20
})

console.log(result)
// {
//   data: [...],
//   pagination: {
//     page: 1,
//     limit: 20,
//     total: 150,
//     totalPages: 8,
//     hasNext: true,
//     hasPrev: false
//   }
// }
```

## paginateCursor {#paginatecursor}

Pagination par curseur pour une gestion efficace des grands ensembles de données.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursor<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options: CursorOptions<O>
): Promise<PaginatedResult<O>>
```

### CursorOptions {#cursoroptions}

```typescript
interface CursorOptions<O> {
  orderBy: Array<{
    column: keyof O & string
    direction: 'asc' | 'desc'
  }>
  limit?: number // Default: 20, max: 10,000
  cursor?: string // Cursor from previous page
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  security?: CursorSecurityOptions // Security options for cursor signing/encryption
}
```

:::tip{title="Sécurité des curseurs"}
L'option `security` active la signature HMAC et/ou le chiffrement AES-256-GCM des curseurs afin d'empêcher toute altération. Consultez la [section Sécurité des curseurs dans @kysera/core](/fr/docs/api/core#cursor-security) pour plus de détails.
:::

### Exemple {#example-1}

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Tie-breaker
  ],
  limit: 20
})

// Next page using cursor
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### Résultat {#result}

<!-- doc-snippet: skip -->
```typescript
{
  data: [...],
  pagination: {
    limit: 20,
    hasNext: true,
    hasPrev: true,
    nextCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...',
    prevCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...'
  }
}
```

## Format du curseur {#cursor-format}

Les curseurs sont encodés en base64 :

- **Colonne unique :** `base64(column):base64(value)`
- **Multicolonne :** `base64(JSON.stringify({col1: val1, col2: val2}))`

## Comparaison des performances {#performance-comparison}

| Méthode | Complexité temporelle | Cas d'utilisation |
| ------ | ------------------- | ----------------------------------- |
| Décalage (Offset) | O(n) sur les pages élevées | Petits ensembles de données, numéros de page requis |
| Curseur | O(log n) avec un index | Grands ensembles de données, défilement infini |

### Quand utiliser la pagination par décalage (offset) {#when-to-use-offset}

- Besoin de numéros de page (par ex. « Page 3 sur 10 »)
- Ensembles de données de petite à moyenne taille (< 10 000 lignes)
- Accès aléatoire aux pages nécessaire

### Quand utiliser la pagination par curseur {#when-to-use-cursor}

- Grands ensembles de données (> 10 000 lignes)
- Interface à défilement infini
- Données en temps réel (insertions/suppressions pendant la pagination)
- Accès séquentiel uniquement

## Optimisations de base de données {#database-optimizations}

### Conditions de curseur multicolonne {#multi-column-cursor-conditions}

Les curseurs multicolonnes génèrent des conditions de comparaison composées — avec la même forme sur tous les dialectes :

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

Chaque colonne ORDER BY ajoute une branche OR : comparaison stricte sur la colonne courante, égalité sur toutes les colonnes précédentes. Un index composite correspondant (ci-dessous) garantit la rapidité de ces recherches.

### Indexation {#indexing}

Créez des index composites pour la pagination par curseur :

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

Pagination par curseur simplifiée utilisant la colonne `id` par ordre croissant. Une enveloppe pratique autour de `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

Appelle en interne `paginateCursor` avec `orderBy: [{ column: 'id', direction: 'asc' }]`. La table doit disposer d'une colonne `id`.

## Bonnes pratiques {#best-practices}

### 1. Toujours inclure un critère de départage {#1-always-include-tie-breaker}

```typescript
// Good: Include unique column for consistent ordering
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique tie-breaker
  ]
}

// Bad: May have inconsistent ordering
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. Créer des index appropriés {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. Limiter la taille maximale des pages {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## Comportement spécifique aux bases de données {#database-specific-behavior}

### Bases de données prises en charge {#supported-databases}

La pagination Kysera prend en charge PostgreSQL, MySQL, SQLite et MSSQL. Le dialecte est généralement détecté automatiquement mais peut être spécifié explicitement.

### Exigences spécifiques à MSSQL {#mssql-specific-requirements}

MSSQL impose des exigences spécifiques pour la pagination par décalage :

#### Pagination par décalage (offset) {#offset-pagination}

MSSQL exige une clause `ORDER BY` lors de l'utilisation de la pagination par décalage. Kysera utilise la syntaxe `OFFSET/FETCH NEXT` :

```typescript
import { paginate } from '@kysera/core'

// MSSQL offset pagination
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // ORDER BY required for MSSQL
  {
    page: 1,
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT * FROM users
// ORDER BY id ASC
// OFFSET 0 ROWS
// FETCH NEXT 20 ROWS ONLY
```

**Important :** Si vous tentez une pagination par décalage sur MSSQL sans clause `ORDER BY`, la requête échouera.

#### Pagination par curseur {#cursor-pagination}

La pagination par curseur sur MSSQL utilise la clause `TOP` pour des requêtes efficaces :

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
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT TOP 21 * FROM posts
// WHERE (created_at < @p1 OR (created_at = @p1 AND id < @p2))
// ORDER BY created_at DESC, id DESC
```

### PostgreSQL {#postgresql}

PostgreSQL utilise la syntaxe `LIMIT` standard ; les curseurs multicolonnes produisent les mêmes conditions composées que sur les autres dialectes :

```typescript
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20
  }
)

// Generated SQL:
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21
```

(La ligne supplémentaire — `LIMIT 21` pour `limit: 20` — est récupérée pour calculer `hasNext`, puis écartée.)

### MySQL et SQLite {#mysql-and-sqlite}

MySQL et SQLite utilisent la syntaxe `LIMIT/OFFSET` standard :

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

### Détection automatique vs dialecte explicite {#auto-detection-vs-explicit-dialect}

Le paramètre dialecte est optionnel. Kysera détecte généralement automatiquement le type de base de données depuis l'instance Kysely, mais vous pouvez le surcharger :

<!-- doc-snippet: skip -->
```typescript
// Auto-detected (recommended)
const result = await paginate(query, { page: 1, limit: 20 })

// Explicit dialect (for testing or specific optimizations)
const result = await paginate(query, {
  page: 1,
  limit: 20,
  dialect: 'mssql'
})
```
