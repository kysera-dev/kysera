---
title: "Vue d'ensemble des plugins"
description: "Présentation du système de plugins de Kysera"
slug: "/fr/docs/plugins/overview"
locale: "fr"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# Système de plugins {#plugin-system}

Le système de plugins de Kysera permet d'étendre les fonctionnalités des repositories sans modifier le code central. Tous les plugins fonctionnent via la couche d'exécution unifiée de **@kysera/executor**, offrant un comportement cohérent aussi bien avec le pattern Repository qu'avec le pattern DAL.

## Plugins disponibles {#available-plugins}

| Plugin                                      | Package               | Description                                              |
| ------------------------------------------- | --------------------- | -------------------------------------------------------- |
| [Soft Delete](/fr/docs/plugins/soft-delete) | `@kysera/soft-delete` | Marquer des enregistrements comme supprimés sans les effacer |
| [Audit](/fr/docs/plugins/audit)             | `@kysera/audit`       | Suivre toutes les modifications en base avec historique  |
| [Timestamps](/fr/docs/plugins/timestamps)   | `@kysera/timestamps`  | Gestion automatique de created_at/updated_at             |
| [RLS](/fr/docs/plugins/rls)                 | `@kysera/rls`         | Sécurité au niveau des lignes pour apps multi-tenant     |

## Utiliser les plugins {#using-plugins}

### Configuration de base avec le pattern Repository {#basic-setup-with-repository-pattern}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { timestampsPlugin, type TimestampMethods } from '@kysera/timestamps'
import type { Kysely } from 'kysely'

interface User {
  id: number
  email: string
  created_at: Date
  updated_at: Date | null
  deleted_at: Date | null
}
interface Database { users: User }

async function userTools(db: Kysely<Database>, getUserId: () => string | null) {
  const orm = await createORM(db, [softDeletePlugin(), auditPlugin({ getUserId }), timestampsPlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User> &
    AuditRepositoryExtensions<User> & TimestampMethods<User>
  return {
    archive: (id: number) => users.softDelete(id),
    history: (id: number) => users.getAuditHistory(id),
    recent: () => users.findRecentlyCreated()
  }
}
```

### Configuration de base avec le pattern DAL {#basic-setup-with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, createContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin()
])

// DAL queries automatically get plugin behavior
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

const ctx = createContext(executor)
const users = await getActiveUsers(ctx) // Soft-delete filter applied automatically!
```

## Architecture des plugins {#plugin-architecture}

Le système de plugins de Kysera repose sur **@kysera/executor**, qui fournit une couche d'exécution unifiée pour les patterns Repository et DAL. Les plugins sont validés, triés par dépendances et par priorité, et peuvent étendre les fonctionnalités de plusieurs manières :

### 1. Interception de requêtes {#1-query-interception}

Modifiez les constructeurs de requêtes avant l'exécution. Fonctionne dans **les deux patterns Repository et DAL** :

<!-- doc-snippet: skip -->
```typescript
interceptQuery(qb, context) {
  if (context.operation === 'select') {
    // Automatically filter soft-deleted records
    return qb.where('deleted_at', 'is', null)
  }
  return qb
}
```

**Opérations interceptées :**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE, Kysely 0.28+)

### 2. Extension de Repository (Repository uniquement) {#2-repository-extension-repository-only}

Ajoutez de nouvelles méthodes aux repositories :

<!-- doc-snippet: skip -->
```typescript
extendRepository(repo) {
  return {
    ...repo,
    async softDelete(id) { /* ... */ },
    async restore(id) { /* ... */ }
  }
}
```

### Cycle de vie des plugins {#plugin-lifecycle}

Les plugins suivent un cycle de vie complet géré par l'exécuteur :

1. **Validation** : les plugins sont validés pour vérifier les dépendances, les conflits et les références circulaires
2. **Ordonnancement** : l'ordre des plugins est résolu par tri topologique avec priorité
3. **Initialisation** : `onInit()` est appelé pour chaque plugin dans l'ordre
4. **Exécution** : l'interception de requêtes et les extensions de repository sont appliquées
5. **Nettoyage** : `onDestroy()` est appelé lorsque l'exécuteur est détruit (si implémenté)

### Fonctionnement {#how-it-works}

1. **createORM** ou **createExecutor** valide et initialise les plugins
2. **Executor** enveloppe Kysely dans un Proxy qui intercepte les méthodes de construction de requêtes
3. **L'interception de requêtes** s'applique à : `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`, `mergeInto`
4. **Les extensions de repository** ajoutent des méthodes via `extendRepository()`
5. **L'encapsulation des transactions** préserve le comportement des plugins dans les transactions
6. **Le nettoyage** s'effectue via `onDestroy()` lors de la destruction de l'exécuteur

**Méthodes interceptées :**

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → 'select'
  'insertInto',   // INSERT queries → 'insert'
  'updateTable',  // UPDATE queries → 'update'
  'deleteFrom',   // DELETE queries → 'delete'
  'replaceInto',  // MySQL REPLACE  → 'replace'
  'mergeInto'     // SQL MERGE      → 'merge'
] as const
```

## Interface de plugin {#plugin-interface}

```typescript
interface Plugin {
  /** Unique plugin name (e.g., '@kysera/soft-delete') */
  readonly name: string

  /** Plugin version (semantic versioning) */
  readonly version: string

