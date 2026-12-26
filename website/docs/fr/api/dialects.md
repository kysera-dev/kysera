---
symbols:
  - ConnectionConfig
  - DatabaseErrorLike
  - DialectAdapter
  - DialectAdapterOptions
  - MSSQLAdapter
  - MySQLAdapter
  - PostgresAdapter
  - SQLiteAdapter
  - SchemaCopyOptions
  - createMSSQLAdapter
  - createMySQLAdapter
  - createPostgresAdapter
  - createSQLiteAdapter
  - escapeIdentifier
  - formatDate
  - getCurrentTimestamp
  - getDatabaseSize
  - getTableColumns
  - getTables
  - isForeignKeyError
  - isNotNullError
  - isUniqueConstraintError
  - mssqlAdapter
  - mysqlAdapter
  - postgresAdapter
  - sqliteAdapter
  - tableExists
  - truncateAllTables
title: "@kysera/dialects"
description: "Utilitaires spécifiques aux dialectes pour PostgreSQL, MySQL, SQLite et MSSQL"
slug: "/fr/docs/api/dialects"
locale: "fr"
canonicalId: "api/dialects"
canonicalSha256: "218fd43b819955c2"
---

# @kysera/dialects {#kysera-dialects}

Utilitaires spécifiques aux dialectes pour les opérations de base de données Kysely. Fournit une interface d'adaptateur unifiée pour PostgreSQL, MySQL, SQLite et MSSQL avec gestion des connexions, détection d'erreurs, introspection de base de données, utilitaires de schémas multi-locataires et outils de productivité.

## Installation {#installation}

```bash
npm install @kysera/dialects kysely
```

## Présentation {#overview}

**Dépendances :** @kysera/core (peer : kysely >=0.29.0)
**Bases de données prises en charge :** PostgreSQL, MySQL, SQLite, MSSQL

:::info{title="Type de paquet"}
Il s'agit d'un **paquet utilitaire** fournissant des abstractions spécifiques aux dialectes. Il fonctionne directement avec les instances Kysely et est utilisé en interne par d'autres paquets Kysera (executor, repository, DAL) pour assurer la compatibilité entre bases de données.
:::

## Fonctionnalités principales {#key-features}

- **Interface d'adaptateur unifiée** - API unique pour tous les dialectes pris en charge
- **Utilitaires d'URL de connexion** - Analyser et construire des URL de connexion
- **Détection d'erreurs** - Identifier les violations de contraintes (unicité, clé étrangère, non-null)
- **Introspection de base de données** - Vérifier l'existence des tables, récupérer les colonnes, lister les tables
- **Gestion des schémas** - Créer, supprimer, cloner des schémas (PostgreSQL/MSSQL)
- **Utilitaires multi-locataires** - Générer et analyser les noms de schémas de locataires
- **Inspection de schéma** - Récupérer les index, les clés étrangères, les informations de schéma (PostgreSQL)
- **Gestion du chemin de recherche** - Contrôler le search_path de PostgreSQL
- **Assistants de dialecte** - Échappement d'identifiants, formatage d'horodatages, gestion des dates
- **Utilitaires de test** - Vider les tables, obtenir la taille de la base de données

## Démarrage rapide {#quick-start}

### Utilisation des adaptateurs (recommandé) {#using-adapters-recommended}

```typescript
import { getAdapter } from '@kysera/dialects'
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({
      /* ... */
    })
  })
})

// Get adapter for your dialect
const adapter = getAdapter('postgres')

// Use adapter methods
const exists = await adapter.tableExists(db, 'users')
console.log('Users table exists:', exists)

// With schema support
const authTables = await adapter.getTables(db, { schema: 'auth' })
console.log('Auth tables:', authTables)

// Get table columns
const columns = await adapter.getTableColumns(db, 'users', { schema: 'auth' })
console.log('Columns:', columns)

// Check error types
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Duplicate email!')
  }
}
```

### Utilisation des fonctions d'aide (rétrocompatible) {#using-helper-functions-backward-compatible}

```typescript
import {
  tableExists,
  getTableColumns,
  escapeIdentifier,
  isUniqueConstraintError,
  parseConnectionUrl,
  buildConnectionUrl,
  // Multi-tenant utilities
  getTenantSchemaName,
  filterTenantSchemas,
  // Error detection
  errorMatchers
} from '@kysera/dialects'

// Check table existence with schema
const exists = await tableExists(db, 'users', 'postgres', { schema: 'auth' })

// Get columns
const columns = await getTableColumns(db, 'users', 'mysql')

// Escape identifier
const escaped = escapeIdentifier('my-table', 'sqlite')

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb?ssl=true')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ssl: true }

// Multi-tenant schema naming
const tenantSchema = getTenantSchemaName('acme')  // 'tenant_acme'

// Pre-built error matchers
if (errorMatchers.postgres.uniqueConstraint(error)) {
  console.log('Duplicate value!')
}
```

## Exportations {#exports}

