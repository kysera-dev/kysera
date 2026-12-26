---
title: "Pagination"
description: "Stratégies et implémentation de la pagination"
slug: "/fr/docs/guides/pagination"
locale: "fr"
canonicalId: "guides/pagination"
canonicalSha256: "284b9547681683b0"
---

# Pagination {#pagination}

Implémenter une pagination efficace avec Kysera.

## Offset léger (applyOffset) {#lightweight-offset-applyoffset}

Lorsque vous n'avez pas besoin du nombre total d'éléments, utilisez `applyOffset` pour obtenir un gain de performance d'environ 50 % :

```typescript
import { applyOffset } from '@kysera/core'

// Simple pagination without COUNT(*)
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Infinite scroll pattern
async function loadMore(offset: number) {
  const posts = await applyOffset(
    db.selectFrom('posts').selectAll().where('published', '=', true).orderBy('created_at', 'desc'),
    { limit: 20, offset }
  ).execute()

  return {
    posts,
    hasMore: posts.length === 20 // If full page, might be more
  }
}
```

**Caractéristiques principales :**

- Aucune requête COUNT(\*)
- Limite : 1 à 100 (bornée automatiquement ; `applyOffset` utilise un maximum interne de 100)
- Compatible avec PostgreSQL, MySQL, SQLite et MSSQL

**Vérification des bornes :**

```typescript
// Limit is automatically clamped to valid range
applyOffset(query, { limit: 0 }) // Uses 1 (minimum)
applyOffset(query, { limit: 20000 }) // Uses 100 (internal max for applyOffset)
applyOffset(query, { limit: -5 }) // Uses 1 (minimum)
```

## Pagination par offset {#offset-pagination}

Pagination traditionnelle par numéro de page avec calcul du total.

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('posts').selectAll().where('status', '=', 'published'),
  { page: 1, limit: 20 }
)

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

### Vérification des bornes {#bounds-checking}

Kysera applique automatiquement des limites sûres pour éviter les problèmes de performance :

```typescript
// Page bounds (internal max = 1,000,000)
paginate(query, { page: 0 }) // Uses page 1 (minimum)
paginate(query, { page: 15000 }) // Uses page 15000 (within bounds)
paginate(query, { page: 2_000_000 }) // Uses page 1,000,000 (max)
paginate(query, { page: -5 }) // Uses page 1 (minimum)

// Limit bounds (internal max = 10,000 for paginate/paginateCursor)
paginate(query, { page: 1, limit: 0 }) // Uses limit 0 (special case: no results)
paginate(query, { page: 1, limit: 20000 }) // Uses limit 10,000 (max)
paginate(query, { page: 1, limit: -10 }) // Uses limit 1 (minimum)

// MSSQL requires ORDER BY for offset pagination
paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

**Important :** Des numéros de page élevés avec une pagination par offset peuvent ignorer de nombreuses lignes et dégrader les performances. Pour les grands jeux de données ou les numéros de page élevés, utilisez plutôt la pagination par curseur.

### Quand l'utiliser {#when-to-use}

- Besoin de numéros de page (par ex. « Page 3 sur 10 »)
- Jeux de données de petite à moyenne taille
- Accès aléatoire à n'importe quelle page requis
- Panneaux d'administration, listes simples

### Avantages et inconvénients {#pros-and-cons}

| Avantages                        | Inconvénients                                  |
| -------------------------------- | ---------------------------------------------- |
| Simple à implémenter             | O(n) pour les pages élevées                    |
| Numéros de page                  | Incohérente lors de modifications des données  |
| Accès direct à n'importe quelle page | Dégradation des performances               |
| Bornes intégrées                 | Limite maximale de 10 000 lignes par page      |

## Pagination par curseur {#cursor-pagination}

Pagination efficace basée sur un jeu de clés (*keyset pagination*).

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Always include unique tie-breaker
  ],
  limit: 20
})

// Next page
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### Vérification des bornes {#bounds-checking-1}

La pagination par curseur applique également des bornes de limite par sécurité :

<!-- doc-snippet: skip -->
```typescript
// Limit bounds automatically enforced (internal max = 10,000)
paginateCursor(query, { orderBy: [...], limit: 0 }) // Uses 0 (special case: no results)
paginateCursor(query, { orderBy: [...], limit: 20000 }) // Uses 10,000 (max)
paginateCursor(query, { orderBy: [...], limit: -10 }) // Uses 1 (minimum)

