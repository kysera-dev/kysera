---
title: "마이그레이션 가이드 v0.8 → v0.9"
description: "Kysera v0.8에서 v0.9(kysely 0.29)으로 업그레이드하기"
slug: "/ko/docs/guides/migration-v09"
locale: "ko"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# 마이그레이션 가이드: v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

v0.9에서는 툴킷이 **kysely 0.29**로 전환되며, 쿼리 연산자 레이어가 강화되고 전체 코드베이스 감사 중에 발견된 여러 무음 실패(silent failure) 구멍이 해결되었습니다. 대부분의 애플리케이션은 코드 변경 없이 업그레이드할 수 있으며, 아래의 주요 변경 사항(breaking changes)은 기존에 잘못되었거나 위험했던 동작을 바로잡은 것입니다.

## 요구 사항 {#requirements}

| 요구 사항 | v0.8 | v0.9 |
| --------- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

Kysera 사용자와 관련된 Kysely 0.29 주요 변경 사항: `$pickTables`/`$omitTables` 컴파일 타임 헬퍼, 모든 곳에서 제어 가능한 트랜잭션(controlled transactions), `AbortSignal`을 통한 쿼리 취소, 그리고 마이그레이션 내보내기(export)의 `'kysely/migration'` 이동(Kysera는 자체 러너를 제공하므로 `@kysera/migrations`에서는 import 변경이 필요하지 않습니다).

## 주요 동작 수정 사항 {#breaking-behavior-corrections}

### 1. 잘못된 형식의 연산자 값은 이제 예외를 던집니다 (`InvalidOperatorValueError`) {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

이전에는 유효한 연산자에 잘못된 형식의 값을 전달하면 아무런 경고 없이 **필터를 무시**하고 전체 테이블을 반환했습니다:

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

이전 동작에 의존하고 있었다면 연산자 값을 수정하세요. 실제로는 의도한 대로 필터링되고 있지 않았습니다.

### 2. `$ne` / `$nin`은 이제 MongoDB NULL 시맨틱을 따릅니다 {#2-ne--nin-now-follow-mongodb-null-semantics}

```typescript
// Rows where age IS NULL now MATCH $ne / $nin (as in MongoDB):
await repo.find({ where: { age: { $ne: 30 } } })
// v0.8: WHERE age <> 30            (NULL rows silently dropped)
// v0.9: WHERE (age <> 30 OR age IS NULL)

// Exclude NULLs explicitly when you need SQL semantics:
await repo.find({ where: { age: { $ne: 30, $isNotNull: true } } })
// or include null in the exclusion list:
await repo.find({ where: { age: { $nin: [30, null] } } })
```

이제 `$in: [x, null]`도 NULL 행과 일치합니다.

### 3. `$ilike`는 이식 가능(portable)합니다 {#3-ilike-is-portable}

`$ilike`는 `LOWER(col) LIKE LOWER(pattern)`으로 컴파일되어 모든 방언(dialect)에서 동작합니다(이전에는 PostgreSQL의 `ILIKE` 키워드를 생성하여 MySQL/SQLite/MSSQL에서 오류가 발생했습니다). 네이티브 `ILIKE`(트라이그램 인덱스 등)가 필요한 PostgreSQL 사용자는 DAL 또는 원시 kysely를 사용해야 합니다.

### 4. `orderBy`와 동적 컬럼 이름은 검증됩니다 {#4-orderby-and-dynamic-column-names-are-validated}

이전에는 `paginate({ orderBy: 'name desc' })`가 그대로 통과되어 일부 방언에서 조용히 잘못된 순서로 정렬되었지만, 이제는 예외를 던집니다. 컬럼과 정렬 방향은 별도로 전달하세요: `paginate({ orderBy: 'name', orderDirection: 'desc' })`.

컬럼 이름 검증은 더 이상 `NODE_ENV`에 의존하지 않습니다. 식별자 형식 검사(가벼운 검사)는 항상 실행되며, `allowedColumns`를 제공하면 엄격한 화이트리스트 검사가 실행됩니다. 이제 개발 환경과 프로덕션 환경이 동일하게 동작합니다.

### 5. DAL `withTransaction` 수정: isolationLevel 및 스키마 범위 중첩 {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

`@kysera/dal`의 두 가지 무음 실패가 수정되었습니다:

- 이제 `withTransaction(db, fn, { isolationLevel })`가 격리 수준을 실제로 적용합니다. Kysely 빌더는 불변(immutable)인데 이전 코드는 `setIsolationLevel()`이 반환한 빌더를 버렸기 때문에, 설정된 것처럼 보이면서도 모든 트랜잭션이 방언 기본값으로 실행되었습니다.
- 트랜잭션 내부에서 생성된 스키마 범위 컨텍스트(`createContext(ctx.db.withSchema(...), ...)`)가 더 이상 트랜잭션 감지를 잃지 않습니다. 이제 그 위에서 중첩 `withTransaction`을 호출하면 두 번째 최상위 트랜잭션을 시도하는 대신 **savepoint**를 올바르게 엽니다(kysely 0.29에서는 이를 거부하며, 단일 연결 SQLite에서는 데드락이 발생했습니다).

### 6. `testWithIsolation`이 kysely의 `setIsolationLevel`을 사용합니다 {#6-testwithisolation-uses-kyselys-setisolationlevel}

`@kysera/testing`의 `testWithIsolation`은 더 이상 원시 `SET TRANSACTION ISOLATION LEVEL`을 실행하지 않습니다(활성 MySQL 트랜잭션 내부에서 실패하고 SQLite에서는 구문 오류였습니다). 이제 kysely의 방언 인식 트랜잭션 빌더에 위임합니다.

## 새로운 기능 {#new-capabilities}

### Executor가 모든 파생 인스턴스 API를 지원합니다 (kysely 0.29 포함) {#executor-covers-every-derived-instance-api-incl-kysely-029}

다음 항목에서 더 이상 플러그인이 조용히 누락되지 않습니다:

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)` (이전에는 `execute`만 노출됨)
- savepoint에서 파생된 것을 포함한 `startTransaction()` 제어 트랜잭션
- `connection()` 콜백
- `with(name, query)` 직접 표현식 CTE 형식 (kysely 0.29 신규)

네이티브 `#private` getter(`db.schema`, introspection)도 이제 프록시를 통해 동작합니다. 이전에는 `executor.schema.createTable(...)`이 `Cannot read private member` 오류를 던졌습니다.

### 별칭이 지정된 테이블 참조가 안전해졌습니다 {#aliased-table-references-are-safe}

이전에는 `selectFrom('users as u')`가 soft-delete를 망가뜨리거나(잘못된 SQL) 더 나쁘게는 `tables:` 허용 목록이 설정되어 있을 때 플러그인 필터를 조용히 건너뛰었습니다. 이제 플러그인은 기본 테이블 이름과 함께 `context.alias` / `context.tableExpression`을 전달받으며, 내장 플러그인들은 조건을 별칭으로 한정(qualify)합니다. cross-join 배열 형식도 각 항목마다 플러그인을 적용합니다.

커스텀 플러그인 작성자는 컬럼 조건을 `context.alias ?? context.table`로 한정하세요.

### 마이그레이션 러너 권고 잠금(advisory lock) {#migration-runner-advisory-lock}