```typescript
// Types
export type {
  Dialect,                // 'postgres' | 'mysql' | 'sqlite' | 'mssql' (from @kysera/core)
  ConnectionConfig,       // Connection configuration interface
  DialectAdapter,         // Adapter interface
  DialectAdapterOptions,  // Adapter configuration options
  SchemaOptions,          // Schema-aware operation options
  DatabaseErrorLike       // Error object shape
} from './types'

// Factory and adapters
export {
  getAdapter,             // Get singleton adapter instance
  createDialectAdapter,   // Create new adapter instance
  registerAdapter,        // Register custom adapter
  type AdapterOptions     // Discriminated union of dialect + adapter options
} from './factory'

export {
  PostgresAdapter,        // PostgreSQL adapter class
  postgresAdapter,        // PostgreSQL singleton
  createPostgresAdapter,  // Factory function
  type PostgresAdapterOptions
} from './adapters/postgres'

export {
  MySQLAdapter,           // MySQL adapter class
  mysqlAdapter,           // MySQL singleton
  createMySQLAdapter,     // Factory function
  type MySQLAdapterOptions
} from './adapters/mysql'

export {
  SQLiteAdapter,          // SQLite adapter class
  sqliteAdapter,          // SQLite singleton
  createSQLiteAdapter,    // Factory function
  type SQLiteAdapterOptions
} from './adapters/sqlite'

export {
  MSSQLAdapter,           // MSSQL adapter class
  mssqlAdapter,           // MSSQL singleton
  createMSSQLAdapter,     // Factory function
  type MSSQLAdapterOptions
} from './adapters/mssql'

// Connection utilities
export {
  parseConnectionUrl,     // Parse database URL
  buildConnectionUrl,     // Build database URL
  getDefaultPort          // Get default port for dialect
} from './connection'

// Helper functions (standalone, backward compatible)
export {
  validateIdentifier,     // Validate SQL identifier
  assertValidIdentifier,  // Assert valid identifier (throws)
  tableExists,            // Check if table exists
  getTableColumns,        // Get table column names
  getTables,              // Get all tables
  escapeIdentifier,       // Escape SQL identifier
  getCurrentTimestamp,    // Get current timestamp expression
  formatDate,             // Format date for database
  isUniqueConstraintError,// Check unique constraint error
  isForeignKeyError,      // Check foreign key error
  isNotNullError,         // Check not-null constraint error
  getDatabaseSize,        // Get database size in bytes
  truncateAllTables,      // Truncate all tables (testing)
  // Schema utilities
  resolveSchema,          // Resolve schema name with validation
  qualifyTableName,       // Create qualified table name
  // Multi-tenant utilities
  getTenantSchemaName,    // Generate tenant schema name
  parseTenantSchemaName,  // Extract tenant ID from schema name
  isTenantSchema,         // Check if schema is a tenant schema
  filterTenantSchemas,    // Filter array to tenant schemas only
  extractTenantIds,       // Extract tenant IDs from schema array
  type TenantSchemaConfig,  // Multi-tenant configuration
  type SchemaCopyOptions,   // Standalone schema-copy options type (NOT the cloneSchema parameter)
  // Error detection utilities
  extractErrorInfo,       // Extract normalized error info
  createErrorMatcher,     // Create custom error matcher
  errorMatchers,          // Pre-built error matchers
  type ExtractedErrorInfo,  // Normalized error information
  type ErrorMatcherConfig   // Error matcher configuration
} from './helpers'
```

| Exportation | Rôle |
| --- | --- |
| `DatabaseErrorLike` | Structure d'objet d'erreur pour la détection d'erreurs de base de données |
| `postgresAdapter` | Instance par défaut de l'adaptateur PostgreSQL avec le schéma 'public' |
| `mysqlAdapter` | Instance par défaut de l'adaptateur MySQL |
| `sqliteAdapter` | Instance par défaut de l'adaptateur SQLite |
| `mssqlAdapter` | Instance par défaut de l'adaptateur MSSQL avec le schéma 'dbo' |

## Concepts fondamentaux {#core-concepts}

### Modèle d'adaptateur {#adapter-pattern}

L'interface `DialectAdapter` fournit une API unifiée pour les opérations spécifiques aux dialectes :

```typescript
interface DialectAdapter {
  readonly dialect: Dialect
  readonly defaultSchema: string

  // Port and formatting
  getDefaultPort(): number | null
  getCurrentTimestamp(): string
  escapeIdentifier(identifier: string): string
  formatDate(date: Date): string

  // Error detection
  isUniqueConstraintError(error: unknown): boolean
  isForeignKeyError(error: unknown): boolean
  isNotNullError(error: unknown): boolean

  // Introspection (with optional schema support)
  tableExists(db: Kysely<any>, tableName: string, options?: SchemaOptions): Promise<boolean>
  getTableColumns(db: Kysely<any>, tableName: string, options?: SchemaOptions): Promise<string[]>
  getTables(db: Kysely<any>, options?: SchemaOptions): Promise<string[]>

  // Testing utilities (with optional schema support)
  getDatabaseSize(db: Kysely<any>, databaseName?: string): Promise<number>
  truncateTable(db: Kysely<any>, tableName: string, options?: SchemaOptions): Promise<boolean>
  truncateAllTables(db: Kysely<any>, exclude?: string[], options?: SchemaOptions): Promise<void>
}
```

### Interface SchemaOptions {#schemaoptions-interface}

Options pour les opérations de base de données sensibles aux schémas :

```typescript
interface SchemaOptions {
  /**
   * Schema name for the operation.
   * - PostgreSQL: Defaults to 'public' if not specified
   * - MySQL: Uses DATABASE() (schema = database in MySQL)
   * - SQLite: Not supported (single schema only)
   * - MSSQL: Defaults to 'dbo' if not specified
   */
  schema?: string
}
```

**Exemple :**
```typescript
// Query tables in specific schema
await adapter.tableExists(db, 'users', { schema: 'auth' })

// Multi-tenant usage
await adapter.getTables(db, { schema: `tenant_${tenantId}` })
```

## Référence de l'API {#api-reference}

### Fonctions fabriques {#factory-functions}

