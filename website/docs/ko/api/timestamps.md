---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "자동 타임스탬프 플러그인 API 레퍼런스"
slug: "/ko/docs/api/timestamps"
locale: "ko"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Kysera용 자동 타임스탬프 관리 플러그인으로, 엔티티의 `created_at` 및 `updated_at` 타임스탬프를 자동으로 관리합니다.

## 설치 {#installation}

```bash
npm install @kysera/timestamps
```

## 개요 {#overview}

| 항목                | 값                                                                             |
| --------------------- | --------------------------------------------------------------------------------- |
| **번들 크기**       | ~4 KB (최소화됨)                                                                   |
| **의존성**      | @kysera/core                                                                       |
| **피어 의존성** | @kysera/executor, kysely >=0.29.0, @kysera/repository (선택), zod (선택) |

## 내보내기 {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { timestampsPlugin } from './index'

// Types
export type { TimestampsOptions, TimestampMethods, TimestampsRepository }

// Schema (optional, requires Zod)
export { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from './schema'
```

## timestampsPlugin {#timestampsplugin}

timestamps 플러그인 인스턴스를 생성합니다.

<!-- doc-snippet: skip -->
```typescript
function timestampsPlugin(options?: TimestampsOptions): Plugin
```

### TimestampsOptions {#timestampsoptions}

```typescript
interface TimestampsOptions {
  /**
   * Name of the created_at column
   * @default 'created_at'
   */
  createdAtColumn?: string

  /**
   * Name of the updated_at column
   * @default 'updated_at'
   */
  updatedAtColumn?: string

  /**
   * Whether to set updated_at on insert operations
   * @default false
   */
  setUpdatedAtOnInsert?: boolean

  /**
   * List of tables to apply timestamps to (whitelist)
   * If not specified, all tables will have timestamps
   */
  tables?: string[]

  /**
   * List of tables to exclude from timestamps (blacklist)
   */
  excludeTables?: string[]

  /**
   * Custom timestamp generator function.
   * When not provided, the plugin derives the value from dateFormat:
   * a dialect-formatted string by default ('iso'), a number for 'unix',
   * or a Date object for 'date'.
   */
  getTimestamp?: () => Date | string | number

  /**
   * Date format for timestamps
   * - 'iso': dialect-appropriate string (default) — ISO 8601 for
   *   PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL
   *   (their DATETIME columns reject the 'T' separator and 'Z' suffix)
   * - 'unix': Unix timestamp in seconds
   * - 'date': JavaScript Date object
   * @default 'iso'
   */
  dateFormat?: 'iso' | 'unix' | 'date'

  /**
   * Name of the primary key column
   * Used by touch(), updateMany(), and touchMany() methods
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### 설정 예제 {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { timestampsPlugin } from '@kysera/timestamps'

// Default configuration (zero config)
const plugin = timestampsPlugin()

// Custom column names
const plugin = timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps (seconds since epoch)
const plugin = timestampsPlugin({
  dateFormat: 'unix'
})

// Only specific tables
const plugin = timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Exclude specific tables
const plugin = timestampsPlugin({
  excludeTables: ['audit_logs', 'migrations']
})

// Custom timestamp source
const plugin = timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Set updated_at on insert
const plugin = timestampsPlugin({
  setUpdatedAtOnInsert: true
})

// Custom primary key (affects touch(), updateMany(), touchMany(), createMany())
const plugin = timestampsPlugin({
  primaryKeyColumn: 'user_id'
})
```

## 리포지토리 메서드 {#repository-methods}

timestamps 플러그인으로 리포지토리를 확장하면 다음 메서드가 추가됩니다:

### TimestampMethods 인터페이스 {#timestampmethods-interface}

```typescript
interface TimestampMethods<T> {
  // Date range queries
  findCreatedAfter(date: Date | string): Promise<T[]>
  findCreatedBefore(date: Date | string): Promise<T[]>
  findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
  findUpdatedAfter(date: Date | string): Promise<T[]>

  // Recent records
  findRecentlyCreated(limit?: number): Promise<T[]>
  findRecentlyUpdated(limit?: number): Promise<T[]>

  // Batch operations
  createMany(inputs: unknown[]): Promise<T[]>
  updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
  touchMany(ids: (number | string)[]): Promise<void>

  // Utilities
  touch(id: number): Promise<void>
  createWithoutTimestamps(input: unknown): Promise<T>
  updateWithoutTimestamp(id: number, input: unknown): Promise<T>
  getTimestampColumns(): { createdAt: string; updatedAt: string }
}
```

### 날짜 범위 쿼리 {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

특정 날짜 이후에 생성된 레코드를 조회합니다.

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**매개변수:**

- `date` - Date 객체 또는 ISO 문자열

**예제:**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

특정 날짜 이전에 생성된 레코드를 조회합니다.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**예제:**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

특정 날짜 범위 내에 생성된 레코드를 조회합니다.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**예제:**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

특정 날짜 이후에 수정된 레코드를 조회합니다.

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**예제:**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### 최근 레코드 {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

가장 최근에 생성된 레코드를 조회합니다.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**매개변수:**

- `limit` - 최대 레코드 수 (기본값: 10)

**예제:**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

가장 최근에 수정된 레코드를 조회합니다.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**예제:**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### 배치 작업 {#batch-operations}

:::info{title="bulkCreate / bulkUpdate도 래핑됩니다"}
기본 리포지토리가 `bulkCreate()` 및 `bulkUpdate()`를 제공하는 경우 플러그인이 해당 메서드도 오버라이드합니다 — 별도의 호출 없이 대량 쓰기 작업에도 단일 행 작업과 동일한 타임스탬프가 적용됩니다.
:::

#### createMany {#createmany}

자동 타임스탬프와 함께 여러 레코드를 생성합니다.

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**예제:**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

자동 updated_at과 함께 여러 레코드를 수정합니다. WHERE 절에는 설정된 `primaryKeyColumn`을 사용합니다.

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**반환값:** 수정된 레코드 배열.

**예제:**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

여러 레코드의 타임스탬프만 갱신합니다. WHERE 절에는 설정된 `primaryKeyColumn`을 사용합니다.

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**예제:**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### 유틸리티 {#utilities}

#### touch {#touch}

레코드의 `updated_at` 타임스탬프만 갱신합니다. WHERE 절에는 설정된 `primaryKeyColumn`을 사용합니다.

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**매개변수:**

- `id` - 레코드의 기본 키 (숫자형)

**반환값:** void (레코드를 제자리에서 갱신)

**예제:**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

자동 타임스탬프 설정을 건너뛰고 레코드를 생성합니다.

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**예제:**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

`updated_at`을 변경하지 않고 레코드를 수정합니다.

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**예제:**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

설정된 컬럼 이름을 가져옵니다.

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**예제:**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## 자동 타임스탬프 설정 {#automatic-timestamp-setting}

### 생성 시 {#on-create}

플러그인은 레코드를 삽입할 때 `created_at`을 자동으로 설정합니다:

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### 수정 시 {#on-update}

플러그인은 레코드를 수정할 때 `updated_at`을 자동으로 설정합니다:

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## 동작 방식 {#how-it-works}

이 플러그인에는 **쿼리 인터셉터가 없으며**, 전적으로 `extendRepository()` 훅을 통해 동작합니다. 리포지토리가 생성될 때 플러그인이 쓰기 메서드를 오버라이드하여 원본 메서드가 실행되기 전에 입력 데이터에 타임스탬프를 주입합니다:

- `create()`, `createMany()`, `bulkCreate()`는 `created_at`을 설정합니다 (`setUpdatedAtOnInsert`가 true이면 `updated_at`도 설정)
- `update()`, `updateMany()`, `bulkUpdate()`는 `updated_at`을 설정합니다

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalCreate = repo.create.bind(repo)
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async create(input) {
      const timestamp = getTimestamp(options, dialect)
      // Explicitly provided values win over the generated timestamp
      return await originalCreate({ ...input, [createdAtColumn]: input[createdAtColumn] ?? timestamp })
    },
    async update(id, input) {
      const timestamp = getTimestamp(options, dialect)
      return await originalUpdate(id, { ...input, [updatedAtColumn]: input[updatedAtColumn] ?? timestamp })
    }
    // bulkCreate/bulkUpdate are wrapped the same way
  }
}
```

플러그인이 쿼리를 가로채는 대신 리포지토리 메서드를 래핑하기 때문에, executor나 DAL을 통해 직접 수행한 쓰기 작업(`executor.insertInto(...)`, 원시 Kysely 쿼리)에는 타임스탬프가 적용되지 **않으며**, 리포지토리 메서드에만 적용됩니다.

## 플러그인 컨테이너와 함께 사용하기 {#usage-with-plugin-container}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

interface Database {
  posts: { id: number; title: string; content: string; created_at: Date; updated_at: Date | null }
}

const input = z.object({ title: z.string().min(1), content: z.string() })

async function publish(db: Kysely<Database>, data: unknown) {
  const orm = await createORM(db, [timestampsPlugin()])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  // Parse client fields before the plugin adds its own timestamp columns.
  const post = await posts.create(input.parse(data))
  const updated = await posts.update(post.id, { title: 'Updated title' })
  return { createdAt: post.created_at, updatedAt: updated.updated_at }
}
```

## 데이터베이스 스키마 {#database-schema}

```sql
-- PostgreSQL
ALTER TABLE posts ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TIMESTAMP;
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);

-- MySQL
ALTER TABLE posts ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at DATETIME;

-- SQLite
ALTER TABLE posts ADD COLUMN created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TEXT;
```

## TypeScript 타입 {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### 데이터베이스 스키마 타입 {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## 성능 {#performance}

timestamps 플러그인이 추가하는 오버헤드는 최소화되어 있습니다:

| 작업           | 오버헤드                                        |
| ------------------- | ----------------------------------------------- |
| create              | +0.1ms                                          |
| update              | +0.1ms                                          |
| findRecentlyCreated | +0.2ms                                          |
| createMany          | PostgreSQL/SQLite에서는 단일 대량 INSERT, MySQL/MSSQL에서는 행별 폴백 |

`createMany()`는 PostgreSQL 및 SQLite에서 단일 대량 `INSERT ... RETURNING`을 실행합니다. MySQL과 MSSQL은 `RETURNING`을 지원하지 않으므로 행 단위로 삽입한 뒤 기본 키로 각 레코드를 다시 조회하는 방식으로 폴백합니다. 레코드당 두 번의 쿼리가 발생하므로 비용은 레코드 수에 비례하여 선형적으로 증가합니다.

## 기본 키 컬럼 지원 {#primary-key-column-support}

`primaryKeyColumn` 옵션은 모든 ID 기반 메서드에서 사용됩니다:

| 메서드            | `primaryKeyColumn` 준수 여부 |
| ----------------- | ---------------------------- |
| `create()`        | 해당 없음                    |
| `update()`        | 해당 없음                    |
| `touch(id)`       | ✅ 예                        |
| `updateMany(ids)` | ✅ 예                        |
| `touchMany(ids)`  | ✅ 예                        |
| `createMany()`    | ✅ 예 (MySQL 폴백용)         |

## 모범 사례 {#best-practices}

### 1. 타임스탬프 컬럼 인덱싱 {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. 활동 추적에 활용하기 {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. 다른 플러그인과 함께 사용하기 {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

### 4. 시스템 테이블 제외하기 {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## 스키마 검증 (선택 사항) {#schema-validation-optional}

timestamps 플러그인은 설정 검증을 위한 선택적 Zod 스키마를 제공합니다. 이는 CLI 도구, 설정 파일 파싱, 런타임 검증에 유용합니다.

:::info{title="별도 내보내기"}
Zod를 선택적 의존성으로 유지하기 위해 스키마는 `@kysera/timestamps/schema`에서 내보냅니다. 메인 `@kysera/timestamps` 내보내기는 Zod가 설치되어 있지 않아도 동작합니다.
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

`TimestampsOptions` 설정을 검증하기 위한 Zod 스키마입니다.

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

// Validate configuration
const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true,
  dateFormat: 'iso'
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### 스키마 필드 {#schema-fields}

```typescript
const TimestampsOptionsSchema = z.object({
  createdAtColumn: z.string().optional(),
  updatedAtColumn: z.string().optional(),
  setUpdatedAtOnInsert: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getTimestamp: z.function().optional(),
  dateFormat: z.enum(['iso', 'unix', 'date']).optional(),
  primaryKeyColumn: z.string().optional()
})
```

### 타입 추론 {#type-inference}

```typescript standalone
import { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from '@kysera/timestamps/schema'

// Type inferred from schema
type Options = TimestampsOptionsSchemaType

// Same as TimestampsOptions interface
const config: Options = {
  createdAtColumn: 'created',
  updatedAtColumn: 'modified',
  dateFormat: 'iso'
}
```

## 관련 문서 {#see-also}

- [Timestamps 플러그인 가이드](/ko/docs/plugins/timestamps)
- [@kysera/repository](/ko/docs/api/repository)
- [@kysera/soft-delete](/ko/docs/api/soft-delete)
