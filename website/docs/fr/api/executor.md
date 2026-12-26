---
title: "@kysera/executor"
description: "Référence API de la couche d'exécution unifiée"
slug: "/fr/docs/api/executor"
locale: "fr"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Couche d'exécution unifiée pour Kysera — Wrapper Kysely compatible avec les plugins permettant aux plugins de fonctionner de manière transparente avec les patterns Repository et DAL.

## Installation {#installation}

```bash
npm install @kysera/executor kysely
```

## Vue d'ensemble {#overview}

**Dépendances :** Aucune (peer : kysely >=0.29.0)

`@kysera/executor` fournit un système de plugins unifié qui fonctionne de manière transparente avec les patterns Repository et DAL. Il encapsule les instances Kysely avec des capacités d'interception par plugins tout en maintenant une sûreté de typage complète et un surcoût nul lorsque les plugins ne sont pas actifs.

## Fonctionnalités clés {#key-features}

- **Système de plugins unifié** - Architecture de plugins unique pour Repository et DAL
- **Surcoût nul** - Aucun impact sur les performances lorsqu'aucun plugin d'interception n'est enregistré
- **Typage sûr** - Prise en charge complète de TypeScript avec préservation des types Kysely
- **Prise en charge des transactions** - Les plugins se propagent automatiquement à travers les transactions
- **Validation des plugins** - Détecte les conflits, les dépendances manquantes et les dépendances circulaires
- **Multi-environnement** - Fonctionne avec Node.js, Bun et Deno

## Démarrage rapide {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**Méthodes interceptées :**

L'executor intercepte ces méthodes Kysely pour appliquer les plugins :

- `selectFrom(table)` - Requêtes SELECT
- `insertInto(table)` - Requêtes INSERT
- `updateTable(table)` - Requêtes UPDATE
- `deleteFrom(table)` - Requêtes DELETE
- `replaceInto(table)` - Requêtes MySQL REPLACE
- `mergeInto(table)` - Requêtes SQL MERGE (Kysely 0.28+)

**Formes de référence de table :**

Chaque forme sous chaîne de caractères acceptée par kysely est comprise — les plugins reçoivent toujours le nom de table *de base* afin que les listes d'autorisation continuent de correspondre, ainsi que l'alias pour une qualification correcte des colonnes :

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`, `context.alias = 'u'`
- `'auth.users as u'` → ajoute `context.schema = 'auth'`
- `['users as u', 'posts']` (jointure croisée) → les plugins s'exécutent une fois par entrée
- Les arguments de sous-requête ou de constructeur dynamique passent sans interception

Les plugins qui ajoutent des conditions sur les colonnes doivent les qualifier avec `context.alias ?? context.table` (une fois qu'une table possède un alias, SQL n'expose plus que l'alias comme nom de corrélation). L'expression brute est disponible via `context.tableExpression`, et `parseTableReference(expression)` est exportée pour l'outillage personnalisé.

**Instances dérivées (couverture kysely 0.29) :**

Les API Kysely qui retournent des instances dérivées sont ré-encapsulées, de sorte que l'interception par plugins ne soit jamais silencieusement perdue :

- `withSchema()` — ré-encapsulée par proxy avec le contexte de schéma (en cache LRU)
- `with()` / `withRecursive()` — les callbacks de CTE reçoivent un créateur compatible avec les plugins ; la forme d'expression directe de kysely 0.29 (`with(name, query)`) passe directement
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — ré-encapsulées par proxy
- `withPlugin()` / `withoutPlugins()` conservent les intercepteurs Kysera. `withoutPlugins()` supprime les plugins Kysely, y compris le schéma défini par `withSchema()`. Réappliquez cette portée avant d'exécuter une requête spécifique à un schéma.
- `transaction()` — surface complète du builder incluant `setIsolationLevel()` et `setAccessMode()` ; le callback reçoit une transaction compatible avec les plugins
- `startTransaction()` — les transactions contrôlées sont compatibles avec les plugins, y compris les transactions retournées par les commandes `savepoint()` / `rollbackToSavepoint()` / `releaseSavepoint()`
- `connection()` — le callback reçoit une instance à connexion unique compatible avec les plugins

Toutes les autres méthodes Kysely passent sans modification (les accesseurs natifs `#private` tels que `db.schema`, `db.fn` et `db.dynamic` fonctionnent correctement à travers le proxy).

## Fonctions principales {#core-functions}

### createExecutor {#createexecutor}

Crée un executor compatible avec les plugins avec initialisation asynchrone des plugins.

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**Paramètres :**

- `db` - Instance de base de données Kysely
- `plugins` - Tableau de plugins à appliquer (par défaut : `[]`)
- `config.enabled` - Active/désactive l'interception des plugins à l'exécution (par défaut : `true`)

**Retourne :** `KyseraExecutor<DB>` - Wrapper Kysely compatible avec les plugins

**Exemple :**

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// With multiple plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// With config
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Use like normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

**Initialisation des plugins :**

Les plugins sont :

1. Validés pour détecter les conflits et vérifier les dépendances
2. Triés par priorité et dépendances (tri topologique)
3. Initialisés via le hook de cycle de vie `onInit` (asynchrone)
4. Mis en cache pour une interception efficace

**Performances :**

- **Aucun plugin / aucun intercepteur :** Retourne un Proxy léger qui ajoute les propriétés marqueurs `__kysera*` et ignore complètement l'interception des requêtes (surcoût quasi nul). Les API d'instances dérivées (`transaction()`, `connection()`, `withSchema()`, `with()`) retournent toujours des instances ré-encapsulées afin que les marqueurs et les plugins soient préservés
- **Avec intercepteurs :** Utilise un Proxy optimisé avec mise en cache des méthodes

### destroyExecutor {#destroyexecutor}

Détruit un executor et appelle les hooks de nettoyage de tous les plugins.

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**Paramètres :**

- `executor` - Instance `KyseraExecutor` à détruire