#### `getAdapter(dialect)` {#getadapterdialect}

Récupère une instance singleton d'adaptateur pour le dialecte spécifié.

<!-- doc-snippet: skip -->
```typescript
function getAdapter(dialect: Dialect): DialectAdapter

// Example
const adapter = getAdapter('postgres')
console.log(adapter.getDefaultPort())   // 5432
console.log(adapter.defaultSchema)      // 'public'
```

**Dialectes pris en charge :** `postgres`, `mysql`, `sqlite`, `mssql`

#### `createDialectAdapter(dialect, options?)` {#createdialectadapterdialect-options}

Crée une nouvelle instance d'adaptateur avec des options personnalisées.

```typescript standalone
import { createDialectAdapter } from '@kysera/dialects'

// Example - custom default schema
const adapter = createDialectAdapter('postgres', { defaultSchema: 'auth' })
console.log(adapter.defaultSchema)  // 'auth'
```

#### `registerAdapter(adapter)` {#registeradapteradapter}

Enregistre un adaptateur de dialecte personnalisé, remplaçant l'instance par défaut.

<!-- doc-snippet: skip -->
```typescript
function registerAdapter(adapter: DialectAdapter): void

// Example
const customAdapter = new PostgresAdapter({ defaultSchema: 'custom' })
registerAdapter(customAdapter)
```

#### Type `AdapterOptions` {#adapteroptions-type}

Union discriminée associant chaque dialecte à ses options d'adaptateur - utile pour stocker la configuration d'un adaptateur dans une seule valeur :

```typescript
type AdapterOptions =
  | { dialect: 'postgres'; options?: PostgresAdapterOptions }
  | { dialect: 'mysql'; options?: MySQLAdapterOptions }
  | { dialect: 'sqlite'; options?: SQLiteAdapterOptions }
  | { dialect: 'mssql'; options?: MSSQLAdapterOptions }

// Example
const config: AdapterOptions = { dialect: 'postgres', options: { defaultSchema: 'app' } }
const adapter = createDialectAdapter(config.dialect, config.options)
```

### Utilitaires de connexion {#connection-utilities}

#### `parseConnectionUrl(url)` {#parseconnectionurlurl}

Analyse une URL de connexion à la base de données en un objet de configuration.

```typescript standalone
import { parseConnectionUrl } from '@kysera/dialects'

// Examples
const config1 = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb?ssl=true')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ssl: true }

const config2 = parseConnectionUrl('mysql://localhost/testdb')
// host: 'localhost', database: 'testdb', ssl: false. No port or credentials.
```

#### `buildConnectionUrl(dialect, config)` {#buildconnectionurldialect-config}

Construit une URL de connexion à partir d'un objet de configuration.

```typescript standalone
import { buildConnectionUrl } from '@kysera/dialects'

// Examples
const url = buildConnectionUrl('postgres', {
  host: 'localhost',
  database: 'mydb',
  user: 'admin',
  password: 'secret',
  ssl: true
})
// 'postgresql://admin:secret@localhost:5432/mydb?ssl=true'
```

#### `getDefaultPort(dialect)` {#getdefaultportdialect}

Récupère le port par défaut d'un dialecte.

```typescript
getDefaultPort('postgres')  // 5432
getDefaultPort('mysql')     // 3306
getDefaultPort('sqlite')    // null
getDefaultPort('mssql')     // 1433
```

---

## Utilitaires multi-locataires {#multi-tenant-utilities}

Utilitaires pour gérer les modèles multi-locataires à un schéma par locataire.

### `getTenantSchemaName(tenantId, config?)` {#gettenantschemanametenantid-config}

Génère un nom de schéma de locataire à partir d'un identifiant de locataire.

```typescript standalone
import { getTenantSchemaName } from '@kysera/dialects'

// Examples
getTenantSchemaName('123')                        // 'tenant_123'
getTenantSchemaName('acme')                       // 'tenant_acme'
getTenantSchemaName('corp', { prefix: 'org_' })   // 'org_corp'
```

**Lève :** Une erreur si le nom de schéma résultant est invalide

### `parseTenantSchemaName(schemaName, config?)` {#parsetenantschemanameschemaname-config}

Extrait l'identifiant du locataire d'un nom de schéma de locataire.

```typescript standalone
import { parseTenantSchemaName } from '@kysera/dialects'

// Examples
parseTenantSchemaName('tenant_123')                       // '123'
parseTenantSchemaName('tenant_acme')                      // 'acme'
parseTenantSchemaName('public')                           // null
parseTenantSchemaName('org_corp', { prefix: 'org_' })     // 'corp'
```

### `isTenantSchema(schemaName, config?)` {#istenantschemaschemaname-config}

Vérifie si un nom de schéma correspond au motif de schéma de locataire.

```typescript standalone
import { isTenantSchema } from '@kysera/dialects'

// Examples
isTenantSchema('tenant_123')                       // true
isTenantSchema('public')                           // false
isTenantSchema('org_corp', { prefix: 'org_' })     // true
```

### `filterTenantSchemas(schemas, config?)` {#filtertenantschemasschemas-config}

Filtre un tableau de noms de schémas pour ne conserver que les schémas de locataires.

<!-- doc-snippet: skip -->
```typescript
function filterTenantSchemas(schemas: string[], config?: TenantSchemaConfig): string[]

// Example
filterTenantSchemas(['public', 'tenant_1', 'tenant_2', 'auth'])
// ['tenant_1', 'tenant_2']
```

### `extractTenantIds(schemas, config?)` {#extracttenantidsschemas-config}

