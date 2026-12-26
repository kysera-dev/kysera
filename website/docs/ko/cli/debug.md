---
title: "debug"
description: "디버그 및 성능 분석 도구"
slug: "/ko/docs/cli/debug"
locale: "ko"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

SQL 쿼리와 데이터베이스 작업을 위한 디버그 및 성능 분석 도구입니다.

:::warning{title="쿼리 전달 시 -q 대신 --query를 사용하세요"}
축약형 `-q`는 전역 quiet 플래그로 소비되므로 `kysera debug profile -q "SELECT 1"`은 "too many arguments" 오류와 함께 실패합니다. 항상 전체 형태인 `--query`를 사용하세요(아래 예제에서도 동일하게 사용합니다).
:::

## 명령어 {#commands}

| 명령어            | 설명                                  |
| ----------------- | ------------------------------------- |
| `sql`             | 실시간 SQL 쿼리 모니터링 및 디버깅    |
| `profile`         | 쿼리 프로파일링 및 성능 분석          |
| `errors`          | 오류 분석 및 진단                     |
| `circuit-breaker` | 서킷 브레이커 상태 확인 및 관리       |
| `analyzer`        | 쿼리 패턴 분석기                      |

## sql {#sql}

실시간 SQL 쿼리 모니터링 및 디버깅을 제공합니다.

```bash
kysera debug sql [options]
```

### 옵션 {#options}

| 옵션                        | 설명                                            |
| --------------------------- | ----------------------------------------------- |
| `-w, --watch`               | 감시 모드 - 실시간으로 쿼리 모니터링            |
| `-f, --filter <pattern>`    | 패턴(정규 표현식)으로 쿼리 필터링               |
| `-h, --highlight <keyword>` | 특정 키워드 강조 표시                           |
| `--show-params`             | 쿼리 파라미터 표시                              |
| `--show-duration`           | 쿼리 실행 시간 표시                             |
| `-l, --limit <n>`           | 표시할 쿼리 수 제한 (기본값: 50)                |
| `-c, --config <path>`       | 설정 파일 경로                                  |

### 예제 {#examples}

```bash
# Watch queries in real-time
kysera debug sql --watch

# Watch with duration display
kysera debug sql --watch --show-duration

# Filter queries by pattern
kysera debug sql --watch --filter "SELECT.*users"

# Highlight specific keywords
kysera debug sql --watch --highlight "JOIN"

# Show query parameters
kysera debug sql --watch --show-params

# Analyze recent queries from logs
kysera debug sql --limit 100
```

### 출력 {#output}

감시 모드에서는 각 쿼리가 다음 정보와 함께 표시됩니다.

- 타임스탬프
- 쿼리 ID 및 상태 (✓ 성공 / ✗ 오류)
- 실행 시간 (`--show-duration` 사용 시)
- 행 수
- 구문 강조가 적용된 SQL
- 파라미터 (`--show-params` 사용 시)

이 명령어는 또한 요약 통계를 제공합니다.

- 빈도별 상위 쿼리 패턴
- 느린 쿼리 (>1초)
- 오류가 발생한 실패 쿼리
- 성공률, 평균 실행 시간, P95 실행 시간

## profile {#profile}

통계 지표를 포함한 쿼리 프로파일링 및 성능 분석을 제공합니다.

```bash
kysera debug profile [options]
```

### 옵션 {#options-1}

| 옵션                     | 설명                                           |
| ------------------------ | ---------------------------------------------- |
| `-q, --query <sql>`      | 프로파일링할 SQL 쿼리                          |
| `-t, --table <name>`     | 특정 테이블에 대한 쿼리 프로파일링             |
| `-o, --operation <type>` | 작업 유형: select, insert, update, delete      |
| `-i, --iterations <n>`   | 반복 횟수 (기본값: 100)                        |
| `-w, --warmup <n>`       | 워밍업 실행 횟수 (기본값: 10)                  |
| `--show-plan`            | 쿼리 실행 계획 표시                            |
| `--compare <query>`      | 다른 쿼리와 비교                               |
| `--json`                 | JSON 형식으로 출력                             |
| `-c, --config <path>`    | 설정 파일 경로                                 |

### 예제 {#examples-1}

