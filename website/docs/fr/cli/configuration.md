---
title: "Configuration"
description: "Référence de configuration de la CLI"
slug: "/fr/docs/cli/configuration"
locale: "fr"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# Configuration {#configuration}

Référence du fichier de configuration de la CLI Kysera.

## Priorité {#precedence}

Les paramètres sont résolus dans cet ordre — les sources les plus hautes l'emportent :

1. **Options en ligne de commande** (`--config`, `-s/--schema`, ...)
2. **Variables d'environnement** (`DATABASE_URL`, `KYSERA_CONFIG`)
3. **Fichier `.env`** dans le répertoire de travail — chargé automatiquement dans l'environnement, mais il **n'écrase jamais** les variables déjà définies
4. **Fichier de configuration** (`kysera.config.ts` et équivalents)
5. **Valeurs par défaut intégrées**

Deux variables d'environnement bénéficient d'un traitement particulier :

- **`DATABASE_URL`** remplace la connexion issue du fichier de configuration. Le dialecte est pris depuis `database.dialect` s'il est configuré, sinon détecté à partir de l'URL (`postgres://`/`postgresql://`, `mysql://`/`mysql2://`, `sqlite://` ou une extension `.db`/`.sqlite`) ; si aucun des deux ne fournit de dialecte, la commande échoue avec une erreur de configuration.
- **`KYSERA_CONFIG`** désigne le fichier de configuration à charger lorsque `--config` n'est pas fourni.

## Fichier de configuration {#configuration-file}

La CLI recherche dans le répertoire courant, puis dans chaque répertoire parent, le premier fichier correspondant :

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

Passez `--config <path>` (ou définissez `KYSERA_CONFIG`) pour utiliser un fichier spécifique à la place. Les chemins relatifs à l'intérieur du fichier (`migrations.directory`, `generate.*`, `testing.*`) sont résolus par rapport au répertoire du fichier de configuration, et non au répertoire de travail.

Créez `kysera.config.ts` à la racine du projet. Un simple export par défaut fonctionne. Pour bénéficier de la vérification des types lors de l'édition, utilisez l'assistant `defineConfig` du paquet.

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` retourne l'objet fourni tel quel. La CLI valide le fichier et applique les valeurs par défaut lors du chargement. `KyseraConfigInput` décrit l'entrée, et `KyseraConfig` décrit le résultat analysé. Le même paquet exporte [`SeedContext`](/fr/docs/cli/db#seed-file-structure) pour les fonctions de seed. L'importation de ces assistants laisse l'analyseur de commandes inactif.

## Configuration complète {#full-configuration}

```typescript example
export default {
  // Database connection
  database: {
    dialect: 'postgres', // postgres | mysql | sqlite

    // Primary form: connection string or object.
    // ${VAR} and $VAR are interpolated from the environment.
    connection: '${DATABASE_URL}',

    schema: 'public', // PostgreSQL schema (default: 'public')
    pool: {
      min: 2,
      max: 10
    },
    debug: false
  },

  // Migrations
  migrations: {
    directory: './migrations',
    pattern: '{timestamp}_{name}.ts',
    tableName: 'migrations', // default: 'migrations' (same as the library runner)
    lockTable: true,
    lockTimeout: 10000
  },

  // Code generation
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas',
    migrations: './migrations',
    style: {
      quotes: 'single', // single | double
      semi: false,
      indent: 2,
      trailingComma: 'es5' // none | es5 | all
    }
  },

  // Testing
  testing: {
    seeds: './tests/seeds',
    fixtures: './tests/fixtures',
    isolation: {
      useTransactions: true,
      resetSequences: true
    }
  },

  // Plugins
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at'
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: false
    },
    rls: {
      enabled: false
    }
  },

  // Logging
  logging: {
    level: 'info', // debug | info | warn | error
    format: 'pretty', // pretty | json
    destinations: [{ type: 'console' }]
  },

  // Health checks
  health: {
    enabled: true,
    interval: 60000,
    slowQueryThreshold: 100
  }
}
```

## Configuration de la base de données {#database-configuration}

`connection` accepte une URL ou un objet. Lorsqu'elle est absente, PostgreSQL et MySQL lisent `host`, `port`, `database`, `user`, `password` et `ssl` directement depuis `database`. Une connexion fournie a la priorité pour le point de terminaison et les identifiants. MySQL conserve les paramètres de confiance configurés lorsque `DATABASE_URL` remplace le point de terminaison.

### Authentification MySQL {#mysql-authentication}

Avec mysql2 3.27, les plugins SHA-2 de MySQL peuvent exiger une authentification complète lors de la première connexion ou après un redémarrage du serveur. Pour un serveur distant, utilisez TLS. Kysera active la vérification du certificat et du nom d'hôte avec `ssl: true` ou un objet d'options TLS. Définissez `ca` avec le contenu d'un certificat d'autorité de certification (CA) de confiance au format PEM pour une autorité privée.

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

Si l'URL MySQL configurée inclut `?ssl=true`, le remplacement du point de terminaison par `DATABASE_URL` préserve la vérification du certificat et du nom d'hôte.

Par exemple, `mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` utilise le mot de passe `p@ss#word`. Encodez en pourcentage séparément le nom d'utilisateur, le mot de passe et le nom de la base de données. Kysera décode chacun d'eux une seule fois. Conservez les clés et les données de CA en dehors de l'URL. Les paramètres TLS non pris en charge, la désactivation de la vérification des certificats et la récupération automatique de la clé publique produisent une erreur de configuration.

