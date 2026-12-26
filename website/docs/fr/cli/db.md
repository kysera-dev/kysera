---
title: "db"
description: "Commandes utilitaires de base de données"
slug: "/fr/docs/cli/db"
locale: "fr"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

Utilitaires de gestion de base de données.

## Commandes {#commands}

| Commande     | Description                                              |
| ------------ | -------------------------------------------------------- |
| `seed`       | Exécuter les seeders de la base de données               |
| `reset`      | Supprimer toutes les tables et réexécuter les migrations |
| `tables`     | Lister les tables de la base de données                  |
| `dump`       | Exporter le schéma et les données de la base de données  |
| `restore`    | Restaurer la base de données depuis un dump              |
| `introspect` | Analyser le schéma de la base de données                 |
| `console`    | Console interactive de base de données                   |

### seed {#seed}

Exécuter les seeders de la base de données.

```bash
kysera db seed
```

**Options :**

```
-f, --file <path>         Specific seed file to run
-d, --directory <path>    Seed directory (default: ./seeds)
--fresh                   Clear tables before seeding (destructive)
--dry-run                 Show what would execute
--transaction             Run in single transaction
-v, --verbose             Detailed output
--json                    Output results as JSON
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Exemples :**

```bash
# Run all seeds
kysera db seed

# Run specific seed file
kysera db seed --file seeds/users.ts

# Preview the destructive reset on a disposable database
kysera db seed --fresh --dry-run

# Preview
kysera db seed --dry-run
```

Avec `--fresh`, la CLI vide les tables **avant** d'entrer dans la transaction de seed. `--transaction` couvre uniquement les fonctions de seed. N'utilisez `--fresh` que sur une base de données jetable. Même un seul `--file` ne restreint pas le nettoyage aux tables cibles de ce fichier.

### reset {#reset}

Réinitialise la base de données : **supprime chaque table** (CASCADE), puis réexécute toutes les migrations.

```bash
kysera db reset
```

:::danger{title="Opération destructrice"}
Il ne s'agit pas d'un truncate — toutes les tables et leurs données sont supprimées, et le schéma est reconstruit à partir des migrations. Il n'existe aucun moyen d'exclure des tables. Effectuez d'abord une sauvegarde (`kysera db dump -o backup.sql`).
:::

**Options :**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

Lister les tables de la base de données.

```bash
kysera db tables
```

**Options :**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Sortie :**

```
Database Tables
===============

users (4 columns)
  id          serial       PRIMARY KEY
  email       varchar(255) NOT NULL UNIQUE
  name        varchar(100) NOT NULL
  created_at  timestamp    NOT NULL

posts (5 columns)
  id          serial       PRIMARY KEY
  user_id     integer      REFERENCES users(id)
  title       varchar(255) NOT NULL
  content     text
  created_at  timestamp    NOT NULL

Total: 2 tables
```

### dump {#dump}

Exporter le schéma et les données de la base de données.

```bash
kysera db dump
```

**Options :**

```
-o, --output <file>       Output file path
-t, --tables <list>       Comma-separated table names
--data-only               Export data only (no schema)
--schema-only             Export schema only (no data)
-f, --format <type>       Format: sql, json (default: sql)
--json                    Output dump summary as JSON
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Exemples :**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

Restaurer la base de données depuis un dump.

```bash
kysera db restore <file>
```

**Options :**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**Exemples :**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

Introspecter le schéma de la base de données et générer les types TypeScript.

```bash
kysera db introspect [table]
```

**Options :**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Exemples :**

```bash
# List all tables with summary
kysera db introspect

# Introspect specific table
kysera db introspect users

# Show detailed information with TypeScript types
kysera db introspect users --detailed

# Output as JSON
kysera db introspect --json

# Introspect in specific schema
kysera db introspect --schema tenant_acme
```

### console {#console}

Console interactive de base de données (REPL).

```bash
kysera db console
```

**Options :**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

Les instructions destructrices (DROP, DELETE, TRUNCATE, ...) demandent une confirmation avant d'être exécutées — `--force` ignore l'invite de confirmation, ce qui est nécessaire lorsque vous passez une instruction via `-e` dans un script.

**Commandes de la console :**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**Exemples :**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Structure d'un fichier de seed {#seed-file-structure}

```typescript example standalone
// seeds/users.ts
import type { Kysely } from 'kysely'
import type { SeedContext } from '@kysera/cli'

interface SeedDatabase {
  users: { email: string; name: string }
}

export async function seed(db: Kysely<SeedDatabase>, context?: SeedContext): Promise<void> {
  if (context?.dryRun) return
  await db
    .insertInto('users')
    .values([
      { email: 'admin@example.com', name: 'Admin' },
      { email: 'user@example.com', name: 'User' }
    ])
    .execute()
}
```

L'exécuteur fournit `SeedContext` avec `dryRun`, `verbose`, `factory` et `logger`. Une exécution à blanc via la CLI liste les fichiers sélectionnés sans exécuter leurs fonctions de seed. Cet exemple protège également les appels directs qui passent `dryRun: true`.

## Bonnes pratiques {#best-practices}

### 1. Utiliser des transactions pour les seeds {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. Ordonner les fichiers de seed {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. Sauvegarder avant de réinitialiser {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
