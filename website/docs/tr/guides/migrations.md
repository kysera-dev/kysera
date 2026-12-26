---
title: "Migration'lar"
description: "Veritabanı migration stratejileri"
slug: "/tr/docs/guides/migrations"
locale: "tr"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# Migration'lar {#migrations}

Kysera ile veritabanı migration'ları için en iyi uygulamalar.

## Yürütme ve kurtarma sözleşmesi {#execution-and-recovery-contract}

Kütüphane ve CLI tek bir yürütme motorunu paylaşır. `useTransactions: true` ile
migration gövdesi, geçmiş satırı ve checksum aynı transaction içinde commit edilir.
PostgreSQL advisory kilitleme ve migration işleminin kendisi, boyutu bir olan
havuzlar dahil olmak üzere **aynı bağlantıyı** kullanır. Kilit alma işlemi, kurulum
ve bekleyen plan okumalarından önce gerçekleşir. Aynı runner örneği üzerinde çakışan
çağrılar reddedilir; ayrı runner'lar ise veritabanı kilidi üzerinden koordine olur.

Kütüphaneyi kullanırken transaction'ları açıkça etkinleştirin (uyumluluk varsayılanı
`false` değeridir). PostgreSQL ve SQLite transaction içinde şema değişikliklerini
destekler. MySQL DDL örtük olarak commit yapabilir: bir transaction seçeneği bu
ifadeleri geri alma (rollback) açısından güvenli hale getiremez. Genişlet/daralt
(expand/contract) dağıtım yöntemi ve test edilmiş bir kurtarma prosedürü kullanın.
Bkz. [PostgreSQL advisory-lock sözleşmesi](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
ve [MySQL örtük commit'leri](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html).
SQLite süreçler arası bir advisory kilide sahip değildir; eşzamanlı yazıcılar
meşgul (busy) hatasıyla başarısız olabilir. Ne runner ne de framework adaptörleri
başarısız migration gövdelerini körü körüne yeniden dener. E-posta gönderimi dahil
harici yan etkiler SQL ile geri alınmaz.

```ts
import { createMigrationRunner, createMigrationHistory } from '@kysera/migrations'

const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  history: createMigrationHistory({
    checksumColumn: 'checksum',
    orderColumn: 'execution_order', // explicit opt-in for a new journal
  }),
  strictRollback: true,
  missingMigrationPolicy: 'error',
})

const report = await runner.inspect() // read-only; also works before setup
// report: executed, pending, drift, missingFiles, unknownChecksums
await runner.up()
```

`status()`, `inspect()` ve dry run çalıştırmaları tablo oluşturmaz veya checksum
benimsemez. `down(0)` hiçbir şeyi geri almaz; negatif, kesirli ve sonlu olmayan
sayılar reddedilir. `strictRollback` herhangi bir `down` fonksiyonunu çalıştırmadan
önce tüm geri alma planını kontrol eder. `upTo` ve `reset`, `up` ve `down` ile aynı
eklenti yaşam döngüsünü kullanır.

İçeriğini doğrulamak için her migration üzerinde kararlı bir `checksum` sağlayın.
CLI, migration dosyalarının hash'ini alır. Kütüphane kasıtlı olarak
`Function.toString()` hash'lemesi yapmaz: closure'lar bu metin değişmeden değişebilir
ve derleme araçları davranışı değiştirmeden bu metni değiştirebilir.
`inspect().unknownChecksums`, kaynağın doğrulandığı anlamına **değil**, bütünlüğün
kurulamadığı anlamına gelir. `adoptChecksums()` açık bir güven kararıdır; eksik
checksum'ları doldurur ve kayıtlı bir değeri asla değiştirmez. `baseline(names)`
DDL çalıştırmadan gözden geçirilmiş mevcut bir şemayı kaydeder. Her iki işlem de
migration kilidini alır ve geçmişi atomik olarak günceller.

Mevcut geçmiş, ikinci bir deftere kopyalanmak yerine yeniden kullanılabilir:

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` özetleri satır içi olarak saklar; `checksumTable` ise eski
`name/checksum/recorded_at` yan tablosunu destekler. İkisinden birini kullanın.
Yapılandırılmış bir satır içi checksum sütunu mevcut değilse yazma kurulumu
sırasında eklenir. `orderColumn` daha katıdır: mevcut bir günlüğün bunu zaten
içermesi gerekir; runner asla sessizce bir sıralama sütunu eklemez. Bu sütun
olmadan zaman damgası eşitlikleri migration anahtarına geri döner. Tam sayı
günlükleri sayısal sürüm sıralamasını kullanabilir. Dağıtılmış kilit kimliğinizi
`advisoryLockKey` ile koruyun; PostgreSQL metin kimlikleri `hashtext` kullanarak
mevcut uygulama kilitleriyle uyumluluk sağlar.

Bir `MigrationChecksumError`, değiştirilmiş bir migration'ın her iki yönde de
çalışmasını durdurur. `applied: true` içeren bir `MigrationHookError`, SQL'in
commit edildiği ve bir `after` hook'unun başarısız olduğu anlamına gelir. Kilit
açma hatası başarılı bir çalıştırma değil, bir hatadır. Kaybolan bir bağlantı veya
belirsiz commit onayı durumunda kurtarma eylemi almadan önce yeniden bağlanın ve
geçmişi inceleyin. Orijinal veritabanı nedenini operasyonel günlüklerde tutun;
yalnızca bir ağ hatasına dayanarak otomatik olarak yeniden uygulamayın.

Bir PostgreSQL havuzunun sahibi, asenkron havuz/istemci `error` olaylarını da
izlemelidir. Yalnızca sorgu reddi yönetimi tüm bağlantı hatalarını kapsamaz.
Tanısal bildirim teslimini migration başarısından ayrı tutun: bir bildirim hatası
commit edilmiş bir şema değişikliğini uygulanmamış bir migration'a dönüştüremez.

## Migration Oluşturma {#creating-migrations}

### CLI Kullanarak {#using-cli}

```bash
kysera migrate create add_users_table
```

### Manuel Oluşturma {#manual-creation}

```typescript example
// migrations/001_create_users.ts
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## Migration Kalıpları {#migration-patterns}

### Tablo Oluşturma {#creating-tables}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('posts')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('user_id', 'integer', col =>
      col.notNull().references('users.id').onDelete('cascade')
    )
    .addColumn('title', 'varchar(255)', col => col.notNull())
    .addColumn('content', 'text')
    .addColumn('status', 'varchar(20)', col => col.notNull().defaultTo('draft'))
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .addColumn('updated_at', 'timestamp')
    .execute()

  // Create indexes
  await db.schema.createIndex('idx_posts_user_id').on('posts').column('user_id').execute()

  await db.schema.createIndex('idx_posts_status').on('posts').column('status').execute()
}
```

### Sütun Ekleme {#adding-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('users')
    .addColumn('avatar_url', 'varchar(500)')
    .addColumn('bio', 'text')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('users').dropColumn('avatar_url').dropColumn('bio').execute()
}
```

