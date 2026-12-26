---
title: "Guide de création de plugins"
description: "Comment créer des plugins personnalisés pour Kysera"
slug: "/fr/docs/plugins/authoring-guide"
locale: "fr"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# Guide de création de plugins {#plugin-authoring-guide}

Apprenez à créer des plugins personnalisés pour étendre les fonctionnalités de Kysera grâce à la couche d'exécution unifiée de **@kysera/executor**.

## Architecture des plugins {#plugin-architecture}

Les plugins Kysera reposent sur **@kysera/executor**, qui fournit une couche d'exécution unifiée pour les patterns Repository et DAL. L'architecture combine :

- **Interception de requêtes** : Modifier les requêtes avant exécution (fonctionne avec les deux patterns)
- **Surcharge de méthodes** : Ajouter/envelopper des méthodes de repository (Repository uniquement)
- **Hooks de cycle de vie** : Initialiser les plugins avec `onInit`
- **Sûreté du typage** : Prise en charge complète de TypeScript de bout en bout
- **Gestion des dépendances** : Validation automatique, ordonnancement et détection des conflits

Les plugins peuvent combiner l'interception et la surcharge de méthodes, offrant ainsi de la flexibilité tout en préservant la prévisibilité.

## Interface d'un plugin {#plugin-interface}

Seules les propriétés `name` et `version` sont obligatoires. Déclarez `dependencies` pour les plugins devant être chargés en premier et `conflictsWith` pour les plugins incompatibles. `onInit` reçoit la base de données brute. `extendRepository` permet d'envelopper les méthodes du repository. Ce plugin compte la **création de constructeurs de requêtes** à la fois en Repository et en DAL ; ainsi, même une requête que vous n'exécutez jamais incrémente le compteur.

```typescript standalone
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

function countQueries() {
  const counts = new Map<QueryBuilderContext['operation'], number>()
  const plugin = {
    name: 'query-counts',
    version: '1.0.0',
    priority: 10, // higher priorities run first
    onInit() {
      counts.clear()
    },
    interceptQuery<QB>(builder: QB, { operation }: QueryBuilderContext): QB {
      counts.set(operation, (counts.get(operation) ?? 0) + 1)
      return builder
    },
    onDestroy() {
      counts.clear()
    }
  } satisfies Plugin
  return { plugin, counts }
}
```

**Propriétés du contexte :**

- **`schema`** : Définie lorsque l'utilisateur appelle `executor.withSchema('schema_name')`. Utilisez-la pour accéder au schéma spécifié par l'utilisateur dans les applications multi-tenant.
- **`alias` / `tableExpression`** : Qualifiez les conditions de colonnes avec `context.alias ?? context.table` — une fois qu'une table reçoit un alias, SQL n'expose plus que cet alias comme nom de corrélation.
- **`metadata`** : Canal de communication de plugin à plugin, également renseignable depuis le code applicatif via `withPluginMetadata(executor, {...})`. Les plugins peuvent respecter les désactivations *comportementales* issues de ce canal (visibilité des lignes, verbosité), mais ne doivent JAMAIS autoriser de contournement de sécurité — ce canal étant accessible à tout appelant détenant l'exécuteur.

### Méthodes interceptées {#intercepted-methods}

L'exécuteur intercepte ces méthodes Kysely pour le traitement par les plugins :

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → operation: 'select'
  'insertInto',   // INSERT queries → operation: 'insert'
  'updateTable',  // UPDATE queries → operation: 'update'
  'deleteFrom',   // DELETE queries → operation: 'delete'
  'replaceInto',  // MySQL REPLACE → operation: 'replace'
  'mergeInto'     // SQL MERGE → operation: 'merge'
] as const
```

## Créer un plugin {#creating-a-plugin}

### Étape 1 : Définir les options {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### Étape 2 : Créer la fabrique du plugin {#step-2-create-plugin-factory}

```typescript example standalone
// src/plugin.ts
import { isRepositoryLike, type Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}

