---
title: "migrate"
description: "데이터베이스 마이그레이션 명령어"
slug: "/ko/docs/cli/migrate"
locale: "ko"
canonicalId: "cli/migrate"
canonicalSha256: "9718f87195749046"
---

# kysera migrate {#kysera-migrate}

데이터베이스 마이그레이션 관리 명령어입니다. 일상적으로 가장 자주 사용하게 될 명령어 그룹으로, 마이그레이션 파일을 생성하고 적용하며 데이터베이스 상태를 확인하고, 문제가 발생했을 때는 롤백, 기존 스키마 편입(adopt), 또는 검증을 수행할 수 있습니다. [@kysera/migrations](/ko/docs/api/migrations) 러너를 기반으로 직접 구축되었으므로, 라이브러리를 사용하는 애플리케이션과 CLI가 동일한 동작 및 추적 테이블을 공유합니다.

## 빠른 참조 {#quick-reference}

| 명령어     | 설명                                                                     |
| ---------- | ------------------------------------------------------------------------ |
| `create`   | 새 마이그레이션 파일 생성                                                |
| `up`       | 대기 중인 마이그레이션 실행                                              |
| `down`     | 마이그레이션 롤백 (기본값: 가장 최근 1개)                                |
| `status`   | 실행 완료된 마이그레이션과 대기 중인 마이그레이션 표시                   |
| `list`     | 모든 마이그레이션 목록 표시                                              |
| `baseline` | 마이그레이션을 실행하지 않고 실행 완료 상태로 표시                       |
| `verify`   | 실행된 마이그레이션이 디스크의 파일과 일치하는지 검증 (체크섬 드리프트)  |
| `reset`    | 모든 마이그레이션 롤백 (위험!)                                           |
| `fresh`    | 모든 테이블을 삭제하고 마이그레이션 재실행 (위험!)                       |

## 실행 추적 및 잠금 방식 {#how-runs-are-tracked-and-locked}

- **추적 테이블** — 실행된 마이그레이션은 `migrations` 테이블(`migrations.tableName`으로 설정 가능)에 기록됩니다. 기본 키인 `name`, `executed_at`, 그리고 CLI가 `verify`를 위해 유지 관리하는 nullable `checksum` 컬럼으로 구성됩니다. 이 구조는 `@kysera/migrations`가 직접 생성한 테이블(체크섬 컬럼이 제자리에 추가됨) 및 이전 CLI 버전의 테이블(기존 추가 컬럼에도 계속 값이 채워짐)과 호환됩니다.
- **권고 잠금(Advisory locks)** — PostgreSQL 및 MySQL에서는 데이터베이스 권고 잠금을 통해 동시 실행이 직렬화됩니다(SQLite는 본래 단일 쓰기 방식입니다). 두 번째 `kysera migrate up` 실행은 `migrations.lockTimeout`(기본값 10초)까지 대기한 후 `MIGRATION_LOCKED` 오류 코드로 실패하며, 절대 번갈아 실행되지 않습니다. `migrations.lockTable: false`로 비활성화할 수 있습니다(안전하지 않음).
- **원자적 기록(Atomic bookkeeping)** — 각 마이그레이션은 추적 테이블 기록과 *함께* 하나의 트랜잭션 내에서 실행되므로, 실행 도중 크래시가 발생하더라도 적용되었지만 기록되지 않은 마이그레이션이 남지 않습니다.
- **읽기 전용 조회** — `status`, `list`, `verify` 및 모든 `--dry-run` 실행은 쓰기 작업을 전혀 수행하지 않으며, 추적 테이블조차 생성하지 않습니다.

## 마이그레이션 파일 {#migration-files}

파일은 `migrations.directory`(기본값 `./migrations`)에 위치하며 `YYYYMMDDHHMMSS_name.ts` 형식으로 이름을 지정합니다. 파일은 파일명 순서대로 실행되며, `.ts`, `.js`, `.mjs` 확장자가 모두 탐색됩니다. 모든 마이그레이션은 `up`과 `down`을 모두 내보내야 합니다:

