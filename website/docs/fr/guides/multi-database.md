---
title: "Configuration multi-bases de données"
description: "Configurez et exploitez Kysera avec les dialectes PostgreSQL, MySQL, SQLite et SQL Server."
slug: "/fr/docs/guides/multi-database"
locale: "fr"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# Configuration multi-bases de données {#multi-database-configuration}

Kysera prend en charge plusieurs systèmes de bases de données grâce au système de dialectes de Kysely. Ce guide explique comment configurer et utiliser PostgreSQL, MySQL, SQLite et MSSQL.

## Vue d'ensemble {#overview}

Choisissez ensemble le dialecte, le pilote et les types de tables. Les constructeurs de requêtes partagent une API commune entre les dialectes. Chaque base de données détermine néanmoins quelles clauses SQL elle accepte et comment son pilote représente les valeurs.

- **PostgreSQL** prend en charge `RETURNING`, les colonnes d'identité et `ON CONFLICT` ciblé.
- **MySQL** permet aux écritures du dépôt de récupérer à nouveau un enregistrement par clé primaire. Les [utilitaires upsert](/fr/docs/api/repository#upsert-helpers) nécessitent une cible de conflit que MySQL ne peut pas exprimer.
- **SQLite** stocke généralement les indicateurs sous forme d'entiers et les horodatages sous forme de texte. Vérifiez votre version de SQLite pour la prise en charge de `RETURNING`.
- **SQL Server** prend en charge `OUTPUT` et exige un tri pour `OFFSET/FETCH`. Utilisez le constructeur de requêtes Kysely pour les écritures nécessitant `OUTPUT`. Le dépôt ne génère pas cette clause.

## Configuration de la connexion à la base de données {#database-connection-setup}

### PostgreSQL {#postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

interface Database {
  users: {
    id: number
    name: string
    email: string
    is_active: boolean
    created_at: Date
  }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10
    })
  })
})
```

**Installation :**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**Options de connexion :**

```typescript
const pool = new Pool({
  host: 'localhost',
  port: 5432,
  database: 'mydb',
  user: 'postgres',
  password: process.env.DB_PASSWORD,
  max: 10, // Connection pool size
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
})
```

### MySQL {#mysql}

```typescript
import { Kysely, MysqlDialect } from 'kysely'
import { createPool } from 'mysql2'

const db = new Kysely<Database>({
  dialect: new MysqlDialect({
    pool: createPool({
      uri: process.env.DATABASE_URL,
      connectionLimit: 10
    })
  })
})
```

**Installation :**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**Options de connexion :**

```typescript
const pool = createPool({
  host: 'localhost',
  port: 3306,
  database: 'mydb',
  user: 'root',
  password: process.env.DB_PASSWORD,
  connectionLimit: 10,
  waitForConnections: true,
  queueLimit: 0
})
```

### SQLite {#sqlite}

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite('mydb.sqlite')
  })
})
```

**Installation :**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**Base de données en mémoire :**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**Options de connexion :**

```typescript standalone
import SQLite from 'better-sqlite3'

const database = new SQLite('mydb.sqlite', {
  readonly: false,
  fileMustExist: false,
  timeout: 5000,
  verbose: console.log // Enable query logging
})
```

### MSSQL {#mssql}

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
        max: 10
      }
    },
    tedious: {
      ...Tedious,
      connectionFactory: () =>
        new Tedious.Connection({
          server: 'localhost',
          authentication: {
            type: 'default',
            options: {
              userName: process.env.DB_USER,
              password: process.env.DB_PASSWORD
            }
          },
          options: {
            database: 'mydb',
            port: 1433
          }
        })
    }
  })
})
```

**Installation :**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## Particularités liées aux dialectes {#dialect-specific-considerations}

### Gestion des booléens {#boolean-handling}

Les définitions de tables de Kysely décrivent ce que retourne le pilote. Une annotation TypeScript ne peut pas à elle seule convertir un entier en booléen. Par exemple, PostgreSQL retourne généralement des booléens, tandis que SQLite et les colonnes MySQL `TINYINT(1)` retournent couramment des nombres. Rejetez les valeurs inattendues à la frontière de mappage.

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### Colonnes auto-incrémentées {#auto-increment-columns}

Chaque base de données dispose d'une syntaxe différente pour les clés primaires auto-incrémentées :

**PostgreSQL :**

```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL
);

