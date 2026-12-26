---
title: "아키텍처"
description: "Kysera의 아키텍처 설계와 패턴 이해하기"
slug: "/ko/docs/core-concepts/architecture"
locale: "ko"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# 아키텍처 {#architecture}


Kysera는 유연성, 타입 안전성, 그리고 프로덕션 환경에 대한 준비성을 갖추도록 설계된 모듈형 계층 아키텍처를 따릅니다. 이 아키텍처는 세 가지 핵심 계층인 **Core Utilities** → **Executor (기반 계층)** → **Data Access Patterns (DAL/Repository)** 위에 구축됩니다.

## 설계 원칙 {#design-principles}

### 1. 최소한의 코어, 모든 기능의 선택적 구성 {#1-minimal-core-optional-everything}

코어 패키지는 의도적으로 최소 크기(~8KB)로 유지됩니다:

- 오류 처리 및 오류 코드
- 페이지네이션 헬퍼 (오프셋 및 커서 기반)
- 타입 정의 (`Executor`, `Timestamps` 등)
- 로거 인터페이스

인프라 유틸리티(상태 확인, 재시도, 디버그, 테스팅)는 별도의 선택적(opt-in) 패키지입니다:

- `@kysera/infra` - 상태 확인(Health check), 재시도(Retry), 서킷 브레이커(Circuit breaker), 정상 종료(Shutdown)
- `@kysera/debug` - 쿼리 로깅, 프로파일링, SQL 포맷팅
- `@kysera/testing` - 테스트 유틸리티 (트랜잭션 롤백, 팩토리)

그 외 모든 기능(리포지토리 패턴, 플러그인)은 선택 사항이며 트리 셰이킹(tree-shaking)이 가능합니다.

### 2. 최소한의 외부 의존성 {#2-minimal-external-dependencies}

코어 패키지는 최소한의 런타임 의존성만 가집니다:

- `@kysera/executor`는 런타임 의존성이 전혀 없습니다 (`kysely`만 피어 의존성으로 요구)
- `@kysera/core`는 `@kysera/executor`를 의존성으로 나열하지만 타입만 가져옵니다
- 다른 모든 코어 패키지는 내부 Kysera 패키지에만 의존합니다

```json
{
  "dependencies": {
    "@kysera/executor": "workspace:*"
  },
  "peerDependencies": {
    "kysely": ">=0.29.0"
  }
}
```

이를 통해 다음을 보장합니다:

- 최소화된 보안 공격 표면
- 전이적 의존성으로 인한 비대화 방지
- 코드 실행에 대한 완전한 제어
- 트리 셰이킹 가능한 내보내기

### 3. ESM 전용 아키텍처 {#3-esm-only-architecture}

Kysera는 최신 환경을 위해 ESM 전용으로 제공됩니다:

```json
{
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  }
}
```

장점:

- 더 빠른 모듈 로딩
- 향상된 트리 셰이킹
- Deno 및 Bun 호환
- CommonJS 오버헤드 없음

### 4. TypeScript Strict 모드 {#4-typescript-strict-mode}

모든 패키지는 가장 엄격한 TypeScript 설정을 사용합니다:

```json
{
  "compilerOptions": {
    "strict": true,
    "strictNullChecks": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true
  }
}
```

## 3계층 아키텍처 {#3-layer-architecture}

최신 아키텍처는 **@kysera/executor**를 기반 계층으로 사용합니다:

```mermaid
flowchart TB
    app(["User Application"])

    subgraph patterns["Layer 3 · Data access patterns — choose your style"]
        repo["@kysera/repository<br/>CRUD · validation · plugin extensions"]
        dal["@kysera/dal<br/>functional queries · type inference"]
    end

    subgraph plugins["Plugin layer"]
        direction LR
        sd["soft-delete"]
        au["audit"]
        ts["timestamps"]
        rlsp["rls"]
    end

    executor["Layer 2 · Foundation — @kysera/executor<br/>query interception · transaction propagation · plugin validation"]

    subgraph support["Layers 1 and 1.5 · Utility packages"]
        core["@kysera/core<br/>errors · pagination · types · logger"]
        infra["@kysera/infra<br/>health · retry"]
        dbg["@kysera/debug<br/>logging · profiling"]
        tst["@kysera/testing<br/>factories · isolation"]
    end

    kysely["Layer 0 · Kysely<br/>type-safe SQL query builder"]

    subgraph drivers["Database drivers"]
        direction LR
        pg["PostgreSQL"]
        my["MySQL"]
        sq["SQLite"]
        ms["MSSQL"]
    end

    app --> patterns
    patterns --> executor
    plugins -. "register · intercept every query" .-> executor
    patterns -. "uses" .-> core
    executor --> kysely
    kysely --> drivers
```

실선은 쿼리 경로를 나타냅니다. 애플리케이션이 리포지토리 또는 DAL 쿼리를 호출하면, executor가 등록된 플러그인을 쿼리 빌더에 적용하고, 최종 SQL이 Kysely를 통해 데이터베이스에서 실행됩니다. 다이어그램에 함축된 세부 사항은 다음과 같습니다:

- **플러그인**은 executor에 한 번 등록되면(`createExecutor(db, [...])`), 어떤 데이터 접근 패턴에서 실행되었는지와 무관하게 이후 모든 쿼리를 인터셉트합니다.
- **@kysera/executor**는 런타임 의존성이 전혀 없는 약 8KB 크기이며, `KyseraExecutor` 타입이 `Kysely<DB>`를 확장하므로 Kysely 인스턴스가 필요한 곳 어디에나 바로 사용할 수 있습니다.
- **유틸리티 패키지**는 쿼리 경로 내부가 아닌 스택 옆에 위치합니다. `@kysera/core`(~8KB)는 패턴 및 플러그인 패키지의 런타임 의존성인 반면, `@kysera/infra`, `@kysera/debug`, `@kysera/testing`은 선택적이며 다른 어떤 패키지에서도 의존하지 않습니다.

