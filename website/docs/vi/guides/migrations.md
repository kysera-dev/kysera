---
title: "Migration cơ sở dữ liệu"
description: "Các chiến lược migration cơ sở dữ liệu"
slug: "/vi/docs/guides/migrations"
locale: "vi"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# Migration cơ sở dữ liệu {#migrations}

Các phương pháp hay nhất để thực hiện migration cơ sở dữ liệu với Kysera.

## Hợp đồng thực thi và phục hồi {#execution-and-recovery-contract}

Thư viện và CLI dùng chung một engine thực thi. Với `useTransactions: true`, phần thân migration, dòng lịch sử và checksum được commit trong cùng một transaction. Cơ chế khóa tư vấn (advisory locking) của PostgreSQL và bản thân migration sử dụng **cùng một kết nối**, ngay cả với pool chỉ có một kết nối. Việc chiếm khóa diễn ra trước bước thiết lập và đọc kế hoạch đang chờ xử lý. Các lời gọi chồng chéo trên cùng một instance runner sẽ bị từ chối; các runner tách biệt phối hợp với nhau thông qua khóa cơ sở dữ liệu.

Hãy bật transaction một cách tường minh khi sử dụng thư viện (giá trị mặc định để tương thích là `false`). PostgreSQL và SQLite hỗ trợ thay đổi schema có tính transactional. DDL của MySQL có thể tự động commit ngầm: tùy chọn transaction không thể giúp các câu lệnh đó an toàn khi rollback. Hãy sử dụng lộ trình triển khai mở rộng/thu gọn (expand/contract) và một quy trình phục hồi đã được kiểm thử. Xem thêm [hợp đồng khóa tư vấn của PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS) và [các lệnh tự động commit ngầm của MySQL](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html). SQLite không có khóa tư vấn liên tiến trình; các tiến trình ghi đồng thời có thể thất bại với lỗi bận (busy error). Cả runner lẫn các framework adapter của nó đều không tự ý thử lại các phần thân migration bị lỗi. Các tác dụng phụ bên ngoài, bao gồm việc gửi email, sẽ không được rollback cùng SQL.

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

`status()`, `inspect()` và các lần chạy thử (dry run) không tạo bảng hay ghi nhận checksum. `down(0)` không hoàn tác gì cả; các số đếm âm, số thập phân và giá trị không hữu hạn sẽ bị từ chối. `strictRollback` kiểm tra toàn bộ kế hoạch rollback trước khi chạy bất kỳ hàm `down` nào. `upTo` và `reset` sử dụng cùng vòng đời plugin như `up` và `down`.

Hãy cung cấp một `checksum` ổn định trên mỗi migration để xác minh nội dung của nó. CLI tự động băm (hash) các tệp migration. Thư viện chủ ý không băm `Function.toString()`: các closure có thể thay đổi mà không làm đổi chuỗi đó, và các công cụ build có thể làm đổi chuỗi đó mà không làm thay đổi hành vi. `inspect().unknownChecksums` có nghĩa là tính toàn vẹn chưa thể được xác thực, **không phải** là mã nguồn đã được xác minh. `adoptChecksums()` là một quyết định tin cậy tường minh; nó điền các checksum còn thiếu và không bao giờ ghi đè giá trị đã ghi nhận. `baseline(names)` ghi nhận một schema hiện có đã được rà soát mà không chạy DDL. Cả hai thao tác đều giữ khóa migration và cập nhật lịch sử một cách nguyên tử (atomic).