function myPlugin(options: MyPluginOptions = {}): Plugin {
  const { enabled = true, customField = 'queryCount', logger = silentLogger } = options
  const counts = new Map<string, number>()
  let interval: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() {
      if (!enabled || interval !== undefined) return
      interval = setInterval(() => {
        logger.debug('Builder counts', Object.fromEntries(counts))
        counts.clear()
      }, 60000)
    },
    interceptQuery(qb, context) {
      // A builder may never execute. Count constructions, not database requests.
      if (enabled) {
        const count = (counts.get(context.table) ?? 0) + 1
        counts.set(context.table, count)
        context.metadata[customField] = count
      }
      return qb
    },
    extendRepository(repo) {
      if (!enabled || !isRepositoryLike(repo)) return repo
      const table = repo.tableName
      return { ...repo, builderCount: () => counts.get(table) ?? 0 }
    },
    onDestroy() {
      if (interval !== undefined) clearInterval(interval)
      interval = undefined
      counts.clear()
    }
  }
}
```

### Étape 3 : Exporter le plugin {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## Patterns de plugins {#plugin-patterns}

### 1. Interception de requêtes (recommandée pour le filtrage) {#1-query-interception-recommended-for-filtering}

Modifiez les requêtes avant leur exécution. Fonctionne avec **les deux patterns Repository et DAL** :

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Delegate alias handling and scoped opt-outs to the existing filter.
// Register this plugin once, in place of a separate softDeletePlugin instance.
function loggedFilter(): Plugin {
  const visibility = softDeletePlugin({ tables: ['users'] })
  const apply = visibility.interceptQuery
  if (!apply) throw new Error('Missing visibility filter')

  return {
    ...visibility,
    interceptQuery(qb, context) {
      if (context.operation === 'insert') console.debug('Insert into', context.table)
      // QB is generic. Only the filter needs to know which builders support where().
      return apply(qb, context)
    }
  }
}
```

**Méthodes interceptées :**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Extension de repository (recommandée pour de nouvelles méthodes) {#2-repository-extension-recommended-for-new-methods}

Ajoutez ou remplacez des méthodes de repository (pattern Repository uniquement) :

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

// Wrap findAll so that the original mapping and query filters still run.
const listMetrics: Plugin = {
  name: '@myorg/list-metrics',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo) || !repo.findAll) return repo
    const list = repo.findAll.bind(repo)
    let lastCount = 0
    return {
      ...repo,
      async findAll() {
        const rows = await list()
        lastCount = rows.length
        return rows
      },
      lastListSize: () => lastCount
    }
  }
}
```

### 3. Désactivations ciblées avec withPluginMetadata {#3-scoped-opt-outs-with-withpluginmetadata}

Les méthodes d'extension ont parfois besoin de voir des lignes que leur propre plugin masque normalement — `findWithDeleted()` doit par exemple ignorer le filtre de suppression logique. Ne contournez **pas** l'exécuteur pour cela. Dérivez un exécuteur doté de métadonnées ciblées avec `withPluginMetadata` et faites en sorte que votre intercepteur respecte cet indicateur :

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
}

// Bind the supplied executor to both soft-delete and RLS at startup.
function userVisibility(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst(),
    findActive: (id: number) =>
      executor.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
  }
}
```

Le canal de métadonnées est cloisonné : seuls les plugins qui lisent explicitement une clé y réagissent, et tous les autres intercepteurs continuent de s'exécuter. C'est ainsi que les plugins officiels soft-delete et audit implémentent `findWithDeleted()`, `restore()` et la capture des anciennes valeurs. Les plugins peuvent respecter des désactivations *comportementales* de cette manière (visibilité des lignes, verbosité), mais ne doivent jamais autoriser de contournements de sécurité — le canal étant accessible à tout appelant détenant l'exécuteur.

:::danger{title="getRawDb contourne tous les plugins"}
`getRawDb(executor)` renvoie l'instance Kysely brute avec **toute** interception désactivée — y compris les plugins de sécurité. Implémenter `findWithDeleted()` avec `getRawDb` est précisément l'anti-pattern supprimé dans Kysera 0.9 : combiné au RLS, il exposait les lignes d'autres locataires (tenants). Réservez `getRawDb` aux traitements internes réellement exempts de plugins (par exemple la détection de dialecte), jamais aux désactivations de visibilité des lignes.
:::

## Boîte à outils des plugins (@kysera/core) {#plugin-toolkit-kyseracore}

`@kysera/core` exporte une petite boîte à outils de base sur laquelle reposent les plugins officiels. Utilisez-la pour obtenir des options, valeurs par défaut et filtrages de tables cohérents :

