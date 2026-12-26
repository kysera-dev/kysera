---
title: "query"
description: "데이터베이스 쿼리 유틸리티 및 도구"
slug: "/ko/docs/cli/query"
locale: "ko"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

타임스탬프 기반 쿼리, 소프트 삭제된 레코드 관리 및 쿼리 분석을 위한 데이터베이스 쿼리 유틸리티입니다.

## 명령어 {#commands}

| 명령어         | 설명                           |
| -------------- | ------------------------------ |
| `by-timestamp` | 타임스탬프 범위로 레코드 조회  |
| `soft-deleted` | 소프트 삭제된 레코드 관리      |
| `analyze`      | 쿼리 성능 분석                 |
| `explain`      | 쿼리 실행 계획 표시            |

## by-timestamp {#by-timestamp}

유연한 날짜 범위를 사용하여 타임스탬프 기준으로 레코드를 조회합니다.

```bash
kysera query by-timestamp [options]
```

### 옵션 {#options}

| 옵션                  | 설명                                                     |
| --------------------- | -------------------------------------------------------- |
| `-t, --table <name>`  | 조회할 테이블 이름 (필수)                                |
| `-c, --column <name>` | 타임스탬프 컬럼 이름 (기본값: created_at)                |
| `--from <date>`       | 시작 날짜 (ISO 형식)                                     |
| `--to <date>`         | 종료 날짜 (ISO 형식)                                     |
| `--last <duration>`   | 최근 N시간/일/주/개월 (예: 24h, 7d, 2w, 1m)              |
| `--order <dir>`       | 정렬 순서: asc 또는 desc (기본값: desc)                  |
| `-l, --limit <n>`     | 결과 개수 제한 (기본값: 100)                             |
| `--json`              | JSON으로 출력                                            |
| `--config <path>`     | 설정 파일 경로                                           |

### 기간 형식 {#duration-format}

`--last` 옵션은 다음 형식을 지원합니다:

- `Nh` - 최근 N시간 (예: `24h`)
- `Nd` - 최근 N일 (예: `7d`)
- `Nw` - 최근 N주 (예: `2w`)
- `Nm` - 최근 N개월 (예: `1m`)

### 예제 {#examples}

```bash
# Query users created in the last 24 hours
kysera query by-timestamp --table users --last 24h

# Query orders from last 7 days
kysera query by-timestamp --table orders --last 7d

# Query with specific date range
kysera query by-timestamp --table posts \
  --from "2025-01-01" \
  --to "2025-01-31"

# Query by updated_at column
kysera query by-timestamp --table products \
  --column updated_at \
  --last 1w

# Query oldest first
kysera query by-timestamp --table logs --last 24h --order asc

# Output as JSON
kysera query by-timestamp --table events --last 1h --json
```

### 출력 {#output}

결과는 조회한 테이블의 모든 컬럼을 보여주는 포맷된 테이블로 표시됩니다. NULL 값은 회색으로 표시되며 날짜는 ISO 문자열 형식으로 출력됩니다.

## soft-deleted {#soft-deleted}

@kysera/soft-delete 플러그인을 사용하는 테이블에서 소프트 삭제된 레코드를 관리합니다.

```bash
kysera query soft-deleted [options]
```

### 옵션 {#options-1}

| 옵션                  | 설명                                          |
| --------------------- | --------------------------------------------- |
| `-t, --table <name>`  | 조회할 테이블 이름 (필수)                     |
| `-c, --column <name>` | 소프트 삭제 컬럼 이름 (기본값: deleted_at)    |
| `-r, --restore <id>`  | ID로 소프트 삭제된 레코드 복원                |
| `--purge`             | 소프트 삭제된 모든 레코드 영구 삭제           |
| `--force`             | 영구 삭제 시 확인 생략                        |
| `-l, --limit <n>`     | 결과 개수 제한 (기본값: 100)                  |
| `--json`              | JSON으로 출력                                 |
| `--config <path>`     | 설정 파일 경로                                |
| `-s, --schema <name>` | PostgreSQL 스키마 이름 (기본값: public)       |

### 예제 {#examples-1}

```bash
# List soft-deleted users
kysera query soft-deleted -t users

# List soft-deleted records with custom column
kysera query soft-deleted -t users -c deleted_at

# Restore a specific record
kysera query soft-deleted -t users --restore 123

# Purge all soft-deleted records (with confirmation)
kysera query soft-deleted -t users --purge

# Purge without confirmation
kysera query soft-deleted -t users --purge --force
```