Extrait les identifiants de locataires d'un tableau de noms de schémas.

<!-- doc-snippet: skip -->
```typescript
function extractTenantIds(schemas: string[], config?: TenantSchemaConfig): string[]

// Example
extractTenantIds(['public', 'tenant_1', 'tenant_2', 'auth'])
// ['1', '2']
```

### Interface `TenantSchemaConfig` {#tenantschemaconfig-interface}

```typescript
interface TenantSchemaConfig {
  /** Prefix for tenant schema names (default: 'tenant_') */
  prefix?: string
}
```

---

## Utilitaires de détection d'erreurs {#error-detection-utilities}

Utilitaires pour détecter et gérer les erreurs de contrainte de base de données.

### `extractErrorInfo(error)` {#extracterrorinfoerror}

Extrait et normalise les informations d'erreur à partir d'une erreur de base de données.

```typescript standalone
import { extractErrorInfo } from '@kysera/dialects'

const error = Object.assign(new Error('Unique constraint violation'), { code: '23505' })
const info = extractErrorInfo(error)
console.log(info.code)            // '23505'
console.log(info.message)         // 'unique constraint violation' (lowercase)
console.log(info.originalMessage) // 'Unique constraint violation'
console.log(info.number)          // undefined (an MSSQL error can have a number)
```

### Interface `ExtractedErrorInfo` {#extractederrorinfo-interface}

```typescript
interface ExtractedErrorInfo {
  code: string                  // Error code (e.g., '23505')
  message: string               // Lowercase message for matching
  originalMessage: string       // Original error message
  number: number | undefined    // MSSQL error number
}
```

### `createErrorMatcher(config)` {#createerrormatcherconfig}

Crée une fonction personnalisée de correspondance d'erreur.

```typescript standalone
import { createErrorMatcher } from '@kysera/dialects'

// Example - create a unique constraint matcher
const isUniqueConstraint = createErrorMatcher({
  codes: ['23505'],
  messages: ['unique constraint']
})

const error = Object.assign(new Error('Duplicate email'), { code: '23505' })
if (isUniqueConstraint(error)) {
  console.log('Duplicate value!')
}
```

### Interface `ErrorMatcherConfig` {#errormatcherconfig-interface}

```typescript
interface ErrorMatcherConfig {
  codes?: string[]      // PostgreSQL/MySQL error codes
  numbers?: number[]    // MSSQL error numbers
  messages?: string[]   // Message substrings (case-insensitive)
}
```

### Objet `errorMatchers` {#errormatchers-object}

Fonctions de correspondance d'erreurs préconstruites pour tous les dialectes :

```typescript standalone
import { errorMatchers } from '@kysera/dialects'

function classify(dialect: keyof typeof errorMatchers, error: unknown) {
  const match = errorMatchers[dialect]
  if (match.uniqueConstraint(error)) return 'duplicate'
  if (match.foreignKey(error)) return 'foreign-key'
  if (match.notNull(error)) return 'missing-value'
  return 'unknown'
}

// PostgreSQL codes 23505, 23503, 23502
classify('postgres', { code: '23505' }) // 'duplicate'
// MySQL codes ER_DUP_ENTRY, ER_NO_REFERENCED_ROW_2, ER_BAD_NULL_ERROR
classify('mysql', { code: 'ER_NO_REFERENCED_ROW_2' }) // 'foreign-key'
// SQLite reports UNIQUE, FOREIGN KEY and NOT NULL constraint failures in messages.
classify('sqlite', new Error('NOT NULL constraint failed: users.name')) // 'missing-value'
// SQL Server numbers 2627/2601, 547, 515
classify('mssql', { number: 2601 }) // 'duplicate'
```

**Exemple :**
```typescript
import { errorMatchers } from '@kysera/dialects'

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  if (errorMatchers.postgres.uniqueConstraint(error)) {
    console.log('Duplicate email')
  } else if (errorMatchers.postgres.foreignKey(error)) {
    console.log('Invalid foreign key reference')
  }
}
```

---

## Utilitaires de schéma {#schema-utilities}

### `resolveSchema(defaultSchema, options?)` {#resolveschemadefaultschema-options}

Résout le nom de schéma avec validation.

```typescript standalone
import { resolveSchema } from '@kysera/dialects'

// Examples
resolveSchema('public', { schema: 'auth' })  // 'auth'
resolveSchema('public', {})                  // 'public'
resolveSchema('public')                      // 'public'
```

**Lève :** Une erreur si le nom de schéma est invalide

### `qualifyTableName(schema, tableName, escapeIdentifierFn)` {#qualifytablenameschema-tablename-escapeidentifierfn}

Crée un nom de table qualifié avec le préfixe de schéma.

```typescript standalone
import { qualifyTableName, escapeIdentifier } from '@kysera/dialects'

qualifyTableName('auth', 'users', id => escapeIdentifier(id, 'postgres'))
// PostgreSQL: "auth"."users"

qualifyTableName('app', 'users', id => escapeIdentifier(id, 'mysql'))
// MySQL: `app`.`users`
```

### `validateIdentifier(name)` {#validateidentifiername}

Valide un identifiant SQL (nom de table, nom de colonne, nom de schéma).

```typescript standalone
import { validateIdentifier } from '@kysera/dialects'

// Examples
validateIdentifier('users')           // true
validateIdentifier('public.users')    // true
validateIdentifier('_private_table')  // true
validateIdentifier('123invalid')      // false (starts with number)
validateIdentifier('table-name')      // false (contains hyphen)
validateIdentifier('')                // false (empty)
```