// No page limit - cursor pagination scales to any dataset size
const millionthPage = await paginateCursor(query, {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  cursor: lastCursor // Still O(log n) performance!
})

// MSSQL uses TOP clause for cursor pagination
paginateCursor(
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
```

### Quand l'utiliser {#when-to-use-1}

- Grands jeux de données
- Interface à défilement infini
- Données en temps réel (insertions/suppressions fréquentes)
- Réponses d'API
- Applications mobiles
- Lorsque vous avez besoin de performances constantes quelle que soit la taille du jeu de données

### Avantages et inconvénients {#pros-and-cons-1}

| Avantages                              | Inconvénients                       |
| -------------------------------------- | ----------------------------------- |
| O(log n) avec un index                 | Pas de numéros de page              |
| Stable face aux modifications de données | Accès séquentiel uniquement       |
| Performances constantes                | Plus complexe                       |
| Aucune limite de page                  | Nécessite un ordre unique           |

## Pagination avec les repositories {#repository-pagination}

Utilisation des méthodes de repository :

```typescript
// Offset
const page = await userRepo.paginate({
  limit: 20,
  offset: 0,
  orderBy: 'created_at',
  orderDirection: 'desc'
})

// Cursor
const result = await userRepo.paginateCursor({
  limit: 20,
  cursor: null,
  orderBy: 'created_at',
  orderDirection: 'desc'
})
```

## Implémentation d'API {#api-implementation}

### API REST avec offset {#rest-api-with-offset}

```typescript
app.get('/posts', async (req, res) => {
  const page = parseInt(req.query.page) || 1
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)

  const result = await paginate(db.selectFrom('posts').selectAll(), { page, limit })

  res.json({
    data: result.data,
    meta: {
      page: result.pagination.page,
      limit: result.pagination.limit,
      total: result.pagination.total,
      totalPages: result.pagination.totalPages
    },
    links: {
      self: `/posts?page=${page}&limit=${limit}`,
      first: `/posts?page=1&limit=${limit}`,
      last: `/posts?page=${result.pagination.totalPages}&limit=${limit}`,
      next: result.pagination.hasNext ? `/posts?page=${page + 1}&limit=${limit}` : null,
      prev: result.pagination.hasPrev ? `/posts?page=${page - 1}&limit=${limit}` : null
    }
  })
})
```

### API REST avec curseur {#rest-api-with-cursor}

```typescript
app.get('/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit,
    cursor
  })

  res.json({
    data: result.data,
    meta: {
      hasMore: result.pagination.hasNext
    },
    cursors: {
      next: result.pagination.nextCursor,
      prev: result.pagination.prevCursor
    }
  })
})
```

## Filtrage par plage de dates {#date-range-filtering}

À combiner avec la pagination pour obtenir des résultats filtrés :

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Get posts from last month, paginated
const result = await applyOffset(
  applyDateRange(db.selectFrom('posts').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: new Date('2024-01-01'),
    to: new Date('2024-01-31')
  }),
  { limit: 50 }
).execute()

// Last N days helper
function getLastNDays(days: number) {
  const now = new Date()
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
  return { from, to: now }
}

const recentPosts = await applyDateRange(
  db.selectFrom('posts').selectAll(),
  'created_at',
  getLastNDays(7)
).execute()
```

## Comportement spécifique aux bases de données {#database-specific-behavior}

### Bases de données prises en charge {#supported-databases}

La pagination Kysera prend en charge **PostgreSQL**, **MySQL**, **SQLite** et **MSSQL**. Le dialecte n'est **pas** détecté automatiquement : `paginate` et `paginateCursor` lisent uniquement l'option `dialect` et utilisent par défaut la syntaxe SQL standard `LIMIT/OFFSET`. Sur MSSQL, vous **devez** passer `dialect: 'mssql'` pour obtenir du SQL valide.

