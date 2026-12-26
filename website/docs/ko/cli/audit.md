---
title: "audit"
description: "감사 로깅 및 이력 추적"
slug: "/ko/docs/cli/audit"
locale: "ko"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

감사 로그를 조회, 관리, 분석하기 위한 감사 로깅 및 이력 추적 명령어입니다.

## 명령어 {#commands}

| 명령어    | 설명                                        |
| --------- | ------------------------------------------- |
| `init`    | 감사 테이블을 생성하는 마이그레이션 생성    |
| `logs`    | 필터를 사용하여 감사 로그 조회              |
| `history` | 엔티티 이력 타임라인 표시                   |
| `restore` | 감사 로그에서 엔티티 복원                   |
| `stats`   | 감사 로그 통계                              |
| `cleanup` | 오래된 감사 로그 정리                       |
| `compare` | 엔티티 버전 비교                            |
| `diff`    | 버전 간 차이점 표시                         |

## init {#init}

감사 로그 테이블을 생성하는 마이그레이션을 만듭니다. 이는 [@kysera/audit](/ko/docs/plugins/audit)이 첫 사용 시 테이블을 자동으로 생성하도록 두는 방식 대신 스키마로 관리하는 대안입니다.

```bash
kysera audit init
```

### 옵션 {#options}

| 옵션                  | 설명                                                         |
| --------------------- | ------------------------------------------------------------ |
| `--table <name>`      | 감사 테이블 이름 (기본값: 설정값 또는 `audit_logs`)          |
| `--dialect-ddl`       | 플러그인의 이식 가능한 스키마 대신 방언에 맞춘 DDL 출력      |
| `-d, --dir <path>`    | 마이그레이션 디렉터리 (기본값: 설정값)                       |
| `-c, --config <path>` | 설정 파일 경로                                               |

### 이식 가능한 DDL vs 방언별 최적화 DDL {#portable-vs-dialect-tuned-ddl}

기본적으로 마이그레이션은 플러그인이 자동으로 생성하는 **이식 가능한(portable)** 스키마와 일치합니다. 모든 컬럼에 `TEXT`를 사용하고, JSON 페이로드는 직렬화된 텍스트로 저장하며, `changed_at`은 ISO-8601 문자열로 저장합니다. 이는 PostgreSQL, MySQL, SQLite에서 동일하게 동작합니다.

`--dialect-ddl`은 이식성 대신 설정된 방언에서의 쿼리 효율성을 높입니다:

| 방언       | 최적화된 타입                                              | 추가 사항                                                     |
| ---------- | ---------------------------------------------------------- | ------------------------------------------------------------- |
| PostgreSQL | `JSONB` 페이로드, `TIMESTAMPTZ`, `IDENTITY` 기본 키        | `(table_name, entity_id)` 및 `changed_at` 인덱스              |
| MySQL      | `JSON` 페이로드, `DATETIME(3)`, `AUTO_INCREMENT`           | 동일한 인덱스                                                 |
| SQLite     | 이식 가능한 타입 (`TEXT`가 네이티브 타입임)                | 동일한 인덱스                                                 |

플러그인은 어느 쪽이든 동일한 값을 기록하며(JSON 문자열과 ISO 타임스탬프는 데이터베이스에서 자동 변환됨), 다만 방언별로 최적화된 마이그레이션은 해당 방언에 종속됩니다. `--dialect-ddl`을 사용하려면 설정에 `database.dialect`가 정의되어 있어야 합니다.

### 예제 {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

이 명령어는 전역 `--dry-run`(파일을 쓰지 않고 결과만 보고) 및 전역 `--json`(`mode`가 `"portable"` 또는 `"dialect"`인 `{ file, table, mode, dialect }` 출력)을 지원합니다. 동일한 이름의 기존 마이그레이션 파일이 있으면 덮어쓰기를 거부합니다.

## logs {#logs}

유연한 필터링 옵션으로 감사 로그를 조회합니다.

```bash
kysera audit logs [options]
```

### 옵션 {#options-1}

