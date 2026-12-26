---
title: "CLI 개요"
description: "Kysera CLI 도구 개요 및 설치 방법"
slug: "/ko/docs/cli/overview"
locale: "ko"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# Kysera CLI {#kysera-cli}

Kysera용 명령줄 인터페이스로, 데이터베이스 관리, 마이그레이션, 코드 생성 등의 기능을 제공합니다.

## 설치 {#installation}

CLI를 사용하려면 Node.js 22.18 이상이 필요합니다. 프로젝트 루트에 [Omnitron 레지스트리](/ko/docs/getting-started#prerequisites)를 설정하세요. 이 레지스트리는 `@xec-sh/kit`을 제공하며 서드파티 의존성도 프록시합니다. 패키지를 읽을 때는 로그인이 필요하지 않습니다.

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## 빠른 시작 {#quick-start}

설정이 완료된 프로젝트에서 다음 명령어를 실행하세요. 스타터는 자체 레지스트리 설정을 생성합니다. 새 디렉터리와 비어 있는 개발용 데이터베이스를 사용하세요. 의존성을 설치하기 전에 파일을 먼저 살펴보려면 `--no-install`을 추가한 뒤 생성된 프로젝트에서 `npm install`을 실행하세요.

```bash
npm exec -- kysera init my-app --database postgres --package-manager npm --no-git
cd my-app
cp .env.example .env
# Set credentials and DB_NAME in .env for an existing PostgreSQL database.
npm exec -- kysera doctor

npm exec -- kysera migrate create add_users_table
# Implement up and down in the generated migration to create and drop users.
npm exec -- kysera migrate up

# Generate database types, then CRUD operations for the users table.
npm exec -- kysera generate database
npm exec -- kysera generate crud users
npm exec -- kysera health check
```

## 전역 옵션 {#global-options}

```
--version              Show CLI version
--verbose              Detailed output
--quiet                Minimal output
--dry-run              Preview when the selected command supports it
--config <path>        Custom configuration file
--json                 Output as JSON
--no-color             Disable colors
--env <environment>    Set environment (default: development)
-h, --help             Display help
```

전역 플래그는 하위 명령어 **앞과 뒤 모두에서** 인식됩니다 — `kysera --json migrate status`와 `kysera migrate status --json`은 동일하게 동작합니다. 하위 명령어가 동일한 플래그를 자체적으로 정의한 경우에는 하위 명령어에 전달한 값이 우선합니다.

루트 명령어는 의도적으로 `--version`과 `--quiet`을 긴 이름 전용 플래그로 등록하므로, `-v`와 `-q` 같은 단일 문자 단축 플래그는 항상 호출한 하위 명령어에 속합니다: `kysera migrate status -v`는 상세 출력을 활성화하고, `kysera query analyze -q "SELECT 1"`은 쿼리를 전달합니다.

## CLI 규약 {#cli-contracts}

다음 규약은 모든 명령어에 공통으로 적용되므로 안심하고 스크립트를 작성할 수 있습니다:

- **stdout은 데이터, stderr은 진단 정보입니다.** 결과(JSON, 테이블, 생성된 SQL)는 stdout으로 출력되고 진행 상황 안내, 경고, 오류는 stderr로 출력됩니다. `kysera migrate list --json > list.json` 실행 시 스피너 출력이 섞여 들어가지 않습니다.
- **JSON은 출력 형식일 뿐, 승인 의사 표시가 아닙니다.** JSON 결과를 제공하는 명령어는 이를 stdout으로 출력하며, 오류는 stderr에 JSON 문서(`{ "error": { name, message, code, suggestions } }`)로 출력합니다. JSON 모드에서는 대화형 편집을 실행할 수 없으며, 프로젝트 스캐폴딩에는 JSON 결과 규약이 없으므로 `init --json`은 쓰기 전에 실패합니다.
- **종료 코드.** 성공 시 `0`, 실패 시 `1`입니다. `--help`와 `--version`은 `0`으로 종료됩니다. `kysera doctor`는 실패한 검사가 없으면 `0`으로 종료됩니다(경고는 허용).
- **확인은 명시적이어야 합니다.** 보호되는 스키마 생성/복제, 퍼지(purge), 감사 복구, 일괄 플러그인 변경, 설정 초기화 및 자동 수정에는 명시적인 확인이 필요합니다. 두 TTY 스트림이 모두 없거나 JSON 모드인 경우 `--force`를 전달하지 않으면 `CONFIRMATION_REQUIRED`로 실패합니다. 거부하거나 프롬프트를 취소한 것은 동의로 간주되지 않습니다.
- **드라이런 지원 여부가 명시됩니다.** 선택한 명령어의 도움말에 `--dry-run`이 표시되어 있어야 하며, 그렇지 않으면 작업 실행 전에 `DRY_RUN_UNSUPPORTED`로 중지됩니다. 마이그레이션과 감사/RLS 생성기는 실제 쓰기 없이 미리 보기를 제공합니다.
- **시작 방식.** 명령어 트리는 즉시 등록되고 무거운 의존성은 지연 로드됩니다.
- **패키지 버전 기준.** `kysera --version`은 `@kysera/cli` 패키지 버전을 보고합니다.

## 명령어 그룹 {#command-groups}

### [init](/ko/docs/cli/init) {#init}

이름을 생략하면 대화형 설정을 시작하며, 스크립트로 실행하려면 이름과 옵션을 전달하세요.

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/ko/docs/cli/doctor) {#doctor}

환경, 설정, 드라이버 및 데이터베이스 상태를 진단합니다.

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/ko/docs/cli/migrate) {#migrate}

`@kysera/migrations` 기반으로 구축된 데이터베이스 마이그레이션 관리 기능입니다(권고 잠금 적용, 체크섬 검증).

```bash
kysera migrate create <name>
kysera migrate up
kysera migrate down              # rolls back the most recent migration
kysera migrate status --json
kysera migrate list
kysera migrate baseline --all    # adopt an existing schema
kysera migrate verify            # detect drift in executed migrations
kysera migrate reset             # rollback everything (dangerous)
kysera migrate fresh             # drop all tables and re-run (dangerous)
```

### [generate](/ko/docs/cli/generate) {#generate}

데이터베이스 스키마로부터 코드를 생성합니다(별칭: `kysera g`).

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/ko/docs/cli/db) {#db}

데이터베이스 유틸리티입니다.

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/ko/docs/cli/schema) {#schema}

멀티테넌트 아키텍처를 위한 PostgreSQL 스키마 관리 기능입니다.

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/ko/docs/cli/health) {#health}

상태 모니터링입니다.

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/ko/docs/cli/test) {#test}

테스트 환경 관리입니다.

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/ko/docs/cli/audit) {#audit}

감사 로깅 및 이력 추적입니다.

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/ko/docs/cli/rls) {#rls}

`defineRLSSchema` 모듈을 기반으로 하는 네이티브 PostgreSQL 행 수준 보안(Row-Level Security)입니다.

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/ko/docs/cli/debug) {#debug}

디버그 및 성능 분석 도구입니다.

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/ko/docs/cli/query) {#query}

데이터베이스 쿼리 유틸리티입니다.

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/ko/docs/cli/repository) {#repository}

리포지토리 인트로스펙션 및 관리입니다.

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/ko/docs/cli/plugin) {#plugin}

플러그인 관리 및 설정입니다.

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## 설정 {#configuration}

프로젝트 루트에 `kysera.config.ts`를 생성하세요. 일반 객체를 내보내거나 타입 검사를 위해 [`defineConfig`](/ko/docs/cli/configuration#configuration-file)를 사용하세요.

```typescript example
export default {
  database: {
    dialect: 'postgres',
    // Connection string or object; ${VAR} is interpolated from the environment
    connection: '${DATABASE_URL}'
    // Alternatively for postgres/mysql: host, port, database, user, password, ssl
  },
  migrations: {
    directory: './migrations'
  },
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

설정은 **플래그 > 환경 변수 > `.env` > 설정 파일 > 기본값** 우선순위로 결정됩니다. 작업 디렉터리의 `.env` 파일은 자동으로 로드되지만(이미 환경에 설정된 변수는 덮어쓰지 않음), `DATABASE_URL`은 설정된 연결을 재정의하며 `--config`가 지정되지 않은 경우 `KYSERA_CONFIG`가 설정 파일 경로를 지정합니다. 전체 레퍼런스는 [설정](/ko/docs/cli/configuration)을 참조하세요.

## 셸 자동 완성 {#shell-completions}

bash, zsh, fish용 탭 자동 완성 스크립트는 실제 명령어 트리(하위 명령어별 옵션 및 열거형 값을 포함한 전체 15개 최상위 명령어와 61개 하위 명령어)로부터 생성됩니다. 이 스크립트들은 Kysera 저장소의 [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions)에 위치해 있으므로, 사용하는 셸에 맞는 파일을 가져다 사용하세요:

```bash
# Bash — add to ~/.bashrc or ~/.bash_profile
source /path/to/kysera.bash

# Zsh
mkdir -p ~/.zsh/completions
cp kysera.zsh ~/.zsh/completions/_kysera
echo 'fpath=(~/.zsh/completions $fpath)' >> ~/.zshrc
echo 'autoload -U compinit && compinit' >> ~/.zshrc

# Fish
cp kysera.fish ~/.config/fish/completions/
```

자동 완성은 열거형 옵션 값도 지원하므로, 예를 들어 `kysera init --database <TAB>`을 입력하면 `postgres mysql sqlite`를 제안합니다.

## 지원 환경 {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **데이터베이스**: PostgreSQL, MySQL, SQLite