```bash
# Profile a specific query
kysera debug profile --query "SELECT * FROM users WHERE status = 'active'"

# Profile table operations
kysera debug profile --table users --operation select

# Profile with execution plan
kysera debug profile --query "SELECT * FROM orders" --show-plan

# Compare two queries
kysera debug profile \
  --query "SELECT * FROM users WHERE id = 1" \
  --compare "SELECT * FROM users WHERE email = 'test@example.com'"

# Custom iterations
kysera debug profile --query "SELECT 1" --iterations 1000 --warmup 50
```

### 출력 {#output-1}

프로파일 결과에는 다음 항목이 포함됩니다.

**성능 지표:**

- 평균 실행 시간
- 최소/최대 실행 시간
- P50(중앙값), P95, P99 백분위수
- 표준 편차

**응답 시간 분포:**

- 시간 분포를 보여주는 히스토그램

**실행 계획** (`--show-plan` 사용 시):

- PostgreSQL: EXPLAIN ANALYZE 출력
- MySQL: EXPLAIN 출력
- SQLite: EXPLAIN QUERY PLAN 출력

**분석:**

- 성능 등급 (Excellent/Good/Moderate/Poor)
- 표준 편차 기반 일관성 등급

## errors {#errors}

오류 분석 및 진단을 제공합니다.

```bash
kysera debug errors [options]
```

### 옵션 {#options-2}

| 옵션                     | 설명                                                      |
| ------------------------ | --------------------------------------------------------- |
| `-s, --since <datetime>` | 지정한 일시(ISO 8601) 이후의 오류 표시                    |
| `--until <datetime>`     | 지정한 일시(ISO 8601)까지의 오류 표시                     |
| `-l, --limit <n>`        | 결과 수 제한 (기본값: 100)                                |
| `-p, --pattern <regex>`  | 패턴으로 오류 필터링                                      |
| `-g, --group-by <field>` | 그룹화 기준: error, table, operation, user (기본값: error) |
| `--show-queries`         | 실패한 쿼리 표시                                          |
| `--json`                 | JSON 형식으로 출력                                        |
| `-c, --config <path>`    | 설정 파일 경로                                            |

### 예제 {#examples-2}

```bash
# Show recent errors
kysera debug errors

# Show errors in a time window
kysera debug errors --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by pattern and show the failing queries
kysera debug errors --pattern "unique" --show-queries

# Group errors by table
kysera debug errors --group-by table
```

## circuit-breaker {#circuit-breaker}

서킷 브레이커 상태 확인 및 관리를 제공합니다.

```bash
kysera debug circuit-breaker [options]
```

### 옵션 {#options-3}

| 옵션                   | 설명                                              |
| ---------------------- | ------------------------------------------------- |
| `-a, --action <type>`  | 작업: status, reset, open, close (기본값: status) |
| `-s, --service <name>` | 서비스 이름: database, cache, api                 |
| `-w, --watch`          | 감시 모드 - 실시간으로 모니터링                   |
| `--force`              | 프롬프트 없이 초기화 확인                         |
| `--json`               | JSON 형식으로 출력                                |
| `-c, --config <path>`  | 설정 파일 경로                                    |

### 예제 {#examples-3}

```bash
# Check circuit breaker status
kysera debug circuit-breaker --action status

# Check specific service
kysera debug circuit-breaker --service database

# Reset circuit breaker
kysera debug circuit-breaker --action reset

# Manually open circuit breaker
kysera debug circuit-breaker --action open --service database

# Close circuit breaker
kysera debug circuit-breaker --action close --service database

# Watch mode - real-time monitoring
kysera debug circuit-breaker --watch

# Configure threshold and timeout
kysera debug circuit-breaker --threshold 10 --timeout 60000
```

### 서킷 브레이커 상태 {#circuit-breaker-states}

| 상태        | 설명                                    |
| ----------- | --------------------------------------- |
| `CLOSED`    | 정상 작동 상태, 요청이 그대로 통과됨    |
| `OPEN`      | 서킷이 열린 상태, 요청이 즉시 실패함    |
| `HALF_OPEN` | 서비스 복구 여부 테스트 중              |

비대화형 모드나 JSON 모드에서 초기화하려면 명시적으로 `--force`를 지정해야 합니다.
읽기와 쓰기는 동일한 `--config` 데이터베이스를 사용하며, 선택한 서비스만 변경됩니다.
영속화가 완료된 후 성공이 보고됩니다. 상태가 누락된 경우 빈 관측 결과로 보고되며,
연결 또는 쓰기 오류가 발생하면 정상 기본값을 임의로 생성하는 대신 명령어가 실패합니다.