**Retourne :** `Promise<void>` - Se résout lorsque tous les hooks `onDestroy` des plugins sont terminés

**Exemple :**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**Cas d'utilisation :**

- Arrêt de l'application - nettoyer les ressources des plugins (connexions, minuteurs, etc.)
- Tests - garantir un état propre entre les tests
- Rechargement à chaud - détruire l'ancien executor avant d'en créer un nouveau
- Gestion des ressources - libérer explicitement les ressources des plugins

**Comportement :**

- Appelle le hook `onDestroy()` pour chaque plugin dans l'ordre inverse (dépendances en dernier)
- Ignore les plugins sans hook `onDestroy`
- Les erreurs dans les hooks `onDestroy` sont collectées — chaque hook s'exécute tout de même, puis une seule erreur agrégée est levée à la fin
- Des appels multiples invoqueront à nouveau les hooks `onDestroy` -- veillez à ne l'appeler qu'une seule fois

### createExecutorSync {#createexecutorsync}

Version synchrone de `createExecutor` qui ignore l'initialisation asynchrone des plugins.

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**Paramètres :**

- `db` - Instance de base de données Kysely
- `plugins` - Tableau de plugins à appliquer (par défaut : `[]`)
- `config.enabled` - Active/désactive l'interception des plugins (par défaut : `true`)

**Retourne :** `KyseraExecutor<DB>` - Wrapper Kysely compatible avec les plugins

**Exemple :**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**Cas d'utilisation :**

- Plugins sans hooks `onInit`
- Chemins d'initialisation critiques pour les performances
- Scénarios de test où l'initialisation n'est pas nécessaire

**Limitations :**

- N'appelle pas les hooks `plugin.onInit()`
- Les plugins nécessitant une initialisation asynchrone ne fonctionneront pas correctement

### isKyseraExecutor {#iskyseraexecutor}

Garde de type pour vérifier si une valeur est un `KyseraExecutor`.

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**Paramètres :**

- `value` - Instance Kysely ou KyseraExecutor à vérifier

**Retourne :** `true` si la valeur est un KyseraExecutor, `false` sinon

**Exemple :**

```typescript
import { isKyseraExecutor, createExecutor } from '@kysera/executor'

function processDb(db: Kysely<DB> | KyseraExecutor<DB>) {
  if (isKyseraExecutor(db)) {
    const plugins = db.__plugins
    console.log(`Using ${plugins.length} plugins`)
  } else {
    console.log('Plain Kysely instance')
  }
}

const executor = await createExecutor(db, [softDeletePlugin()])
processDb(executor) // "Using 1 plugins"
processDb(db) // "Plain Kysely instance"
```

### getPlugins {#getplugins}

Récupère la liste des plugins d'un KyseraExecutor.

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**Paramètres :**

- `executor` - Instance KyseraExecutor

**Retourne :** Tableau de plugins dans l'ordre d'exécution

**Exemple :**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

Récupère l'instance Kysely brute à partir d'un executor, en contournant les intercepteurs de plugins.

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**Paramètres :**

- `executor` - Instance Kysely ou KyseraExecutor

**Retourne :** Instance Kysely brute sans interception par les plugins

**Exemple :**

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**Cas d'utilisation :**

- Requêtes internes d'un plugin qui ne doivent pas déclencher les intercepteurs
- Éviter le double filtrage (par exemple, un plugin de suppression logique vérifiant ses propres enregistrements)
- Opérations d'administration nécessitant un accès complet à la base de données
- Requêtes critiques pour les performances où le surcoût des plugins doit être évité

**Sécurité :**

À utiliser avec précaution — contourner les plugins peut exposer des enregistrements supprimés, enfreindre des politiques RLS, etc.
**Préférez `withPluginMetadata` lorsque vous devez uniquement désactiver le comportement d'UN seul plugin** — `getRawDb` désactive tous les plugins à la fois.

### withPluginMetadata {#withpluginmetadata}

Dérive un executor dont les contextes de plugin commencent avec les métadonnées données — l'alternative sûre et ciblée à `getRawDb`.

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**Paramètres :**

