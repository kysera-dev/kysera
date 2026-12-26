---
title: "rls"
description: "네이티브 PostgreSQL 행 수준 보안(Row-Level Security) 정책 생성"
slug: "/ko/docs/cli/rls"
locale: "ko"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

네이티브 PostgreSQL 정책을 위한 행 수준 보안(Row-Level Security, RLS) 유틸리티입니다. [@kysera/rls](/ko/docs/plugins/rls)의 `defineRLSSchema`로 정책을 정의하면 플러그인이 ORM 레이어에서 이를 적용할 수 있으며, PostgreSQL 자체에서도 `CREATE POLICY`를 통해 데이터베이스 수준에서 직접 적용할 수 있습니다. 이 명령어들은 RLS 스키마 모듈을 해당 네이티브 SQL로 변환합니다. `rls generate`는 원시 SQL 구문을 출력하거나 파일로 저장하며, `rls migration`은 이를 바로 실행할 수 있는 Kysely 마이그레이션 파일로 감싸 생성합니다.

두 명령어 모두 데이터베이스에 연결하지 않으며, 방언(dialect)이 PostgreSQL인지 확인하기 위해 설정 파일과 스키마 모듈만 로드합니다.

## 빠른 참조 {#quick-reference}

| 명령어 | 설명 |
| ------------------------------ | ------------------------------------------------------------------ |
| `rls generate <schema-module>` | RLS 스키마 모듈에서 네이티브 PostgreSQL RLS 구문 생성 |
| `rls migration <schema-module>` | 정책을 적용하는 Kysely 마이그레이션 파일 생성 |

:::warning{title="PostgreSQL 전용"}
네이티브 RLS는 PostgreSQL의 행 보안 기능을 대상으로 합니다. 다른 방언이 설정된 경우 두 명령어 모두 즉시 실패합니다(`RLS_DIALECT_ERROR`). MySQL 및 SQLite에서는 대신 `@kysera/rls`의 ORM 수준 `rlsPlugin()`을 사용하세요.
:::

## 스키마 모듈 {#the-schema-module}

두 명령어 모두 `defineRLSSchema(...)`의 결과를 기본 내보내기(default export)하는 모듈 경로를 인수로 받습니다(명명된 내보내기 `rlsSchema` 또는 `schema`도 대체 수단으로 허용됩니다). `using` 및/또는 `withCheck`에 네이티브 SQL을 포함하는 정책만 `CREATE POLICY` 구문으로 변환되며, ORM 전용 정책(`filter`/`validate` 또는 SQL이 없는 함수 조건)은 안내 메시지와 함께 건너뜁니다.

```typescript title="rls/schema.ts" example standalone
import { defineRLSSchema } from '@kysera/rls'

export default defineRLSSchema({
  posts: {
    policies: [
      {
        type: 'allow',
        operation: 'read',
        role: 'app_user',
        condition: '', // ORM-side rule; empty string for native-only policies
        using: "tenant_id = current_setting('app.tenant_id')::uuid"
      },
      {
        type: 'allow',
        operation: 'create',
        role: 'app_user',
        condition: '',
        withCheck: "tenant_id = current_setting('app.tenant_id')::uuid"
      }
    ]
  }
})
```

:::tip{title="condition은 필수입니다"}
`defineRLSSchema`는 모든 정책을 검증하며 `condition`(ORM 플러그인이 평가하는 규칙으로, 함수 또는 문자열)을 필수로 요구합니다. 네이티브 SQL로만 존재하는 정책의 경우 `condition: ''`을 전달하고 `using`/`withCheck`에 SQL을 작성하세요.
:::

모듈 로딩 규칙:

- 컴파일된 `.js`/`.mjs`/`.cjs` 모듈은 항상 로드됩니다.
- `.ts`/`.mts` 모듈은 런타임이 TypeScript를 가져올 수 있을 때 로드됩니다 — Node.js >= 22.18(삭제 가능한 구문 타입 제거 지원) 또는 Bun. CLI 자체도 Node >= 22.18을 요구하므로, 일반 타입 어노테이션이 포함된 모듈은 별도 설정 없이 바로 동작합니다. 삭제할 수 없는 구문(`enum`, `namespace`)을 사용하는 모듈은 먼저 컴파일해야 합니다.
- 모듈 자체의 import 경로가 해결되어야 합니다 — 프로젝트에 `@kysera/rls`가 설치되어 있어야 합니다.

## rls generate {#rls-generate}

네이티브 SQL을 stdout으로 출력하거나 파일에 씁니다.

```bash
kysera rls generate ./rls/schema.ts
```

### 옵션 {#options}

| 옵션 | 설명 |
| -------------------------- | -------------------------------------------------------------------- |
| `-o, --output <file>` | stdout 대신 파일에 SQL 작성 |
| `--drop` | CREATE/ENABLE 대신 DROP/DISABLE 구문 생성 |
| `--functions` | RLS 컨텍스트 헬퍼 함수(`rls_current_user_id`, ...)를 앞에 추가 |
| `-s, --schema <name>` | PostgreSQL 스키마 이름 (기본값: `public`) |
| `--policy-prefix <prefix>` | 생성되는 정책 이름의 접두사 (기본값: `rls`) |
| `--no-force` | `FORCE ROW LEVEL SECURITY` 생략 (테이블 소유자는 RLS 우회) |
| `--json` | `{ statements: [...] }` 형식으로 JSON 출력 |
| `-c, --config <path>` | 설정 파일 경로 |

