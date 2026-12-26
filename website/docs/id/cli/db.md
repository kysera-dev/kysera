---
title: "db"
description: "Perintah utilitas basis data"
slug: "/id/docs/cli/db"
locale: "id"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

Utilitas manajemen basis data.

## Perintah {#commands}

| Perintah     | Deskripsi                                        |
| ------------ | ------------------------------------------------ |
| `seed`       | Menjalankan seeder basis data                    |
| `reset`      | Menghapus semua tabel dan menjalankan ulang migrasi |
| `tables`     | Menampilkan daftar tabel basis data              |
| `dump`       | Mengekspor skema dan data basis data             |
| `restore`    | Memulihkan basis data dari dump                  |
| `introspect` | Menganalisis skema basis data                    |
| `console`    | Konsol basis data interaktif                     |

### seed {#seed}

Menjalankan seeder basis data.

```bash
kysera db seed
```

**Opsi:**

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

**Contoh:**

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

Dengan `--fresh`, CLI mengosongkan tabel **sebelum** memasuki transaksi seed. `--transaction` hanya mencakup fungsi seed. Gunakan `--fresh` hanya pada basis data yang boleh dibuang. Bahkan satu `--file` sekalipun tidak membatasi pembersihan hanya ke tabel target berkas tersebut.

### reset {#reset}

Mengatur ulang basis data: **menghapus setiap tabel** (CASCADE), lalu menjalankan ulang semua migrasi.

```bash
kysera db reset
```

:::danger{title="Destruktif"}
Ini bukan truncate — semua tabel beserta datanya dihapus, dan skema dibangun kembali dari migrasi. Tidak ada cara untuk mengecualikan tabel. Ambil cadangan terlebih dahulu (`kysera db dump -o backup.sql`).
:::

**Opsi:**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

Menampilkan daftar tabel basis data.

```bash
kysera db tables
```

**Opsi:**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Keluaran:**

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

Mengekspor skema dan data basis data.

```bash
kysera db dump
```

**Opsi:**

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

**Contoh:**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

Memulihkan basis data dari dump.

```bash
kysera db restore <file>
```

**Opsi:**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**Contoh:**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

Mengintrospeksi skema basis data dan menghasilkan tipe TypeScript.

```bash
kysera db introspect [table]
```

**Opsi:**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Contoh:**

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

Konsol basis data interaktif (REPL).

```bash
kysera db console
```

**Opsi:**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

Pernyataan destruktif (DROP, DELETE, TRUNCATE, ...) meminta konfirmasi sebelum dijalankan — `--force` melewati permintaan konfirmasi tersebut, yang Anda perlukan saat menyalurkan pernyataan melalui `-e` di dalam skrip.

**Perintah Konsol:**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**Contoh:**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Struktur Berkas Seed {#seed-file-structure}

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

Runner menyediakan `SeedContext` dengan `dryRun`, `verbose`, `factory`, dan `logger`. Dry run CLI mencantumkan berkas yang dipilih tanpa mengeksekusi fungsi seed-nya. Contoh ini juga menjaga pemanggilan langsung yang meneruskan `dryRun: true`.

## Praktik Terbaik {#best-practices}

### 1. Gunakan Transaksi untuk Seed {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. Urutkan Berkas Seed {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. Cadangkan Sebelum Reset {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