### Sütun Değiştirme {#modifying-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // PostgreSQL
  await sql`ALTER TABLE users ALTER COLUMN name TYPE varchar(200)`.execute(db)

  // Or using schema builder
  await db.schema
    .alterTable('users')
    .alterColumn('name', col => col.setDataType('varchar(200)'))
    .execute()
}
```

### İndeks Ekleme {#adding-indexes}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // Simple index
  await db.schema.createIndex('idx_users_email').on('users').column('email').execute()

  // Composite index
  await db.schema
    .createIndex('idx_posts_created_user')
    .on('posts')
    .columns(['created_at', 'user_id'])
    .execute()

  // Unique index
  await db.schema
    .createIndex('idx_users_username')
    .on('users')
    .column('username')
    .unique()
    .execute()

  // Partial index (PostgreSQL)
  await sql`
    CREATE INDEX idx_active_users ON users (id)
    WHERE status = 'active'
  `.execute(db)
}
```

### Yabancı Anahtar (Foreign Key) Ekleme {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## Migration'ları Çalıştırma {#running-migrations}

### API Kullanarak {#using-api}

<!-- doc-snippet: skip -->
```typescript
import { createMigrationRunner, runMigrations } from '@kysera/migrations'
import type { Kysely } from 'kysely'

// Full control
const runner = createMigrationRunner(db, migrations)
const result = await runner.up()
const status = await runner.status()
await runner.down(1)

// One-liner
await runMigrations(db, migrations)

// With options
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true, // Wrap each migration in transaction
  logger: console // Enable logging
})
```

### Eşzamanlı Dağıtımlar (Advisory Lock) {#concurrent-deployments-advisory-lock}

