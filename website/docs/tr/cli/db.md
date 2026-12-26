---
title: "db"
description: "Veritabanı yardımcı komutları"
slug: "/tr/docs/cli/db"
locale: "tr"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

Veritabanı yönetimi yardımcı araçları.

## Komutlar {#commands}

| Komut        | Açıklama                                              |
| ------------ | ----------------------------------------------------- |
| `seed`       | Veritabanı seed betiklerini çalıştır                  |
| `reset`      | Tüm tabloları sil ve migration'ları yeniden çalıştır  |
| `tables`     | Veritabanı tablolarını listele                        |
| `dump`       | Veritabanı şemasını ve verilerini dışa aktar          |
| `restore`    | Dökümden (dump) veritabanını geri yükle               |
| `introspect` | Veritabanı şemasını analiz et                         |
| `console`    | Etkileşimli veritabanı konsolu                        |

### seed {#seed}

Veritabanı seed betiklerini çalıştırın.

```bash
kysera db seed
```

**Seçenekler:**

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

**Örnekler:**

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

`--fresh` kullanıldığında CLI, seed transaction'ına girmeden **önce** tabloları temizler. `--transaction` yalnızca seed fonksiyonlarını kapsar. `--fresh` seçeneğini yalnızca gözden çıkarılabilir (disposable) bir veritabanında kullanın. Tek bir `--file` belirtmek bile temizliği o dosyanın hedef tablolarıyla sınırlamaz.

### reset {#reset}

Veritabanını sıfırlayın: **her tabloyu siler** (CASCADE) ve ardından tüm migration'ları yeniden çalıştırır.

```bash
kysera db reset
```

:::danger{title="Yıkıcı İşlem"}
Bu işlem bir truncate değildir — tüm tablolar ve verileri silinir (DROP) ve şema migration'lardan yeniden oluşturulur. Tabloları hariç tutmanın bir yolu yoktur. Önce yedek alın (`kysera db dump -o backup.sql`).
:::

**Seçenekler:**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

Veritabanı tablolarını listeleyin.

```bash
kysera db tables
```

**Seçenekler:**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Çıktı:**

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

Veritabanı şemasını ve verilerini dışa aktarın.

```bash
kysera db dump
```

**Seçenekler:**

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

**Örnekler:**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

Veritabanını bir dökümden (dump) geri yükleyin.

```bash
kysera db restore <file>
```

**Seçenekler:**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**Örnekler:**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

Veritabanı şemasını analiz edin (introspect) ve TypeScript tipleri oluşturun.

```bash
kysera db introspect [table]
```

**Seçenekler:**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Örnekler:**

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

Etkileşimli veritabanı konsolu (REPL).

```bash
kysera db console
```

**Seçenekler:**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

Yıkıcı ifadeler (DROP, DELETE, TRUNCATE, ...) çalıştırılmadan önce onay ister — `--force` bu istemi atlar ve bir betik içinde `-e` aracılığıyla ifade aktarırken (pipe) gereklidir.

**Konsol Komutları:**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**Örnekler:**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Seed Dosya Yapısı {#seed-file-structure}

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

Çalıştırıcı, `SeedContext` nesnesini `dryRun`, `verbose`, `factory` ve `logger` alanlarıyla birlikte sağlar. Bir CLI dry run işlemi, seed fonksiyonlarını çalıştırmadan seçilen dosyaları listeler. Bu örnek ayrıca `dryRun: true` geçiren doğrudan çağrıları da korur.

## En İyi Uygulamalar {#best-practices}

### 1. Seed İşlemleri İçin Transaction Kullanın {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. Seed Dosyalarını Sıralayın {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. Sıfırlamadan Önce Yedek Alın {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