### Exigences et optimisations MSSQL {#mssql-requirements-and-optimizations}

MSSQL possède des exigences et optimisations spécifiques pour la pagination :

#### Pagination par offset {#offset-pagination-1}

MSSQL **exige** une clause `ORDER BY` lors de l'utilisation de la pagination par offset. Kysera utilise la syntaxe MSSQL `OFFSET/FETCH NEXT` :

<!-- doc-snippet: skip -->
```typescript
import { paginate } from '@kysera/core'

// CORRECT: ORDER BY required for MSSQL
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required!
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

// WRONG: Will fail without ORDER BY
const result = await paginate(
  db.selectFrom('users').selectAll(), // Missing ORDER BY
  { page: 1, limit: 20, dialect: 'mssql' }
)
// Kysera emits the OFFSET/FETCH SQL as-is; SQL Server rejects it:
// "Invalid usage of the option NEXT in the FETCH statement."
```

#### Pagination par curseur {#cursor-pagination-1}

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

**Pourquoi TOP 21 pour une limite de 20 ?** La ligne supplémentaire est récupérée afin de déterminer s'il existe une page suivante (`hasNext`).

### Conditions de curseur multi-colonnes {#multi-column-cursor-conditions}

Les curseurs multi-colonnes génèrent des conditions OR composées — la même structure SQL sur chaque dialecte, quels que soient les sens de tri des colonnes :

```typescript
// All columns DESC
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

// Generated SQL (PostgreSQL shown):
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21

// Mixed directions work the same way - each column gets its own operator
const mixed = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'asc' } // asc compares with >, desc with <
    ],
    limit: 20
  }
)

// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id > $2)
// ORDER BY created_at DESC, id ASC
// LIMIT 21
```

Avec un index multi-colonnes correspondant à votre ORDER BY, ces conditions composées restent efficaces à n'importe quelle profondeur.

### MySQL et SQLite {#mysql-and-sqlite}

MySQL et SQLite utilisent la syntaxe standard `LIMIT/OFFSET` :

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

Tous deux prennent en charge la pagination par curseur avec des clauses WHERE standard :

```typescript
// MySQL cursor pagination
const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [{ column: 'id', direction: 'asc' }],
    limit: 20,
    dialect: 'mysql'
  }
)

// MySQL query:
// SELECT * FROM posts
// WHERE id > ?
// ORDER BY id ASC
// LIMIT 20
```

### Spécifier le dialecte {#specifying-the-dialect}

C'est l'option `dialect` qui contrôle la génération SQL — `paginate` et `paginateCursor` n'inspectent jamais votre instance Kysely. Lorsqu'elle est omise, elles génèrent du SQL standard `LIMIT/OFFSET`, qui fonctionne sur PostgreSQL, MySQL et SQLite. MSSQL fait exception : vous devez passer `dialect: 'mssql'` explicitement, sinon le SQL généré échouera sur le serveur :

```typescript
// PostgreSQL / MySQL / SQLite: no dialect needed
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20 }
)

// MSSQL: dialect is REQUIRED
const mssqlResult = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

Pour déduire le dialecte à l'exécution (par ex. dans du code multi-bases de données), utilisez `detectDialect` depuis `@kysera/core` :

```typescript
import { detectDialect, paginate } from '@kysera/core'

const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect }
)
```

## Optimisation de la base de données {#database-optimization}

### Index pour la pagination par curseur {#indexes-for-cursor-pagination}

```sql
-- PostgreSQL / MySQL / MSSQL
CREATE INDEX idx_posts_created_at ON posts (created_at DESC);

-- Multi-column (recommended for cursor pagination)
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- With filtering (all databases)
CREATE INDEX idx_posts_status_created ON posts (status, created_at DESC, id DESC);

-- MSSQL with INCLUDE columns (for covering index)
CREATE INDEX idx_posts_cursor_mssql ON posts (created_at DESC, id DESC)
INCLUDE (title, content, author_id);
```

### Index partiels {#partial-indexes}

```sql
-- PostgreSQL: Partial index for published posts only
CREATE INDEX idx_active_posts ON posts (created_at DESC, id DESC)
WHERE status = 'published';

