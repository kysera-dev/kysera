---
title: "블로그 애플리케이션"
description: "Kysera를 활용한 기본 CRUD 예제"
slug: "/ko/docs/examples/blog-app"
locale: "ko"
canonicalId: "examples/blog-app"
canonicalSha256: "3b20c4ae5bd5bcb0"
---

# 블로그 애플리케이션 {#blog-application}

블로그 플랫폼을 위한 핵심 Kysera 패턴을 보여주는 기초 예제입니다.

## 주요 기능 {#features}

- Zod 검증을 적용한 Repository 패턴
- 복원 기능을 포함한 소프트 삭제(soft delete)
- 페이지네이션 (오프셋 및 커서 기반)
- 헬스 체크 통합
- 트랜잭션 관리
- 오류 처리

## 데이터베이스 스키마 {#database-schema}

blog-app은 SQL `CREATE TABLE` 문 대신 스키마 정의를 위해 TypeScript 타입을 사용합니다:

```typescript
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    published: boolean // Note: boolean, not status enum
    created_at: Generated<Date>
    updated_at: Date | null
    deleted_at: Date | null
  }
  comments: {
    id: Generated<number>
    post_id: number
    user_id: number
    content: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

## 데이터베이스 연결 {#database-connection}

이 예제는 프로덕션 환경에 적합한 데이터베이스 설정을 위해 `@kysera/infra`와 `@kysera/debug`를 사용합니다:

```typescript example
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { gracefulShutdown, createMetricsPool } from '@kysera/infra'
import { withDebug } from '@kysera/debug'
import type { Database } from './schema.js'

// Create base pool
const basePool = new Pool({
  connectionString: process.env['DATABASE_URL'] || 'postgresql://localhost/blog_example',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
})

// Wrap pool with metrics (for health checks)
export const pool = createMetricsPool(basePool)

// Create Kysely instance
const baseDb = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: basePool }),
  log: process.env['NODE_ENV'] === 'development' ? ['query', 'error'] : ['error']
})

// Add debug wrapper in development
export const db = withDebug(baseDb, {
  logQuery: process.env['NODE_ENV'] === 'development',
  logParams: false,
  slowQueryThreshold: 100,
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms):`, sql)
  }
})
```

### 대안: 플러그인 사용 {#alternative-with-plugins}

자동 소프트 삭제 필터링 및 기타 플러그인 기능을 사용하려면 다음과 같이 설정합니다:

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
export const executor = await createExecutor(db, [softDeletePlugin()])

// Use executor instead of db in repositories
const userRepo = createUserRepository(executor)

// Queries automatically filter deleted records
const users = await userRepo.findAll() // WHERE deleted_at IS NULL applied automatically
```

## 리포지토리 구현 {#repository-implementation}

이 예제는 명시적인 Kysely 쿼리를 사용하는 **직접 작성한 리포지토리(hand-rolled repositories)**를 보여줍니다. 여기서는 수동 소프트 삭제 필터링을 보여주지만, 아래의 대안 패턴처럼 플러그인을 사용해 자동 필터링을 적용할 수도 있습니다:

### 사용자 리포지토리 {#user-repository}

```typescript example
import type { Selectable } from 'kysely'
import { z } from 'zod'
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'

// Domain types
export type User = Selectable<UsersTable>

// Validation schemas
export const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string().min(1).max(100),
  created_at: z.date(),
  deleted_at: z.date().nullable()
})

export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Mapper function
function mapUserRow(row: Selectable<UsersTable>): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    created_at: row.created_at,
    deleted_at: row.deleted_at
  }
}

// Repository function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .where('deleted_at', 'is', null) // Manual soft-delete filtering
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findByEmail(email: string): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .where('deleted_at', 'is', null)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        .where('deleted_at', 'is', null)
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          deleted_at: null
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      const row = await executor
        .updateTable('users')
        .set(validated)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

### 대안 패턴: 플러그인 사용 {#alternative-pattern-with-plugins}

`@kysera/executor`를 사용한 자동 소프트 삭제 필터링:

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Executor } from '@kysera/core'
import { z } from 'zod'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository function (no manual deleted_at filtering needed)
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        // No manual deleted_at filter needed!
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        // No manual deleted_at filter needed!
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    // Soft delete and restore still implemented manually
    // (plugin only provides filtering, not extension methods)
    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

**주요 장점:**

- 모든 SELECT 쿼리에 `deleted_at IS NULL` 필터링 자동 적용
- 새 쿼리에서 필터를 누락할 위험 제거
- 모든 쿼리에 걸쳐 일관된 동작 보장
- 내부 쿼리를 위해 `getRawDb(executor)`를 통해 원시 db에 여전히 접근 가능