Pour un serveur isolé sans TLS, obtenez sa clé publique RSA auprès d'un administrateur ou d'un système de déploiement de confiance. Passez le texte PEM dans `database.serverPublicKey` ou `database.connection.serverPublicKey` dans un objet. L'épinglage protège uniquement l'échange du mot de passe. Les instructions SQL et les résultats restent non chiffrés.

Les nouveaux projets MySQL créés par `kysera init` utilisent par défaut TLS vérifié. Leur configuration CLI et leur pool applicatif générés lisent `MYSQL_SSL_CA` et `MYSQL_SERVER_PUBLIC_KEY` en tant que contenu PEM. Pour utiliser une authentification épinglée sans TLS, définissez `MYSQL_TRANSPORT=pinned`, fournissez `MYSQL_SERVER_PUBLIC_KEY` et laissez `MYSQL_SSL_CA` non défini. Fournir une clé seule maintient TLS activé. Les projets existants doivent référencer explicitement ces variables d'environnement dans leur propre configuration.

### Chaîne de connexion {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

Les variables d'environnement sont interpolées avec la syntaxe `${VAR}` ou `$VAR` :

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### Objet de connexion {#connection-object}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: {
      host: 'localhost',
      port: 5432,
      database: 'myapp',
      user: 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      ssl: true
    }
  }
}
```

### Champs structurés (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: 'localhost',
    port: 5432,
    database: 'myapp',
    user: 'postgres',
    password: process.env.DB_PASSWORD,
    ssl: true,
    schema: 'public', // Default schema for operations
    pool: { min: 2, max: 10 }
  }
}
```

### PostgreSQL avec schéma (multi-tenant) {#postgresql-with-schema-multi-tenant}

Pour les applications multi-tenant utilisant le patron un schéma par tenant :

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="Surcharge du schéma"}
L'option CLI `--schema` a toujours la priorité sur le paramètre du fichier de configuration. Cela vous permet d'exécuter des opérations sur différents schémas sans modifier la configuration :

```bash
# Run migrations on tenant schema
kysera migrate up --schema tenant_acme

# List tables in specific schema
kysera db tables --schema auth
```
:::

### MySQL {#mysql}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'mysql',
  host: 'localhost',
  port: 3306,
  database: 'myapp',
  user: 'root',
  password: 'secret'
}
```

### SQLite {#sqlite}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'sqlite',
  database: './data/app.db'
}
```

## Configuration des migrations {#migrations-configuration}

<!-- doc-snippet: skip -->
```typescript
migrations: {
  directory: './migrations',        // Migration file location
  pattern: '{timestamp}_{name}.ts', // Filename pattern
  tableName: 'migrations',          // Tracking table (default: 'migrations')
  schema: 'public',                 // PostgreSQL schema for the tracking table
  lockTable: true,                  // Serialize concurrent runs via a database
                                    // advisory lock (postgres/mysql; sqlite is
                                    // single-writer anyway). false = unsafe
  lockTimeout: 10000,               // Max wait for the advisory lock, in ms
  templates: {
    create: './templates/migration.ts', // Optional custom templates
    table: './templates/table.ts'
  }
}
```

:::note
`kysera migrate create` écrit dans `./migrations` par défaut. Définissez `--dir` ou son alias `--directory` pour choisir un autre emplacement. Un `--dir` explicite a la priorité et cette commande ignore `migrations.directory`. Toutes les autres commandes migrate respectent la configuration.
:::

## Génération de code {#code-generation}