Lịch sử hiện có có thể được tái sử dụng thay vì sao chép sang một bảng lưu trữ thứ hai:

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` lưu trữ giá trị băm nội tuyến trong bảng lịch sử; `checksumTable` hỗ trợ bảng phụ `name/checksum/recorded_at` kiểu cũ. Chỉ sử dụng một trong hai tùy chọn. Một cột checksum nội tuyến được cấu hình sẽ được thêm vào trong quá trình thiết lập ghi nếu chưa tồn tại. `orderColumn` nghiêm ngặt hơn: bảng lịch sử hiện có phải chứa sẵn cột này; runner không bao giờ tự ý âm thầm thêm cột sắp xếp thứ tự. Nếu không có nó, các trường hợp trùng timestamp sẽ dựa vào khóa migration để phân định. Các bảng lịch sử dùng số nguyên có thể sử dụng thứ tự phiên bản số của chúng. Hãy bảo toàn định danh khóa đang triển khai bằng `advisoryLockKey`; các định danh dạng chuỗi trong PostgreSQL sử dụng `hashtext`, cho phép tương thích với các khóa ứng dụng hiện có.

Lỗi `MigrationChecksumError` ngăn một migration đã bị thay đổi chạy theo bất kỳ chiều nào. Lỗi `MigrationHookError` với `applied: true` có nghĩa là SQL đã được commit nhưng một hook chạy sau (after hook) bị lỗi. Việc mở khóa thất bại là một lỗi, không phải là một lần chạy thành công. Đối với trường hợp mất kết nối hoặc không chắc chắn về xác nhận commit, hãy kết nối lại và kiểm tra lịch sử trước khi thực hiện hành động phục hồi. Hãy giữ nguyên nhân lỗi gốc của cơ sở dữ liệu trong nhật ký vận hành; không tự động chạy lại chỉ dựa trên một lỗi mạng.

Bên quản lý PostgreSQL pool cũng phải theo dõi các sự kiện `error` bất đồng bộ của pool/client. Chỉ riêng việc xử lý lỗi từ chối truy vấn là chưa đủ cho mọi sự cố kết nối. Hãy tách biệt việc gửi thông báo chẩn đoán khỏi trạng thái thành công của migration: một lỗi gửi thông báo không thể biến một thay đổi schema đã commit thành một migration chưa được áp dụng.

## Tạo Migration {#creating-migrations}

### Sử dụng CLI {#using-cli}

```bash
kysera migrate create add_users_table
```

### Tạo thủ công {#manual-creation}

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

## Các mẫu Migration {#migration-patterns}

### Tạo bảng {#creating-tables}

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

### Thêm cột {#adding-columns}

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

### Chỉnh sửa cột {#modifying-columns}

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

### Thêm chỉ mục (Index) {#adding-indexes}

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

### Thêm khóa ngoại (Foreign Key) {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## Chạy Migration {#running-migrations}

### Sử dụng API {#using-api}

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

### Triển khai đồng thời (Khóa tư vấn) {#concurrent-deployments-advisory-lock}

Nếu hai instance ứng dụng chạy migration cùng lúc, cả hai sẽ thấy cùng danh sách đang chờ và chạy mỗi migration hai lần. Từ v0.9, runner tuần tự hóa các lần chạy đồng thời bằng khóa tư vấn của cơ sở dữ liệu (được bật theo mặc định):

- **PostgreSQL** — thăm dò `pg_try_advisory_lock` cho đến hết `lockTimeoutMs`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — không thực hiện (no-op, theo thiết kế chỉ cho phép một tiến trình ghi)
- **MSSQL** — chưa hỗ trợ (no-op)

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

Nếu không thể chiếm khóa đúng hạn, `up()`/`down()` sẽ ném ra `MigrationLockError` — có thể một runner khác vẫn đang chạy migration.

### Sử dụng CLI {#using-cli-1}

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

## Nâng cao {#advanced}

### Định nghĩa Migration bằng các hàm hỗ trợ {#defining-migrations-with-helpers}

`createMigration` và `createMigrationWithMeta` tạo các đối tượng migration; `defineMigrations` chuyển đổi một object literal thành một mảng các migration kèm metadata:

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

### Chạy từng phần và Baselining {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### Plugin của Runner {#runner-plugins}

`MigrationRunnerWithPlugins` gọi các hook vòng đời (`onInit`, `beforeMigration`, `afterMigration`, `onMigrationError`) xung quanh mỗi migration. Gói thư viện đi kèm sẵn hai plugin:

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

Các plugin tùy chỉnh triển khai interface `MigrationPlugin`:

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

## Migration an toàn {#safe-migrations}

### Các thay đổi không phá hủy {#non-destructive-changes}

An toàn để chạy trên production mà không gây gián đoạn (downtime):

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

### Các thay đổi mang tính phá hủy {#destructive-changes}

Đòi hỏi lập kế hoạch cẩn thận:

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

### Các mẫu an toàn cho thay đổi phá hủy {#safe-patterns-for-destructive-changes}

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

## Các phương pháp hay nhất {#best-practices}

### 1. Một thay đổi cho mỗi Migration {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. Luôn kèm theo Down Migration {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. Sử dụng Transaction (khi có thể) {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. Kiểm thử Migration {#4-test-migrations}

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

### 5. Chạy thử (Dry Run) trước {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. Sao lưu trước khi Migration trên Production {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### Các lô migration nguyên tử {#atomic-migration-batches}

Sử dụng `useTransactions: true, transactionMode: 'batch', stopOnError: true` để commit toàn bộ một thao tác `up`, `upTo`, `down` hoặc `reset` cùng nhau. Runner sẽ chiếm khóa tư vấn, bắt đầu một transaction trên chính kết nối đó, và commit tất cả thay đổi schema cũng như lịch sử trước khi nhả khóa. Một migration thất bại sẽ rollback toàn bộ lô; các hook plugin chạy sau migration chỉ thực thi sau khi commit. Lỗi ở hook chạy sau vẫn báo `MigrationHookError` với `applied: true`.

Chế độ mặc định `transactionMode: 'migration'` commit riêng từng migration. Chế độ batch từ chối MySQL (do DDL tự động commit ngầm) và các transaction do bên gọi tự quản lý; nó yêu cầu một Kysely handle gốc và `stopOnError: true`. Chế độ chạy thử (dry run) vẫn giữ nguyên chỉ đọc. Các lô dài sẽ giữ khóa lâu hơn, vì vậy chỉ chọn chế độ này khi tính nguyên tử toàn lô là một phần trong hợp đồng triển khai của ứng dụng.

### Phân giải schema PostgreSQL {#postgresql-schema-resolution}

History adapter phân giải các tên bảng lịch sử không chỉ định schema thông qua `search_path` của kết nối, bao gồm cả việc lùi về các schema phía sau. Hãy đặt `schema` một cách tường minh khi bảng lịch sử bắt buộc phải nằm trong một schema cố định. Bước kiểm tra và bước ghi đều phân giải cùng một quan hệ (relation), nhờ đó bảng lịch sử của một tenant không bị nhầm lẫn với bảng lịch sử ở schema public.
