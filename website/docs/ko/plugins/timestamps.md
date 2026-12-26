---
title: "Timestamps"
description: "Kysera용 자동 타임스탬프 관리 플러그인"
slug: "/ko/docs/plugins/timestamps"
locale: "ko"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Timestamps 플러그인 {#timestamps-plugin}

엔티티의 `created_at` 및 `updated_at` 타임스탬프를 자동으로 관리합니다. 이 플러그인은 **리포지토리 수준 플러그인**으로, `extendRepository()`를 통해 리포지토리 쓰기 메서드를 래핑하여 동작하며 쿼리 인터셉터가 없습니다. 따라서 executor에서 직접 실행하거나 DAL 쿼리를 통해 수행하는 쓰기 작업에는 타임스탬프가 적용되지 **않습니다**.

## 설치 {#installation}

```bash
npm install @kysera/timestamps
```

## 기본 사용법 {#basic-usage}

### Repository 패턴과 함께 사용하기 {#with-repository-pattern}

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

### Executor 및 DAL 쓰기에는 타임스탬프가 적용되지 않음 {#executor-and-dal-writes-are-not-timestamped}

이 플러그인에는 `interceptQuery` 훅이 없으며 리포지토리만 확장합니다. Executor에서 직접 실행하거나 DAL 쿼리로 수행한 insert는 변경 없이 그대로 전달됩니다:

```typescript
import { createExecutor } from '@kysera/executor'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [timestampsPlugin()])

// NOT timestamped — the plugin never sees this query
const post = await executor
  .insertInto('posts')
  .values({ title: 'Hello World', content: 'My first post' })
  .returningAll()
  .executeTakeFirst()
// post.created_at is NULL (or whatever your schema default provides)
```

자동 타임스탬프를 적용하려면 쓰기 작업을 리포지토리를 통해 라우팅하세요:

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

Executor/DAL 쓰기 작업의 경우에는 컬럼 값을 직접 설정하거나 데이터베이스 기본값(`DEFAULT CURRENT_TIMESTAMP`)을 활용하세요.

## 설정 {#configuration}

```typescript
interface TimestampsOptions {
  createdAtColumn?: string // Default: 'created_at'
  updatedAtColumn?: string // Default: 'updated_at'
  setUpdatedAtOnInsert?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getTimestamp?: () => Date | string | number
  dateFormat?: 'iso' | 'unix' | 'date' // Default: 'iso'
  primaryKeyColumn?: string // Default: 'id' (touch, touchMany, updateMany, createMany fallback)
  logger?: KyseraLogger
}
```

### 기본 키 컬럼 지원 {#primary-key-column-support}

ID 기반 필터링을 사용하는 모든 메서드는 `primaryKeyColumn` 설정 옵션을 따릅니다:

| 메서드 | `primaryKeyColumn` 사용 여부 | 비고 |
| --- | --- | --- |
| `create()` | 해당 없음 | ID 기반 필터링 없음 |
| `update()` | 해당 없음 | ID 기반 필터링 없음 |
| `touch(id)` | ✅ 사용 | 설정된 기본 키 사용 |
| `updateMany(ids)` | ✅ 사용 | 설정된 기본 키 사용 |
| `touchMany(ids)` | ✅ 사용 | 설정된 기본 키 사용 |
| `createMany()` | ✅ MySQL/MSSQL에서 사용 | 폴백 시 기본 키로 삽입된 행을 조회 |

:::tip{title="UUID 기본 키"}
UUID 또는 사용자 지정 기본 키가 있는 테이블의 경우 `primaryKeyColumn`을 설정하세요:

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### 설정 예제 {#configuration-examples}

```typescript
// Custom column names
timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps
timestampsPlugin({
  dateFormat: 'unix',
  getTimestamp: () => Date.now()
})

// Only specific tables
timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Custom timestamp source
timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Custom primary key (affects all ID-based operations)
timestampsPlugin({
  primaryKeyColumn: 'user_id' // touch(), updateMany(), touchMany() will all use user_id
})
```

## 추가된 메서드 {#added-methods}

아래 메서드 외에도 이 플러그인은 기본 리포지토리의 `create()`, `update()`, `bulkCreate()`, `bulkUpdate()` 메서드가 존재하는 경우 이를 투명하게 래핑하므로, 단일 행 쓰기와 대량 쓰기 모두 별도의 호출 없이 동일한 타임스탬프가 자동으로 주입됩니다.

### 날짜 범위 쿼리 {#date-range-queries}

| 메서드 | 설명 |
| --- | --- |
| `findCreatedAfter(date)` | 지정한 날짜 이후에 생성된 레코드 조회 |
| `findCreatedBefore(date)` | 지정한 날짜 이전에 생성된 레코드 조회 |
| `findCreatedBetween(start, end)` | 지정한 기간 내에 생성된 레코드 조회 |
| `findUpdatedAfter(date)` | 지정한 날짜 이후에 수정된 레코드 조회 |

### 최근 레코드 {#recent-records}

| 메서드 | 설명 |
| --- | --- |
| `findRecentlyCreated(limit?)` | 가장 최근에 생성된 레코드 조회 (기본값: 10) |
| `findRecentlyUpdated(limit?)` | 가장 최근에 수정된 레코드 조회 (기본값: 10) |

### 일괄 작업 {#batch-operations}

| 메서드 | 설명 | 반환값 |
| --- | --- | --- |
| `createMany(inputs)` | 자동 타임스탬프와 함께 일괄 생성 | `T[]` |
| `updateMany(ids, input)` | 자동 타임스탬프와 함께 일괄 수정 | `T[]` |
| `touchMany(ids)` | 타임스탬프만 일괄 갱신 | `void` |

### 유틸리티 {#utilities}

| 메서드 | 설명 | 반환값 |
| --- | --- | --- |
| `touch(id)` | `updated_at`만 갱신 | `void` |
| `createWithoutTimestamps(input)` | 플러그인을 우회하여 생성 | `T` |
| `updateWithoutTimestamp(id, input)` | 플러그인을 우회하여 수정 | `T` |
| `getTimestampColumns()` | 컬럼 이름 가져오기 | `{ createdAt: string; updatedAt: string }` |

## 사용 예제 {#usage-examples}

### 최근 레코드 {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### 날짜 범위 쿼리 {#date-range-queries-1}

```typescript
// Posts from last week
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)

// Posts in date range
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')

// Recently modified posts
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Touch (마지막 활동 추적) {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### 일괄 작업 {#batch-operations-1}

```typescript
// Create many with automatic timestamps
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])

