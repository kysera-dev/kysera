---
title: "Dépannage et FAQ"
description: "Problèmes courants, solutions et foire aux questions pour Kysera"
slug: "/fr/docs/guides/troubleshooting"
locale: "fr"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# Dépannage et FAQ {#troubleshooting-faq}

Ce guide couvre les problèmes courants que vous pouvez rencontrer lors de l'utilisation de Kysera et propose des solutions ainsi que des contournements.

## Dépannage {#troubleshooting}

### Erreurs courantes {#common-errors}

#### « OFFSET/FETCH NEXT is not supported without ORDER BY » (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**Cause :** Microsoft SQL Server exige une clause `ORDER BY` lors de l'utilisation de la pagination par offset.

**Solution :** Ajoutez toujours `.orderBy()` avant d'appeler les méthodes de pagination :

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

Lors de l'utilisation des helpers de pagination :

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### Erreurs « Invalid pagination cursor » {#invalid-pagination-cursor-errors}

**Cause :** Le curseur provient d'une autre requête ou a été corrompu/altéré.

**Solution :** Assurez-vous que le curseur correspond aux colonnes spécifiées dans `orderBy` :

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**Important :** Les curseurs sont spécifiques à chaque requête et ne peuvent pas être réutilisés entre différentes requêtes ou différents ordres de colonnes.

---

#### « Cannot find module '@kysera/executor' » {#cannot-find-module-kyseraexecutor}

**Cause :** Dépendance manquante. Le paquet executor est requis pour le fonctionnement des plugins.

**Solution :** Installez le paquet executor :

```bash
pnpm add @kysera/executor
```

Assurez-vous que tous les paquets sont à jour :

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### Un plugin n'intercepte pas les requêtes {#plugin-not-intercepting-queries}

**Cause :** Utilisation d'une instance Kysely brute au lieu de l'exécuteur.

**Solution :** Créez et utilisez un exécuteur avec vos plugins :

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

Pour le pattern Repository :

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

Pour le pattern DAL :

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### Erreurs de typage avec du code spécifique au dialecte {#type-errors-with-dialect-specific-code}

**Cause :** La gestion des booléens et des types de données diffère selon les bases de données.

**Solution :** Utilisez des valeurs ou des utilitaires spécifiques au dialecte :

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### Délai de connexion dépassé avec MSSQL {#connection-timeout-with-mssql}

**Cause :** La base de données n'existe pas, la chaîne de connexion est incorrecte ou il y a un problème réseau.

**Solution :** Vérifiez votre configuration Tedious et assurez-vous que la base de données existe :

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

Créez la base de données si elle n'existe pas :

```sql
CREATE DATABASE kysera_test;
```

---

### Problèmes de performance {#performance-issues}

#### Pagination par offset lente sur de grands ensembles de données {#slow-offset-pagination-on-large-datasets}

**Problème :** La pagination par offset ralentit à mesure que l'offset augmente, car la base de données doit parcourir puis ignorer les lignes précédentes.

**Solution :** Utilisez la pagination par curseur pour les grands ensembles de données :

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**Benchmark :** La pagination par curseur maintient un temps de requête d'environ 1 à 2 ms quelle que soit la position, tandis que la pagination par offset peut se dégrader à 100 ms et plus sur de grands offsets.

---

#### Problèmes de mémoire avec de grands ensembles de résultats {#memory-issues-with-large-result-sets}

**Problème :** Charger des milliers de lignes en mémoire provoque des erreurs de dépassement de mémoire.

**Solution :** Utilisez le streaming natif de Kysely ou limitez la taille des pages :

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**Note :** Kysera ne fournit pas d'utilitaire `executeStream` séparé. Utilisez directement la méthode intégrée `.stream()` de Kysely pour diffuser de grands ensembles de données.

---

#### Requêtes lentes avec des plugins {#slow-queries-with-plugins}

**Problème :** L'enchaînement de plusieurs plugins ralentit les requêtes.

**Solution :** L'ordre d'exécution des plugins est fixé par `priority` (la priorité la plus élevée s'exécute en premier : RLS 1000 → soft-delete 500 → timestamps 100 → audit 50) — l'ordre du tableau que vous passez n'a pas d'importance. Optimisez en procédant ainsi :

1. Ajoutez des index en base de données sur les colonnes filtrées par les plugins
2. Profilez avec `withDebug` de `@kysera/debug`

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## FAQ {#faq}

### Questions générales {#general-questions}

#### Q : Puis-je utiliser Kysera sans l'exécuteur ? {#q-can-i-use-kysera-without-the-executor}

**R :** Oui, mais les plugins n'intercepteront pas les requêtes. Les utilitaires principaux (pagination, analyse d'erreurs, journalisation) fonctionnent avec Kysely brut :

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

Pour bénéficier de toutes les fonctionnalités des plugins (soft-delete, RLS, audit, etc.), utilisez `createExecutor()`.

---

#### Q : Quelles bases de données sont prises en charge ? {#q-which-databases-are-supported}

**R :** Kysera prend en charge toutes les bases de données supportées par Kysely :

| Base de données    | Testée | Notes                                      |
| ------------------ | ------ | ------------------------------------------ |
| PostgreSQL         | ✅     | Cible principale de développement          |
| MySQL              | ✅     | Prise en charge complète                   |
| SQLite             | ✅     | Les valeurs booléennes utilisent 1/0       |
| MSSQL (SQL Server) | ✅     | Requiert ORDER BY pour OFFSET              |
| PlanetScale        | ⚠️     | Compatible MySQL                           |
| CockroachDB        | ⚠️     | Compatible PostgreSQL                      |
| Oracle             | ❓     | Non testée, devrait fonctionner via Kysely |