-- Or with BIGSERIAL for larger IDs
CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL
);
```

**MySQL :**

```sql
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL
);
```

**SQLite :**

```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL
);
```

**MSSQL :**

```sql
CREATE TABLE users (
  id INT IDENTITY(1,1) PRIMARY KEY,
  name NVARCHAR(255) NOT NULL
);
```

### Pagination {#pagination}

MSSQL exige `ORDER BY` pour la pagination `OFFSET`/`FETCH` :

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

Avec le dialecte SQL Server, utilisez directement `offset()` et `fetch()` lorsque vous n'avez pas besoin du total. Un `ORDER BY` sur une clé unique garantit des pages déterministes.

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### Contraintes de clé étrangère {#foreign-key-constraints}

**Limitation de MSSQL :** Impossible d'avoir plusieurs chemins de cascade vers une même table.

```sql
-- ❌ ERROR on MSSQL: Multiple cascade paths
CREATE TABLE orders (
  id INT IDENTITY(1,1) PRIMARY KEY,
  user_id INT NOT NULL,
  created_by INT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
);

-- ✅ SOLUTION: Use NO ACTION for one of the constraints
CREATE TABLE orders (
  id INT IDENTITY(1,1) PRIMARY KEY,
  user_id INT NOT NULL,
  created_by INT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE NO ACTION
);
```

### Prise en charge de JSON {#json-support}

Choisissez l'expression adaptée à votre base de données. Ces exemples supposent une colonne `metadata` contenant un objet JSON. Dans le constructeur d'expressions de Kysely, passez les chemins JSON en tant que valeurs, car une simple chaîne de caractères dans la liste d'arguments d'une fonction désigne une référence de colonne.

```sql
-- PostgreSQL
SELECT metadata ->> 'age' AS age FROM users;

-- MySQL
SELECT JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.age')) AS age FROM users;

-- SQLite with JSON support
SELECT json_extract(metadata, '$.age') AS age FROM users;

-- SQL Server
SELECT JSON_VALUE(metadata, '$.age') AS age FROM users;
```

### Gestion des dates et heures {#datetime-handling}

Choisissez une représentation qui correspond à votre pilote. Par exemple, un pilote PostgreSQL peut retourner un objet `Date` JavaScript, tandis que `better-sqlite3` attend des types de liaison SQLite pris en charge tels que du texte ou des nombres. Lorsque vous stockez des horodatages UTC sous forme de texte, écrivez un format ISO cohérent et analysez-le explicitement à la lecture. Le type `timestamp` de SQL Server est une version de ligne. Utilisez `datetime2` ou `datetimeoffset` pour les valeurs temporelles.

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## Utilitaires de dialecte (@kysera/dialects) {#dialect-utilities-kyseradialects}

Le package `@kysera/dialects` regroupe les opérations spécifiques à chaque dialecte derrière une interface d'adaptateur unifiée, afin que le code multi-bases de données n'ait pas besoin de branches par base de données :

```bash
pnpm add @kysera/dialects
```

### Adaptateurs {#adapters}

`getAdapter(dialect)` retourne un `DialectAdapter` doté d'utilitaires d'introspection et d'un formatage adapté au dialecte :

```typescript
import { getAdapter, createDialectAdapter } from '@kysera/dialects'

const adapter = getAdapter('postgres')

const exists = await adapter.tableExists(db, 'users')
const tables = await adapter.getTables(db, { schema: 'admin' })
adapter.escapeIdentifier('user-data') // Dialect-correct quoting
adapter.isUniqueConstraintError(error) // Dialect pre-bound

// Adapter with a custom default schema
const authAdapter = createDialectAdapter('postgres', { defaultSchema: 'auth' })
```

Les adaptateurs PostgreSQL et MSSQL prennent également en charge la gestion des schémas :

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### URL de connexion {#connection-urls}

Analysez et construisez des URL de connexion sans manipulation de chaînes spécifique à chaque dialecte :

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### Détecteurs d'erreurs {#error-matchers}

Détectez les violations de contraintes sans mémoriser les codes d'erreur propres à chaque base de données :

```typescript
import { isUniqueConstraintError, errorMatchers, createErrorMatcher } from '@kysera/dialects'