**Règles :**
- Doit commencer par une lettre ou un trait de soulignement
- Peut contenir des lettres, des chiffres, des traits de soulignement et des points
- 128 caractères maximum

### `assertValidIdentifier(name, context?)` {#assertvalididentifiername-context}

Vérifie qu'un identifiant est valide, en levant une erreur dans le cas contraire.

<!-- doc-snippet: skip -->
```typescript
function assertValidIdentifier(name: string, context?: string): void

// Examples
assertValidIdentifier('users', 'table name')     // passes
assertValidIdentifier('123bad', 'table name')    // throws: "Invalid table name: 123bad"
```

---

## Adaptateur PostgreSQL {#postgresql-adapter}

### PostgresAdapterOptions {#postgresadapteroptions}

```typescript
interface PostgresAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

### Création d'un adaptateur {#creating-an-adapter}

```typescript standalone
import { consoleLogger } from '@kysera/core'
import { createPostgresAdapter } from '@kysera/dialects'

// Default (public schema)
const adapter = createPostgresAdapter()

// Custom default schema
const authAdapter = createPostgresAdapter({ defaultSchema: 'auth' })

// With logger
const customAdapter = createPostgresAdapter({
  defaultSchema: 'app',
  logger: consoleLogger
})
```

### Méthodes de gestion de schémas {#schema-management-methods}

L'adaptateur PostgreSQL offre des fonctionnalités complètes de gestion de schémas :

#### `schemaExists(db, schemaName)` {#schemaexistsdb-schemaname}

Vérifie si un schéma existe.

```typescript
const exists = await adapter.schemaExists(db, 'auth')
```

#### `getSchemas(db)` {#getschemasdb}

Récupère tous les schémas (exclut les schémas système : `pg_%`, `information_schema`).

```typescript
const schemas = await adapter.getSchemas(db)
// ['public', 'auth', 'admin', 'tenant_1', 'tenant_2']
```

#### `createSchema(db, schemaName, options?)` {#createschemadb-schemaname-options}

Crée un nouveau schéma.

```typescript
// Basic usage
await adapter.createSchema(db, 'tenant_123')

// With IF NOT EXISTS
await adapter.createSchema(db, 'tenant_123', { ifNotExists: true })
```

**Retourne :** `true` s'il a été créé, `false` s'il existe déjà

#### `dropSchema(db, schemaName, options?)` {#dropschemadb-schemaname-options}

Supprime un schéma.

```typescript
// Basic usage
await adapter.dropSchema(db, 'tenant_123')

// With IF EXISTS
await adapter.dropSchema(db, 'tenant_123', { ifExists: true })

// With CASCADE (drops all contained objects)
await adapter.dropSchema(db, 'tenant_123', { ifExists: true, cascade: true })
```

**Schémas protégés** (ne peuvent pas être supprimés) :
- `public`
- `pg_catalog`
- `information_schema`

### Méthodes d'inspection de schéma {#schema-inspection-methods}

#### `getSchemaInfo(db, schemaName)` {#getschemainfodb-schemaname}

Récupère des informations détaillées sur un schéma.

```typescript
const info = await adapter.getSchemaInfo(db, 'tenant_123')
// {
//   name: 'tenant_123',
//   tableCount: 15,
//   owner: 'app_user',
//   sizeBytes: 1048576
// }
```

#### `getSchemaIndexes(db, options?)` {#getschemaindexesdb-options}

Récupère les informations d'index pour toutes les tables d'un schéma.

```typescript
const indexes = await adapter.getSchemaIndexes(db, { schema: 'auth' })
// [
//   {
//     tableName: 'users',
//     indexName: 'users_pkey',
//     indexType: 'btree',
//     isUnique: true,
//     isPrimary: true,
//     columns: ['id']
//   },
//   {
//     tableName: 'users',
//     indexName: 'users_email_idx',
//     indexType: 'btree',
//     isUnique: true,
//     isPrimary: false,
//     columns: ['email']
//   }
// ]
```

#### `getSchemaForeignKeys(db, options?)` {#getschemaforeignkeysdb-options}

Récupère les relations de clé étrangère dans un schéma.

```typescript
const fks = await adapter.getSchemaForeignKeys(db, { schema: 'public' })
// [
//   {
//     constraintName: 'posts_user_id_fkey',
//     tableName: 'posts',
//     columnName: 'user_id',
//     referencedSchema: 'public',
//     referencedTable: 'users',
//     referencedColumn: 'id',
//     onDelete: 'CASCADE',
//     onUpdate: 'CASCADE'
//   }
// ]
```

### Gestion du chemin de recherche {#search-path-management}

#### `getSearchPath(db)` {#getsearchpathdb}

Récupère le paramètre search_path actuel.

```typescript
const path = await adapter.getSearchPath(db)
// ['public', 'tenant_123']
```

#### `setSearchPath(db, schemas)` {#setsearchpathdb-schemas}

Définit le chemin de recherche pour la session en cours. Le paramètre substitutif exact PostgreSQL `$user` est pris en charge aux côtés des noms de schémas simples.

```typescript
await adapter.setSearchPath(db, ['tenant_123', 'public'])
```

#### `withSearchPath(db, schemas, fn)` {#withsearchpathdb-schemas-fn}

Exécute une fonction avec un chemin de recherche temporaire et restaure exactement le paramètre précédent, y compris un chemin vide. Lors de l'utilisation d'un pool, acquérez une connexion pour toute l'opération. Utilisez cette connexion pour chaque requête dans la fonction de rappel.

```typescript
const result = await db.connection().execute(conn =>
  adapter.withSearchPath(conn, ['tenant_123'], () =>
    conn.selectFrom('users').selectAll().execute()
  )
)
```

### Méthodes de clonage de schéma {#schema-cloning-methods}

#### `cloneSchema(db, sourceSchema, targetSchema, options?)` {#cloneschemadb-sourceschema-targetschema-options}

Clone la structure d'un schéma (tables, index, contraintes) vers un nouveau schéma.

```typescript
// Clone structure only
await adapter.cloneSchema(db, 'template', 'tenant_456')