<!-- doc-snippet: skip -->
```typescript
generate: {
  repositories: './src/repositories', // Repository output directory
  models: './src/models',             // Model output directory
  schemas: './src/schemas',           // Zod schema output directory
  migrations: './migrations',         // Generated migration directory
  style: {
    quotes: 'single',
    semi: false,
    indent: 2,
    trailingComma: 'es5'
  },
  templates: {
    repository: './templates/repository.ts', // Optional custom templates
    model: './templates/model.ts',
    schema: './templates/schema.ts'
  }
}
```

## Configuration des tests {#testing-configuration}

<!-- doc-snippet: skip -->
```typescript
testing: {
  database: '${TEST_DATABASE_URL}', // Optional dedicated test database
  seeds: './tests/seeds',
  fixtures: './tests/fixtures',
  isolation: {
    useTransactions: true,            // Wrap tests in rolled-back transactions
    truncateTables: ['users', 'posts'], // Tables to truncate between tests
    resetSequences: true              // Reset auto-increment sequences
  }
}
```

## Configuration des plugins {#plugin-configuration}

Les clés de plugin sont `softDelete`, `timestamps`, `audit` et `rls`.

### Suppression logique {#soft-delete}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  softDelete: {
    enabled: true,
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']      // Only these tables
  }
}
```

### Horodatages {#timestamps}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  timestamps: {
    enabled: true,
    createdAtColumn: 'created_at',
    updatedAtColumn: 'updated_at',
    dateFormat: 'iso'               // iso | unix | date
  }
}
```

### Audit {#audit}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  audit: {
    enabled: true,
    auditTable: 'audit_logs',
    excludeTables: ['audit_logs', 'sessions']
  }
}
```

### Sécurité au niveau des lignes {#row-level-security}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  rls: {
    enabled: true,
    bypassRoles: ['admin'],
    requireContext: true,
    defaultDeny: true
  }
}
```

## Configuration de la journalisation {#logging-configuration}

<!-- doc-snippet: skip -->
```typescript
logging: {
  level: 'info',    // debug | info | warn | error
  format: 'pretty', // pretty | json
  destinations: [
    { type: 'console' },
    { type: 'file', path: './logs/kysera.log' }
  ],
  queries: {
    enabled: false,
    slowQueryThreshold: 100, // ms
    includeParams: false
  }
}
```

## Configuration de la santé {#health-configuration}

<!-- doc-snippet: skip -->
```typescript
health: {
  enabled: true,
  interval: 60000,          // Check interval in ms
  slowQueryThreshold: 100,  // ms
  collectMetrics: true,
  metricsRetention: 3600000 // ms
}
```

## Variables d'environnement {#environment-variables}

Utilisez des variables d'environnement pour les données sensibles — soit via `process.env` dans une configuration TypeScript, soit via l'interpolation `${VAR}` dans les chaînes de connexion :

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title=".env est chargé automatiquement"}
Au démarrage, la CLI charge un fichier `.env` depuis le répertoire de travail courant (s'il est présent), de sorte que l'interpolation `${VAR}` et `process.env` dans une configuration TypeScript voient tous deux ses valeurs. Les variables déjà définies dans l'environnement réel ne sont **jamais écrasées** par `.env` — les valeurs fournies par la CI l'emportent toujours.
:::

La configuration la plus rapide sans paramétrage consiste souvent à ne pas mettre de `connection` du tout dans le fichier :

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` remplace toute connexion spécifiée dans le fichier de configuration (voir [Priorité](#precedence)).

## Environnements multiples {#multiple-environments}

Conservez des noms de base de données locaux explicites. Rejetez une variable `NODE_ENV` inconnue avant d'indexer la configuration, et n'exigez l'hôte et le nom de la base de données de production qu'en production.

```typescript example standalone
import { defineConfig } from '@kysera/cli'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error('Missing ' + name)
  return value
}

const env = process.env['NODE_ENV'] ?? 'development'
if (env !== 'development' && env !== 'test' && env !== 'production') {
  throw new Error('Unsupported NODE_ENV: ' + env)
}

const local = {
  development: { host: 'localhost', database: 'myapp_dev' },
  test: { host: 'localhost', database: 'myapp_test' }
}

export default defineConfig({
  database: {
    dialect: 'postgres',
    ...(env === 'production'
      ? { host: required('DB_HOST'), database: required('DB_NAME') }
      : local[env]),
    user: required('DB_USER'),
    password: required('DB_PASSWORD')
  }
})
```

## Configuration TypeScript {#typescript-configuration}

Le fichier de configuration utilise TypeScript. Assurez-vous que votre `tsconfig.json` le prend en charge :

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## Surcharges via la CLI {#cli-overrides}

Les options en ligne de commande remplacent le fichier de configuration :

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
