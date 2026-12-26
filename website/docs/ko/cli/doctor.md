---
title: "doctor"
description: "환경, 설정, 드라이버 및 데이터베이스 상태 진단"
slug: "/ko/docs/cli/doctor"
locale: "ko"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

환경을 한 번에 점검하는 진단 명령어입니다. CLI가 설정 파일을 찾지 못하거나, 드라이버가 로드되지 않거나, 마이그레이션이 예상과 다르게 동작하는 등 무언가 이상할 때, 혹은 CI 파이프라인에서 마이그레이션을 실행하기 전에 빠르게 실패를 감지하는 첫 단계로 `kysera doctor`를 사용하세요. 런타임, 설정 탐색 및 유효성 검사, 데이터베이스 드라이버, 데이터베이스 연결 상태, 마이그레이션 상태, 설치된 `@kysera/*` 패키지 버전을 점검한 뒤 pass/warn/fail 리포트를 출력합니다.

```bash
kysera doctor
```

## 옵션 {#options}

| 옵션                  | 설명           |
| --------------------- | -------------- |
| `--json`              | JSON 형식으로 출력 |
| `-c, --config <path>` | 설정 파일 경로 |

## 점검 항목 {#what-gets-checked}

점검 항목은 `<section>.<name>` 형식의 네임스페이스로 구분되며 다섯 가지 섹션으로 그룹화됩니다:

| 섹션       | 점검 내용                                                                                                                                      |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`  | CLI의 `engines` 제약 조건(`>=22.18.0`) 대비 Node 버전; 플랫폼/아키텍처(Bun에서 실행 중인 경우 Bun으로 보고)                                   |
| `config`   | 탐색에서 선택된 설정 파일(`--config` > `KYSERA_CONFIG` > 상위 디렉터리 탐색); 인식된 환경 입력(`DATABASE_URL`, `.env`); 유효성 검사           |
| `drivers`  | 설정된 방언(`pg`, `mysql2`, 또는 `better-sqlite3`)용 드라이버의 임포트 가능 여부 및 해석된 버전                                                |
| `database` | 지연 시간을 포함한 연결 상태(`SELECT 1`); 마이그레이션 상태(추적 테이블 존재 여부, 실행됨/대기 중 개수)                                        |
| `versions` | CLI 자체 버전과 `node_modules`에서 발견된 모든 `@kysera/*` 패키지 버전(CLI 버전과 차이가 있으면 경고 표시)                                     |

모든 점검 프로브는 중간에 중단하지 않고 결과를 보고합니다. 문제가 있는 환경 자체가 이 명령어의 주요 대상이므로, 실패한 프로브는 `fail` 항목으로 기록되고 나머지 섹션도 계속 실행됩니다. 누락된 선행 조건(데이터베이스 미설정, 데이터베이스 연결 불가 등)에 의존하는 점검은 실패가 아닌 건너뛴 경고로 보고됩니다.

## 종료 코드 {#exit-code}

`kysera doctor`는 실패한 점검이 없으면(경고는 허용됨) `0`으로 종료하고, 그렇지 않으면 `1`로 종료합니다. 따라서 CI 게이트로 바로 활용할 수 있습니다.

## 예제 {#example}

```bash
$ kysera doctor

Kysera Doctor

Runtime
  [OK] node: v24.13.0 (satisfies >=22.18.0)
  [OK] platform: darwin arm64 (node v24.13.0)

Configuration
  [OK] discovery: /work/my-app/kysera.config.ts
  [OK] env: DATABASE_URL not set; .env present; --config not given
  [OK] validation: valid (dialect: postgres)

Drivers
  [OK] pg: v8.23.1 (dialect: postgres)

Database
  [OK] connect: connected in 4ms (dialect: postgres)
  [WARN] migrations: 12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'

Versions
  [OK] cli: @kysera/cli v0.10.7
  [OK] packages: 4 package(s) at v0.10.7: core@0.10.7, dal@0.10.7, executor@0.10.7, repository@0.10.7

Summary: 9 pass, 1 warn, 0 fail
```

## JSON 출력 {#json-output}

`--json` 옵션을 사용하면 리포트가 단일 객체로 출력됩니다. `checks`는 `{ id, status, detail }` 객체 배열이며, `summary`는 각 상태별 개수를 집계하고 `summary.status`에는 개별 상태 중 가장 심각한 상태가 기록됩니다:

```bash
kysera doctor --json
```

```json
{
  "checks": [
    { "id": "runtime.node", "status": "pass", "detail": "v24.13.0 (satisfies >=22.18.0)" },
    { "id": "config.validation", "status": "pass", "detail": "valid (dialect: postgres)" },
    { "id": "database.connect", "status": "pass", "detail": "connected in 4ms (dialect: postgres)" },
    { "id": "database.migrations", "status": "warn", "detail": "12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'" }
  ],
  "summary": { "pass": 9, "warn": 1, "fail": 0, "status": "warn" }
}
```

## CI 활용 예 {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="경고는 참고용 정보입니다"}
대기 중인 마이그레이션, 설정 파일 누락(기본값 사용), `@kysera/*` 버전 불일치는 모두 `fail`이 아닌 `warn`으로 표시되며 종료 코드는 `0`으로 유지됩니다. 경고 발생 시에도 빌드를 실패 처리하려면 더 엄격한 `jq -e '.summary.status == "pass"'` 형식을 사용하세요.
:::

## 참고 {#see-also}

- [health](/ko/docs/cli/health) — 환경이 정상인 상태에서 수행하는 주기적 상태 점검 및 메트릭
- [migrate](/ko/docs/cli/migrate) — 대기 중인 마이그레이션 경고에 대한 후속 조치
- [설정](/ko/docs/cli/configuration) — 설정 탐색 및 우선순위 동작 방식