```typescript title="migrations/20260802140146_create_users.ts" example
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

TypeScript 마이그레이션은 별도의 빌드 단계 없이 직접 임포트됩니다. 이는 Node.js의 타입 스트리핑(type stripping) 기능에 의존하므로(CLI는 해당 기능이 지원되는 Node >= 22.18이 필요하며 Bun도 동작합니다), 마이그레이션은 제거 가능한(erasable) TypeScript 문법만 사용해야 합니다. 즉, 타입 어노테이션은 괜찮지만 enum과 namespace는 사용할 수 없습니다. 기본 이름(basename)이 동일한 두 파일(예: `.ts`와 `.js` 사본)이 존재하면 오류가 발생합니다.

## create {#create}

새 마이그레이션 파일을 생성합니다. 타임스탬프 접두사는 자동으로 생성됩니다.

```bash
kysera migrate create add_users_table
```

**옵션:**

| 옵션                    | 설명                                                             |
| ----------------------- | ---------------------------------------------------------------- |
| `-d, --dir <path>`      | 마이그레이션 디렉터리 (기본값: `./migrations`)                   |
| `--directory <path>`    | `--dir`의 별칭                                                   |
| `-t, --template <type>` | 마이그레이션 템플릿 (기본값: `default`)                          |
| `--ts` / `--no-ts`      | TypeScript(기본값) 또는 JavaScript 생성                          |
| `--table <name>`        | 테이블 기반 템플릿용 테이블 이름                                 |
| `--columns <list>`      | 쉼표로 구분된 컬럼 정의 (`name:type:nullable:default`)           |
| `--json`                | `{ name, filename, path, template, timestamp }`를 JSON으로 출력  |

:::note
`migrate create`는 `--dir` 또는 `--directory`를 받습니다. 둘 다 지정된 경우 명시적 `--dir`이 우선합니다. 이 명령어는 `migrations.directory` 설정을 무시합니다. 다른 모든 migrate 명령어는 설정을 따릅니다.
:::

**템플릿:** `default`, `create-table`, `alter-table`, `add-columns`, `drop-columns`, `create-index`, `drop-index`, `add-foreign-key`, `seed-data`. `alter-table`, `add-columns`, `drop-columns`, `add-foreign-key` 템플릿에는 `--table`이 필수입니다. `create-table`은 `--table`을 생략하면 마이그레이션 이름에서 테이블 이름을 유추합니다(`add_posts` → `posts`).

`seed-data`의 경우 `--table`을 지정하고 `up`에 행 데이터를 채워 넣으세요. 생성된 `down`은 해당 가드를 정확히 그 행들만 대상으로 하는 롤백 코드로 교체하기 전까지는 예외를 던집니다. 마이그레이션을 적용하기 전에 안정적인 식별자를 기록해 두고 격리된 데이터베이스에서 양방향을 모두 테스트하세요.

**예제:**

```bash
# Empty up/down skeleton
kysera migrate create add_users_table

# Create-table skeleton with columns
kysera migrate create create_posts --template create-table --table posts \
  --columns "title:varchar(255),body:text:nullable,views:integer::0"

# JavaScript migration
kysera migrate create add_flags --no-ts
```

## up {#up}

대기 중인 마이그레이션을 가장 오래된 것부터 실행합니다.

```bash
kysera migrate up
```

**옵션:**

| 옵션                   | 설명                                                   |
| ---------------------- | ------------------------------------------------------ |
| `-t, --to <migration>` | 특정 마이그레이션까지 실행 (해당 마이그레이션 포함)    |
| `--steps <number>`     | 실행할 마이그레이션 개수                               |
| `--count <number>`     | `--steps`의 별칭                                       |
| `--dry-run`            | 데이터베이스를 변경하지 않고 실행 계획만 표시          |
| `-v, --verbose`        | 상세 출력 표시                                         |
| `-c, --config <path>`  | 설정 파일 경로                                         |
| `--json`               | 결과를 JSON으로 출력                                   |
| `-s, --schema <name>`  | PostgreSQL 스키마 이름 (기본값: `public`)              |

**예제:**

```bash
# Run everything pending
kysera migrate up

# Only the next two
kysera migrate up --steps 2

# Everything up to and including a target
kysera migrate up --to 20260802140146_add_posts

# See the plan first
kysera migrate up --dry-run
```

진행 상황은 마이그레이션당 한 줄씩 stderr로 출력됩니다:

```
Running migrations
↑ 20260802140146_add_posts ✓ (85ms)
↑ 20260802140146_add_users ✓ (5ms)