### 예제 {#example}

```bash
$ kysera rls generate ./rls/schema.ts
ALTER TABLE "public"."posts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."posts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "rls_posts_allow_0"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR SELECT
  USING (tenant_id = current_setting('app.tenant_id')::uuid);

CREATE POLICY "rls_posts_allow_1"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR INSERT
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

정책이 자체 `name`을 지정하지 않는 한 정책 이름은 `<prefix>_<table>_<type>_<index>` 형식을 따릅니다.

여러 명령에 걸친 정책의 경우 첫 번째 정책은 기본 이름을 유지하며, 이후 명령에는 `_update`와 같은 접미사가 추가됩니다. 네 가지 개별 명령을 모두 지정하면 하나의 `FOR ALL` 정책이 생성됩니다.

롤백할 때는 동일한 스키마와 옵션을 사용하세요. `--drop` 명령은 명시적 이름을 포함해 해당 스키마에서 생성된 정책 이름만 대상으로 합니다. 테이블에 다른 정책이 하나라도 남아 있으면 행 보안은 활성화된 상태로 유지됩니다.

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

`--functions`는 정책이 기반으로 삼을 수 있는 `STABLE` SQL 헬퍼 함수들(`rls_current_user_id()`, `rls_current_tenant_id()`, `rls_current_roles()`, `rls_has_role()`, `rls_current_permissions()`, `rls_has_permission()`)을 앞에 추가하며, 각 함수는 `app.*` 세션 변수를 읽습니다. 이 옵션은 `--drop`과 함께 사용할 수 없습니다.

`-o/--output`을 사용하면 필요에 따라 대상 디렉터리가 생성되고 요약 정보가 stdout으로 출력됩니다. 전역 `--dry-run` 옵션을 사용하면 파일을 건드리지 않고 작성될 내용을 보고합니다.

:::warning{title="FORCE는 기본적으로 활성화되어 있습니다"}
생성된 SQL에는 `FORCE ROW LEVEL SECURITY`가 포함되어 있어 테이블 소유자조차 정책의 적용을 받습니다. 애플리케이션이 소유자 역할로 연결되어 RLS를 우회해야 하는 경우 `--no-force`를 전달하되, 이것이 보안 적용에 미치는 영향을 충분히 이해한 상태에서 사용하세요.
:::

## rls migration {#rls-migration}

원시 SQL 대신 `up()`/`down()`으로 감싼 동일한 구문을 생성하여 다른 마이그레이션 파일들과 함께 마이그레이션 디렉터리에 Kysely 마이그레이션 파일로 저장합니다.

```bash
kysera rls migration ./rls/schema.ts
```

### 옵션 {#options-1}

| 옵션 | 설명 |
| -------------------------- | --------------------------------------------------------------- |
| `-d, --dir <path>` | 마이그레이션 디렉터리 (기본값: 설정 파일의 값) |
| `-n, --name <name>` | 마이그레이션 이름 (기본값: `rls_policies`) |
| `-s, --schema <name>` | PostgreSQL 스키마 이름 (기본값: `public`) |
| `--policy-prefix <prefix>` | 생성되는 정책 이름의 접두사 (기본값: `rls`) |
| `--no-force` | `FORCE ROW LEVEL SECURITY` 생략 (테이블 소유자는 RLS 우회) |
| `--no-functions` | 마이그레이션에서 RLS 컨텍스트 헬퍼 함수 제외 |
| `-c, --config <path>` | 설정 파일 경로 |

### 예제 {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

파일 이름은 `kysera migrate create`와 동일하게 `<timestamp>_<name>.ts` 형식으로 지정되므로 [`kysera migrate up`](/ko/docs/cli/migrate)이 순서대로 인식해 실행합니다. `up()`은 컨텍스트 함수를 생성하고(`--no-functions`를 지정하지 않은 경우) 행 보안을 활성화한 뒤 정책을 생성하며, `down()`은 이를 다시 삭제합니다. 동일한 이름의 파일이 이미 존재하면 덮어쓰지 않고 오류를 반환하며, 전역 `--dry-run` 옵션은 파일을 쓰지 않고 미리보기를 제공합니다.

기본값이 의도적으로 다르게 설정되어 있다는 점에 유의하세요. `rls generate`는 `--functions`를 전달하지 않으면 헬퍼 함수를 생략하는 반면, `rls migration`은 자체 완결형(self-contained)이어야 하므로 `--no-functions`를 전달하지 않으면 헬퍼 함수를 포함합니다.

## 일반적인 워크플로우 {#typical-workflow}

```bash
# 1. Define policies once, in code
#    (rls/schema.ts default-exporting defineRLSSchema({...}))

# 2. Emit a migration and apply it
kysera rls migration ./rls/schema.ts -n enable_rls
kysera migrate up

# 3. In the application, set the session variables the policies read
#    (app.tenant_id etc.) — the @kysera/rls plugin does this for you
#    when configured with the same schema.
```

## 참고 항목 {#see-also}

- [@kysera/rls 플러그인](/ko/docs/plugins/rls) — 동일한 스키마의 ORM 수준 적용 및 세션 컨텍스트 설정 방법
- [migrate](/ko/docs/cli/migrate) — 생성된 마이그레이션 적용
- [schema](/ko/docs/cli/schema) — 대안적인 격리 전략인 테넌트별 멀티테넌트 스키마 관리
