---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "Référence API du package d'utilitaires de base"
slug: "/fr/docs/api/core"
locale: "fr"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

Utilitaires de base minimaux pour les opérations de base de données avec Kysely.

**Version :** 0.10.7

## Installation {#installation}

```bash
npm install @kysera/core
```

## Vue d'ensemble {#overview}

**Dépendances :** `@kysera/executor` (déclarée comme dépendance d'exécution, mais utilisée uniquement pour les imports de types — elle n'ajoute aucun chemin de code à l'exécution) (peer : kysely >=0.29.0)
**Bases de données prises en charge :** PostgreSQL, MySQL, SQLite, MSSQL

## Exportations {#exports}

```typescript
// Error handling
export * from './errors'
export * from './error-codes'

// Pagination
export * from './pagination'

// Query Helpers
export * from './helpers'

// Types and Logger
export * from './types'
export * from './logger'

// Cursor Security (only the type is re-exported from main entry)
export type { CursorSecurityOptions } from './cursor-crypto'
// Functions available via '@kysera/core/cursor-crypto' subpath import

// Dialect Detection
export * from './dialect-detection'

// Plugin Base Utilities
export * from './plugin-base'

// Version
export * from './version'
```

:::info{title="Modules déplacés vers des packages distincts"}
Les modules suivants ont été déplacés vers des packages dédiés pour un meilleur tree-shaking et une meilleure séparation des responsabilités :

- **Utilitaires de débogage** → [`@kysera/debug`](/fr/docs/api/debug)
- **Contrôles d'état, tentatives de réessai, coupe-circuit, arrêt** → [`@kysera/infra`](/fr/docs/api/infra)
- **Utilitaires de test** → [`@kysera/testing`](/fr/docs/api/testing)
  :::

## Modules {#modules}

### [Erreurs](/fr/docs/api/core/errors) {#errors}

Analyse des erreurs multi-bases de données avec des erreurs typées.

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

Le système unifié de codes d'erreur peut également être importé :

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` - Objet constant contenant chaque code d'erreur unifié (`DB_*`, `VALIDATION_*`, `RESOURCE_*`, `MIGRATION_*`, `PLUGIN_*`, ...)
- `ErrorCode` - Type union de toutes les chaînes de codes
- `isValidErrorCode(code)` - Garde de type pour les chaînes inconnues
- `getErrorCategory(code)` - Retourne le préfixe de catégorie du code (par ex. `'DB'`, `'VALIDATION'` ; `'UNKNOWN'` s'il n'a pas de préfixe)

### [Pagination](/fr/docs/api/core/pagination) {#pagination}

Pagination par offset et par curseur avec bornes configurables.

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(query, { page: 1, limit: 20 })

// Cursor pagination
const result = await paginateCursor(query, {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20
})
```

**Bornes de pagination** (constantes internes — appliquées automatiquement, non exportées) :
- Numéro de page maximal : 1 000 000
- Nombre maximal d'éléments par page : 10 000
- Limite par défaut : 20 éléments
- `limit: 0` est traité comme un cas particulier : aucune ligne n'est récupérée (`data: []`) ; `paginate()` exécute tout de même la requête COUNT et retourne `totalPages: 0`
- Ces bornes évitent une charge excessive sur la base de données et une surconsommation de mémoire

### Utilitaires de requête {#query-helpers}

Fonctions utilitaires légères pour les schémas de requête courants.

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Lightweight offset pagination (without COUNT(*))
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Date range filtering
const posts = await applyDateRange(db.selectFrom('posts').selectAll(), 'created_at', {
  from: new Date('2024-01-01'),
  to: new Date('2024-12-31')
}).execute()

// Combine helpers for paginated date-filtered results
const analytics = await applyOffset(
  applyDateRange(db.selectFrom('events').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: startDate,
    to: endDate
  }),
  { limit: 100, offset: 0 }
).execute()
```

### [Logger](/fr/docs/api/core/logger) {#logger}

Interface de journalisation configurable.

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### Sécurité des curseurs {#cursor-security}

Fonctions cryptographiques pour sécuriser les curseurs de pagination avec signature HMAC et chiffrement AES-256-GCM.

:::caution{title="Longueur minimale du secret requise"}
Toutes les fonctions de chiffrement et de signature de curseur **lèvent une exception** si le secret comporte moins de 32 caractères. Générez un secret robuste (par ex. `openssl rand -hex 32`) et fournissez-le via la configuration.
:::

```typescript
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'