// Clone with data
await adapter.cloneSchema(db, 'template', 'tenant_456', { includeData: true })

// Exclude certain tables
await adapter.cloneSchema(db, 'template', 'tenant_456', { excludeTables: ['logs'] })
```

**Options :** `{ includeData?: boolean; excludeTables?: string[] }`
- `includeData` - Inclure les données des tables (par défaut : `false`)
- `excludeTables` - Tables à exclure du clonage

:::note
Le type exporté `SchemaCopyOptions` est un type utilitaire autonome et n'est **pas** le type de paramètre de `cloneSchema()` — en particulier, son champ `includeTables` n'est pas pris en charge par `cloneSchema()`.
:::

#### `compareSchemas(db, schema1, schema2)` {#compareschemasdb-schema1-schema2}

Compare deux schémas et retourne les différences.

```typescript
const diff = await adapter.compareSchemas(db, 'template', 'tenant_123')
// {
//   onlyInFirst: ['archived_users'],
//   onlyInSecond: ['custom_settings'],
//   inBoth: ['users', 'posts']
// }
```

---

## Adaptateur MySQL {#mysql-adapter}

### MySQLAdapterOptions {#mysqladapteroptions}

```typescript
interface MySQLAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

:::note{title="Comportement des schémas MySQL"}
Dans MySQL, « schema » et « database » sont synonymes. L'option `schema` correspond au contexte de base de données actuel. Une chaîne vide signifie utiliser la base de données actuelle (`DATABASE()`).
:::

### Création d'un adaptateur {#creating-an-adapter-1}

```typescript standalone
import { createMySQLAdapter } from '@kysera/dialects'

// Default (current database)
const adapter = createMySQLAdapter()

// Specific database as default
const customAdapter = createMySQLAdapter({ defaultSchema: 'my_database' })
```

### Comportement spécifique au dialecte {#dialect-specific-behavior}

```typescript
const adapter = getAdapter('mysql')

adapter.getDefaultPort()                    // 3306
adapter.getCurrentTimestamp()               // 'CURRENT_TIMESTAMP'
adapter.escapeIdentifier('my-table')        // `my-table`
adapter.formatDate(new Date())              // 'YYYY-MM-DD HH:MM:SS.mmm' (includes milliseconds)
adapter.isUniqueConstraintError(e)          // code 'ER_DUP_ENTRY' or '1062'
adapter.isForeignKeyError(e)                // code '1451', '1452'
adapter.isNotNullError(e)                   // code 'ER_BAD_NULL_ERROR' or '1048'
```

---

## Adaptateur SQLite {#sqlite-adapter}

### SQLiteAdapterOptions {#sqliteadapteroptions}

```typescript
interface SQLiteAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

:::note{title="Comportement des schémas SQLite"}
La valeur `defaultSchema` est `'main'`. Un schéma autre que `'main'` passé via SchemaOptions cible une base de données attachée via `ATTACH` portant ce nom — les requêtes d'introspection passent alors par `<schema>.sqlite_master` et des noms de tables qualifiés. Sans bases de données attachées, seul `'main'` existe.
:::

### Création d'un adaptateur {#creating-an-adapter-2}

```typescript standalone
import { createSQLiteAdapter } from '@kysera/dialects'

const adapter = createSQLiteAdapter()
```

### Comportement spécifique au dialecte {#dialect-specific-behavior-1}

```typescript
const adapter = getAdapter('sqlite')

adapter.getDefaultPort()                    // null (file-based)
adapter.getCurrentTimestamp()               // "datetime('now')"
adapter.escapeIdentifier('my-table')        // "my-table"
adapter.formatDate(new Date())              // ISO string
adapter.isUniqueConstraintError(e)          // message 'UNIQUE constraint failed'
adapter.isForeignKeyError(e)                // message 'FOREIGN KEY constraint failed'
adapter.isNotNullError(e)                   // message 'NOT NULL constraint failed'
```

---

## Adaptateur MSSQL {#mssql-adapter}

### MSSQLAdapterOptions {#mssqladapteroptions}

```typescript
interface MSSQLAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

Prend en charge SQL Server 2017+, Azure SQL Database et Azure SQL Edge.

### Création d'un adaptateur {#creating-an-adapter-3}

```typescript standalone
import { createMSSQLAdapter } from '@kysera/dialects'

// Default (dbo schema)
const adapter = createMSSQLAdapter()

// Custom default schema
const customAdapter = createMSSQLAdapter({ defaultSchema: 'app' })
```

### Méthodes de gestion de schémas (MSSQL) {#schema-management-methods-mssql}

L'adaptateur MSSQL offre une gestion de schémas similaire à PostgreSQL :

```typescript
// Check if schema exists
const exists = await adapter.schemaExists(db, 'auth')

// Get all schemas (excludes system schemas)
const schemas = await adapter.getSchemas(db)
// ['dbo', 'auth', 'admin', ...]

// Create a new schema
await adapter.createSchema(db, 'auth')

// Drop a schema
await adapter.dropSchema(db, 'auth')
```