- `executor` - Instance Kysely ou KyseraExecutor (retournée inchangée si ce n'est pas un KyseraExecutor)
- `metadata` - Métadonnées de base fusionnées dans chaque `QueryBuilderContext.metadata`

**Exemple :**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**Cas d'utilisation :**

- Requêtes internes à un plugin qui doivent ignorer uniquement le prédicat de ce plugin
  (`findAllWithDeleted`/`restore`/`hardDelete` de la suppression logique utilisent exactement ceci)
- Passage de drapeaux *comportementaux* par appel qu'un plugin lit depuis `context.metadata`

:::danger{title="Contrat de sécurité pour les auteurs de plugins"}
Ce canal est accessible à tout appelant détenant l'executor, **sans aucun contexte d'authentification**. Les plugins peuvent y honorer des désactivations comportementales (visibilité des lignes supprimées logiquement, verbosité), mais ne doivent **jamais** honorer de contournements de sécurité. `@kysera/rls` ignore délibérément ce canal dans son intégralité — ses seuls contournements sont liés au contexte et auditables (`ctx.auth.isSystem`, `bypassRoles`, `repo.withoutRLS()`).
:::

### wrapTransaction {#wraptransaction}

Encapsule une transaction avec les plugins d'un executor.

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**Paramètres :**

- `trx` - Instance de transaction Kysely
- `plugins` - Tableau de plugins à appliquer

**Retourne :** `KyseraTransaction<DB>` - Transaction compatible avec les plugins

**Exemple :**

```typescript
import { wrapTransaction, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

await db.transaction().execute(async trx => {
  // Wrap transaction with same plugins as executor
  const wrappedTrx = wrapTransaction(trx, getPlugins(executor))

  // Plugins applied within transaction
  const users = await wrappedTrx.selectFrom('users').selectAll().execute()
})
```

**Note :** Généralement inutile — `executor.transaction()` encapsule automatiquement les transactions.

### applyPlugins {#applyplugins}

Applique manuellement des plugins à un query builder.

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**Paramètres :**

- `qb` - Instance de query builder
- `plugins` - Tableau de plugins à appliquer
- `context` - Contexte de requête (opération, table, métadonnées)

**Retourne :** Query builder modifié

**Exemple :**

```typescript
import { applyPlugins, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

// Manual plugin application for complex queries
let query = db.selectFrom('users').selectAll()

query = applyPlugins(query, getPlugins(executor), {
  operation: 'select',
  table: 'users',
  metadata: {}
})

const users = await query.execute()
```

**Cas d'utilisation :**

- Construction dynamique de requêtes où l'interception automatique ne fonctionne pas
- Patterns de query builder personnalisés
- Test du comportement d'un plugin de manière isolée

### validatePlugins {#validateplugins}

Valide les plugins pour détecter les conflits, les dépendances manquantes et les dépendances circulaires.

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**Paramètres :**

- `plugins` - Tableau de plugins à valider

**Lève :** `PluginValidationError` si la validation échoue

**Exemple :**

```typescript standalone
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([
    { name: 'plugin-a', version: '1.0.0', dependencies: ['plugin-b'] },
    { name: 'plugin-b', version: '1.0.0', dependencies: ['plugin-a'] }
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'CIRCULAR_DEPENDENCY'
    console.log(error.details) // { pluginName: 'plugin-a', cycle: [...] }
  }
}
```

**Vérifications de validation :**

1. **Noms en double** - Chaque plugin doit avoir un nom unique
2. **Dépendances manquantes** - Toutes les dépendances doivent être enregistrées
3. **Conflits** - Les plugins en conflit ne peuvent pas être chargés ensemble
4. **Dépendances circulaires** - Le graphe de dépendances doit être acyclique

**Types d'erreurs :**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

Résout l'ordre d'exécution des plugins à l'aide d'un tri topologique avec priorité.

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**Paramètres :**

- `plugins` - Tableau de plugins à trier

**Retourne :** Tableau trié de plugins dans l'ordre d'exécution

**Exemple :**

```typescript standalone
import { resolvePluginOrder } from '@kysera/executor'

const sorted = resolvePluginOrder([
  { name: 'audit', version: '1.0.0', priority: 0 },
  { name: 'rls', version: '1.0.0', priority: 1000 },
  { name: 'soft-delete', version: '1.0.0', priority: 0 }
])

console.log(sorted.map(p => p.name))
// ['rls', 'audit', 'soft-delete']
// (rls first due to priority 1000 (SECURITY), then alphabetical)
```

**Algorithme d'ordonnancement :**

1. **Tri topologique** - Les plugins ayant des dépendances s'exécutent après leurs dépendances
2. **Priorité** - Au sein d'un même niveau, la priorité la plus élevée s'exécute en premier (par défaut : 0)
3. **Départage** - Ordre alphabétique par nom pour la stabilité

**Recommandations de priorité :**

- **1100** : Plugins de schéma/contexte - établissent le contexte avant toute autre exécution
- **1000** : Plugins de sécurité (RLS) - doivent filtrer avant que d'autres plugins ne voient les données
- **500** : Plugins de filtrage (soft-delete) - visibilité des lignes
- **100** : Plugins de transformation (timestamps) - modifient les valeurs
- **50** : Plugins d'audit - capturent l'état final
- **0** : Plugins standard (par défaut)

### parseTableReference {#parsetablereference}

Analyse une chaîne d'expression de table exactement comme le fait Kysely. Utile pour les plugins personnalisés et les outils qui doivent résoudre les noms de table de base à partir d'expressions.

<!-- doc-snippet: skip -->
```typescript
function parseTableReference(expression: string): ParsedTableReference

interface ParsedTableReference {
  /** Base table name without schema qualifier or alias */
  readonly table: string
  /** Schema qualifier when present ('public.users' → 'public') */
  readonly schema?: string
  /** Alias when present ('users as u' → 'u') */
  readonly alias?: string
}
```

**Exemples :**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

En reflétant la grammaire propre à Kysely (`parseAliasedTable`), le séparateur d'alias est la chaîne littérale en **minuscules** `' as '` — `'users AS u'` n'est pas découpée — et le séparateur de schéma est `.`.
## Types {#types}

### Plugin {#plugin}

Interface de plugin permettant d'étendre les fonctionnalités de Kysera.

```typescript
interface Plugin {
  /** Unique plugin name */
  readonly name: string
  /** Plugin version */
  readonly version: string
  /** Plugin dependencies (must be loaded first) */
  readonly dependencies?: readonly string[]
  /** Higher priority = runs first (default: 0) */
  readonly priority?: number
  /** Plugins that conflict with this one */
  readonly conflictsWith?: readonly string[]

  /** Lifecycle: Called once when plugin is initialized */
  onInit?<DB>(db: Kysely<DB>): Promise<void> | void

  /** Lifecycle: Called when plugin is destroyed (cleanup) */
  onDestroy?(): Promise<void> | void

  /** Query interception: Modify query builder before execution */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /** Repository extensions: Add methods to repositories (Repository pattern only) */
  extendRepository?<T extends object>(repo: T): T
}
```

**Encapsulation des erreurs dans `interceptQuery` :**

Si le hook `interceptQuery` d'un plugin lève une erreur, l'exécuteur l'encapsule dans une `Error` générique accompagnée d'informations contextuelles ; l'erreur d'origine est conservée dans `error.cause` :

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

Cela s'applique aussi bien à l'interception automatique (via le proxy) qu'aux appels manuels à `applyPlugins()`. En raison de cette encapsulation, les vérifications `instanceof` sur la classe d'erreur propre au plugin doivent être effectuées sur `error.cause`, et non sur l'erreur interceptée elle-même. (Les erreurs levées depuis `onInit` sont encapsulées différemment — dans une `PluginValidationError` de type `INITIALIZATION_FAILED`.)

**Hooks de plugin :**

| Hook               | Moment d'appel                                         | Cas d'utilisation                                |
| ------------------ | ------------------------------------------------------ | ------------------------------------------------ |
| `onInit`           | Une seule fois lors de `createExecutor`                | Configuration, validation, vérifications de schéma |
| `onDestroy`        | Lors du nettoyage (manuel ou à l'arrêt)                | Fermeture de connexions, libération de ressources |
| `interceptQuery`   | Avant l'exécution de la requête                        | Ajout de clauses WHERE, modification de requêtes |
| `extendRepository` | Création du dépôt (pattern Repository uniquement)      | Ajout de méthodes personnalisées                 |

**Exemple :**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const loggingPlugin: Plugin = {
  name: '@myapp/logging',
  version: '1.0.0',
  priority: -10, // Run after other plugins

  onInit: async db => {
    console.log('Plugin initialized')
  },

  interceptQuery: (qb, context) => {
    console.log(`Query: ${context.operation} on ${context.table}`)
    return qb
  }
}
```

### QueryBuilderContext {#querybuildercontext}

Contexte transmis aux hooks `interceptQuery`.

```typescript
interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  /** Base table name (alias and schema stripped) */
  readonly table: string
  /** Table alias, if the reference used one ('users as u' → 'u') */
  readonly alias?: string
  /** Original table expression as written ('auth.users as u') */
  readonly tableExpression?: string
  /** Current schema context (if withSchema was called) */
  readonly schema?: string
  /** Additional metadata (shared across plugin chain) */
  readonly metadata: Record<string, unknown>
}
```

**Contexte de schéma :**

Lorsque `executor.withSchema()` est utilisé, la propriété `schema` contient le nom du schéma courant. Cela permet aux plugins d'adapter leur comportement en fonction du contexte de schéma :

```typescript standalone
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Plugin } from '@kysera/executor'