[OK] 2 migrations completed successfully (90ms)
```

**JSON 형식** — 실제 실행은 `{ executed, count, duration, dryRun: false }`를 출력하고, dry run은 실행 계획을 출력합니다:

```bash
$ kysera migrate up --dry-run --json
{
  "dryRun": true,
  "count": 2,
  "plan": [
    { "name": "20260802140146_add_posts", "path": "/work/my-app/migrations/20260802140146_add_posts.ts" },
    { "name": "20260802140146_add_users", "path": "/work/my-app/migrations/20260802140146_add_users.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

마이그레이션이 실패하면 실행은 그 지점에서 중단되며(각 마이그레이션은 자체 트랜잭션에서 실행되므로 이미 적용된 마이그레이션은 유지됨), 오류 메시지는 실패 전에 적용된 마이그레이션 목록, 남은 마이그레이션 목록, 그리고 실패한 파일 경로를 정확히 나열합니다.

:::note{title="up --force는 제거됨"}
이전 CLI 버전에는 `up --force` 플래그가 있었지만, 새로 구축된 러너에는 `up`용 force 모드가 없습니다 — 실패한 마이그레이션을 수정한 후 다시 실행하세요.
:::

## down {#down}

마이그레이션을 가장 최근 것부터 롤백합니다. **기본적으로 가장 최근 마이그레이션 1개만 롤백됩니다.**

```bash
kysera migrate down
```

**옵션:**

| 옵션                   | 설명                                                     |
| ---------------------- | -------------------------------------------------------- |
| `--steps <number>`     | 롤백할 마이그레이션 개수                                 |
| `--count <number>`     | `--steps`의 별칭                                         |
| `-t, --to <migration>` | 지정한 마이그레이션 *이후*의 모든 항목 롤백              |
| `--all`                | 모든 마이그레이션 롤백                                   |
| `--dry-run`            | 데이터베이스를 변경하지 않고 롤백 계획만 표시            |
| `-v, --verbose`        | 상세 출력 표시                                           |
| `-c, --config <path>`  | 설정 파일 경로                                           |
| `--force`              | 확인 프롬프트 건너뛰기 (`--all`에서 사용)                |
| `--json`               | 결과를 JSON으로 출력                                     |
| `-s, --schema <name>`  | PostgreSQL 스키마 이름 (기본값: `public`)                |

**예제:**

```bash
# Rollback the most recent migration (no prompt)
kysera migrate down

# Rollback the last three
kysera migrate down --steps 3

# Rollback everything applied after a target (the target itself stays)
kysera migrate down --to 20260802140146_add_posts

# Rollback everything — prompts in a terminal, requires --force headless
kysera migrate down --all --force

# Preview
kysera migrate down --dry-run
```

**JSON 형식** — 실제 실행은 `{ rolledBack, count, duration, dryRun: false }`를 출력하며, dry run은 `up --dry-run --json`과 동일한 `{ dryRun: true, count, plan, table, dialect }` 형식을 갖습니다.

:::warning{title="롤백 동작 방식"}
- 옵션 없는 `down`은 정확히 **하나**의 마이그레이션만 롤백하며, 확인 프롬프트 없이 바로 실행됩니다. 맨 위에 어떤 마이그레이션이 있는지 확실하지 않다면 먼저 `--dry-run`을 사용하세요.
- `--to <name>`은 `<name>` 자체는 적용된 상태로 두고 `<name>` *이후*에 실행된 모든 항목을 롤백합니다.
- `--all`에는 안전장치가 있습니다: TTY 환경에서는 확인 프롬프트를 띄우며, `--force`를 지정하지 않으면 CI/파이프/JSON 모드에서 **실패**합니다 — 파괴적인 작업은 절대 자동으로 진행되지 않습니다.
- 기록된 마이그레이션의 파일이 삭제된 경우, `down`은 이를 조용히 건너뛰어 스키마와 기록 간 불일치를 남기는 대신 거부(`FILE_NOT_FOUND`)합니다. 파일을 복원하거나 `baseline`으로 현재 상태를 편입하세요.
:::

## status {#status}

실행 완료된 마이그레이션과 대기 중인 마이그레이션을 표시합니다. 읽기 전용입니다.

```bash
kysera migrate status
```

**옵션:**

| 옵션                  | 설명                                             |
| --------------------- | ------------------------------------------------ |
| `--json`              | JSON으로 출력                                    |
| `-v, --verbose`       | dialect/schema/directory/table 세부 정보 표시    |
| `-c, --config <path>` | 설정 파일 경로                                   |
| `-s, --schema <name>` | PostgreSQL 스키마 이름 (기본값: `public`)        |

텍스트 출력은 실행 완료된 마이그레이션(타임스탬프와 함께 표시되며, 파일이 사라진 경우 표시됨)과 대기 중인 마이그레이션을 나열합니다. JSON 형식은 CI 소비자를 위해 안정적으로 유지됩니다:

```bash
$ kysera migrate status --json
{
  "total": 2,
  "executed": [
    {
      "name": "20260802140146_add_posts",
      "executedAt": "2026-08-02T08:01:47.000Z",
      "checksum": "818423de0f33a778218558a64d0524c3e95193aa..."
    }
  ],
  "pending": [
    { "name": "20260802150000_add_comments", "path": "/work/my-app/migrations/20260802150000_add_comments.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

`--verbose --json`을 함께 사용하면 `database` 객체(dialect, schema, connection)가 추가되며, 연결 문자열의 자격 증명(credential)은 항상 마스킹 처리됩니다.

## list {#list}

마이그레이션 목록을 표시하며, 선택적으로 필터링할 수 있습니다. 읽기 전용이며, 마이그레이션 디렉터리가 아직 존재하지 않을 때 데이터베이스에 연결할 수 없어도 동작합니다(`[]` 출력).

```bash
kysera migrate list
```

**옵션:**

| 옵션                  | 설명                                      |
| --------------------- | ----------------------------------------- |
| `--pending`           | 대기 중인 마이그레이션만 표시             |
| `--executed`          | 실행 완료된 마이그레이션만 표시           |
| `--json`              | JSON으로 출력                             |
| `-c, --config <path>` | 설정 파일 경로                            |
| `-s, --schema <name>` | PostgreSQL 스키마 이름 (기본값: `public`) |

`list --json`은 마이그레이션당 하나의 항목을 담은 평탄한 **배열**입니다:

```bash
$ kysera migrate list --json
[
  {
    "name": "20260802140146_add_posts",
    "timestamp": "20260802140146",
    "status": "executed",
    "executedAt": "2026-08-02T08:01:47.000Z",
    "path": "/work/my-app/migrations/20260802140146_add_posts.ts"
  }
]
```

## baseline {#baseline}

마이그레이션을 **실행하지 않고** 실행 완료 상태로 표시합니다 — 수동으로, 다른 도구로, 또는 데이터베이스 복원을 통해 이미 존재하는 스키마를 편입할 때 사용합니다.

```bash
kysera migrate baseline <names...>
kysera migrate baseline --all
```

**옵션:**

| 옵션                  | 설명                                        |
| --------------------- | ------------------------------------------- |
| `--all`               | 대기 중인 모든 마이그레이션을 baseline 처리 |
| `-v, --verbose`       | 상세 출력 표시                              |
| `-c, --config <path>` | 설정 파일 경로                              |
| `--json`              | 결과를 JSON으로 출력                        |
| `-s, --schema <name>` | PostgreSQL 스키마 이름 (기본값: `public`)   |

이미 실행된 이름은 건너뛰고(오류가 아니라 건너뛴 항목으로 보고됨), 알 수 없는 이름은 사용 가능한 마이그레이션 목록과 함께 실패합니다. JSON 형식: `{ marked, skipped, count, table, dialect }`.

**일반적인 흐름 — 기존 데이터베이스 편입:**

```bash
# The schema already matches migrations 1..N; record that fact:
kysera migrate baseline --all

# From here on, only new migrations actually run:
kysera migrate up
```
## verify {#verify}

실행 시점에 기록된 SHA-256 체크섬을 사용하여 실행된 마이그레이션을 디스크의 파일과 비교합니다. 이는 히스토리 변조를 방지하기 위한 안전장치로, 마이그레이션이 실행된 *이후에* 파일이 수정되면 해당 파일은 더 이상 데이터베이스에 실제로 적용된 내역과 일치하지 않게 됩니다.

```bash
kysera migrate verify
```

**옵션:**

| 옵션                  | 설명                                                              |
| --------------------- | ----------------------------------------------------------------- |
| `--update`            | 체크섬이 없는 실행 완료 레코드에 현재 파일 체크섬 저장            |
| `-v, --verbose`       | 상세 출력 표시                                                    |
| `-c, --config <path>` | 설정 파일 경로                                                    |
| `--json`              | 결과를 JSON으로 출력                                              |
| `-s, --schema <name>` | PostgreSQL 스키마 이름 (기본값: `public`)                         |

세 가지 검사 결과 유형:

| 유형               | 의미                                                             | 검사 실패 여부      |
| ------------------ | ---------------------------------------------------------------- | ------------------- |
| `modified`         | 파일 내용이 실행 시점에 기록된 체크섬과 다름                     | 예                  |
| `missing_file`     | 실행된 마이그레이션의 파일이 존재하지 않음                       | 예                  |
| `unknown_checksum` | 체크섬 도입 이전 레코드(구버전 CLI 또는 라이브러리로 기록됨)     | 아니오 (경고만 표시) |

불일치(drift)가 감지되면 명령은 에러 코드 `MIGRATION_DRIFT`와 함께 종료 코드 `1`로 종료됩니다. 체크섬이 없는 레코드는 `--update`를 통해 현재 파일 해시를 저장할 수 있습니다(이미 존재하지만 일치하지 않는 체크섬은 덮어쓰지 않습니다).

```bash
$ kysera migrate verify --json
{
  "ok": true,
  "checked": 2,
  "pending": 0,
  "adopted": [],
  "issues": [],
  "table": "migrations",
  "dialect": "postgres"
}
```

## reset {#reset}

**모든** 마이그레이션을 롤백합니다. 선택적으로 이후 마이그레이션 재실행 및 시드(seed) 실행을 수행할 수 있습니다.

```bash
kysera migrate reset --force
```

**옵션:**

| 옵션                  | 설명                                      |
| --------------------- | ----------------------------------------- |
| `--force`             | 확인 프롬프트 건너뛰기                    |
| `--run`               | 초기화 후 마이그레이션 다시 실행          |
| `--seed`              | 초기화 후 시드 실행                       |
| `-c, --config <path>` | 설정 파일 경로                            |
| `-v, --verbose`       | 상세 출력 표시                            |
| `--json`              | 결과를 JSON으로 출력                      |
| `-s, --schema <name>` | PostgreSQL 스키마 이름 (기본값: `public`) |

## fresh {#fresh}

스키마 내의 (마이그레이션으로 생성된 테이블뿐만 아니라) **모든 테이블**을 삭제한 뒤, 처음부터 모든 마이그레이션을 실행합니다.

```bash
kysera migrate fresh --force
```

**옵션:**

| 옵션                  | 설명                                      |
| --------------------- | ----------------------------------------- |
| `--seed`              | 마이그레이션 후 시드 실행                 |
| `--force`             | 확인 프롬프트 건너뛰기                    |
| `-c, --config <path>` | 설정 파일 경로                            |
| `-v, --verbose`       | 상세 출력 표시                            |
| `--json`              | 결과를 JSON으로 출력                      |
| `-s, --schema <name>` | PostgreSQL 스키마 이름 (기본값: `public`) |

:::danger{title="reset과 fresh는 데이터를 삭제합니다"}
`reset`은 모든 `down()`을 역순으로 실행하며, `fresh`는 마이그레이션으로 생성되지 않은 테이블을 포함해 대상 스키마의 모든 테이블을 삭제합니다(PostgreSQL에서는 CASCADE 적용). 두 명령 모두 TTY 환경에서는 확인 프롬프트를 표시하며, 헤드리스(headless) 환경에서는 **`--force` 없이 실행 시 실패**합니다. 먼저 백업을 수행하세요 (`kysera db dump -o backup.sql`).
:::

## CI 레시피 {#ci-recipes}

```bash
# Fail the pipeline when migrations are pending
test "$(kysera migrate status --json | jq '.pending | length')" -eq 0

# Detect migration-history tampering
kysera migrate verify        # exits 1 on drift

# Review what a deploy would do
kysera migrate up --dry-run --json | jq -r '.plan[].name'

# Apply, with machine-readable result
kysera migrate up --json
```

PostgreSQL과 MySQL에서는 동시 배포 작업이 안전하게 처리됩니다. 권고 잠금(advisory lock)으로 인해 두 번째 실행기는 대기하게 되며, `migrations.lockTimeout` 이후에도 첫 번째 작업이 계속 진행 중이면 `MIGRATION_LOCKED` 오류로 실패합니다(`--json` 모드에서는 stderr의 `error.code`로도 출력됩니다).

## 멀티 테넌트 스키마 {#multi-tenant-schemas}

모든 하위 명령은 `public` 이외의 PostgreSQL 스키마에서 동작하도록 `-s, --schema <name>` 옵션을 지원하며, 각 스키마는 자체 추적 테이블을 가집니다. 우선순위는 `--schema` 플래그 > `migrations.schema` > `database.schema` > `public` 순입니다. 테넌트 스키마 프로비저닝에 대해서는 [schema](/ko/docs/cli/schema)를 참고하세요.

```bash
kysera migrate up --schema tenant_acme
kysera migrate status --schema tenant_acme --json
```

## 참고 항목 {#see-also}

- [@kysera/migrations](/ko/docs/api/migrations) — CLI의 기반이 되는 라이브러리 실행기
- [db](/ko/docs/cli/db) — 파괴적 작업 전후의 덤프/복원
- [doctor](/ko/docs/cli/doctor) — 마이그레이션 상태 검사 포함
- [설정](/ko/docs/cli/configuration) — `migrations.*` 설정