Aynı anda migration çalıştıran iki uygulama örneği aynı bekleyen listeyi görür ve
her migration'ı iki kez çalıştırırdı. v0.9 sürümünden bu yana runner, eşzamanlı
çalıştırmaları bir veritabanı advisory kilidiyle sıralar (varsayılan olarak etkindir):

- **PostgreSQL** — `lockTimeoutMs` süresine kadar yoklanan `pg_try_advisory_lock`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — işlem yok (tasarım gereği tek yazıcı)
- **MSSQL** — henüz desteklenmiyor (işlem yok)

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

Kilit zamanında alınamazsa `up()`/`down()` `MigrationLockError` fırlatır — muhtemelen
başka bir runner hâlâ migration çalıştırıyordur.

### CLI Kullanarak {#using-cli-1}

```bash
# Run all pending
kysera migrate up

# Run specific number
kysera migrate up --steps 2

# Preview
kysera migrate up --dry-run

# Rollback
kysera migrate down --steps 1

# Status
kysera migrate status
```

## İleri Düzey {#advanced}

### Yardımcı Fonksiyonlarla Migration Tanımlama {#defining-migrations-with-helpers}

`createMigration` ve `createMigrationWithMeta` migration nesneleri oluşturur; `defineMigrations` ise bir nesne değişmezini (object literal) meta verilere sahip bir migration dizisine dönüştürür:

```typescript standalone
import { createMigration, createMigrationWithMeta, defineMigrations } from '@kysera/migrations'

// Simple: name + up + optional down
const createUsers = createMigration(
  '001_create_users',
  async db => {
    await db.schema
      .createTable('users')
      .addColumn('id', 'serial', col => col.primaryKey())
      .execute()
  },
  async db => {
    await db.schema.dropTable('users').execute()
  }
)

// With metadata
const addPhone = createMigrationWithMeta('002_add_users_phone', {
  up: async db => {
    await db.schema.alterTable('users').addColumn('phone', 'varchar(20)').execute()
  },
  down: async db => {
    await db.schema.alterTable('users').dropColumn('phone').execute()
  },
  description: 'Add phone number to users',
  breaking: false,
  estimatedDuration: 100, // ms
  tags: ['users']
})

// Object syntax - keys become migration names
const migrations = defineMigrations({
  '001_create_users': {
    up: async db => { /* ... */ },
    down: async db => { /* ... */ },
    description: 'Create users table'
  },
  '002_add_users_phone': {
    up: async db => { /* ... */ },
    tags: ['users']
  }
})
```

### Kısmi Çalıştırmalar ve Baseline Oluşturma {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### Runner Eklentileri {#runner-plugins}

`MigrationRunnerWithPlugins`, her migration etrafında yaşam döngüsü hook'larını (`onInit`, `beforeMigration`, `afterMigration`, `onMigrationError`) çağırır. Paketle birlikte iki eklenti gelir:

```typescript standalone
import type { Kysely } from 'kysely'
import { consoleLogger } from '@kysera/core'
import {
  createMigrationRunnerWithPlugins, createLoggingPlugin, createMetricsPlugin, type Migration
} from '@kysera/migrations'

async function apply<DB>(db: Kysely<DB>, migrations: Migration<DB>[]) {
  const metrics = createMetricsPlugin<DB>()
  const runner = await createMigrationRunnerWithPlugins<DB>(db, migrations, {
    plugins: [createLoggingPlugin<DB>(consoleLogger), metrics]
  })
  await runner.up()
  return metrics.getMetrics()
}
```

Özel eklentiler `MigrationPlugin` arayüzünü uygular:

```typescript
import type { MigrationPlugin } from '@kysera/migrations'

const slackNotifier: MigrationPlugin = {
  name: 'slack-notifier',
  version: '1.0.0',
  async afterMigration(migration, operation, duration) {
    await notifySlack(`${migration.name} ${operation} completed in ${duration}ms`)
  },
  async onMigrationError(migration, operation, error) {
    await notifySlack(`${migration.name} ${operation} FAILED: ${String(error)}`)
  }
}
```

## Güvenli Migration'lar {#safe-migrations}

### Yıkıcı Olmayan Değişiklikler {#non-destructive-changes}

Kesinti olmadan production'da çalıştırmak güvenlidir:

<!-- doc-snippet: skip -->
```typescript
// Safe: Add nullable column
await db.schema
  .alterTable('users')
  .addColumn('phone', 'varchar(20)')  // Nullable by default
  .execute()

// Safe: Add index concurrently (PostgreSQL)
await sql`
  CREATE INDEX CONCURRENTLY idx_users_phone ON users (phone)
`.execute(db)

// Safe: Add new table
await db.schema.createTable('audit_logs')./* ... */.execute()
```

### Yıkıcı Değişiklikler {#destructive-changes}

Dikkatli planlama gerektirir:

```typescript
// Dangerous: Drop column
await db.schema.alterTable('users').dropColumn('legacy_field').execute()

// Dangerous: Change column type
await sql`ALTER TABLE users ALTER COLUMN age TYPE bigint`.execute(db)

// Dangerous: Add NOT NULL constraint
await db.schema
  .alterTable('users')
  .alterColumn('email', col => col.setNotNull())
  .execute()
```

### Yıkıcı Değişiklikler için Güvenli Kalıplar {#safe-patterns-for-destructive-changes}

<!-- doc-snippet: skip -->
```typescript example
// Step 1: Add new nullable column
export async function up(db: Kysely<any>) {
  await db.schema.alterTable('users').addColumn('email_new', 'varchar(255)').execute()
}

// Step 2: Migrate data (separate migration)
export async function up(db: Kysely<any>) {
  await db
    .updateTable('users')
    .set(eb => ({ email_new: eb.ref('email') }))
    .execute()
}

// Step 3: Make new column not null, drop old (separate migration)
export async function up(db: Kysely<any>) {
  await db.schema
    .alterTable('users')
    .alterColumn('email_new', col => col.setNotNull())
    .dropColumn('email')
    .execute()

  await sql`ALTER TABLE users RENAME COLUMN email_new TO email`.execute(db)
}
```

## En İyi Uygulamalar {#best-practices}

### 1. Her Migration'da Tek Değişiklik {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. Her Zaman Down Migration Ekleyin {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. Mümkün Olduğunda Transaction Kullanın {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. Migration'ları Test Edin {#4-test-migrations}

```typescript
it('should migrate up and down', async () => {
  const result = await runner.up()
  expect(result.executed.length).toBeGreaterThan(0)

  const status = await runner.status()
  expect(status.pending).toHaveLength(0)

  await runner.reset()
  const statusAfterReset = await runner.status()
  expect(statusAfterReset.pending).toHaveLength(migrations.length)
})
```

### 5. Önce Dry Run Kullanın {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. Production Migration'larından Önce Yedek Alın {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### Atomik migration toplu işlemleri {#atomic-migration-batches}

Tüm bir `up`, `upTo`, `down` veya `reset` işlemini birlikte commit etmek için
`useTransactions: true, transactionMode: 'batch', stopOnError: true` kullanın.
Runner advisory kilidini alır, aynı bağlantı üzerinde tek bir transaction başlatır
ve kilidi serbest bırakmadan önce tüm şema ve geçmiş değişikliklerini commit eder.
Başarısız bir migration tüm toplu işlemi geri alır; `after-migration` eklenti hook'ları
yalnızca commit sonrasında çalışır. Bir `after-hook` hatası yine `applied: true`
ile `MigrationHookError` bildirir.

Varsayılan `transactionMode: 'migration'` her migration'ı ayrı ayrı commit eder.
Toplu işlem (batch) modu MySQL'i (örtük DDL commit'leri) ve çağıranın sahip olduğu
bir transaction'ı reddeder; bir kök Kysely tutamacı ve `stopOnError: true` gerektirir.
Dry run çalıştırmaları salt okunur kalır. Uzun toplu işlemler kilitleri daha uzun süre
tutar, bu nedenle bu modu yalnızca tüm toplu işlemin atomikliği uygulamanın dağıtım
sözleşmesinin bir parçası olduğunda seçin.

### PostgreSQL şema çözümlemesi {#postgresql-schema-resolution}

Geçmiş adaptörü, nitelenmemiş günlük adlarını sonraki şemalara geri dönüş dahil
olmak üzere bağlantının `search_path` ayarı üzerinden çözümler. Günlüğün sabit bir
şemada bulunması gerektiğinde `schema` değerini açıkça ayarlayın. İnceleme ve yazma
işlemleri aynı ilişkiyi çözümler, böylece bir kiracı (tenant) günlüğü genel (public)
günlükle karıştırılmaz.