| 옵션                     | 설명                                        |
| ------------------------ | ------------------------------------------- |
| `-t, --table <name>`     | 테이블 이름으로 필터링                      |
| `-u, --user <id>`        | 사용자 ID로 필터링                          |
| `-a, --action <type>`    | 작업 유형으로 필터링: INSERT, UPDATE, DELETE |
| `-l, --limit <n>`        | 결과 수 제한 (기본값: 50)                   |
| `--since <datetime>`     | 지정한 일시 이후의 로그 표시 (ISO 8601)     |
| `--until <datetime>`     | 지정한 일시 이전의 로그 표시 (ISO 8601)     |
| `-e, --entity-id <id>`   | 엔티티 ID로 필터링                          |
| `--json`                 | JSON 형식으로 출력                          |
| `-v, --verbose`          | 변경 사항을 포함한 상세 정보 표시           |
| `-c, --config <path>`    | 설정 파일 경로                              |
| `-s, --schema <name>`    | PostgreSQL 스키마 이름 (기본값: public)     |

### 예제 {#examples}

```bash
# View recent audit logs
kysera audit logs

# Filter by table
kysera audit logs --table users

# Filter by action type
kysera audit logs --action UPDATE

# Filter by user
kysera audit logs --user "admin-123"

# Filter by time range
kysera audit logs --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by entity
kysera audit logs --table orders --entity-id "order-456"

# Verbose output with change details
kysera audit logs --table users --verbose

# Output as JSON
kysera audit logs --json
```

### 출력 {#output}

**테이블 뷰 (기본값):**

| ID  | Time             | Table  | Action | Entity  | User   | Changes |
| --- | ---------------- | ------ | ------ | ------- | ------ | ------- |
| 123 | `2025-01-15 10:00` | users  | ~      | user-1  | admin  | 3       |
| 122 | `2025-01-15 09:45` | orders | +      | order-5 | system | -       |

작업 기호:

- `+` INSERT (초록색)
- `~` UPDATE (노란색)
- `-` DELETE (빨간색)

**상세 뷰 (`--verbose` 사용 시):**

```
Audit Log #123
--------------------------------------------------
  Timestamp: 2025-01-15 10:00:00
  Table: users
  Action: UPDATE
  Entity ID: user-1
  User: admin

  Changes:
      email: "old@example.com" -> "new@example.com"
      name: "Old Name" -> "New Name"
      updated_at: 2025-01-14... -> 2025-01-15...
```

## history {#history}

특정 엔티티의 전체 이력 타임라인을 표시합니다.

```bash
kysera audit history <table> <id> [options]
```

### 인자 {#arguments}

| 인자    | 설명        |
| ------- | ----------- |
| `table` | 테이블 이름 |
| `id`    | 엔티티 ID   |

### 옵션 {#options-2}

| 옵션                  | 설명                                       |
| --------------------- | ------------------------------------------ |
| `-l, --limit <n>`     | 결과 수 제한 (기본값: 20)                  |
| `--show-values`       | 변경된 값 표시                             |
| `--json`              | JSON 형식으로 출력                         |
| `--reverse`           | 오래된 항목부터 표시 (기본값: 최신 항목순) |
| `-c, --config <path>` | 설정 파일 경로                             |
| `-s, --schema <name>` | PostgreSQL 스키마 이름 (기본값: public)    |

### 예제 {#examples-1}

```bash
# View entity history
kysera audit history users user-123

# Show with change details
kysera audit history users user-123 --show-values

# Show more history
kysera audit history orders order-456 --limit 50

# Chronological order
kysera audit history users user-123 --reverse
```

### 출력 {#output-1}

```
Entity History: users #user-123

Current State
  {"id": "user-123", "email": "current@example.com", ...}

|- 2025-01-15 10:00:00 | UPDATE | admin
|   Audit #123
|   Changed fields:
|     email: "old@example.com" -> "current@example.com"
|
|- 2025-01-10 14:30:00 | UPDATE | system
|   Audit #120
|   Changed fields:
|     last_login: NULL -> 2025-01-10...
|
+- 2025-01-01 09:00:00 | INSERT | admin
    Audit #100
    Created with:
      id: "user-123"
      email: "original@example.com"
      ...

--------------------------------------------------
Summary:
  Total Changes: 3
  Time Span: 14 days, 1 hours
  Actions: INSERT (1), UPDATE (2)
  Top Users: admin (2), system (1)
```