// Secret must be at least 32 characters (throws otherwise)
const secret = process.env.CURSOR_SECRET! // e.g. 64 hex chars from `openssl rand -hex 32`

// Sign a cursor with HMAC
const signed = signCursor(cursor, secret)

// Verify and extract cursor
const original = verifyCursor(signed, secret)

// Encrypt cursor with AES-256-GCM
const encrypted = encryptCursor(cursor, secret)

// Decrypt cursor
const decrypted = decryptCursor(encrypted, secret)
```

**Exportations :**
- `signCursor(cursor, secret, algorithm?)` - Signer un curseur avec HMAC
- `verifyCursor(signedCursor, secret, algorithm?)` - Vérifier et extraire un curseur
- `encryptCursor(cursor, secret)` - Chiffrer un curseur avec AES-256-GCM
- `decryptCursor(encryptedCursor, secret)` - Déchiffrer un curseur
- `CursorSecurityOptions` - Type des options de sécurité

**CursorSecurityOptions** (accepté par `paginateCursor` via l'option `security`) :

```typescript
interface CursorSecurityOptions {
  /** Secret key for signing/encryption - MUST be at least 32 characters (functions throw otherwise) */
  secret: string
  /** Enable AES-256-GCM encryption in addition to HMAC signing (default: false) */
  encrypt?: boolean
  /** HMAC algorithm for signing (default: 'sha256') */
  algorithm?: 'sha256' | 'sha384' | 'sha512'
}
```

### Détection de dialecte {#dialect-detection}

Détection automatique du dialecte de base de données à partir des instances Kysely.

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**Exportations :**
- `detectDialect(executor)` - Détecter le dialecte de base de données depuis une instance Kysely
- `Dialect` - Type pour les dialectes pris en charge

### Version {#version}

Informations sur la version du package.

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**Exportations :**
- `VERSION` - Constante de la version actuelle du package

## Types {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

Le type de paramètre approprié pour les fonctions devant accepter aussi bien les exécuteurs compatibles avec les plugins que les instances Kysely simples et les transactions. Utilisez-le à la place de `Executor<DB>` dès qu'un `KyseraExecutor` (provenant de `@kysera/executor`) peut être passé en argument :

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### Interfaces communes {#common-interfaces}

```typescript
interface Timestamps {
  created_at: Date
  updated_at?: Date
}

interface SoftDelete {
  deleted_at: Date | null
}

interface AuditFields {
  created_by?: number
  updated_by?: number
}
```

### Interface Logger {#logger-interface}

```typescript
interface KyseraLogger {
  trace(message: string, ...args: unknown[]): void
  debug(message: string, ...args: unknown[]): void
  info(message: string, ...args: unknown[]): void
  warn(message: string, ...args: unknown[]): void
  error(message: string, ...args: unknown[]): void
  fatal(message: string, ...args: unknown[]): void
}
```

### Interfaces des utilitaires de requête {#query-helper-interfaces}

```typescript
interface OffsetOptions {
  /** Maximum rows to return (max: 100). No default - omitting it applies no LIMIT */
  limit?: number
  /** Rows to skip (default: 0) */
  offset?: number
  /** Database dialect - lets the SQLite OFFSET workaround be skipped for other databases */
  dialect?: Dialect
}