  /** Plugins this depends on (must be loaded first) */
  readonly dependencies?: readonly string[]

  /** Higher priority = runs first (default: 0) */
  readonly priority?: number

  /** Incompatible plugins */
  readonly conflictsWith?: readonly string[]

  /**
   * Lifecycle: Called once when plugin is initialized
   * Use for setup, validation, or checking database schema
   */
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void

  /**
   * Query interception: Modify query builder before execution
   * Works in both Repository and DAL patterns
   * Applied to: selectFrom, insertInto, updateTable, deleteFrom, replaceInto, mergeInto
   */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /**
   * Repository extensions: Add methods to repositories
   * Repository pattern only (not available in DAL)
   */
  extendRepository?<T extends object>(repo: T): T

  /**
   * Lifecycle: Called when plugin is destroyed/cleaned up
   * Use for cleanup tasks (close connections, clear intervals, etc.)
   */
  onDestroy?(): Promise<void> | void
}

interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'

  /**
   * Base table name without schema qualifier or alias.
   * For selectFrom('public.users as u') this is 'users'.
   */
  readonly table: string

  /** Table alias when the reference was aliased ('users as u' → 'u') */
  readonly alias?: string

  /** Original table expression as written (e.g. 'public.users as u') */
  readonly tableExpression?: string

  /**
   * Current schema context (from withSchema(), or an explicit qualifier
   * in the table expression, which takes precedence).
   * undefined means default schema is being used.
   */
  readonly schema?: string

  /** Metadata shared across plugin chain */
  readonly metadata: Record<string, unknown>
}
```

:::note{title="Tables avec alias"}
Lorsque vous ajoutez des conditions sur des colonnes dans `interceptQuery`, qualifiez-les avec `context.alias ?? context.table` — une fois qu'une table possède un alias, SQL n'expose que l'alias comme nom de corrélation.
:::

## Ordre des plugins {#plugin-order}

L'ordre des plugins est déterminé par l'algorithme `resolvePluginOrder` :

1. **Tri topologique** : les plugins ayant des dépendances DOIVENT s'exécuter après leurs dépendances
2. **Priorité** : à niveau égal, une `priority` plus élevée s'exécute en premier (par défaut : 0)
3. **Départage** : ordre alphabétique par nom pour garantir la stabilité

```typescript
// Plugins are automatically sorted by priority (higher = runs first)
const orm = await createORM(db, [
  auditPlugin(),        // priority: 50  (AUDIT)
  softDeletePlugin(),   // priority: 500 (FILTER)
  rlsPlugin({ schema }),// priority: 1000 (SECURITY - runs first!)
  timestampsPlugin()    // priority: 100 (TRANSFORM)
])

// Actual execution order (highest priority first):
// 1. RLS        (1000) - Security: enforce access policies
// 2. Soft-delete (500) - Filter: exclude deleted records
// 3. Timestamps  (100) - Transform: inject timestamps
// 4. Audit        (50) - Audit: log final state of operations
```

:::tip{title="Recommandations de priorité"}

- **1100** : plugins de contexte (routage de schéma, portée de requête) - s'exécutent avant la sécurité afin que les plugins de sécurité puissent lire le contexte résolu ; le `schemaPlugin` intégré de `@kysera/executor` s'exécute à ce niveau
- **1000** : plugins de sécurité (RLS) - doivent appliquer les politiques d'accès avant toute autre opération
- **500** : plugins de filtrage (soft-delete) - filtrent les enregistrements après la sécurité
- **100** : plugins de transformation (timestamps) - modifient les données
- **50** : plugins d'audit - capturent l'état final après toutes les transformations
- **0** : priorité par défaut
- **-100** : plugins de débogage - journalisation, profilage (s'exécutent en dernier)

Ces paliers sont exportés sous `PLUGIN_PRIORITIES` (`CONTEXT`, `SECURITY`, `FILTER`, `TRANSFORM`, `AUDIT`, `DEFAULT`, `DEBUG`) depuis `@kysera/core`.
:::

## Validation des plugins {#plugin-validation}

Le package **@kysera/executor** valide les plugins lors de l'initialisation afin d'en garantir la correction :

**Vérifications de validation :**

- ✅ Aucun nom de plugin en double
- ✅ Toutes les dépendances sont présentes
- ✅ Aucune dépendance circulaire (détectée via DFS)
- ✅ Aucun plugin en conflit

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([pluginA, pluginB])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'DUPLICATE_NAME' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'CONFLICT' | 'INITIALIZATION_FAILED'
    console.log(error.details) // { pluginName, missingDependency?, conflictingPlugin?, cycle? }
  }
}
```

**La validation s'effectue automatiquement :**

- Lors de l'appel à `createORM(db, plugins)` (via `createExecutor`)
- Lors de l'appel direct à `createExecutor(db, plugins)`

Si le `onInit()` d'un plugin lève une exception lors de la création de l'exécuteur, l'échec est remonté sous forme de `PluginValidationError` de type `'INITIALIZATION_FAILED'`.

## Créer des plugins personnalisés {#creating-custom-plugins}

Consultez le [Guide de création de plugins](/fr/docs/plugins/authoring-guide) pour obtenir des instructions détaillées sur la création de vos propres plugins.

```typescript
const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  extendRepository(repo) {
    return {
      ...repo,
      async myCustomMethod() {
        // Custom logic
      }
    }
  }
})
```