try {
  await db.insertInto('users').values({ email: 'taken@example.com' }).execute()
} catch (error) {
  // Standalone helpers take the dialect explicitly
  if (isUniqueConstraintError(error, 'mysql')) {
    // Handle duplicate email
  }

  // Or use the pre-built matcher table
  if (errorMatchers.postgres.uniqueConstraint(error)) {
    // Handle duplicate email
  }
}

// Custom matcher: codes for PostgreSQL/MySQL, numbers for MSSQL, message patterns everywhere
const isDeadlock = createErrorMatcher({ codes: ['40P01'], messages: ['deadlock'] })
```

`isForeignKeyError` et `isNotNullError` suivent la même signature `(error, dialect)`.

### Utilitaires de schéma par locataire {#tenant-schema-helpers}

Pour les architectures à un schéma par locataire (PostgreSQL/MSSQL) :

```typescript
import {
  getTenantSchemaName,
  parseTenantSchemaName,
  isTenantSchema,
  filterTenantSchemas,
  extractTenantIds
} from '@kysera/dialects'

getTenantSchemaName('acme') // 'tenant_acme'
parseTenantSchemaName('tenant_acme') // 'acme'
isTenantSchema('tenant_acme') // true

const allSchemas = await pg.getSchemas(db)
const tenantSchemas = filterTenantSchemas(allSchemas) // Only tenant_* schemas
const tenantIds = extractTenantIds(allSchemas) // Tenant IDs without prefix
```

Tous les utilitaires de locataire acceptent un paramètre optionnel `TenantSchemaConfig` pour personnaliser le préfixe `tenant_`, par exemple `getTenantSchemaName('corp', { prefix: 'org_' })`.

## Configuration basée sur l'environnement {#environment-based-configuration}

Créez une configuration de base de données flexible qui bascule en fonction de l'environnement :

```typescript example standalone
// db.ts
import { Kysely, PostgresDialect, MysqlDialect, SqliteDialect, MssqlDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createPool } from 'mysql2'
import SQLite from 'better-sqlite3'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

export interface Database {
  users: {
    id: Generated<number>
    name: string
    email: string
    is_active: Generated<boolean | 0 | 1>
    created_at: Generated<Date | string>
    deleted_at: Date | string | null
  }
}

function createDialect() {
  const dbType = process.env.DATABASE_TYPE || 'sqlite'

  switch (dbType) {
    case 'postgres':
      return new PostgresDialect({
        pool: new Pool({
          connectionString: process.env.DATABASE_URL,
          max: Number(process.env.DB_POOL_MAX) || 10
        })
      })

    case 'mysql':
      return new MysqlDialect({
        pool: createPool({
          uri: process.env.DATABASE_URL,
          connectionLimit: Number(process.env.DB_POOL_MAX) || 10
        })
      })

    case 'mssql':
      return new MssqlDialect({
        tarn: {
          ...Tarn,
          options: {
            min: 0,
            max: Number(process.env.DB_POOL_MAX) || 10
          }
        },
        tedious: {
          ...Tedious,
          connectionFactory: () => new Tedious.Connection({
            server: process.env.DB_HOST || 'localhost',
            authentication: {
              type: 'default',
              options: {
                userName: process.env.DB_USER || 'sa',
                password: process.env.DB_PASSWORD || ''
              }
            },
            options: {
              database: process.env.DB_NAME || 'mydb',
              port: Number(process.env.DB_PORT) || 1433
            }
          })
        }
      })

    case 'sqlite':
      return new SqliteDialect({
        database: new SQLite(process.env.DATABASE_URL || 'mydb.sqlite')
      })
    default:
      throw new Error('Unknown DATABASE_TYPE: ' + dbType)
  }
}

export const db = new Kysely<Database>({
  dialect: createDialect()
})
```

Choisissez l'un des groupes suivants pour votre environnement. Fournissez les identifiants localement.

```bash
# PostgreSQL
DATABASE_TYPE=postgres
DATABASE_URL=postgresql://user:password@localhost:5432/mydb
DB_POOL_MAX=10