interface DateRangeOptions {
  /** Start of date range (inclusive) */
  from?: Date
  /** End of date range (inclusive) */
  to?: Date
}
```

## API des utilitaires de requête {#query-helpers-api}

### applyOffset {#applyoffset}

Applique `limit`/`offset` à une requête sans compter le total. Alternative légère à `paginate()`.

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**Fonctionnalités :**

- Aucune requête COUNT(\*) (~50 % plus rapide que `paginate` sur les grandes tables)
- Aucune limite par défaut — omettre `limit` laisse la requête sans limite ; lorsqu'elle est fournie, elle est bornée entre 1 et 100 (évite les requêtes volumineuses accidentelles)
- `offset` doit être positif ou nul
- Compatible SQLite : lorsque `offset` est utilisé sans `limit`, un grand `LIMIT` est ajouté automatiquement car SQLite exige `LIMIT` avec `OFFSET`. Ce contournement s'applique également lorsque le dialecte est inconnu (valeur par défaut sûre) — passez `dialect` pour l'ignorer sur les bases de données connues autres que SQLite

**Cas d'utilisation :** Défilement infini, boutons « Charger plus », listes simples sans nombre total.

### formatTimestampForDb {#formattimestampfordb}

Formate un objet `Date` en chaîne d'horodatage compatible avec la base de données.

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**Sortie spécifique au dialecte :**

- `mysql` / `mssql` : `YYYY-MM-DD HH:MM:SS.mmm` — ces bases de données rejettent le séparateur `T` et le suffixe `Z` de la norme ISO 8601 dans les colonnes DATETIME/TIMESTAMP
- `postgres` / `sqlite` (et par défaut) : ISO 8601 (`YYYY-MM-DDTHH:MM:SS.mmmZ`)

**Exemple :**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

Utilisez cette fonction plutôt que `new Date().toISOString()` lors de l'écriture manuelle d'horodatages, afin que le format reste correct quel que soit le dialecte.

### applyDateRange {#applydaterange}

Applique un filtre de plage de dates à une requête.

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**Fonctionnalités :**

- Les deux bornes sont inclusives (`>=` et `<=`)
- Gère les objets Date (les convertit en chaîne ISO)
- Retourne la requête inchangée si ni `from` ni `to` n'est fourni

### executeCount {#executecount}

Exécute une requête de comptage et retourne le résultat numérique.

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**Exemple :**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

Exécute une requête de comptage groupée et retourne les comptages par groupe.

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**Exemple :**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

Pagination simple par curseur utilisant la colonne `id` par ordre croissant. Une enveloppe pratique autour de `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**Exemple :**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## Utilitaires de base pour les plugins {#plugin-base-utilities}

Core fournit des abstractions de base pour créer des plugins Kysera, réduisant le code répétitif et garantissant un comportement cohérent dans tout l'écosystème de plugins.

### BasePluginOptions {#basepluginoptions}

Options communes partagées par tous les plugins Kysera.

```typescript
import type { BasePluginOptions, BasePluginOptionsWithPrimaryKey } from '@kysera/core'

// Define plugin-specific options by extending base options
interface MyPluginOptions extends BasePluginOptions {
  customOption: string
  anotherOption?: number
}

// With primary key support
interface AuditPluginOptions extends BasePluginOptionsWithPrimaryKey {
  auditTable?: string
  captureOldValues?: boolean
}
```

**Interface BasePluginOptions :**

```typescript
interface BasePluginOptions extends TableFilterConfig {
  /** Logger for plugin operations. @default silentLogger */
  logger?: KyseraLogger
  /** Tables to apply plugin to (whitelist) */
  tables?: string[]
  /** Tables to exclude from plugin processing */
  excludeTables?: string[]
}

interface BasePluginOptionsWithPrimaryKey extends BasePluginOptions {
  /** Primary key column name. @default 'id' */
  primaryKeyColumn?: string
}
```

### createPluginConfig() {#createpluginconfig}

Crée une configuration de plugin résolue avec les valeurs par défaut appliquées.

```typescript standalone
import { createPluginConfig, type BasePluginOptionsWithPrimaryKey } from '@kysera/core'
import { softDeletePlugin } from '@kysera/soft-delete'

interface SoftDeleteOptions extends BasePluginOptionsWithPrimaryKey {
  deletedAtColumn?: string
}

function configureSoftDelete(options: SoftDeleteOptions = {}) {
  const config = createPluginConfig('soft-delete', options)
  config.logger.debug('Initializing soft-delete plugin')
  // Keep the resolved table selection and primary key (default: id).
  return softDeletePlugin({ ...options, primaryKeyColumn: config.primaryKeyColumn })
}
```

**Retourne :**

```typescript
interface ResolvedPluginConfig {
  readonly name: string
  readonly logger: KyseraLogger
  readonly tables: string[] | undefined
  readonly excludeTables: string[]
  readonly primaryKeyColumn: string
}
```