## analyze {#analyze}

쿼리 성능을 분석하고 최적화할 수 있는 지점을 파악합니다.

```bash
kysera query analyze [options]
```

쿼리는 `-q/--query`로 전달하거나 `-f/--file`을 통해 파일에서 읽어오며, 위치 인자(positional argument)는 없습니다.

### 옵션 {#options-2}

| 옵션                    | 설명                                                |
| ----------------------- | --------------------------------------------------- |
| `-q, --query <sql>`     | 분석할 SQL 쿼리                                     |
| `-f, --file <path>`     | 파일에서 쿼리 읽기                                  |
| `--format <type>`       | 출력 형식: simple, detailed, json (기본값: simple)  |
| `-i, --show-indexes`    | 인덱스 사용 정보 표시                               |
| `-s, --show-statistics` | 테이블 통계 표시                                    |
| `--suggestions`         | 최적화 제안 표시 (기본값: true)                     |
| `-b, --benchmark <n>`   | 쿼리를 N회 벤치마크 실행 (기본값: 1)                |
| `--json`                | 결과를 JSON으로 출력 (`--format json`과 동일)       |
| `-c, --config <path>`   | 설정 파일 경로                                      |

### 예제 {#examples-2}

```bash
# Analyze a SELECT query
kysera query analyze -q "SELECT * FROM users WHERE status = 'active'"

# Analyze a query stored in a file
kysera query analyze -f ./queries/dashboard.sql

# Detailed report with index usage and statistics
kysera query analyze -q "SELECT * FROM orders" --format detailed -i -s

# Benchmark the query 10 times
kysera query analyze -q "SELECT * FROM users" -b 10

# Machine-readable output
kysera query analyze -q "SELECT * FROM users" --format json
```

### 출력 {#output-1}

분석 결과에는 다음이 포함됩니다:

- 쿼리 유형 감지
- 참조된 테이블
- 인덱스 사용 권장 사항
- 잠재적 성능 문제
- 최적화 제안

## explain {#explain}

데이터베이스에서 쿼리 실행 계획을 표시합니다.

```bash
kysera query explain [options]
```

`analyze`와 마찬가지로 쿼리는 `-q/--query` 또는 `-f/--file`로 전달하며, 위치 인자는 없습니다.

### 옵션 {#options-3}

| 옵션                  | 설명                                                             |
| --------------------- | ---------------------------------------------------------------- |
| `-q, --query <sql>`   | 실행 계획을 확인할 SQL 쿼리                                      |
| `-f, --file <path>`   | 파일에서 쿼리 읽기                                               |
| `-a, --analyze`       | 쿼리를 실제로 실행하고 실제 소요 시간 표시 (EXPLAIN ANALYZE)     |
| `-v, --verbose`       | 상세 출력 표시                                                   |
| `--format <type>`     | 출력 형식: text, json, tree, yaml (기본값: text)                 |
| `--buffers`           | 버퍼 사용량 표시 (PostgreSQL)                                    |
| `--costs`             | 비용 추정치 표시 (기본값: true)                                  |
| `--timing`            | 타이밍 정보 표시 (기본값: true)                                  |
| `--summary`           | 끝에 요약 표시 (기본값: true)                                    |
| `--json`              | 결과를 JSON으로 출력 (`--format json`과 동일)                    |
| `-c, --config <path>` | 설정 파일 경로                                                   |
| `-s, --schema <name>` | PostgreSQL 스키마 이름 (기본값: public)                          |

### 예제 {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### 데이터베이스별 실행 계획 {#database-specific-plans}

**PostgreSQL:**

```
EXPLAIN [ANALYZE] <query>
```

**MySQL:**

```
EXPLAIN <query>
```

**SQLite:**

```
EXPLAIN QUERY PLAN <query>
```

## 사용 사례 {#use-cases}

### 최근 활동 감사 {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### 소프트 삭제 관리 {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### 성능 문제 해결 {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## 설정 {#configuration}

query 명령어는 `kysera.config.ts`의 데이터베이스 설정을 사용합니다:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## 참고 {#see-also}

- [Debug 명령어](/ko/docs/cli/debug) - 쿼리 디버깅 및 프로파일링
- [@kysera/soft-delete](/ko/docs/plugins/soft-delete) - 소프트 삭제 플러그인
- [페이지네이션 가이드](/ko/docs/guides/pagination) - 커서 및 오프셋 페이지네이션