# MySQL
DATABASE_TYPE=mysql
DATABASE_URL=mysql://user:password@localhost:3306/mydb
DB_POOL_MAX=10

# SQLite
DATABASE_TYPE=sqlite
DATABASE_URL=mydb.sqlite

# MSSQL
DATABASE_TYPE=mssql
DB_HOST=localhost
DB_PORT=1433
DB_USER=sa
DB_PASSWORD=
DB_NAME=mydb
DB_POOL_MAX=10
```

## Exemple de dépôt multi-bases de données {#cross-database-repository-example}

Cet exemple utilise la table issue de la migration ci-dessous. Il s'appuie sur les valeurs par défaut de la base de données pour les insertions et normalise l'indicateur du pilote lors de la lecture d'un enregistrement. PostgreSQL utilise un paramètre booléen. MySQL et SQLite utilisent `1` pour l'indicateur entier. Pour SQL Server, utilisez directement le constructeur de requêtes lorsque l'opération nécessite `OUTPUT`.

```typescript
import { detectDialect } from '@kysera/core'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { z } from 'zod'
import { db } from './db'

const storedFlag = z.union([z.boolean(), z.literal(0), z.literal(1)]).transform(Boolean)
const orm = await createORM(db, [softDeletePlugin({ tables: ['users'] })])
const userRepo = orm.createRepository(executor => {
  const factory = createRepositoryFactory(executor)
  return factory.create({
    tableName: 'users',
    mapRow: row => ({ ...row, is_active: storedFlag.parse(row.is_active) }),
    schemas: {
      create: zodAdapter(z.object({ name: z.string(), email: z.email() }))
    }
  })
})

const active = detectDialect(db) === 'postgres' ? true : 1
const users = await userRepo.find({ where: { is_active: active }, orderBy: 'id' })
```

## Tests sur plusieurs bases de données {#testing-across-databases}

### Configuration des tests {#test-configuration}

Utilisez une base de données de test distincte par dialecte. Appliquez les migrations avant d'ouvrir une transaction de test. Dans Vitest, accédez à la base de données à l'intérieur d'un test ou après la fin de `beforeEach`. La lecture d'une variable lors de l'enregistrement de la suite capture sa valeur avant l'initialisation.

### Exemple de test {#test-example}

Utilisez [`testInTransaction`](/fr/docs/api/testing) pour des opérations DML isolées. Cet exemple suppose que la base de données de test contient la table `users` issue de la migration ci-dessous. Cet utilitaire annule la transaction de test.

```typescript
import { testInTransaction } from '@kysera/testing'
import { expect, test } from 'vitest'

test('inserts and reads a user', async () => {
  await testInTransaction(db, async trx => {
    const email = 'alice@example.com'
    await trx.insertInto('users').values({ email, name: 'Alice' }).execute()
    const row = await trx.selectFrom('users')
      .select(['id', 'name']).where('email', '=', email).executeTakeFirstOrThrow()
    expect(row.id).toBeGreaterThan(0)
    expect(row.name).toBe('Alice')
  })
})
```

### Configuration Docker {#docker-setup}

Depuis le dépôt Kysera cloné, installez l'espace de travail verrouillé et utilisez un moteur Docker local avec le plugin Compose. Prévisualisez le projet sans contacter Docker, puis exécutez la suite.

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec crée un projet Compose unique pour chaque exécution. PostgreSQL et MySQL chargent `test/fixtures/database/postgres-init.sql` et `test/fixtures/database/mysql-init.sql` depuis `docker-compose.test.yml`. Une fois que les deux services ont réussi leurs contrôles de santé, Xec lit les ports attribués dynamiquement sur `127.0.0.1` et exécute `pnpm run test:multi-db` en série. Il utilise les paramètres de test au lieu d'hériter des identifiants de base de données. Un moteur indisponible ou un contrôle de santé échoué fait échouer l'exécution.

L'alias racine `pnpm test:docker` exécute la même commande Xec. Utilisez `pnpm test:docker --mssql` pour inclure le service expérimental SQL Server 2022. L'image nécessite le support `linux/amd64`. Xec tente de supprimer le projet et ses volumes même après un échec. Si le nettoyage échoue, utilisez le nom de projet affiché pour inspecter cette exécution avant de supprimer toute ressource.

### Tests matriciels CI/CD {#cicd-matrix-testing}

Le fichier `.github/workflows/ci.yml` de Kysera provisionne ses propres services éphémères. Il applique les mêmes fixtures PostgreSQL et MySQL et exécute les suites partagées en série. SQL Server dispose d'une étape expérimentale distincte.

Pour la CI applicative, choisissez un propriétaire unique pour les bases de données de test. Utilisez `xec test-docker` dans le répertoire de travail Kysera pour une exécution Compose éphémère. Lorsque le runner CI fournit déjà des services, configurez les hôtes et ports de test et activez `TEST_POSTGRES=true` ou `TEST_MYSQL=true` uniquement après la réussite des contrôles de santé. Faites pointer la suite exclusivement vers des bases de données jetables. Utilisez les [paramètres de registre du projet](/fr/docs/getting-started#prerequisites) et le fichier lockfile figé. L'installation publique ne nécessite aucun jeton.

## Considérations relatives aux migrations {#migration-considerations}

Utilisez le système de migration de Kysera avec du SQL spécifique à chaque base de données si nécessaire :

```typescript example
import { Kysely, sql } from 'kysely'
import { detectDialect } from '@kysera/core'