### shouldApplyToTable() {#shouldapplytotable}

Vérifie si un plugin doit traiter une table donnée, en respectant la configuration de liste blanche/liste noire. Utilisez cette fonction plutôt que de réimplémenter manuellement le filtrage de tables dans vos plugins personnalisés.

<!-- doc-snippet: skip -->
```typescript
function shouldApplyToTable(tableName: string, config: TableFilterConfig): boolean

interface TableFilterConfig {
  /** Tables to apply to (whitelist). When non-empty, takes precedence over excludeTables */
  tables?: string[]
  /** Tables to exclude (blacklist). Only consulted when no whitelist is set */
  excludeTables?: string[]
}
```

**Règles :** une liste blanche `tables` non vide l'emporte (seules les tables listées correspondent, `excludeTables` est ignorée) ; sinon, une liste noire `excludeTables` non vide rejette ses entrées ; si aucune des deux n'est définie (ou si les tableaux sont vides), toutes les tables correspondent.

**Exemple :**

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { shouldApplyToTable, type TableFilterConfig } from '@kysera/core'

const config: TableFilterConfig = { excludeTables: ['migrations', 'audit_logs'] }

shouldApplyToTable('users', config)      // true
shouldApplyToTable('migrations', config) // false

const logPlugin: Plugin = {
  name: 'query-log',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (shouldApplyToTable(context.table, config)) console.log(context.operation, context.table)
    return qb
  }
}
```

Comme `BasePluginOptions` étend `TableFilterConfig`, l'objet de configuration produit par `createPluginConfig()` peut être passé directement en argument.

### createPluginMetadata() {#createpluginmetadata}

Crée les métadonnées d'un plugin avec des valeurs par défaut optionnelles.

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**Retourne :**

```typescript
interface PluginMetadata {
  name: string
  version: string
  dependencies?: readonly string[]
  priority?: number
  conflictsWith?: readonly string[]
}
```

### PLUGIN_PRIORITIES {#plugin_priorities}

Valeurs de priorité recommandées pour différents types de plugins. Plus la priorité est élevée, plus le plugin s'exécute tôt.

```typescript standalone
import { PLUGIN_PRIORITIES, type PluginPriority } from '@kysera/core'

const priorities = {
  CONTEXT: 1100,   // Schema routing, request scoping - run before security
  SECURITY: 1000,  // RLS, auth filters - run first among enforcement tiers
  FILTER: 500,     // Soft delete, tenant isolation
  TRANSFORM: 100,  // Timestamps, data transformation
  AUDIT: 50,       // Audit logging, change tracking
  DEFAULT: 0,      // Default priority
  DEBUG: -100      // Query logging, profiling - run last
} satisfies Record<keyof typeof PLUGIN_PRIORITIES, PluginPriority>
```

**Ordre d'exécution :**

1. **CONTEXT (1100)** - Routage de schéma, portée de requête (par ex. `schemaPlugin` de `@kysera/executor`) — s'exécute avant la sécurité afin que les plugins de sécurité puissent lire le contexte résolu (tel que `metadata.__resolvedSchema`)
2. **SECURITY (1000)** - RLS, filtres d'authentification
3. **FILTER (500)** - Suppression logique (soft delete), isolation de locataire
4. **TRANSFORM (100)** - Horodatages, transformation de données
5. **AUDIT (50)** - Journalisation d'audit, suivi des modifications
6. **DEFAULT (0)** - Plugins sans priorité explicite
7. **DEBUG (-100)** - Journalisation des requêtes, profilage

**Exemple :**

```typescript standalone
import { PLUGIN_PRIORITIES, createPluginMetadata } from '@kysera/core'

// Security plugin - runs first
const rlsMetadata = createPluginMetadata('rls', '1.0.0', {
  priority: PLUGIN_PRIORITIES.SECURITY
})

// Audit plugin - runs after transforms
const auditMetadata = createPluginMetadata('audit', '1.0.0', {
  priority: PLUGIN_PRIORITIES.AUDIT
})
```

## Guide de migration {#migration-guide}

Si vous effectuez une mise à niveau depuis une version antérieure où ces utilitaires se trouvaient dans `@kysera/core` :

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
