---
title: "소개"
description: "Kysely를 위한 타입 안전한 리포지토리, 함수형 쿼리 및 플러그인"
slug: "/ko/docs/introduction"
locale: "ko"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

단일 Kysely 실행기(executor)를 공유하면서 검증된 쓰기에는 리포지토리를, 읽기에는 함수형 쿼리를 사용하세요.

## Kysera란 무엇인가요? {#what-is-kysera}

Kysera는 [Kysely](https://kysely.dev)를 기반으로 구축되었습니다. 테이블 타입을 정의하고 사용할 리포지토리, 쿼리 및 플러그인을 선택할 수 있습니다. Kysera는 엔티티 추적, 지연 로딩(lazy loading) 및 트랜잭션 경계 관리를 애플리케이션에 맡깁니다.

- **통합 실행 계층**(`@kysera/executor`) - 모든 쿼리 패턴 전반에서 플러그인 인터셉션을 위한 기반
- **리포지토리 패턴** - 검증 라이브러리에 종속되지 않는 설계(Zod, Valibot, TypeBox 또는 네이티브)
- **함수형 DAL** - 타입이 추론되는 쿼리와 컨텍스트 기반 트랜잭션 제공
- **플러그인 시스템** - 소프트 삭제, 감사(audit), 타임스탬프 및 RLS를 위한 공유 쿼리 인터셉터와 리포지토리 전용 확장 제공
- **인프라 유틸리티**(헬스 체크, 재시도, 서킷 브레이커) - 선택적(opt-in) 패키지로 제공
- **외부 의존성 제로** - 코어 패키지 기준
- **완벽한 TypeScript 지원** - strict 모드 지원
- **크로스 런타임 호환성** - Node.js >=22.0.0, Bun >=1.0.0, Deno(실험적)

## 철학 {#philosophy}

> "최소로 시작해 필요에 따라 확장하며, 투명함을 유지합니다."

### 핵심 원칙 {#core-principles}

1. **최소한의 코어, 모든 것은 선택 사항**
   - 코어는 필수 유틸리티(~8KB)만 포함합니다: 오류, 페이지네이션, 타입, 로거
   - 인프라(헬스 체크, 재시도, 종료 처리)는 별도의 선택적 패키지입니다
   - 리포지토리 패턴은 선택 사항입니다
   - 모든 기능은 선택적 플러그인으로 제공됩니다
   - 트리 셰이킹(tree-shaking)이 가능한 ESM 아키텍처

2. **암묵적보다 명시적**
   - 모든 작업을 추적할 수 있습니다
   - 숨겨진 컨텍스트 전파가 없습니다
   - 트랜잭션 경계가 명확합니다
   - 자동화된 암묵적 동작이 없습니다

3. **검증 라이브러리 독립적인 설계**
   - 어떤 검증 라이브러리든 사용 가능: Zod, Valibot, TypeBox 또는 미사용
   - 라이브러리 독립성을 위한 `ValidationSchema` 어댑터 인터페이스
   - 기존 Zod 스키마와의 하위 호환성 유지

4. **이중 API 접근 방식**
   - **리포지토리 패턴**: 구조화된 접근을 위한 검증 기반 CRUD 작업
   - **함수형 DAL**: 복잡한 작업을 위한 컨텍스트 전달 기반의 타입 추론 쿼리

5. **프로덕션 우선 설계**
   - `@kysera/infra`를 통한 헬스 체크(선택 사항)
   - 우아한 종료(Graceful shutdown) 지원
   - 서킷 브레이커 및 재시도 로직
   - 포괄적인 오류 처리

## 패키지 개요 {#package-overview}

### 코어 패키지 {#core-packages}

| 패키지                                      | 설명                                      | 크기  |
| ------------------------------------------ | ----------------------------------------- | ----- |
| [@kysera/core](/ko/docs/api/core)             | 오류 처리, 페이지네이션, 타입, 로거       | ~8KB  |
| [@kysera/executor](/ko/docs/api/executor)     | 통합 실행 계층(플러그인 기반)             | ~9KB  |
| [@kysera/repository](/ko/docs/api/repository) | 검증 어댑터가 포함된 리포지토리 패턴       | ~22KB |
| [@kysera/dal](/ko/docs/api/dal)               | 함수형 데이터 액세스 계층(DAL)            | ~4KB  |

### 인프라 패키지(선택 사항) {#infrastructure-packages-opt-in}

| 패키지                                      | 설명                                           | 크기  |
| ------------------------------------------ | ---------------------------------------------- | ----- |
| [@kysera/dialects](/ko/docs/api/dialects)     | 데이터베이스 어댑터 및 스키마 인트로스펙션      | ~22KB |
| [@kysera/infra](/ko/docs/api/infra)           | 헬스 체크, 재시도, 서킷 브레이커, 종료 처리    | ~12KB |
| [@kysera/debug](/ko/docs/api/debug)           | 쿼리 로깅, 프로파일링, SQL 포맷팅              | ~5KB  |
| [@kysera/testing](/ko/docs/api/testing)       | 테스트 유틸리티(트랜잭션 롤백, 팩토리)         | ~6KB  |
| [@kysera/migrations](/ko/docs/api/migrations) | 드라이 런(dry-run)을 지원하는 마이그레이션 시스템 | ~14KB |

### 플러그인 {#plugins}

| 패키지                                             | 설명                     | 크기  |
| ------------------------------------------------ | ------------------------ | ----- |
| [@kysera/soft-delete](/ko/docs/plugins/soft-delete) | 소프트 삭제 플러그인      | ~4KB  |
| [@kysera/audit](/ko/docs/plugins/audit)             | 감사 로깅 플러그인        | ~11KB |
| [@kysera/timestamps](/ko/docs/plugins/timestamps)   | 자동 타임스탬프 플러그인   | ~4KB  |
| [@kysera/rls](/ko/docs/plugins/rls)                 | 행 수준 보안(RLS) 플러그인 | ~53KB |

## 아키텍처 {#architecture}

```
Layer 5: Plugins (@kysera/soft-delete, @kysera/audit, @kysera/timestamps, @kysera/rls)
         ↓
Layer 4: Data Access (@kysera/repository OR @kysera/dal - choose your style)
         ↓
Layer 3: Unified Execution (@kysera/executor - plugin interception foundation)
         ↓
Layer 2: Infrastructure (@kysera/infra, @kysera/debug, @kysera/testing - opt-in)
         ↓
Layer 1: Core Utilities (@kysera/core - minimal)
         ↓
Layer 0: Kysely Foundation (Direct usage, no wrapper)
```

## 빠른 예제 {#quick-example}

### 플러그인을 사용한 리포지토리 패턴 {#repository-pattern-with-plugins}

```typescript
import { Kysely, PostgresDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

// Define schema
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}

// Create connection
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) })
})

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin(),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Keep the timestamp fields injected by the plugin during validation.
const userSchema = z.object({
  email: z.email(),
  name: z.string(),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>

// Use repository - plugins apply automatically
const user = await userRepo.create({ email: 'john@example.com', name: 'John' })
// created_at, updated_at set automatically by timestampsPlugin

await userRepo.softDelete(user.id)  // Sets deleted_at instead of hard delete
const activeUsers = await userRepo.findAll()  // Automatically excludes soft-deleted
```

### 플러그인을 사용한 함수형 DAL {#functional-dal-with-plugins}

```typescript
import { createQuery, createContext, withTransaction, type DbContext } from '@kysera/dal'

// Define queries
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Create context with executor (plugins apply automatically)
const ctx = createContext(executor)

// Queries automatically filtered by soft-delete plugin
const visibleUser = await getUser(ctx, 1)  // undefined if missing or soft-deleted
const users = await listActiveUsers(ctx)  // Excludes soft-deleted records

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  const user = await getUser(txCtx, 1)
  // All queries in transaction have plugin filters
})
```

## 요구 사항 {#requirements}

- **런타임**: Node.js >=22.0.0, Bun >=1.0.0 또는 Deno(실험적)
- **TypeScript**: ^6.0.3 (최상의 타입 추론을 위해 권장)
- **Kysely**: >=0.29.0 (피어 의존성)
- **리포지토리 검증**은 선택 사항입니다. Zod ^4.3.6, Valibot, TypeBox 또는 커스텀 어댑터를 사용하세요. `@kysera/migrations`에는 Zod ^4.3.6이 필요합니다.
- **모듈 시스템**: ESM 전용(CommonJS 미지원)

## 데이터베이스 지원 {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## 다음 단계 {#next-steps}

- [시작하기](/ko/docs/getting-started) - 5분 빠른 설정 가이드
- [핵심 개념](/ko/docs/core-concepts/overview) - 아키텍처 이해하기
- [API 레퍼런스](/ko/docs/api/overview) - 모든 패키지 둘러보기
- [CLI](/ko/docs/cli/overview) - 프로젝트 초기화 및 마이그레이션 실행
