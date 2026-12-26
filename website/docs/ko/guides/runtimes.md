---
title: "Node.js, Bun 및 Deno"
description: "JavaScript 런타임 전반에서 Kysera 실행하기 — 보장 범위, 테스트 대상 및 런타임별 설정 방법"
slug: "/ko/docs/guides/runtimes"
locale: "ko"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js, Bun 및 Deno {#node-js-bun-and-deno}

Kysera는 세 가지 서버 사이드 JavaScript 런타임을 모두 대상으로 합니다. 이 가이드는 이러한 패키지에서 "크로스 런타임"이 구체적으로 무엇을 의미하는지, 어떤 부분이 런타임에 종속적인지(주로 드라이버), 그리고 각 런타임을 어떻게 부트스트랩하는지 설명합니다.

## 여기서 크로스 런타임의 의미 {#what-cross-runtime-means-here}

- **ESM 전용.** 모든 패키지는 CommonJS 빌드 없이 `"type": "module"`과 함께 ESM exports만 배포합니다.
- **플랫폼 중립적 빌드.** 패키지는 Node 전용 심(shim)이나 CJS 상호운용 코드가 포함되지 않은 순수 최신 ESM으로 번들링되며, 런타임에 종속적인 요소(Node 내장 모듈, 데이터베이스 드라이버)는 번들 외부로 유지됩니다.
- **Kysely는 13개 라이브러리의 피어 의존성(peer dependency)입니다.** 사용하는 데이터베이스용 드라이버와 함께 설치하세요. CLI는 Kysely와 지원 드라이버를 직접 선언합니다.
- **Node 내장 모듈은 최소한으로 사용하며 `node:` 접두사를 붙입니다.** 이는 Node, Bun, Deno 모두에서 해석됩니다:
  - `node:crypto`는 `@kysera/core/cursor-crypto`의 서명된 커서 페이지네이션과 CLI 및 `@kysera/testing`의 공개 키 검증을 지원합니다.
  - `node:async_hooks` — `@kysera/rls`에서 컨텍스트 전파를 위한 `AsyncLocalStorage`에 사용됩니다. 세 런타임 모두에서 지원됩니다.
- **환경이 실제로 다른 곳에서는 런타임 가정이 아닌 런타임 감지**를 사용합니다: 환경 변수용 `getEnv`(아래 참조), 그리고 프로세스 시그널 지원 여부를 확인하고 지원되지 않을 경우 경고와 함께 수동 종료(`createShutdownController`)로 폴백하는 `@kysera/infra`의 종료 헬퍼가 이에 해당합니다.

라이브러리는 **Node.js >= 22** 및 **Bun >= 1.0**을 선언합니다. CLI와 CLI가 생성하는 프로젝트는 **Node.js >= 22.18.0**을 필요로 합니다. Deno에는 `engines`에 해당하는 설정이 없으며, `npm:` 지정자를 지원하는 최신 Deno 버전을 가정합니다.

### 테스트된 항목 vs 동작이 예상되는 항목 {#tested-vs-expected-to-work}

보장 범위를 정확히 구분하면 다음과 같습니다:

- 전체 테스트 스위트(단위 테스트 + PostgreSQL, MySQL, SQLite 대상 다중 데이터베이스 통합 테스트)는 **Node.js**에서 실행되며, CI는 Node 22.x 및 24.x를 사용합니다.
- **Bun**과 **Deno**는 동일한 스모크 테스트(`test/runtime-compatibility.mjs`)로 검증됩니다. 이 테스트는 각 런타임에서 13개 패키지를 모두 임포트하고 런타임에 민감한 기능(`node:crypto` 커서 서명, `node:async_hooks` RLS 컨텍스트)을 실행합니다:

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- 데이터베이스 **드라이버**는 자동화된 스위트에서 Node에서만 실행됩니다. Bun과 Deno에서는 아래 나열된 드라이버가 각 런타임의 자체 지원에 따라 동작할 것으로 예상되지만, 이 저장소의 자동화 테스트 매트릭스에는 포함되지 않습니다.

## 환경 변수: `getEnv` {#environment-variables-getenv}

`@kysera/core`의 `getEnv`는 모든 런타임(Node.js와 Bun에서는 `process.env`, Deno에서는 `Deno.env.get()`)에서 환경 변수를 읽으며, 브라우저나 Deno가 `--allow-env` 없이 실행되는 경우에는 예외를 던지지 않고 `undefined`를 반환합니다:

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## 드라이버는 런타임별 요소입니다 {#drivers-are-the-runtime-specific-part}

Kysera 자체는 방언(dialect)에 독립적이며, 런타임 제약은 Kysely의 방언과 그 기반 드라이버에서 비롯됩니다. Kysely 0.29는 `PostgresDialect` (`pg`), `MysqlDialect` (`mysql2`), `SqliteDialect` (`better-sqlite3` 호환 핸들), `MssqlDialect` (`tedious` + `tarn`)를 제공합니다.

| 방언 / 드라이버 | Node.js ≥ 22 | Bun ≥ 1.0 | Deno |
| --- | --- | --- | --- |
| `PostgresDialect` + `pg` | 이 저장소에서 테스트됨 | 동작 예상 | `npm:pg`를 통해 동작 예상 |
| `SqliteDialect` + `better-sqlite3` | 이 저장소에서 테스트됨 | 동작 예상 (Node-API) | 권장하지 않음 (네이티브 애드온) |
| `MysqlDialect` + `mysql2` | 이 저장소에서 테스트됨 | 동작 예상 | 여기서 다루지 않음 |
| `MssqlDialect` + `tedious` | 지원됨 | 여기서 다루지 않음 | 여기서 다루지 않음 |

:::tip

Bun에서 SQLite를 사용할 때는 `better-sqlite3`를 권장합니다. 이 저장소의 자체 테스트 스위트가 사용하는 드라이버이며, Bun은 이를 일반 Node-API 모듈로 로드합니다. Bun 내장 `bun:sqlite`는 이 프로젝트에서 사용하거나 테스트하지 않는 서드파티 Kysely 방언이 필요하므로, 도입 시 워크로드에 맞게 직접 검증해야 합니다.

:::

Deno에서는 네이티브 애드온을 피하고 SQLite 대신 네트워크 데이터베이스(`npm:pg`를 통한 PostgreSQL이 가장 간단한 경로)를 선택하세요.

## 런타임별 부트스트랩 {#per-runtime-bootstrap}

동일한 Kysera 코드가 모든 환경에서 동작하며, 드라이버 임포트와 연결 설정만 다릅니다.

### Node.js (PostgreSQL) {#nodejs-postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { getEnv } from '@kysera/core'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

### Bun (better-sqlite3 기반 SQLite) {#bun-sqlite-via-better-sqlite3}

```typescript standalone
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'
import { createExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new SqliteDialect({ database: new SQLite('app.db') })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

`bun run app.ts`로 실행하세요 — 별도의 빌드 단계가 필요 없으며 Bun이 TypeScript를 직접 실행합니다.

### Deno (npm: 지정자 기반 PostgreSQL) {#deno-postgresql-via-npm-specifiers}

`npm:` 임포트를 해석하기 전에 프로젝트의 `.npmrc`가 [Omnitron 레지스트리](/ko/docs/getting-started#prerequisites)를 가리키도록 설정하세요. 생성된 Deno lockfile도 함께 커밋하세요.

```typescript
// app.ts — run with: deno run --allow-env --allow-net app.ts
import { Kysely, PostgresDialect } from 'npm:kysely@^0.29.10'
import pg from 'npm:pg@^8.23.1'
import { createExecutor } from 'npm:@kysera/executor@0.10.7'
import { getEnv } from 'npm:@kysera/core@0.10.7'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

규모가 큰 프로젝트에서는 `npm:` 지정자를 `deno.json`의 `imports` 맵으로 옮겨 소스 파일이 단순한 `kysely` / `@kysera/*` 임포트를 사용하고 런타임 간 이식성을 유지하도록 구성하세요.

Deno 관련 두 가지 참고 사항:

- `getEnv`는 `--allow-env`가 필요하며, 없으면 예외를 던지는 대신 `undefined`를 반환합니다.
- Deno는 내장 모듈 임포트에 `node:` 접두사를 요구합니다. Kysera의 배포 빌드는 이를 이미 보장합니다 — 빌드 후처리 단계에서 번들러가 제거한 접두사를 복원하므로 `@kysera/core/cursor-crypto`와 `@kysera/rls`가 Deno에서 깔끔하게 로드됩니다.

## 관련 문서 {#related}

- [시작하기](/ko/docs/getting-started)
- [다중 데이터베이스 설정](/ko/docs/guides/multi-database) — 방언별 연결 설정 심층 안내
- [프로덕션 운영](/ko/docs/guides/production) — 헬스 체크, 복원력, 종료 처리
- [문제 해결](/ko/docs/guides/troubleshooting)
