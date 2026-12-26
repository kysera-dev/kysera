---
title: "db"
description: "Comandos utilitários de banco de dados"
slug: "/pt-br/docs/cli/db"
locale: "pt-br"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

Utilitários de gerenciamento de banco de dados.

## Comandos {#commands}

| Comando      | Descrição                                     |
| ------------ | --------------------------------------------- |
| `seed`       | Executa os seeders do banco de dados          |
| `reset`      | Remove todas as tabelas e reexecuta migrations |
| `tables`     | Lista as tabelas do banco de dados            |
| `dump`       | Exporta o esquema e os dados do banco         |
| `restore`    | Restaura o banco de dados a partir de um dump |
| `introspect` | Analisa o esquema do banco de dados           |
| `console`    | Console interativo do banco de dados          |

### seed {#seed}

Executa os seeders do banco de dados.

```bash
kysera db seed
```

**Opções:**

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

**Exemplos:**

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

Com `--fresh`, a CLI limpa as tabelas **antes** de entrar na transação de seed. `--transaction` cobre apenas as funções de seed. Use `--fresh` somente em um banco de dados descartável. Mesmo um único `--file` não restringe a limpeza às tabelas de destino daquele arquivo.

### reset {#reset}

Redefine o banco de dados: **remove todas as tabelas** (CASCADE) e, em seguida, reexecuta todas as migrations.

```bash
kysera db reset
```

:::danger{title="Destrutivo"}
Isso não é um truncate — todas as tabelas e seus dados são removidos, e o esquema é reconstruído a partir das migrations. Não há como excluir tabelas dessa ação. Faça um backup antes (`kysera db dump -o backup.sql`).
:::

**Opções:**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

Lista as tabelas do banco de dados.

```bash
kysera db tables
```

**Opções:**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Saída:**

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

Exporta o esquema e os dados do banco de dados.

```bash
kysera db dump
```

**Opções:**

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

**Exemplos:**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

Restaura o banco de dados a partir de um dump.

```bash
kysera db restore <file>
```

**Opções:**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**Exemplos:**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

Faz a introspecção do esquema do banco de dados e gera tipos TypeScript.

```bash
kysera db introspect [table]
```

**Opções:**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Exemplos:**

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

Console interativo do banco de dados (REPL).

```bash
kysera db console
```

**Opções:**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

Instruções destrutivas (DROP, DELETE, TRUNCATE, ...) solicitam confirmação antes de serem executadas — `--force` pula essa confirmação, que é o necessário ao passar uma instrução via `-e` em um script.

**Comandos do console:**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**Exemplos:**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Estrutura de arquivos de seed {#seed-file-structure}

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

O executor fornece `SeedContext` com `dryRun`, `verbose`, `factory` e `logger`. Uma execução dry run pela CLI lista os arquivos selecionados sem executar suas funções de seed. Este exemplo também protege chamadas diretas que passam `dryRun: true`.

## Boas práticas {#best-practices}

### 1. Use transações para seeds {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. Ordene os arquivos de seed {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. Faça backup antes de redefinir {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