`--watch`는 대화형 상태 보기입니다. 각 새로 고침이 완료된 후 1초 뒤에 선택한 데이터베이스를
다시 읽으므로 쿼리가 겹치지 않으며, 느리거나 실패한 읽기가 최신 정상 스냅샷으로 잘못 표시되지
않습니다. Ctrl+C 또는 SIGTERM을 보내면 진행 중인 읽기가 정리된 후 보기가 종료됩니다.
JSON 자동화에는 개별 `--json` 스냅샷을 사용하며, JSON 또는 상태 변경 옵션을 `--watch`와
함께 사용하면 연결 전에 거부됩니다. 오류 임계값과 재시도 간격은 영속화된 런타임 상태에서
조회되며, 이 명령어로 해당 값을 설정할 수는 없습니다.

## analyzer {#analyzer}

최적화 기회, 인덱스 사용 현황 및 성능 인사이트를 식별하기 위한 쿼리 분석기입니다.

```bash
kysera debug analyzer [options]
```

### 옵션 {#options-4}

| 옵션                  | 설명                                      |
| --------------------- | ----------------------------------------- |
| `-q, --query <sql>`   | 분석할 SQL 쿼리                           |
| `-t, --table <name>`  | 특정 테이블에 대한 쿼리 분석              |
| `-e, --explain`       | 실행 계획 표시                            |
| `-s, --suggestions`   | 최적화 제안 표시 (기본값: true)           |
| `-i, --indexes`       | 인덱스 사용 현황 분석                     |
| `--statistics`        | 테이블 통계 표시                          |
| `--json`              | JSON 형식으로 출력                        |
| `-c, --config <path>` | 설정 파일 경로                            |

### 예제 {#examples-4}

```bash
# Analyze a specific query
kysera debug analyzer --query "SELECT * FROM users WHERE email = 'test@example.com'"

# Analyze with execution plan
kysera debug analyzer --query "SELECT * FROM orders" --explain

# Analyze table indexes
kysera debug analyzer --table users --indexes

# Show table statistics
kysera debug analyzer --table orders --statistics

# Get optimization suggestions
kysera debug analyzer --query "SELECT * FROM users" --suggestions

# Full analysis with all features
kysera debug analyzer --table users --indexes --statistics --suggestions

# Output as JSON
kysera debug analyzer --table users --json
```

### 출력 {#output-2}

**쿼리 분석:**

- 예상 비용 및 행 수
- 인덱스 권장 사항
- 누락된 인덱스 감지
- 쿼리 복잡도 점수

**인덱스 분석 (`--indexes` 사용 시):**

- 인덱스 사용 통계
- 미사용 인덱스
- 중복 인덱스
- 권장 인덱스

**테이블 통계 (`--statistics` 사용 시):**

- 행 수
- 테이블 크기
- 인덱스 크기
- 평균 행 크기

## 설정 {#configuration}

디버그 명령어는 `kysera.config.ts`의 데이터베이스 설정을 사용합니다.

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## 요구 사항 {#requirements}

일부 디버그 기능에는 추가 설정이 필요합니다.

### 쿼리 로깅 테이블 {#query-logging-table}

감시 모드 없이 `debug sql`을 사용하려면 다음 설정이 필요합니다.

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Kysera 디버그 플러그인 {#kysera-debug-plugin}

자동 쿼리 로깅을 사용하려면 `@kysera/debug`의 `withDebug`로 데이터베이스를 감싸세요.

```typescript
import { withDebug } from '@kysera/debug'

const db = withDebug(baseDb, {
  logQuery: true, // Log every query (default: true)
  logParams: false, // Include bound parameters
  slowQueryThreshold: 1000, // ms; slower queries are flagged
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms): ${sql}`)
  },
  maxMetrics: 1000 // Metrics buffer size
})
```

사용자 정의 `logger`를 전달하여 자체 로깅 시스템을 통해 출력을 라우팅할 수도 있습니다.

## 참고 자료 {#see-also}

- [Health 명령어](/ko/docs/cli/health) - 데이터베이스 상태 모니터링
- [@kysera/debug](/ko/docs/api/debug) - 디버그 플러그인 API
- [@kysera/infra](/ko/docs/api/infra) - 서킷 브레이커 및 복원력