export async function up(db: Kysely<any>): Promise<void> {
  const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

  // Common structure
  await db.schema
    .createTable('users')
    .addColumn('id', 'integer', col => {
      // Dialect-specific auto-increment
      if (dialect === 'postgres') {
        return col.generatedAlwaysAsIdentity().primaryKey()
      } else if (dialect === 'mysql') {
        return col.autoIncrement().primaryKey()
      } else if (dialect === 'mssql') {
        return col.identity().primaryKey()
      } else {
        // SQLite
        return col.autoIncrement().primaryKey()
      }
    })
    .addColumn('name', 'varchar(255)', col => col.notNull())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('is_active', dialect === 'postgres' ? 'boolean' : 'integer', col =>
      col.notNull().defaultTo(dialect === 'postgres' ? true : 1)
    )
    .addColumn('created_at', dialect === 'mssql' ? sql`datetime2` : 'timestamp', col =>
      col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`)
    )
    .addColumn('deleted_at', dialect === 'mssql' ? sql`datetime2` : 'timestamp')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## Bonnes pratiques {#best-practices}

1. **Utilisez toujours ORDER BY avec la pagination** - Obligatoire pour MSSQL, bonne pratique pour toutes les bases de données

2. **Testez sur la base de données cible** - Bien que Kysera abstraie les différences, testez toujours sur votre type de base de données de production

3. **Vérifiez la sémantique des colonnes** par rapport au pilote et au dialecte cibles, en particulier pour les identifiants générés et les champs temporels.

4. **Mappez explicitement les indicateurs** lorsque les pilotes exposent des valeurs entières.

5. **Évitez les fonctionnalités spécifiques à une base de données dans la logique métier** - Conservez le code spécifique aux dialectes dans les migrations

6. **Utilisez des variables d'environnement** - Rendez la sélection de la base de données configurable

7. **Mise en pool des connexions** - Configurez des tailles de pool adaptées à votre charge de travail

8. **Contraintes de clé étrangère** - Tenez compte des limitations de cascade sous MSSQL

9. **Opérations JSON** - Abstraiez-les derrière des fonctions lorsque vous utilisez des fonctionnalités JSON

10. **Fuseaux horaires et dates/heures** - Stockez des horodatages UTC et effectuez la conversion dans la couche applicative

## Étapes suivantes {#next-steps}

- [Guide des migrations](/fr/docs/guides/migrations) - Gestion de version des schémas de base de données
- [Modèle Repository](/fr/docs/api/repository) - Dépôts typés de manière sûre
- [Modèle DAL](/fr/docs/api/dal) - Accès fonctionnel aux données
- [Plugins](/fr/docs/plugins/overview) - Fonctionnalités multi-bases de données

## Ressources {#resources}

- [Documentation des dialectes Kysely](https://kysely.dev/docs/dialects)
- [Dialecte PostgreSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [Dialecte MySQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [Dialecte SQLite](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [Dialecte MSSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