function schemaVisibility(): Plugin {
  const plugin = softDeletePlugin()
  const filter = plugin.interceptQuery
  if (!filter) throw new Error('Missing soft-delete interceptor')
  return {
    ...plugin,
    interceptQuery(qb, context) {
      if (context.schema === 'system') return qb
      return filter(qb, context)
    }
  }
}
```

**Exemple :**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const operations: Plugin = {
  name: '@example/operations',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      context.metadata['visibleSource'] = context.alias ?? context.table
    } else {
      context.metadata['processed_by_my_plugin'] = true
    }
    return qb
  }
}
```

**Utilisation des métadonnées :**

L'objet `metadata` remplit deux objectifs : les plugins peuvent y écrire des valeurs que d'autres plugins de la chaîne liront, et le code applicatif peut l'initialiser via `withPluginMetadata(executor, {...})` pour désactiver un comportement spécifique d'un plugin (par exemple, `{ includeDeleted: true }` pour la suppression logique).

:::note{title="Contrat de sécurité"}
Le canal de métadonnées est accessible à tout appelant disposant de l'exécuteur, sans
aucun contexte d'authentification. Les plugins peuvent honorer des désactivations *comportementales*
issues de ce canal (visibilité des lignes, verbosité, ...), mais ne doivent PAS honorer de
contournements de sécurité — `@kysera/rls` ignore délibérément ce canal dans son intégralité.
:::

Les plugins peuvent utiliser `context.metadata` pour communiquer :

```typescript standalone
import type { Plugin } from '@kysera/executor'

// Tag internal reads so the next plugin can avoid duplicate logging.
const pluginA: Plugin = {
  name: 'plugin-a',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.table === 'audit_logs') context.metadata['skip_logging'] = true
    return qb
  }
}

const pluginB: Plugin = {
  name: 'plugin-b',
  version: '1.0.0',
  dependencies: ['plugin-a'],
  interceptQuery(qb, context) {
    if (!context.metadata['skip_logging']) console.log(context.operation, context.table)
    return qb
  }
}
```

### KyseraExecutor {#kyseraexecutor-1}

Type wrapper de Kysely prenant en charge les plugins.

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**Propriétés :**

- `__kysera` - Marqueur de type (toujours `true`)
- `__plugins` - Plugins enregistrés dans l'ordre d'exécution
- `__rawDb` - Instance Kysely brute contournant les intercepteurs
- `__schema` - Contexte de schéma courant (lorsque `withSchema()` est utilisé)

**Exemple :**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// Access marker properties
console.log(executor.__kysera) // true
console.log(executor.__plugins.length) // 1
console.log(executor.__rawDb === db) // true

// Use as normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

### KyseraTransaction {#kyseratransaction}

Type wrapper de Transaction prenant en charge les plugins.

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

Les transactions créées depuis `KyseraExecutor` héritent automatiquement des plugins :

```typescript standalone
import { createExecutor, isKyseraExecutor, getPlugins } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function readActiveUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    // Kysely types the callback parameter as Transaction. Narrow it before inspecting plugins.
    if (!isKyseraExecutor<Database>(trx)) throw new Error('Missing transaction plugins')
    const plugins = getPlugins<Database>(trx).map(plugin => plugin.name)
    const users = await trx.selectFrom('users').selectAll().execute()
    return { plugins, users }
  })
}
```

### ExecutorConfig {#executorconfig}

Configuration pour la création de l'exécuteur.

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**Exemple :**

<!-- doc-snippet: skip -->
```typescript
// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.pluginsEnabled
})
```

### PluginValidationError {#pluginvalidationerror}

Erreur levée lorsque la validation d'un plugin échoue.

<!-- doc-snippet: skip -->
```typescript
class PluginValidationError extends Error {
  constructor(
    message: string,
    public readonly type: PluginValidationErrorType,
    public readonly details: PluginValidationDetails
  );
}

type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED';

interface PluginValidationDetails {
  readonly pluginName: string;
  readonly missingDependency?: string;
  readonly conflictingPlugin?: string;
  readonly cycle?: readonly string[];
}
```