**Schémas protégés** (ne peuvent pas être supprimés) :
- `dbo`
- `sys`
- `INFORMATION_SCHEMA`
- `guest`

### Comportement spécifique au dialecte {#dialect-specific-behavior-2}

```typescript
const adapter = getAdapter('mssql')

adapter.getDefaultPort()                    // 1433
adapter.getCurrentTimestamp()               // 'GETDATE()'
adapter.escapeIdentifier('my-table')        // [my-table]
adapter.formatDate(new Date())              // 'YYYY-MM-DD HH:MM:SS.mmm'
adapter.defaultSchema                       // 'dbo'
adapter.isUniqueConstraintError(e)          // number 2627 or 2601
adapter.isForeignKeyError(e)                // number 547
adapter.isNotNullError(e)                   // number 515
```

**Codes d'erreur spécifiques à MSSQL :**
- `2627` - Violation de contrainte unique (PRIMARY KEY)
- `2601` - Violation de contrainte unique (UNIQUE INDEX)
- `547` - Violation de contrainte de clé étrangère
- `515` - Violation de contrainte NOT NULL

---
## Cas d'utilisation et exemples {#use-cases-and-examples}

### 1. Application SaaS multi-locataire {#1-multi-tenant-saas-application}

Modèle d'isolation par schéma par locataire :

```typescript
import {
  createPostgresAdapter,
  getTenantSchemaName,
  filterTenantSchemas,
  extractTenantIds
} from '@kysera/dialects'

const adapter = createPostgresAdapter()

// Tenant provisioning
async function createTenant(db: Kysely<any>, tenantId: string) {
  const schema = getTenantSchemaName(tenantId)  // 'tenant_acme'

  // Create tenant schema from template
  await adapter.createSchema(db, schema)
  await adapter.cloneSchema(db, 'template', schema)

  return schema
}

// List all tenants
async function listTenants(db: Kysely<any>) {
  const schemas = await adapter.getSchemas(db)
  return extractTenantIds(schemas)  // ['acme', 'globex', '123']
}

// Tenant cleanup
async function deleteTenant(db: Kysely<any>, tenantId: string) {
  const schema = getTenantSchemaName(tenantId)
  await adapter.dropSchema(db, schema, { cascade: true })
}

// Query within tenant context
async function getTenantUsers(db: Kysely<any>, tenantId: string) {
  const schema = getTenantSchemaName(tenantId)

  return db.connection().execute(conn =>
    adapter.withSearchPath(conn, [schema], () =>
      conn.selectFrom('users').selectAll().execute()
    )
  )
}
```

### 2. Gestion élégante des erreurs {#2-graceful-error-handling}

Détecter et gérer les violations de contraintes de base de données :

```typescript
import { getAdapter, errorMatchers, extractErrorInfo } from '@kysera/dialects'

async function createUser(db: Kysely<Database>, data: UserInput) {
  try {
    return await db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
  } catch (error) {
    const info = extractErrorInfo(error)

    if (errorMatchers.postgres.uniqueConstraint(error)) {
      throw new ConflictError(`User with email ${data.email} already exists`)
    }
    if (errorMatchers.postgres.foreignKey(error)) {
      throw new BadRequestError('Invalid organization reference')
    }
    if (errorMatchers.postgres.notNull(error)) {
      throw new BadRequestError(`Missing required field: ${info.originalMessage}`)
    }

    throw error  // Unknown error
  }
}
```

### 3. Validation du schéma de base de données {#3-database-schema-validation}

Valider l'état des migrations et la cohérence du schéma :

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

async function validateDatabase(db: Kysely<any>) {
  const adapter = createPostgresAdapter()

  // Check migrations table
  const hasMigrations = await adapter.tableExists(db, 'kysely_migrations')
  if (!hasMigrations) {
    throw new Error('Migrations table not found. Run migrations first.')
  }

  // Validate required tables
  const requiredTables = ['users', 'posts', 'comments']
  const existingTables = await adapter.getTables(db)

  const missingTables = requiredTables.filter(t => !existingTables.includes(t))
  if (missingTables.length > 0) {
    throw new Error(`Missing tables: ${missingTables.join(', ')}`)
  }

  // Validate indexes exist
  const indexes = await adapter.getSchemaIndexes(db)
  const requiredIndexes = ['users_email_idx', 'posts_user_id_idx']

  const indexNames = indexes.map(i => i.indexName)
  const missingIndexes = requiredIndexes.filter(i => !indexNames.includes(i))

  if (missingIndexes.length > 0) {
    console.warn(`Missing indexes: ${missingIndexes.join(', ')}`)
  }

  console.log('✓ Database validation passed')
}
```

### 4. Détection de dérive de schéma {#4-schema-drift-detection}

Comparer les schémas pour détecter les dérives :

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

async function detectSchemaDrift(db: Kysely<any>, tenantId: string) {
  const adapter = createPostgresAdapter()
  const tenantSchema = `tenant_${tenantId}`

  const diff = await adapter.compareSchemas(db, 'template', tenantSchema)

  if (diff.onlyInFirst.length > 0) {
    console.warn(`Tables missing in tenant schema: ${diff.onlyInFirst.join(', ')}`)
  }

  if (diff.onlyInSecond.length > 0) {
    console.info(`Custom tables in tenant schema: ${diff.onlyInSecond.join(', ')}`)
  }

  return {
    hasDrift: diff.onlyInFirst.length > 0,
    missingTables: diff.onlyInFirst,
    extraTables: diff.onlyInSecond
  }
}
```