```typescript example
import {
  createPluginConfig,
  createPluginMetadata,
  shouldApplyToTable,
  PLUGIN_PRIORITIES,
  type BasePluginOptionsWithPrimaryKey
} from '@kysera/core'
import type { Plugin } from '@kysera/executor'

// Extend the base options: logger + tables/excludeTables (+ primaryKeyColumn)
export interface MyPluginOptions extends BasePluginOptionsWithPrimaryKey {
  myColumn?: string
}

export const myPlugin = (options: MyPluginOptions = {}): Plugin => {
  // Resolve defaults once: logger → silentLogger, primaryKeyColumn → 'id', ...
  const config = createPluginConfig('my-plugin', options)

  return {
    ...createPluginMetadata('@myorg/my-plugin', '1.0.0', {
      priority: PLUGIN_PRIORITIES.FILTER // 500
    }),

    interceptQuery(qb, context) {
      // Consistent whitelist/blacklist filtering across the ecosystem
      if (!shouldApplyToTable(context.table, config)) {
        return qb
      }
      // ... plugin logic
      return qb
    }
  }
}
```

| Export | Rôle |
| ------ | ---- |
| `BasePluginOptions` | Options standard que tout plugin doit accepter : `logger` ainsi que les champs `TableFilterConfig` (`tables`, `excludeTables`) |
| `BasePluginOptionsWithPrimaryKey` | Ajoute `primaryKeyColumn` (`'id'` par défaut) |
| `createPluginConfig(name, options)` | Résout les options dans une configuration avec les valeurs par défaut appliquées |
| `createPluginMetadata(name, version, options?)` | Construit le bloc `name`/`version`/`priority`/`dependencies`/`conflictsWith` |
| `PLUGIN_PRIORITIES` | Niveaux de priorité : `CONTEXT` 1100, `SECURITY` 1000, `FILTER` 500, `TRANSFORM` 100, `AUDIT` 50, `DEFAULT` 0, `DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | Correspondance liste blanche/liste noire — une liste blanche `tables` a priorité sur `excludeTables` |

## Sûreté du typage {#type-safety}

### Définir un type de repository étendu {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### Exporter le schéma des options {#export-options-schema}

```typescript example standalone
import { z } from 'zod'

export const SoftDeleteOptionsSchema = z.object({
  deletedAtColumn: z.string().default('deleted_at'),
  includeDeleted: z.boolean().default(false),
  tables: z.array(z.string()).optional(),
  primaryKeyColumn: z.string().default('id')
})

export type SoftDeleteOptions = z.infer<typeof SoftDeleteOptionsSchema>
```

## Tester les plugins {#testing-plugins}

### Tests unitaires {#unit-tests}

```typescript
import { describe, it, expect } from 'vitest'
import { myPlugin } from '../src'

describe('MyPlugin', () => {
  it('should create plugin with default options', () => {
    const plugin = myPlugin()

    expect(plugin.name).toBe('@myorg/my-plugin')
    expect(plugin.version).toBe('1.0.0')
  })

  it('should extend repository', () => {
    const plugin = myPlugin()

    const repo = {
      tableName: 'users',
      executor: {} as any,
      findAll: async () => []
    }

    const extended = plugin.extendRepository!(repo)

    expect(extended).toHaveProperty('myCustomMethod')
  })
})
```

### Tests d'intégration {#integration-tests}

```typescript
import { createORM } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { myPlugin } from '../src'

describe('MyPlugin Integration', () => {
  it('should work with createORM', async () => {
    const orm = await createORM(db, [myPlugin()])

    const repo = orm.createRepository(createUserRepository)

    const result = await repo.myCustomMethod()
    expect(result).toBe('result')
  })

  it('should work with executor directly', async () => {
    const executor = await createExecutor(db, [myPlugin()])

    // Query interception works with executor
    const users = await executor.selectFrom('users').selectAll().execute()

    // Plugin filtering applied automatically
    expect(users.every(u => u.is_active === true)).toBe(true)
  })
})
```

## Bonnes pratiques {#best-practices}

### 1. Utiliser le gestionnaire de version sémantique {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. Documenter les limitations {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. Gérer les erreurs proprement {#3-handle-errors-gracefully}

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

const descriptions: Plugin = {
  name: '@myorg/descriptions',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo)) return repo
    return { ...repo, describeTable: () => repo.tableName }
  }
}
```

### 4. Prendre en charge la configuration {#4-support-configuration}

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface MyPluginOptions { enabled?: boolean }