**Exemple :**

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins(plugins)
} catch (error) {
  if (error instanceof PluginValidationError) {
    switch (error.type) {
      case 'DUPLICATE_NAME':
        console.error(`Duplicate plugin: ${error.details.pluginName}`)
        break
      case 'MISSING_DEPENDENCY':
        console.error(
          `Plugin "${error.details.pluginName}" requires "${error.details.missingDependency}"`
        )
        break
      case 'CONFLICT':
        console.error(
          `Plugin "${error.details.pluginName}" conflicts with "${error.details.conflictingPlugin}"`
        )
        break
      case 'CIRCULAR_DEPENDENCY':
        console.error(`Circular dependency: ${error.details.cycle?.join(' -> ')}`)
        break
    }
  }
}
```

### BaseRepositoryLike {#baserepositorylike}

Interface de base pour les objets de type dépôt pouvant être étendus par des plugins.

```typescript
interface BaseRepositoryLike<DB = unknown> {
  /** The name of the database table this repository manages */
  readonly tableName: string
  /** The Kysely executor (database or transaction) */
  readonly executor: Kysely<DB>
  /** Find a record by its primary key */
  findById?: (id: unknown) => Promise<unknown>
  /** Find all records in the table */
  findAll?: () => Promise<unknown[]>
  /** Create a new record */
  create?: (data: unknown) => Promise<unknown>
  /** Update an existing record by primary key */
  update?: (id: unknown, data: unknown) => Promise<unknown>
  /** Delete a record by primary key (returns deleted record or boolean) */
  delete?: (id: unknown) => Promise<unknown>
}
```

Cette interface représente le contrat minimal qu'un objet de type dépôt doit respecter pour pouvoir être étendu par des plugins. Elle est conçue pour fonctionner aussi bien avec le pattern `@kysera/repository` qu'avec des implémentations de dépôt personnalisées.

### isRepositoryLike {#isrepositorylike}

Garde de type permettant de vérifier si un objet est de type dépôt.

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**Paramètres :**

- `obj` - L'objet à vérifier

**Retourne :** `true` si l'objet est de type dépôt, `false` sinon

**Exemple :**

<!-- doc-snippet: skip -->
```typescript
import { isRepositoryLike } from '@kysera/executor'

// In a plugin's extendRepository method:
extendRepository<T extends object>(repo: T): T {
  if (!isRepositoryLike(repo)) {
    return repo // Not a repository, skip extension
  }

  // Now we can safely access repo.tableName and repo.executor
  const { tableName, executor } = repo
  // ... extend the repository
}
```

## Méthodes interceptées {#intercepted-methods}

L'exécuteur intercepte ces méthodes Kysely pour appliquer les plugins :

```typescript
const INTERCEPTED_METHODS = [
  'selectFrom',
  'insertInto',
  'updateTable',
  'deleteFrom',
  'replaceInto', // MySQL REPLACE
  'mergeInto'    // SQL MERGE (Kysely 0.28+)
] as const

type InterceptedMethod = (typeof INTERCEPTED_METHODS)[number]
```

La correspondance entre méthode et opération est gérée en interne :

| Méthode          | Opération   |
| ---------------- | ----------- |
| `selectFrom`     | `'select'`  |
| `insertInto`     | `'insert'`  |
| `updateTable`    | `'update'`  |
| `deleteFrom`     | `'delete'`  |
| `replaceInto`    | `'replace'` |
| `mergeInto`      | `'merge'`   |

**Interception des méthodes :**

| Méthode Kysely           | Type d'opération | Plugins appliqués |
| ------------------------ | ---------------- | ----------------- |
| `selectFrom(table)`      | `'select'`       | ✅ Oui            |
| `insertInto(table)`      | `'insert'`       | ✅ Oui            |
| `updateTable(table)`     | `'update'`       | ✅ Oui            |
| `deleteFrom(table)`      | `'delete'`       | ✅ Oui            |
| `replaceInto(table)`     | `'replace'`      | ✅ Oui            |
| `mergeInto(table)`       | `'merge'`        | ✅ Oui            |
| Méthodes non listées ci-dessus | N/A        | ❌ Transmission directe (liée à la cible) |

**Ce que cela implique :**

- Seules les méthodes démarrant sur une table déclenchent l'interception des plugins
- Les méthodes du constructeur de requêtes (`.where()`, `.select()`, `.join()`, etc.) sont transmises sans modification
- Les méthodes d'exécution (`.execute()`, `.executeTakeFirst()`) sont transmises sans modification
- Les méthodes de schéma (`.schema`, `.introspection`) sont transmises sans modification
- Les méthodes produisant des instances dérivées (`withSchema()`, `transaction()`, `with()`, ...) sont ré-encapsulées afin que l'interception ne soit jamais perdue silencieusement — consultez la liste des instances dérivées dans [Démarrage rapide](#quick-start)

**Exemple :**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin intercepted (selectFrom triggers interception)
const users = await executor.selectFrom('users').selectAll().execute()
// WHERE deleted_at IS NULL is added

// ✅ Plugin intercepted inside CTE (.with() is intercepted)
const result = await executor
  .with('active_users', qb => qb.selectFrom('users').selectAll())
  .selectFrom('active_users')
  .selectAll()
  .execute()
// soft-delete filter applied inside CTE definition
```

## Limitations {#limitations}

Bien que l'exécuteur offre de puissantes capacités d'extension par plugins, certaines limitations doivent être prises en compte :

### 1. Chaînes de gabarit SQL {#1-sql-template-strings-sql}

Les chaînes de gabarit SQL brutes contournent entièrement l'interception des plugins :

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql } from 'kysely'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ NO plugin filtering - raw SQL bypasses interception
const { rows: rawUsers } = await sql<User>`SELECT * FROM users`.execute(executor)
// Returns ALL users including deleted ones