동시 배포 시 더 이상 마이그레이션이 중복 실행되지 않습니다. 러너는 각 실행마다 PostgreSQL `pg_try_advisory_lock` / MySQL `GET_LOCK`을 획득합니다(기본값 `advisoryLock: true`, `lockTimeoutMs: 60000`). [마이그레이션 가이드](/ko/docs/guides/migrations#concurrent-deployments-advisory-lock)를 참고하세요.

### `detectDialect`가 실제 SQLite/MSSQL 인스턴스를 식별합니다 {#detectdialect-identifies-real-sqlitemssql-instances}

이제 감지는 kysely 컴파일러 전반에서 모호하지 않은 파라미터 플레이스홀더 스타일(`$1` / `?` / `@1`)을 기준으로 동작합니다. 이전에는 실제 SQLite 인스턴스가 `postgres`로 잘못 보고되어(둘 다 식별자를 큰따옴표로 감싸기 때문) SQLite의 플러그인에 잘못된 타임스탬프 형식이 전달되었습니다.

### MySQL 어댑터 수정 사항 (`@kysera/dialects`) {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns`가 MySQL 8의 대문자 `information_schema` 결과 키를 처리합니다(이전에는 `undefined` 항목을 반환했습니다).
- `getDatabaseSize`가 드라이버에서 반환하는 DECIMAL/BIGINT 문자열을 숫자로 변환합니다(PostgreSQL 어댑터 포함).

## 보안 강화 (플러그인 레이어) {#security-hardening-plugin-layer}

### RLS가 이제 DAL 경로 변경(mutation)에도 필터 정책을 적용합니다 {#rls-now-enforces-filter-policies-on-dal-path-mutations}

이전에는 `executor.updateTable(...)` / `executor.deleteFrom(...)`(DAL 경로)에 **RLS 검사가 전혀 적용되지 않아** 테넌트 1 컨텍스트가 테넌트 2의 행을 덮어쓰거나 삭제할 수 있었습니다. 이제 UPDATE 및 DELETE 문에도 SQL 수준에서 SELECT와 동일한 필터 조건이 추가됩니다. 컨텍스트가 누락된 경우(`allowUnfilteredQueries: false`일 때) 일치하는 행이 0개가 됩니다.

**INSERT 제한 사항:** INSERT에는 범위를 좁힐 WHERE 절이 없습니다. 값 수준의 정책 검사(`allow`/`validate`)는 리포지토리 래퍼에서 실행되므로, INSERT는 리포지토리를 통해 라우팅하거나 데이터베이스 네이티브 RLS를 최후의 방어선으로 사용하세요.

### soft-delete: "with deleted" 메서드가 더 이상 다른 플러그인을 우회하지 않습니다 {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` / `hardDelete()`는 원시 Kysely 인스턴스를 사용하여 **모든** 플러그인을 조용히 우회했기 때문에, RLS와 함께 사용할 경우 다른 테넌트의 행이 유출되었습니다. 이제 범위가 지정된 옵트아웃(`@kysera/executor`의 `withPluginMetadata(executor, { includeDeleted: true })`)을 사용하여 soft-delete 조건만 건너뛰고 RLS 및 기타 플러그인은 계속 적용됩니다.

### soft-delete가 UPDATE/DELETE 범위를 제한합니다 {#soft-delete-narrows-updatedelete}

이제 executor를 통한 일반 업데이트/삭제에는 `deleted_at IS NULL`이 포함되므로, 일반 경로를 통해 soft-delete된 행이 조용히 수정되거나 완전 삭제(hard-delete)될 수 없습니다. `softDelete`/`restore`/`hardDelete`는 내부적으로 옵트아웃합니다(`softDelete`는 멱등성을 유지합니다).

### CTE 이름은 플러그인 가로채기(interception)에서 제외됩니다 {#cte-names-are-excluded-from-plugin-interception}

이전에는 `executor.with('t', qb => ...)`가 `t`를 실제 테이블로 취급하여 soft-delete가 `t.deleted_at`을 생성했습니다(잘못된 SQL). 이제 CTE 본문은 계속 가로채지만 등록된 CTE 이름은 건너뜁니다. 콜백 이름 빌더 형식(`with(cte => cte('name')...)`)은 정적으로 알려진 이름이 없으므로 추적되지 않습니다.

### ORM 리포지토리가 트랜잭션 내부에서도 플러그인을 유지합니다 {#orm-repositories-keep-plugins-inside-transactions}

`createORM`으로 생성한 리포지토리에서 `repo.withTransaction(trx)`를 호출하면 이전에는 **플러그인이 없는** 리포지토리를 반환하여 soft-delete 메서드, 타임스탬프, 감사(audit) 행, RLS 검사가 모두 조용히 사라졌습니다. 이제 플러그인으로 래핑된 트랜잭션에 대해 전체 플러그인 확장 체인을 다시 실행합니다.

## 권장 패턴 리마인더 {#recommended-pattern-reminder}

`repo.transaction(fn)`은 콜백에 원시 kysely `Transaction`을 전달합니다. 콜백 내부에서 **바깥쪽** 리포지토리를 호출하면 기본 executor에 바인딩된 채로 유지되어 트랜잭션을 벗어나며, kysely 0.29의 엄격한 단일 연결 뮤텍스로 인해 SQLite에서 데드락이 발생합니다. 항상 다시 바인딩하세요:

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## 패키징 변경 사항 {#packaging-changes}

- `@kysera/executor`는 이제 soft-delete / timestamps / audit / rls의 **필수** peer 의존성입니다(네 패키지 모두 이 패키지에서 런타임 값을 import하므로, 이것 없이 설치하면 import 시점에 실패했습니다).
- `RLSPluginOptionsSchema`가 `@kysera/rls` 메인 진입점에서 `@kysera/rls/schema`로 이동했습니다. 다른 플러그인들과 마찬가지로 메인 진입점은 더 이상 `zod`(선택적 peer 의존성)를 직접 import하지 않습니다.