// Update many - respects primaryKeyColumn configuration, returns updated records
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })

// Touch many - respects primaryKeyColumn configuration
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### 타임스탬프 우회 {#bypassing-timestamps}

```typescript
// Create without automatic timestamps
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})

// Update without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

## 데이터베이스 호환성 {#database-compatibility}

Timestamps 플러그인은 INSERT 작업 후 레코드를 반환하는 방식에서의 데이터베이스별 차이를 자동으로 처리합니다:

### RETURNING 절 지원 {#returning-clause-support}

| 데이터베이스 | RETURNING 지원 | 동작 방식 |
| --- | --- | --- |
| PostgreSQL | ✅ 완전 지원 | 단일 `INSERT ... RETURNING *` |
| SQLite | ✅ 3.35+ | 단일 `INSERT ... RETURNING *` |
| MySQL | ❌ 미지원 | 행별 삽입 후 조회 폴백 |
| MSSQL | ❌ 미사용 | 행별 삽입 후 조회 폴백 (플러그인이 OUTPUT 절을 사용하지 않음) |

### 폴백 동작 방식 {#how-the-fallback-works}

`RETURNING`을 지원하지 않는 방언(MySQL, MSSQL)에서는 `createMany()`가 행을 **한 번에 하나씩** 삽입하고 기본 키로 각 삽입된 행을 다시 조회하는 방식으로 폴백합니다:

```typescript
// PostgreSQL/SQLite: single bulk query with RETURNING
const rows = await db.insertInto('posts').values(allRows).returningAll().execute()

// MySQL/MSSQL fallback: two queries PER ROW (2N total)
for (const item of allRows) {
  const result = await db.insertInto('posts').values(item).executeTakeFirst()
  // Fetch by insertId (auto-increment PKs) or by the PK value from the input
  const row = await db
    .selectFrom('posts')
    .selectAll()
    .where('id', '=', Number(result.insertId))
    .executeTakeFirst()
}
```

**성능에 미치는 영향:**
- MySQL/MSSQL: `createMany()`가 행당 2개의 쿼리(삽입 + 조회)를 실행 — N개 행에 대해 2N회 왕복
- PostgreSQL/SQLite: `createMany()`가 `RETURNING`을 포함한 단일 대량 INSERT로 실행
- 처리량이 높은 MySQL/MSSQL 환경에서는 타임스탬프에 데이터베이스 기본값 사용을 고려하세요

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

## 성능 {#performance}

Timestamps 플러그인은 최소한의 오버헤드만 추가합니다:

| 작업 | 오버헤드 |
| --- | --- |
| create | +0.1ms |
| update | +0.1ms |
| findRecentlyCreated | +0.2ms |
| createMany (PostgreSQL/SQLite) | RETURNING을 포함한 단일 대량 INSERT |
| createMany (MySQL/MSSQL) | 행당 2개 쿼리 (삽입 + 기본 키로 조회) |

## 스키마 검증 (선택 사항) {#schema-validation-optional}

플러그인 설정은 `/schema` 서브패스를 통해 Zod로 검증할 수 있습니다:

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
기본 `@kysera/timestamps` 패키지는 Zod가 설치되어 있지 않아도 동작합니다. 런타임 검증이 필요한 경우에만 `/schema`에서 import하세요.
:::

## 모범 사례 {#best-practices}

### 1. 타임스탬프 컬럼 인덱싱 {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. 활동 추적에 활용 {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. 다른 플러그인과 결합 {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

## 참고 항목 {#see-also}

- [@kysera/timestamps API 레퍼런스](/ko/docs/api/timestamps)
- [Audit 플러그인 가이드](/ko/docs/plugins/audit)