## restore {#restore}

감사 로그에서 엔티티를 이전 상태로 복원합니다.

```bash
kysera audit restore <audit-id> [options]
```

### 인자 {#arguments-1}

| 인자       | 설명                       |
| ---------- | -------------------------- |
| `audit-id` | 복원 기준이 될 감사 로그 ID |

### 옵션 {#options-3}

| 옵션                  | 설명                             |
| --------------------- | -------------------------------- |
| `--dry-run`           | 실행하지 않고 복원 미리 보기     |
| `--force`             | 확인 프롬프트 건너뛰기           |
| `--json`              | JSON 형식으로 출력               |
| `-c, --config <path>` | 설정 파일 경로                   |

### 예제 {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### 출력 {#output-2}

```
Restoring from Audit Log #123

Table: users
Entity ID: user-123
Restore Point: 2025-01-15 10:00:00

Changes to apply:
  email: "current@example.com" -> "old@example.com"
  name: "Current Name" -> "Old Name"

? Proceed with restore? (y/N)
```

## stats {#stats}

감사 로그 통계 및 인사이트를 표시합니다.

```bash
kysera audit stats [options]
```

### 옵션 {#options-4}

| 옵션                      | 설명                                              |
| ------------------------- | ------------------------------------------------- |
| `-t, --table <name>`      | 테이블 이름으로 통계 필터링                       |
| `-u, --user <id>`         | 사용자 ID로 통계 필터링                           |
| `-p, --period <duration>` | 기간: 1h, 1d, 1w, 1m (기본값: 1d)                 |
| `-f, --format <type>`     | 출력 형식: table, json, chart (기본값: table)     |
| `-c, --config <path>`     | 설정 파일 경로                                    |

### 예제 {#examples-3}

```bash
# Overall statistics for last day
kysera audit stats

# Statistics for last week
kysera audit stats --period 1w

# Statistics for specific table
kysera audit stats --table users

# Statistics for specific user
kysera audit stats --user "admin-123"

# Output as JSON
kysera audit stats --format json

# Statistics for last month as chart
kysera audit stats --period 1m --format chart
```

### 출력 {#output-3}

```
Audit Log Statistics
──────────────────────────────────────────────────

Time Range: 2025-01-01 to 2025-01-15

Total Entries: 15,432

By Action:
  INSERT: 5,234 (33.9%)
  UPDATE: 8,456 (54.8%)
  DELETE: 1,742 (11.3%)

By Table:
  orders:    8,234 (53.4%)
  users:     4,567 (29.6%)
  products:  2,631 (17.0%)

By User:
  system:    9,000 (58.3%)
  admin:     4,432 (28.7%)
  api-user:  2,000 (13.0%)

Peak Activity:
  Day: Monday (3,456 entries)
  Hour: 14:00-15:00 (1,234 entries)

Storage:
  Total Size: 45.2 MB
  Avg Entry Size: 2.9 KB
```

## cleanup {#cleanup}

스토리지 관리를 위해 오래된 감사 로그를 정리합니다.

```bash
kysera audit cleanup [options]
```

### 옵션 {#options-5}

| 옵션                      | 설명                                         |
| ------------------------- | -------------------------------------------- |
| `--older-than <duration>` | 지정한 기간보다 오래된 로그 삭제 (30d, 3m, 1y) |
| `-t, --table <name>`      | 특정 테이블만 정리                           |
| `--dry-run`               | 삭제하지 않고 정리 미리 보기                 |
| `--force`                 | 확인 프롬프트 건너뛰기                       |
| `--batch-size <n>`        | 배치 단위로 삭제 (기본값: 1000)              |
| `-c, --config <path>`     | 설정 파일 경로                               |

### 예제 {#examples-4}

```bash
# Preview cleanup of logs older than 90 days
kysera audit cleanup --older-than 90d --dry-run

# Clean logs older than 3 months
kysera audit cleanup --older-than 3m

# Clean specific table
kysera audit cleanup --table users --older-than 30d

# Force cleanup without confirmation
kysera audit cleanup --older-than 90d --force

# Cleanup in smaller batches
kysera audit cleanup --older-than 1y --batch-size 500
```