-- MSSQL: Filtered index (similar to PostgreSQL partial index)
CREATE INDEX idx_active_posts_mssql ON posts (created_at DESC, id DESC)
WHERE status = 'published';
```

## Sécurité des curseurs {#cursor-security}

Empêchez la falsification des curseurs grâce à la signature et au chiffrement.

### Pourquoi la sécurité des curseurs est importante {#why-cursor-security-matters}

Les curseurs sont des valeurs encodées en base64 qui peuvent être décodées et modifiées par les clients. Sans protection, des utilisateurs malveillants peuvent :

- Falsifier les valeurs de curseur pour accéder à des données non autorisées
- Sauter à des positions arbitraires dans les jeux de résultats
- Contourner les limites de pagination
- Accéder à des données en dehors de leur périmètre d'autorisation

### Signature HMAC (recommandé) {#hmac-signing-recommended}

Signez les curseurs avec HMAC pour détecter toute falsification :

```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!, // Minimum 32 characters
    algorithm: 'sha256' // Default: sha256, options: sha256 | sha384 | sha512
  }
})

// Cursor format: base64-cursor.signature
// Example: aWQ=:MTA=.a1b2c3d4e5f6...

// Next page with same security options
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor,
  security: {
    secret: process.env.CURSOR_SECRET!,
    algorithm: 'sha256'
  }
})
```

**Les curseurs falsifiés lèvent une erreur `BadRequestError` :**

<!-- doc-snippet: skip -->
```typescript
try {
  await paginateCursor(query, {
    orderBy: [...],
    cursor: tamperedCursor,
    security: { secret: process.env.CURSOR_SECRET! }
  })
} catch (error) {
  // BadRequestError: Invalid cursor signature: cursor has been tampered with
}
```

### Chiffrement AES-256-GCM (sécurité maximale) {#aes-256-gcm-encryption-maximum-security}

Chiffrez les curseurs pour masquer entièrement leur contenu :

```typescript
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!,
    encrypt: true, // Enable AES-256-GCM encryption
    algorithm: 'sha384' // Optional: defaults to sha256
  }
})

// Cursor format: iv.encrypted.authTag.signature
// Values are completely hidden from client
```

**Avantages du chiffrement :**

- Les curseurs ne peuvent pas être décodés par les clients
- Masque complètement l'état de la pagination
- Empêche les fuites d'informations
- Détecte toujours la falsification via la signature HMAC

**Considérations de performance :**

| Méthode          | Vitesse     | Sécurité | Taille du curseur |
| ---------------- | ----------- | -------- | ----------------- |
| Aucune sécurité  | La plus rapide | Aucune | La plus petite    |
| Signature HMAC   | Rapide      | Élevée   | +64 octets        |
| AES-256-GCM      | Bonne       | Maximale | +128 octets       |

### Implémentation d'API sécurisée {#api-implementation-with-security}

```typescript
import { paginateCursor } from '@kysera/core'
import { BadRequestError } from '@kysera/core'

const CURSOR_SECRET = process.env.CURSOR_SECRET! // Set in environment

app.get('/api/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  try {
    const result = await paginateCursor(
      db.selectFrom('posts').selectAll(),
      {
        orderBy: [
          { column: 'created_at', direction: 'desc' },
          { column: 'id', direction: 'desc' }
        ],
        limit,
        cursor,
        security: {
          secret: CURSOR_SECRET,
          encrypt: true // Optional: use encryption for sensitive data
        }
      }
    )

    res.json({
      data: result.data,
      cursors: {
        next: result.pagination.nextCursor,
        prev: result.pagination.prevCursor
      }
    })
  } catch (error) {
    if (error instanceof BadRequestError) {
      // Tampered cursor detected
      return res.status(400).json({ error: 'Invalid cursor' })
    }
    throw error
  }
})
```

### Gestion des clés secrètes {#secret-key-management}

**Bonnes pratiques :**

<!-- doc-snippet: skip -->
```typescript
// ✅ Good: Environment variable
const secret = process.env.CURSOR_SECRET!

// ✅ Good: Key management service
const secret = await kms.getSecret('cursor-secret')

// ❌ Bad: Hard-coded secret
const secret = 'my-secret-key-12345' // Don't do this!