## CLI 사용법 {#cli-usage}

blog-app은 **CLI 데모**입니다. 이 독립 실행형 변형은 소프트 삭제 플러그인이 적용된 리포지토리를 사용합니다. CLI의 전용 데이터베이스 인스턴스를 `main`에 전달하면, 종료 시 해당 인스턴스를 닫습니다.

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { paginate } from '@kysera/core'
import { checkDatabaseHealth } from '@kysera/infra'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}

async function main(db: Kysely<Database>, pool?: Parameters<typeof checkDatabaseHealth>[1]) {
  try {
    const health = await checkDatabaseHealth(db, pool)
    console.log('Database health:', health)
    const orm = await createORM(db, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<Awaited<ReturnType<typeof base.create>>>

    const user = await users.create({ email: 'john@example.com', name: 'John Doe' })
    const found = await db.selectFrom('users').selectAll()
      .where('email', '=', user.email).where('deleted_at', 'is', null).executeTakeFirstOrThrow()
    console.log('Updated:', await users.update(found.id, { name: 'John Updated' }))

    const query = db.selectFrom('users').selectAll().where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc').orderBy('id', 'desc')
    console.log('Page:', await paginate(query, { page: 1, limit: 10 }))

    await users.softDelete(found.id)
    console.log('After soft delete:', await users.findById(found.id)) // null
    await users.restore(found.id)
    console.log('After restore:', await users.findById(found.id))
  } finally {
    await db.destroy()
  }
}
```

## 주요 시연 패턴 {#key-patterns-demonstrated}

1. **직접 작성한 리포지토리** - 래퍼 추상화 없이 직접 Kysely 쿼리 작성
2. **팩토리 패턴** - 손쉬운 의존성 주입을 위한 `createUserRepository(executor)`
3. **수동 소프트 삭제** - 쿼리 내 명시적인 `deleted_at` 필터링
4. **Zod 검증** - `.parse()`를 사용한 타입 안전한 입출력 검증
5. **매퍼 함수** - 데이터베이스 행(row)을 도메인 타입으로 변환하는 데이터 매핑 분리
6. **환경 인식 검증** - 개발 환경 전용 데이터베이스 결과 검증
7. **페이지네이션** - `@kysera/core`의 `paginate()`를 사용한 내장 오프셋 페이지네이션
8. **헬스 체크** - `@kysera/infra`의 `checkDatabaseHealth()`를 통한 프로덕션 수준 모니터링
9. **디버그 계측** - `@kysera/debug`를 통한 쿼리 로깅 및 성능 추적
10. **우아한 종료** - `@kysera/infra`를 통한 올바른 연결 정리

## 예제 실행하기 {#running-the-example}

실행 가능한 전체 애플리케이션은 저장소의
[examples/blog-app](https://github.com/kysera-dev/kysera/tree/main/examples/blog-app)에 있습니다.

```bash
# Install dependencies
pnpm install

# Set up PostgreSQL database
createdb blog_example
export DATABASE_URL="postgresql://localhost/blog_example"

# Create tables
pnpm migrate

# Build the example
pnpm build

# Run the CLI demonstration
pnpm start
```

이 예제는 다음 작업을 순서대로 수행합니다:

1. 데이터베이스 헬스 체크
2. 사용자 생성
3. 이메일로 사용자 조회
4. 사용자 수정
5. 페이지네이션으로 사용자 목록 조회
6. 사용자 소프트 삭제 및 복원

## 프로젝트 구조 {#project-structure}

```text
blog-app/
├── src/
│   ├── db/
│   │   ├── connection.ts    # Database connection with metrics
│   │   ├── schema.ts        # TypeScript schema definitions
│   │   ├── migrations.ts    # Migration functions
│   │   └── migrate.ts       # Migration runner
│   ├── repositories/
│   │   └── user.repository.ts  # User repository implementation
│   └── index.ts             # Main CLI runner
├── package.json
└── tsconfig.json
```

## 기존 ORM과 무엇이 다른가요? {#whats-different-from-traditional-orms}

Kysera는 전통적인 ORM이 아닙니다. 엔티티 매핑, Unit of Work, Identity Map을 갖춘 ORM과 달리 Kysera는 다음을 제공합니다:

- **마법 같은 암묵적 동작 없음** - 자동 생성 메서드가 아닌 명시적인 Kysely 쿼리
- **타입 안전성** - 데코레이터 없이 완전한 TypeScript 타입 추론
- **수동 제어** - 쿼리는 직접 작성하고, Kysera는 유틸리티를 제공
- **경량성** - 런타임 오버헤드 없이 타입 안전한 헬퍼만 제공
- **유연성** - 필요한 만큼만 선택적으로 사용 가능