---

#### Q : Comment gérer les différents types booléens entre bases de données ? {#q-how-do-i-handle-different-boolean-types-across-databases}

**R :** Utilisez des valeurs spécifiques au dialecte ou créez des utilitaires d'abstraction :

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### Q : Puis-je utiliser plusieurs plugins ensemble ? {#q-can-i-use-multiple-plugins-together}

**R :** Oui, passez un tableau à `createExecutor()` :

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

Notez que `timestampsPlugin` et `auditPlugin` fonctionnent uniquement via `extendRepository` — ils ne font rien sur les requêtes directes de l'exécuteur ou du DAL. Pour obtenir les horodatages automatiques et la journalisation d'audit, utilisez `createORM()` et des repositories créés avec `orm.createRepository()`.

L'ordre du tableau n'a pas d'importance : l'ordre d'exécution est résolu à partir de la propriété `priority` de chaque plugin (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50).

---

#### Q : Comment exécuter les tests sur plusieurs bases de données ? {#q-how-do-i-run-tests-against-multiple-databases}

Exécutez ces commandes à la racine du dépôt Kysera avec un moteur Docker local
et Compose. L'aperçu liste les étapes sans contacter Docker.

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

Le script `test:docker` invoque `xec test-docker`. Il démarre un projet
PostgreSQL et MySQL jetable, attend qu'il soit prêt, exécute la suite
sérialisée puis nettoie l'environnement. L'option `--mssql` ajoute SQL Server en mode expérimental.
Consultez [Configuration Docker](/fr/docs/guides/multi-database#docker-setup) pour plus de détails.

Pour des services de test dédiés existants, définissez d'abord leurs hôtes et ports.
Utilisez `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db`
pour sélectionner PostgreSQL et désactiver la découverte des autres services réseau.
Un indicateur non défini peut déclencher une sonde de port locale.

Dans une suite applicative distincte, utilisez des indicateurs explicites d'activation pour chaque
service.

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### Q : Quelle est la taille maximale d'une page ? {#q-whats-the-maximum-page-size}

**R :** Le maximum est de **10 000 éléments par page**. Les limites supérieures sont plafonnées en interne — ce plafond est privé au module, il ne peut donc pas être importé ni configuré :

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**Pourquoi cette limite ?**

- Évite les problèmes de mémoire accidentels
- Protège la base de données contre les requêtes coûteuses
- Encourage la pagination par curseur pour les grands ensembles de données

**Pour passer outre (non recommandé) :**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Questions sur Repository et DAL {#repository--dal-questions}

#### Q : Dois-je utiliser Repository ou DAL ? {#q-should-i-use-repository-or-dal}

**R :** Utilisez les deux ensemble (pattern CQRS léger) :

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**Utilisez Repository lorsque :**
- Opérations CRUD
- Validation Zod nécessaire
- Mutations sûres vis-à-vis des types
- Manipulation d'entités uniques

**Utilisez DAL lorsque :**
- Jointures complexes
- Agrégations
- Requêtes personnalisées
- Opérations en lecture seule

---

#### Q : Comment partager des plugins entre Repository et DAL ? {#q-how-do-i-share-plugins-between-repository-and-dal}

**R :** L'exécuteur permet le partage de plugins :

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### Q : Puis-je désactiver des plugins pour certaines requêtes ? {#q-can-i-disable-plugins-for-specific-queries}

**R :** Oui — contournez tous les plugins avec l'instance Kysely brute, ou désactivez le comportement d'un plugin spécifique via les métadonnées de requête :

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

Vous pouvez aussi utiliser les métadonnées de plugin par requête — soft-delete ignore son filtre lorsque `includeDeleted` est défini :

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### Questions sur les plugins {#plugin-questions}

#### Q : Comment créer des plugins personnalisés ? {#q-how-do-i-create-custom-plugins}

**R :** Implémentez l'interface `Plugin` de `@kysera/executor` :

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

Les plugins Kysera interceptent les **query builders** (`interceptQuery`), et non les AST de requêtes. Un hook `transformQuery` appartient à l'API `KyselyPlugin` de Kysely — si vous avez besoin de transformations au niveau AST, écrivez un plugin Kysely et attachez-le avec `db.withPlugin()`.

Consultez les plugins existants pour des exemples :
- `@kysera/soft-delete` - Injection simple de clause WHERE
- `@kysera/rls` - Filtrage par locataire (tenant)
- `@kysera/audit` - Méthodes d'extension de repository (journalisation d'audit + restauration)

---

#### Q : Les plugins fonctionnent-ils avec les transactions ? {#q-do-plugins-work-with-transactions}

**R :** Oui, les plugins sont conservés dans les transactions :

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

Pour Repository :

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## Ressources complémentaires {#additional-resources}

- [Concepts fondamentaux](/fr/docs/core-concepts/overview)
- [Guide de pagination](/fr/docs/guides/pagination)
- [Guide de gestion des erreurs](/fr/docs/core-concepts/error-handling)
- [Développement de plugins](/fr/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**Vous rencontrez toujours des problèmes ?** [Ouvrez une issue sur GitHub](https://github.com/kysera-dev/kysera/issues/new) en précisant :
- La version de Kysera (`@kysera/core`, `@kysera/executor`, etc.)
- Le type et la version de la base de données
- Un code minimal de reproduction
- Les messages d'erreur et les traces de pile (stack traces)