### 의존성 흐름 {#dependency-flow}

화살표는 한 패키지가 의존하는 대상을 가리킵니다:

```mermaid
flowchart TD
    repository["@kysera/repository"]
    dal["@kysera/dal"]
    plugins["Plugins<br/>soft-delete · audit · rls · timestamps"]
    core["@kysera/core"]
    executor["@kysera/executor<br/>0 runtime deps · kysely as peer"]

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    plugins --> core
    plugins -. "required peer" .-> executor
    core -. "type-only import" .-> executor
```

두 가지 연결은 참고할 만합니다. `@kysera/core`는 `@kysera/executor`를 의존성으로 명시하지만 타입만 임포트하므로 코어 번들에는 executor 코드가 포함되지 않습니다. 또한 `@kysera/audit`, `@kysera/rls`, `@kysera/timestamps`는 리포지토리 확장을 위해 `@kysera/repository`를 피어 의존성으로 추가 선언하는 반면, `@kysera/soft-delete`는 이를 필요로 하지 않습니다.

## 리포지토리 팩토리 패턴 {#repository-factory-pattern}

팩토리 패턴은 깔끔한 의존성 주입을 가능하게 합니다:

```typescript standalone
import { createSimpleRepository, type Executor } from '@kysera/repository'
import type { Generated, Selectable } from 'kysely'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: Generated<number> }
  posts: { id: number; user_id: number; title: string }
}
type User = Selectable<Database['users']>

// Factory function - creates repository with injected executor
function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()
      return row ?? null
    },
    async create(input: CreateUserInput): Promise<User> {
      return executor.insertInto('users').values(input).returningAll().executeTakeFirstOrThrow()
    }
  }
}

// Factory of factories - creates all repositories
function createRepositories(executor: Executor<Database>) {
  return {
    users: createUserRepository(executor),
    posts: createSimpleRepository<Database, 'posts', Database['posts']>(executor, 'posts', row => row)
  } as const
}
```

## 플러그인 아키텍처 {#plugin-architecture}

플러그인은 `@kysera/executor` 기반 계층을 통해 기능을 확장합니다:

### Executor를 통한 플러그인 흐름 {#plugin-flow-through-executor}

```mermaid
flowchart TB
    subgraph setup["Setup — runs once"]
        create["createExecutor(db, [softDeletePlugin(), rlsPlugin()])"]
        validate["Plugin validation<br/>conflicts · dependencies · circular deps"]
        ready["KyseraExecutor created"]
        create --> validate --> ready
    end

    subgraph perquery["Every query"]
        runq["executor.selectFrom('users').execute()"]
        intercept["Query interception<br/>plugins modify the builder"]
        sql["Final query<br/>WHERE deleted_at IS NULL AND tenant_id = ?"]
        runq --> intercept --> sql
    end

    ready --> runq
    sql --> db[(Database)]
```

### 1. 쿼리 인터셉터 (Repository 및 DAL 모두에서 동작) {#1-query-interceptors-work-with-both-repository--dal}

executor를 통해 실행 전에 쿼리를 수정합니다:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      // Qualify with the alias when the table reference has one
      // ('users as u' exposes only 'u' as correlation name)
      return qb.where(`${context.alias ?? context.table}.deleted_at`, 'is', null)
    }
    return qb
  }
}

// Automatic application through executor
const executor = await createExecutor(db, [softDeletePlugin()])
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL
```

### 2. 리포지토리 확장 (Repository 전용) {#2-repository-extensions-work-with-repository-only}

리포지토리에 새 메서드를 추가합니다:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  extendRepository(repo) {
    return {
      ...repo,
      async softDelete(id: number) {
        return repo.executor
          .updateTable(repo.tableName)
          .set({ deleted_at: new Date() })
          .where('id', '=', id)
          .execute()
      },
      async restore(id: number) { /* ... */ }
    }
  }
}

// Usage
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Extension method
```

## 성능 특성 {#performance-characteristics}

| 패키지            | 크기        | 오버헤드                  | 의존성 |
| ------------------ | ----------- | ------------------------- | ------------ |
| @kysera/core       | ~8KB        | 최소                   | executor     |
| @kysera/executor   | ~8KB        | &lt;0.1ms (인터셉터 없음)  | 0            |
|                    |             | &lt;0.2ms (인터셉터 포함)| (kysely 피어)|
| @kysera/repository | ~22KB       | 쿼리당 &lt;0.3ms          | executor, dal, core|
| @kysera/dal        | ~4KB        | 쿼리당 &lt;0.2ms          | executor, core|
| @kysera/infra      | ~12KB       | 쿼리당 &lt;0.2ms          | core         |
| @kysera/debug      | ~5KB        | 쿼리당 &lt;0.1ms          | core         |
| @kysera/testing    | ~6KB        | 개발 전용                  | core         |
| 플러그인            | 각 4-12KB | 쿼리당 &lt;0.1ms          | executor, core|

### 벤치마크 {#benchmarks}

- 커서 페이지네이션: 초당 72K 쿼리
- 디버그 플러그인: 메모리 관리를 포함하여 초당 18K 쿼리
- 커서 인코딩: 초당 4-5M 연산