function myPlugin({ enabled = true }: MyPluginOptions = {}): Plugin {
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    interceptQuery(qb, context) {
      if (enabled) context.metadata['tracked'] = true
      return qb
    }
  }
}
```

### 5. Utiliser la journalisation {#5-use-logging}

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

function myPlugin(options: { logger?: KyseraLogger } = {}): Plugin {
  const logger = options.logger ?? silentLogger
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() { logger.debug('Plugin ready') },
    onDestroy() { logger.debug('Plugin stopped') }
  }
}
```

### 6. Déclarer les dépendances et la priorité {#6-declare-dependencies-and-priority}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  // Dependencies: Must load after these plugins
  dependencies: ['@kysera/soft-delete'],

  // Conflicts: Cannot be used with these plugins
  conflictsWith: ['@other/similar-plugin'],

  // Priority: Higher runs first (default: 0)
  // 1100: Schema/context plugins
  // 1000: Security plugins (RLS)
  //  500: Filter plugins (soft-delete)
  //  100: Transform plugins (timestamps)
  //   50: Audit plugins
  //    0: Standard plugins (default)
  priority: 100
})
```

**Résolution de l'ordre des plugins :**

1. Tri topologique selon les dépendances
2. Tri par priorité (la plus élevée en premier)
3. Ordre alphabétique par nom (pour la stabilité)

**Validation :**

- Noms en double → `PluginValidationError`
- Dépendances manquantes → `PluginValidationError`
- Dépendances circulaires → `PluginValidationError`
- Conflits → `PluginValidationError`

## Exemple complet : plugin de cache avec cycle de vie {#complete-example-cache-plugin-with-lifecycle}

Ce plugin met en cache des chaînes de caractères publiques selon une clé explicite. Enregistrez l'objet renvoyé auprès de `createExecutor`, puis utilisez ses méthodes `get`, `set` et `invalidate` autour des lectures et écritures. Gardez les résultats de requêtes privées hors de ce cache partagé. `destroyExecutor` arrête le minuteur de nettoyage et vide les entrées.

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { z } from 'zod'

export const CachePluginOptionsSchema = z.object({
  ttl: z.number().int().positive().default(60000),
  maxSize: z.number().int().positive().default(100),
  enabled: z.boolean().default(true)
})

type CachePluginOptions = z.input<typeof CachePluginOptionsSchema>

function cachePlugin(options: CachePluginOptions = {}) {
  const { ttl, maxSize, enabled } = CachePluginOptionsSchema.parse(options)
  const cache = new Map<string, { value: string; expires: number }>()
  let timer: ReturnType<typeof setInterval> | undefined

  function get(key: string): string | undefined {
    const entry = cache.get(key)
    if (!entry) return undefined
    if (entry.expires > Date.now()) return entry.value
    cache.delete(key)
    return undefined
  }

  const plugin = {
    name: '@kysera/cache',
    version: '1.0.0',
    onInit() {
      if (!enabled || timer !== undefined) return
      timer = setInterval(() => {
        for (const key of cache.keys()) get(key)
      }, 60000)
    },
    onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      cache.clear()
    }
  } satisfies Plugin

  return {
    ...plugin,
    get,
    set(key: string, value: string) {
      if (timer === undefined) return
      cache.delete(key)
      if (cache.size >= maxSize) {
        const oldest = cache.keys().next()
        if (!oldest.done) cache.delete(oldest.value)
      }
      cache.set(key, { value, expires: Date.now() + ttl })
    },
    invalidate(key: string) {
      cache.delete(key)
    }
  }
}
```

### Bonnes pratiques de cycle de vie {#lifecycle-best-practices}

1. **onInit** : Mettre en place les ressources (connexions, intervalles, caches)
2. **interceptQuery/extendRepository** : Implémenter les fonctionnalités du plugin
3. **onDestroy** : Nettoyer les ressources pour éviter les fuites mémoire

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface Resource {
  cleanup(): void
  close(): Promise<void>
}

// Inject an application-owned factory and close only what the plugin opens.
function myPlugin(open: () => Promise<Resource>): Plugin {
  let resource: Resource | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    async onInit() {
      resource = await open()
      timer = setInterval(() => resource?.cleanup(), 60000)
    },
    async onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      await resource?.close()
      resource = undefined
    }
  }
}
```