### 출력 {#output-4}

```
Audit Log Cleanup Preview
──────────────────────────────────────────────────

Criteria: Logs older than 90 days (before 2024-10-15)

Entries to delete:
  users:    2,345 entries
  orders:   5,678 entries
  products: 1,234 entries

  Total: 9,257 entries
  Storage freed: ~26.8 MB

? Proceed with cleanup? (y/N)
```

## compare {#compare}

엔티티의 두 버전을 비교합니다.

```bash
kysera audit compare <id1> <id2> [options]
```

### 인자 {#arguments-2}

| 인자  | 설명               |
| ----- | ------------------ |
| `id1` | 첫 번째 감사 로그 ID |
| `id2` | 두 번째 감사 로그 ID |

### 옵션 {#options-6}

| 옵션                  | 설명               |
| --------------------- | ------------------ |
| `--json`              | JSON 형식으로 출력 |
| `--show-values`       | 전체 필드 값 표시  |
| `-c, --config <path>` | 설정 파일 경로     |

### 예제 {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

엔티티 버전 간의 차이점을 표시합니다.

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### 인자 {#arguments-3}

| 인자    | 설명                                                   |
| ------- | ------------------------------------------------------ |
| `table` | 테이블 이름                                            |
| `id`    | 엔티티 ID                                              |
| `from`  | 시작 감사 로그 ID 또는 타임스탬프 (선택 사항)          |
| `to`    | 끝 감사 로그 ID 또는 타임스탬프 (선택 사항, 기본값: 현재) |

### 옵션 {#options-7}

| 옵션                  | 설명                     |
| --------------------- | ------------------------ |
| `--json`              | JSON 형식으로 출력       |
| `-u, --unified`       | 통합 diff 형식으로 표시  |
| `--no-color`          | 색상 출력 비활성화       |
| `-c, --config <path>` | 설정 파일 경로           |

### 예제 {#examples-6}

```bash
# Diff from specific audit to current
kysera audit diff users user-123 100

# Diff between two versions
kysera audit diff users user-123 100 123

# Unified diff format
kysera audit diff users user-123 100 --unified

# Output as JSON
kysera audit diff users user-123 100 123 --json
```

## 요구 사항 {#requirements}

조회 명령어(`logs`, `history`, `restore`, `stats`, `cleanup`, `compare`, `diff`)는 **PostgreSQL, MySQL, SQLite**에서 `@kysera/audit`이 기록하는 테이블(`operation`, `changed_by`, `changed_at` 컬럼과 텍스트로 저장된 JSON 페이로드)을 대상으로 동작합니다(테이블 존재 여부는 `information_schema`가 아닌 데이터베이스 인트로스펙션으로 확인). 테이블 이름은 설정의 `plugins.audit.auditTable`을 따릅니다(기본값: `audit_logs`). 테이블이 없으면 오류 대신 간단한 설정 안내가 표시됩니다.

테이블을 설정하려면 마이그레이션을 생성하고 실행하세요:

```bash
kysera audit init
kysera migrate up
```

:::note{title="Kysera 0.9 이전 버전의 감사 테이블"}
매우 오래된 버전의 감사 테이블은 `action`, `user_id`, `created_at` 컬럼을 사용했습니다. 현재 조회 명령어는 최신 플러그인 스키마(`operation` / `changed_by` / `changed_at`)를 기준으로 동작하므로, 0.9 이전 레거시 테이블에서는 알 수 없는 컬럼(unknown-column) 오류가 발생하며 실패합니다. 이러한 테이블은 컬럼 이름을 변경하여 마이그레이션하세요(예: `ALTER TABLE audit_logs RENAME COLUMN action TO operation`, 마찬가지로 `user_id` → `changed_by`, `created_at` → `changed_at`).
:::

## 참고 {#see-also}

- [@kysera/audit](/ko/docs/plugins/audit) - 감사 플러그인 설정
- [이력 명령어](/ko/docs/cli/query) - 타임스탬프 기준 조회
- [디버그 명령어](/ko/docs/cli/debug) - 오류 분석