// ✅ Use query builder instead
const users = await executor.selectFrom('users').selectAll().execute()
// Soft-delete filter applied correctly
```

**Solution de contournement :** Utilisez les méthodes du constructeur de requêtes Kysely plutôt que du SQL brut lorsque les plugins sont nécessaires.

### 2. CTE (Common Table Expressions) {#2-ctes-common-table-expressions}

Les CTE utilisant `.with()` et `.withRecursive()` **sont** interceptées. L'exécuteur encapsule la fonction de rappel afin que les requêtes à l'intérieur de la définition de la CTE passent par le proxy des plugins, et le résultat de `.with()` est également encapsulé :

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin filtering applied inside CTE
const result = await executor
  .with('active_users', qb =>
    qb.selectFrom('users').selectAll() // soft-delete filter applied here
  )
  .selectFrom('active_users')
  .selectAll()
  .execute()

// ✅ Recursive CTEs also intercepted
const visible = await executor
  .withRecursive('visible_posts', qb => qb.selectFrom('posts').selectAll())
  .selectFrom('visible_posts')
  .selectAll()
  .execute()
```

### 3. Construction dynamique de requêtes {#3-dynamic-query-building}

Les requêtes construites en dehors du contexte de l'exécuteur ne bénéficient pas de l'interception des plugins :

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ Building query before passing to executor
const baseQuery = db.selectFrom('users').selectAll()
const unfiltered = await baseQuery.execute() // No Kysera interceptors

// ✅ Build query through executor
const users = await executor.selectFrom('users').selectAll().execute()
```

**Solution de contournement :** Démarrez toujours vos requêtes depuis l'exécuteur, et non depuis l'instance brute de base de données.

### 4. Sous-requêtes {#4-subqueries}

Les sous-requêtes créées avec `.selectFrom()` à l'intérieur d'expressions ne déclenchent pas l'interception :

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ⚠️ Outer query gets filtering, subquery doesn't
const posts = await executor
  .selectFrom('posts')
  .select([
    'posts.id',
    'posts.title',
    eb =>
      eb
        .selectFrom('users') // Subquery - no soft-delete filter!
        .select('name')
        .whereRef('users.id', '=', 'posts.user_id')
        .as('author_name')
  ])
  .execute()

// Filter the joined table explicitly.
const visiblePosts = await executor
  .selectFrom('posts')
  .innerJoin('users', 'users.id', 'posts.user_id')
  .where('users.deleted_at', 'is', null) // Manual filter for join
  .select(['posts.id', 'posts.title', 'users.name as author_name'])
  .execute()
```

**Solution de contournement :** Utilisez des jointures à la place des sous-requêtes, ou appliquez manuellement les filtres des plugins.

### 5. Introspection de schéma {#5-schema-introspection}

Les méthodes d'introspection de schéma de Kysely contournent les plugins :

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**Note :** Ce comportement est attendu : l'introspection ne concerne que les métadonnées et ne doit pas être filtrée.

## Modèles d'utilisation {#usage-patterns}

### Avec le pattern Repository {#with-repository-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  return users.softDelete(userId)
}
```

### Avec le pattern DAL {#with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Create DAL queries
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Plugins applied automatically
const users = await getUsers(executor)

// Plugins work in transactions
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  return user
})
```

### Propagation des transactions {#transaction-propagation}

Les plugins se propagent automatiquement à travers les transactions :

```typescript
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

await executor.transaction().execute(async trx => {
  // trx inherits all plugins from executor
  const users = await trx.selectFrom('users').selectAll().execute()
  // ✅ Soft-delete filter applied
  // ✅ RLS filter applied

  await trx.insertInto('posts').values({ title: 'Post', user_id: 1 }).execute()
  // ✅ RLS context applied
})
```

### Contournement des plugins {#bypassing-plugins}

Utilisez `getRawDb` pour contourner les intercepteurs de plugins :

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

### Exemple de plugin personnalisé {#custom-plugin-example}

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor, type Plugin } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database { users: { id: number; tenant_id: string } }

// Delegate the security boundary to the policy engine.
// Do not attach an unrestricted getRawDb() method to a tenant-facing repository.
const tenantPlugin = (): Plugin => {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  return rlsPlugin({ schema })
}

async function userReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [tenantPlugin()])
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, () =>
      executor.selectFrom('users').selectAll().execute()
    )
}
```

## Architecture {#architecture}

### Fonctionnement {#how-it-works}

L'exécuteur utilise différentes stratégies selon la configuration des plugins :

**1. Chemin marqueur uniquement** (aucun plugin, ou aucun plugin ne possède `interceptQuery`) :

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

L'instance n'est jamais mutée avec `Object.assign` — Kysely s'appuie sur des champs
`#private`, et muter l'instance de l'appelant y ferait fuiter les marqueurs.
`__plugins` reflète toujours les plugins que vous avez fournis (ils peuvent toujours
fournir `extendRepository` ou des hooks de cycle de vie même sans intercepteurs).

Même sur ce chemin, tout n'est pas transféré tel quel : les API d'instances dérivées
(`transaction()`, `connection()`, `withSchema()`, `with()`, ...) retournent toujours
des instances ré-encapsulées afin que les marqueurs et les plugins survivent à la dérivation.
Les méthodes de requête simples sont liées à l'instance Kysely sous-jacente et transmises directement.

**2. Chemin proxy** (avec intercepteurs) :

<!-- doc-snippet: skip -->
```typescript
// Creates Proxy to intercept method calls
return new Proxy(db, {
  get(target, prop) {
    if (prop === 'selectFrom') {
      return table => {
        let qb = target.selectFrom(table)
        const context = { operation: 'select', table, metadata: {} }
        for (const plugin of interceptors) {
          qb = plugin.interceptQuery(qb, context)
        }
        return qb
      }
    }
    // ... similar for insertInto, updateTable, deleteFrom
  }
})
```

### Méthodes interceptées {#intercepted-methods-1}

Ces méthodes déclenchent l'interception des plugins :

