---
title: "예제 개요"
description: "프로덕션 수준의 예제 애플리케이션"
slug: "/ko/docs/examples/overview"
locale: "ko"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# 예제 {#examples}

Kysera 패턴을 보여주는 프로덕션 수준의 예제 애플리케이션입니다.

:::info{title="문서와 소스 코드의 차이"}
이 문서는 플러그인을 포함한 전체 Kysera API를 사용하는 **권장 프로덕션 패턴**을 설명합니다. `/examples/`에 있는 실제 예제 애플리케이션은 **단순화된 데모**이므로 여기에 소개된 모든 기능을 사용하지 않을 수도 있습니다. 프로덕션 애플리케이션을 구축할 때 이 문서를 가이드로 활용하세요.
:::

## 제공되는 예제 {#available-examples}

### [블로그 애플리케이션](/ko/docs/examples/blog-app) {#blog-application}

핵심 Kysera 기능을 보여주는 기초 예제입니다.

**주요 기능:**

- Zod 검증을 결합한 리포지토리 패턴
- 복원 기능을 포함한 소프트 삭제
- 페이지네이션(오프셋 및 커서)
- 헬스 체크 통합
- 트랜잭션 관리

**추천 대상:** 기본 개념 학습, 단순한 CRUD 애플리케이션.

### [이커머스 애플리케이션](/ko/docs/examples/e-commerce) {#e-commerce-application}

프로덕션 이커머스 시스템을 위한 고급 패턴입니다.

**주요 기능:**

- 복잡한 ACID 트랜잭션
- 잠금(locking)을 활용한 재고 관리
- 장바구니 작업
- 주문 수명 주기(상태 머신)
- 재고 검증

**추천 대상:** 트랜잭션과 복잡한 비즈니스 로직 이해.

### [멀티 테넌트 SaaS](/ko/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

엔터프라이즈 멀티 테넌트 아키텍처 패턴입니다.

**주요 기능:**

- 테넌트 격리(구분자 컬럼)
- 자동 테넌트 필터링
- 요청 범위 컨텍스트
- 교차 테넌트 보호
- 테넌트별 감사 로깅

**추천 대상:** SaaS 애플리케이션, 엔터프라이즈 시스템.

## 학습 경로 {#learning-path}

1. **블로그 앱으로 시작** - 리포지토리 패턴, 검증, 기본 CRUD 학습
2. **이커머스로 이동** - 트랜잭션, 상태 머신, 잠금(locking) 이해
3. **멀티 테넌트 탐색** - 테넌트 격리, RLS, 컨텍스트 관리 마스터

## 공통 패턴 {#common-patterns}

### 리포지토리 팩토리 {#repository-factory}

모든 예제는 직접 구현하는 리포지토리 팩토리 패턴을 사용합니다:

```typescript example
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'
import { z } from 'zod'

// Validation schemas
export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Repository factory function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number) {
      // ... implementation
    },
    async create(input: unknown) {
      const validated = CreateUserSchema.parse(input)
      // ... implementation
    }
    // ... other methods
  }
}
```

### 트랜잭션 사용법 {#transaction-usage}

```typescript
await db.transaction().execute(async trx => {
  // Create repositories with transaction executor
  const userRepo = createUserRepository(trx)
  const postRepo = createPostRepository(trx)

  const user = await userRepo.create({
    email: 'user@example.com',
    name: 'John Doe'
  })

  await postRepo.create({
    user_id: user.id,
    title: 'My First Post',
    content: 'Hello World'
  })

  // Both succeed or both fail
})
```

### 검증 전략 {#validation-strategy}

```typescript standalone
import { z } from 'zod'
import type { Generated, Selectable } from 'kysely'

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
type Input = z.infer<typeof CreateUserSchema>
type UsersTable = Input & { id: Generated<number>; created_at: Generated<Date> }
type User = Input & { id: number; createdAt: Date }

// Row mapper for domain types
const mapUserRow = (row: Selectable<UsersTable>): User => ({
  id: row.id,
  email: row.email,
  name: row.name,
  createdAt: row.created_at
})
```

## 예제 실행하기 {#running-examples}

```bash
# Clone repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera

# Install dependencies
pnpm install

# Navigate to example
cd examples/blog-app

# Set up database
createdb blog_example
cp .env.example .env

# Run migrations
pnpm migrate

# Start example
pnpm dev
```