### 5. Utilitaires de test {#5-testing-utilities}

Nettoyer l'état de la base de données entre les tests :

```typescript
import { getAdapter } from '@kysera/dialects'
import { beforeEach, describe, it } from 'vitest'

describe('User Repository', () => {
  const adapter = getAdapter('postgres')

  beforeEach(async () => {
    // Truncate all tables except migrations
    await adapter.truncateAllTables(db, ['kysely_migrations'])
  })

  it('creates user', async () => {
    const user = await createUser({ email: 'test@example.com' })
    expect(user.email).toBe('test@example.com')
  })
})
```

### 6. Surveillance de la base de données {#6-database-monitoring}

Surveiller la taille de la base de données et des schémas :

```typescript
import { createPostgresAdapter, filterTenantSchemas } from '@kysera/dialects'

async function monitorDatabase(db: Kysely<any>) {
  const adapter = createPostgresAdapter()

  // Total database size
  const totalSize = await adapter.getDatabaseSize(db)
  console.log(`Total database size: ${(totalSize / 1024 / 1024).toFixed(2)} MB`)

  // Per-schema sizes
  const schemas = await adapter.getSchemas(db)
  const tenantSchemas = filterTenantSchemas(schemas)

  for (const schema of tenantSchemas) {
    const info = await adapter.getSchemaInfo(db, schema)
    console.log(`${schema}: ${info.tableCount} tables, ${(info.sizeBytes / 1024).toFixed(2)} KB`)
  }
}
```

---

## Bonnes pratiques {#best-practices}

1. **Privilégiez les adaptateurs aux fonctions utilitaires :**

   <!-- doc-snippet: skip -->
   ```typescript
   // ✅ Good - single adapter lookup
   const adapter = getAdapter('postgres')
   const exists = await adapter.tableExists(db, 'users')
   const columns = await adapter.getTableColumns(db, 'users')

   // ❌ Avoid - multiple adapter lookups
   const exists = await tableExists(db, 'users', 'postgres')
   const columns = await getTableColumns(db, 'users', 'postgres')
   ```

2. **Stockez le dialecte dans la configuration :**

   ```typescript
   // ✅ Good - single source of truth
   const config = { dialect: 'postgres' as Dialect }
   const adapter = getAdapter(config.dialect)
   ```

3. **Utilisez les comparateurs d'erreurs prédéfinis :**

   ```typescript
   // ✅ Good - consistent error handling
   import { errorMatchers } from '@kysera/dialects'

   if (errorMatchers.postgres.uniqueConstraint(error)) {
     // Handle duplicate
   }
   ```

4. **Utilisez les utilitaires multi-locataires pour le nommage des schémas :**

   <!-- doc-snippet: skip -->
   ```typescript
   // ✅ Good - consistent naming
   import { getTenantSchemaName } from '@kysera/dialects'
   const schema = getTenantSchemaName(tenantId)

   // ❌ Avoid - manual concatenation
   const schema = `tenant_${tenantId}`
   ```

5. **Utilisez withSearchPath pour le contexte du locataire :**

   ```typescript
   await db.connection().execute(conn =>
     adapter.withSearchPath(conn, [tenantSchema], () =>
       conn.selectFrom('users').selectAll().execute()
     )
   )
   ```

6. **Excluez les migrations de la troncature :**

   ```typescript
   // ✅ Good - preserve migration history
   await adapter.truncateAllTables(db, ['kysely_migrations'])

   // ❌ Avoid - truncating everything
   await adapter.truncateAllTables(db)
   ```

---

## Considérations de performance {#performance-considerations}

- **La recherche d'adaptateur est rapide :** les instances singleton sont mises en cache
- **Mise en cache des proxys de schéma :** les proxys `withSchema()` de l'exécuteur sont mis en cache LRU (jusqu'à 100 schémas) — cela se trouve dans [@kysera/executor](/fr/docs/api/executor), et non dans ce paquet
- **Requêtes d'introspection :** utilisent `information_schema` (rapides pour les petits schémas)
- **Opérations de troncature :** utilisent des optimisations spécifiques à la base de données (CASCADE, RESTART IDENTITY)
- **Détection des erreurs :** la correspondance par chaîne/code est rapide (sans expression régulière)

---

## Prise en charge multi-runtimes {#cross-runtime-support}

Fonctionne sur Node.js >=22, Bun >=1.0 et Deno (expérimental) :

```typescript standalone
import { getAdapter } from '@kysera/dialects'
import { Pool } from 'pg'
import Database from 'better-sqlite3'

// Node.js and Bun can both use pg. Match the adapter to the actual driver.
function openPostgres(connectionString: string) {
  return { pool: new Pool({ connectionString }), adapter: getAdapter('postgres') }
}

// The native SQLite driver below is for Node.js.
function openSqlite(filename: string) {
  return { connection: new Database(filename), adapter: getAdapter('sqlite') }
}
```

---

## Paquets associés {#related-packages}

- [@kysera/core](/fr/docs/api/core) - Utilitaires et types fondamentaux
- [@kysera/executor](/fr/docs/api/executor) - Couche d'exécution unifiée (utilise les dialectes)
- [@kysera/repository](/fr/docs/api/repository) - Modèle Repository (utilise les dialectes)
- [@kysera/dal](/fr/docs/api/dal) - Couche d'accès aux données fonctionnelle (utilise les dialectes)
- [@kysera/rls](/fr/docs/api/rls) - Sécurité au niveau des lignes (RLS) avec prise en charge des schémas