// ❌ Bad: Short secret
const secret = 'short' // Minimum 32 characters required
```

**Générer des secrets sécurisés :**

```bash
# Generate a secure 32-byte secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or use OpenSSL
openssl rand -hex 32
```

**Ajouter à l'environnement :**

```bash
# .env
CURSOR_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6
```

### Choix de l'algorithme {#algorithm-selection}

Choisissez l'algorithme HMAC en fonction de vos exigences de sécurité :

<!-- doc-snippet: skip -->
```typescript
// SHA-256 (default) - Fast, secure for most use cases
security: { secret, algorithm: 'sha256' }

// SHA-384 - Higher security, slightly slower
security: { secret, algorithm: 'sha384' }

// SHA-512 - Maximum security, larger signatures
security: { secret, algorithm: 'sha512' }
```

### Migration depuis des curseurs non signés {#migration-from-unsigned-cursors}

Faites expirer les anciens curseurs lors de la bascule. Demandez aux clients de redémarrer la pagination et conservez le secret côté serveur. Rejetez toute signature invalide : réessayer sans vérification annulerait silencieusement le contrôle d'intégrité.

```typescript standalone
import type { Kysely } from 'kysely'
import { paginateCursor } from '@kysera/core'

interface Database { posts: { id: number; tenant_id: number } }

function listPosts(db: Kysely<Database>, tenantId: number, secret: string, cursor?: string) {
  if (!secret) throw new Error('Missing cursor secret')
  // Old clients should restart at page one, without their legacy cursor.
  const query = db.selectFrom('posts').where('tenant_id', '=', tenantId).select('id')
  return paginateCursor(query, {
    orderBy: [{ column: 'id', direction: 'asc' }],
    cursor,
    limit: 20,
    security: { secret }
  })
}
```

## Bonnes pratiques {#best-practices}

### 1. Toujours inclure un critère de départage {#1-always-include-tie-breaker}

```typescript
// Good: Unique tie-breaker prevents duplicates
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique!
  ]
}

// Bad: May have inconsistent results
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. Limiter la taille maximale de page {#2-limit-maximum-page-size}

```typescript
const limit = Math.min(parseInt(req.query.limit) || 20, 100)
```

### 3. Utiliser un curseur pour les grands jeux de données {#3-use-cursor-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Large dataset? Use cursor
if (totalCount > 1000) {
  return paginateCursor(query, options)
}
// Small dataset? Offset is fine
return paginate(query, options)
```

### 4. Mettre en cache le nombre total {#4-cache-total-count}

Ce compteur est public au sein d'un tenant. Incluez chaque contrainte de visibilité dans la clé de cache, bornez le cache pour les processus de longue durée et invalidez-le lors des écritures lorsque l'exactitude immédiate est requise.

Pour la pagination par offset, la requête du nombre total peut être coûteuse :

```typescript standalone
import type { Kysely } from 'kysely'

interface Database { posts: { id: number; tenant_id: number; status: string } }

function createCounter(db: Kysely<Database>) {
  const counts = new Map<number, { count: bigint; until: number }>()
  return async (tenantId: number) => {
    const cached = counts.get(tenantId)
    if (cached && cached.until > Date.now()) return cached.count
    const result = await db.selectFrom('posts')
      .where('tenant_id', '=', tenantId)
      .where('status', '=', 'published')
      .select(eb => eb.fn.count('id').as('total'))
      .executeTakeFirstOrThrow()
    const count = BigInt(result.total)
    counts.set(tenantId, { count, until: Date.now() + 60000 })
    return count
  }
}
```

### 5. Envisager la pagination différée {#5-consider-deferred-pagination}

Pour les requêtes complexes, récupérez d'abord les identifiants :

```typescript
// Get just IDs (fast with index)
const ids = await db
  .selectFrom('posts')
  .select('id')
  .orderBy('created_at', 'desc')
  .limit(20)
  .offset(offset)
  .execute()

// Fetch full records
const posts = await db
  .selectFrom('posts')
  .selectAll()
  .where(
    'id',
    'in',
    ids.map(r => r.id)
  )
  .execute()
```