| Méthode              | Opération   | Contexte                              |
| -------------------- | ----------- | ------------------------------------- |
| `selectFrom(table)`  | `'select'`  | Constructeur de requêtes pour SELECT  |
| `insertInto(table)`  | `'insert'`  | Constructeur de requêtes pour INSERT  |
| `updateTable(table)` | `'update'`  | Constructeur de requêtes pour UPDATE  |
| `deleteFrom(table)`  | `'delete'`  | Constructeur de requêtes pour DELETE  |
| `replaceInto(table)` | `'replace'` | Constructeur de requêtes pour REPLACE |
| `mergeInto(table)`   | `'merge'`   | Constructeur de requêtes pour MERGE   |

Les méthodes non listées ci-dessus sont transmises sans interception (liées à la cible) ; les méthodes produisant des instances dérivées (`withSchema()`, `transaction()`, `with()`, ...) retournent des instances ré-encapsulées afin que les plugins ne soient jamais perdus silencieusement.

:::note{title="Interception à l'intérieur des expressions de table communes (CTE)"}
Dans `with()` et `withRecursive()`, la fonction de rappel reçoit un créateur de requêtes prenant en charge les plugins. Une lecture d'une table physique telle que `qb.selectFrom('users')` à l'intérieur de cette fonction de rappel exécute les intercepteurs de requêtes. Une lecture ultérieure non qualifiée du nom de la CTE les ignore, de sorte que l'exécuteur n'ajoute jamais de filtre supplémentaire au résultat de la CTE.

Une table physique qualifiée par un schéma ou une cible d'écriture reçoit toujours l'interception, même si une CTE porte le même nom. Une expression préconstruite passée directement à `with()` conserve les règles du constructeur qui l'a créée. Construisez-la via l'exécuteur pour appliquer les filtres Kysera.
:::

### Cycle de vie des plugins {#plugin-lifecycle}

1. **Validation** - `validatePlugins()` vérifie les conflits, les dépendances et les dépendances circulaires
2. **Ordonnancement** - `resolvePluginOrder()` effectue un tri topologique avec priorité
3. **Initialisation** - Le hook `onInit()` de chaque plugin est appelé dans l'ordre (asynchrone)
4. **Filtrage** - Seuls les plugins dotés de `interceptQuery` sont mis en cache en tant qu'intercepteurs
5. **Exécution** - Les intercepteurs sont appliqués à chaque appel de méthode interceptée

### Gestion des transactions {#transaction-handling}

Les transactions héritent automatiquement des plugins :

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

L'encapsulation manuelle est également prise en charge via `wrapTransaction(trx, plugins)`.

Notez que les constructeurs de transaction et de connexion encapsulés sont structurellement
compatibles avec les constructeurs de Kysely, mais ne sont **pas** `instanceof` ceux-ci ;
lorsqu'une bibliothèque exige les classes natives, `__rawDb` constitue la porte de sortie.
Leurs types sont exportés sous les noms `WrappedTransactionBuilder<DB>` (depuis
`executor.transaction()`, avec `setAccessMode` / `setIsolationLevel` /
`execute`) et `WrappedControlledTransactionBuilder<DB>` (depuis
`executor.startTransaction()`) pour être utilisés dans vos propres signatures.

## Performances {#performance}

### Chemins rapides sans surcharge {#zero-overhead-fast-paths}

L'exécuteur s'appuie sur plusieurs stratégies d'optimisation :

1. **Aucun plugin / aucun intercepteur :** Retourne un Proxy à marqueurs uniquement (surcharge quasi nulle)
2. **Avec intercepteurs :** Utilise un Proxy optimisé avec :
   - Mise en cache des méthodes (évite les appels répétés à `.bind()`)
   - Recherches basées sur `Set` (O(1) au lieu de O(n))
   - Méthodes interceptées mises en cache
   - Wrapper de transaction mis en cache

### Benchmarks {#benchmarks}

<!-- doc-snippet: skip -->
```typescript
// Plain Kysely
const db = new Kysely({ ... });
const users = await db.selectFrom('users').selectAll().execute();
// Baseline: 1.0x

// Executor with no plugins
const executor = await createExecutor(db, []);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (negligible overhead)

// Executor with non-interceptor plugins
const executor = await createExecutor(db, [auditPlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (no interception, minimal overhead)

// Executor with interceptor plugins
const executor = await createExecutor(db, [softDeletePlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.1x (Proxy overhead + plugin execution)
```
## Plugin Schema {#schema-plugin}

Le package executor inclut un plugin Schema intégré pour une gestion unifiée des schémas sur l'ensemble des requêtes.

### schemaPlugin {#schemaplugin}

Crée un plugin de gestion de schéma doté de capacités de validation et de résolution.

<!-- doc-snippet: skip -->
```typescript
import { schemaPlugin, getResolvedSchema } from '@kysera/executor'

function schemaPlugin(options?: SchemaPluginOptions): Plugin
```

### SchemaPluginOptions {#schemapluginoptions}

```typescript
interface SchemaPluginOptions {
  /** Default schema for all queries. Default: 'public' */
  defaultSchema?: string
  /** Dynamic schema resolver called per-query */
  resolveSchema?: (context: QueryBuilderContext) => string | undefined
  /** Async function to validate schema exists during onInit() */
  validateSchema?: (schema: string) => boolean | Promise<boolean>
  /** Whitelist of permitted schemas */
  allowedSchemas?: string[]
  /** If true, throws error for invalid schema; if false, falls back to default. Default: true */
  strictValidation?: boolean
}
```

### Exemples d'utilisation {#usage-examples}

**Utilisation de base avec un schéma par défaut :**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="Validation et métadonnées uniquement — pas de réécriture de requête"}
`schemaPlugin` ne réécrit **pas** les requêtes vers un autre schéma. Son `interceptQuery` valide uniquement le schéma (par rapport à `allowedSchemas`) et enregistre le schéma résolu dans `context.metadata.__resolvedSchema` pour les plugins en aval. Pour acheminer réellement les requêtes vers un schéma, utilisez `executor.withSchema('...')` — comme dans l'exemple multi-tenant ci-dessous.
:::

**Avec une liste blanche de schémas autorisés :**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'auth', 'admin'],
    strictValidation: true // throws on invalid schema
  })
])

// Works - schema is in whitelist
const users = await executor.withSchema('auth').selectFrom('users').selectAll().execute()

// Throws SchemaValidationError - 'private' not in whitelist
const data = await executor.withSchema('private').selectFrom('data').selectAll().execute()
```

**Multi-tenant avec liste blanche de schémas :**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b', 'tenant_c'],
    strictValidation: true // throws SchemaValidationError for unknown schemas
  })
])

// Per-request: use withSchema() to set tenant context
app.use((req, res, next) => {
  const tenantSchema = `tenant_${req.tenantId}`
  req.db = executor.withSchema(tenantSchema)
  next()
})

// In route handlers - automatically uses tenant schema
app.get('/users', async (req, res) => {
  const users = await req.db.selectFrom('users').selectAll().execute()
  res.json(users)
})
```

**Résolution dynamique de schéma (métadonnées par requête) :**

Utilisez `resolveSchema` pour calculer le *schéma résolu* par requête — à des fins de validation et pour les plugins en aval. Cela ne modifie pas le schéma sur lequel le SQL s'exécute :

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    resolveSchema: (context) => {
      // Classify tables into logical schemas
      if (context.table.startsWith('auth_')) return 'auth'
      if (context.table.startsWith('admin_')) return 'admin'
      // Use schema from withSchema() if set, otherwise default
      return context.schema
    }
  })
])

// metadata.__resolvedSchema = 'auth' (query SQL unchanged)
await executor.selectFrom('auth_users').selectAll().execute()

// metadata.__resolvedSchema = 'admin' (query SQL unchanged)
await executor.selectFrom('admin_settings').selectAll().execute()

// metadata.__resolvedSchema = 'public' (default)
await executor.selectFrom('users').selectAll().execute()
```

La valeur résolue est validée par rapport à `allowedSchemas` (en levant une erreur ou en effectuant un repli selon `strictValidation`) et stockée dans `context.metadata.__resolvedSchema`, où les plugins de sécurité ou de filtrage peuvent la lire via `getResolvedSchema()`. Pour un routage effectif vers un schéma, combinez-le avec `executor.withSchema()`.

**Avec validation de schéma :**

```typescript standalone
import type { Kysely } from 'kysely'
import { createPostgresAdapter } from '@kysera/dialects'
import { createExecutor, schemaPlugin } from '@kysera/executor'

function createTenantExecutor<DB>(db: Kysely<DB>) {
  const postgres = createPostgresAdapter()
  return createExecutor<DB>(db, [
    schemaPlugin({
      defaultSchema: 'tenant_123',
      validateSchema: schema => postgres.schemaExists(db, schema)
    })
  ])
}
```

### getResolvedSchema {#getresolvedschema}

Fonction utilitaire permettant de récupérer le schéma résolu depuis les métadonnées du contexte de requête.

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

Utilisée par d'autres plugins pour accéder au schéma résolu :

```typescript
const myPlugin: Plugin = {
  name: 'my-plugin',
  version: '1.0.0',
  dependencies: ['@kysera/schema'], // Ensure schema plugin runs first

  interceptQuery: (qb, context) => {
    const schema = getResolvedSchema(context)
    console.log(`Query running in schema: ${schema}`)
    return qb
  }
}
```

### SchemaValidationError {#schemavalidationerror}

Erreur levée lorsque la validation du schéma échoue.

<!-- doc-snippet: skip -->
```typescript
class SchemaValidationError extends Error {
  constructor(
    message: string,
    readonly schema: string,
    readonly allowedSchemas?: string[]
  )
}
```

**Exemple :**

Lorsqu'elle est levée depuis `interceptQuery`, l'exécuteur encapsule l'erreur dans une `Error` générique avec l'erreur d'origine disponible via `error.cause` (voir [Encapsulation d'erreur dans interceptQuery](#plugin)) — vérifiez donc `error.cause` :

```typescript
import { SchemaValidationError } from '@kysera/executor'

try {
  await executor.withSchema('invalid').selectFrom('users').execute()
} catch (error) {
  if (error instanceof Error && error.cause instanceof SchemaValidationError) {
    console.log(`Invalid schema: ${error.cause.schema}`)
    console.log(`Allowed schemas: ${error.cause.allowedSchemas?.join(', ')}`)
  }
}
```

Pendant `createExecutor()` (c'est-à-dire levée depuis `onInit`, par exemple un `defaultSchema` invalide), l'erreur remonte plutôt sous la forme d'une `PluginValidationError` de type `INITIALIZATION_FAILED`.

### Détails du plugin {#plugin-details}

- **Nom :** `@kysera/schema`
- **Version :** `1.0.0`
- **Priorité :** `1100` (niveau CONTEXT — délibérément au-dessus de SECURITY/RLS à 1000)

La priorité de niveau CONTEXT garantit que le contexte de schéma est résolu avant que les plugins de sécurité comme RLS (priorité 1000) et les plugins de filtrage comme soft-delete (priorité 500) ne traitent la requête, afin qu'ils puissent lire `metadata.__resolvedSchema`.

## Voir aussi {#see-also}

- [API Repository](/fr/docs/api/repository) - Référence du pattern Repository
- [API DAL](/fr/docs/api/dal) - Référence de la couche d'accès aux données fonctionnelle (DAL)
- [Vue d'ensemble des plugins](/fr/docs/plugins/overview) - Aperçu du système de plugins
- [Guide de création de plugins](/fr/docs/plugins/authoring-guide) - Créer des plugins personnalisés
- [Plugin Soft Delete](/fr/docs/api/soft-delete) - Fonctionnalité de suppression logique (soft delete)
- [Plugin RLS](/fr/docs/api/rls) - Sécurité au niveau des lignes (Row-Level Security)
