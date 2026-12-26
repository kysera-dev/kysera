---
title: "init"
description: "새 Kysera 프로젝트 초기화하기"
slug: "/ko/docs/cli/init"
locale: "ko"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

대화형 프롬프트나 커맨드라인 옵션을 사용하여 [Kysera CLI](/ko/docs/cli/overview#installation)로 스타터 프로젝트를 생성합니다. CLI는 새 프로젝트의 `.npmrc`에 [Omnitron 레지스트리 URL](/ko/docs/getting-started#prerequisites)을 기록합니다. 또한 pnpm용 `pnpm-workspace.yaml` 또는 Yarn용 `.yarnrc.yml`을 생성합니다. 생성된 설정에는 자격 증명이 포함되지 않으며, 기존 사용자 설정은 그대로 유지됩니다.

스타터는 Node.js 22.18.0 이상이 필요합니다. Kysera 패키지를 CLI 버전에 고정하고, Kysely 및 선택한 드라이버에는 CLI의 의존성 범위를 사용합니다. PostgreSQL 및 SQLite TypeScript 템플릿에는 해당 드라이버 타입이 포함됩니다.

생성된 `checkConnection()`은 첫 번째 마이그레이션 전에도 동작하는 `SELECT 1`을 실행합니다. 쿼리가 실패하면 기본 스타터는 0이 아닌 상태로 종료되고, REST 헬스 라우트는 HTTP 503을 반환하며, GraphQL 헬스 리졸버는 `unhealthy`를 보고합니다.

## 사용법 {#usage}

```bash
kysera init [project-name]
```

터미널에서 대화형으로 설정하려면 프로젝트 이름을 생략하세요. 스크립트에서는 프로젝트 이름과 옵션을 명시적으로 전달합니다. `--json`은 지원되지 않으며 파일이 생성되기 전에 실패합니다.

:::caution{title="현재 디렉터리"}
지정하는 디렉터리는 새로 만들거나 비어 있어야 합니다. `kysera init .`은 관련 없는 기존 파일과 공존할 수 있습니다. 파일을 쓰기 전에 생성할 경로를 확인하며 기존 파일을 덮어쓰지 않습니다. 패키지 매니저 설정, 잠금 파일(lockfile) 또는 `node_modules`가 있으면 `REGISTRY_CONFLICT`가 발생할 수 있습니다. 이 경우 새 디렉터리를 선택하세요.

Git이 활성화된 경우 기존 `.git` 디렉터리나 환경에 명시적 Git 대상이 있으면 `GIT_TARGET_CONFLICT`가 발생합니다. 초기화는 생성된 파일만 커밋하려고 시도합니다. 두 단계를 실행하기 전에 파일을 검토하려면 `--no-git --no-install`을 사용하세요. 설치가 실패하면 보고된 문제를 해결한 뒤 생성된 프로젝트에서 선택한 패키지 매니저의 install 명령을 실행하세요.
:::

## 옵션 {#options}

```
-t, --template <name>         Project template (default: basic)
                              Options: basic, api, graphql, monorepo
-d, --database <dialect>      Database dialect (default: postgres)
                              Options: postgres, mysql, sqlite
-p, --plugins <list>          Comma-separated plugin names
                              Default: timestamps,soft-delete
--package-manager <pm>        Package manager (npm/pnpm/yarn/bun)
--typescript                  Use TypeScript (default: true)
--no-typescript               Use JavaScript
--git                         Initialize git repository (default: true)
--no-git                      Skip git initialization
--install                     Install dependencies (default: true)
--no-install                  Skip dependency installation
```

## 템플릿 {#templates}

아래 트리는 TypeScript 템플릿 구조를 보여줍니다. 모든 템플릿에는 데이터베이스 모듈과 예제 환경 파일이 포함됩니다. PostgreSQL 및 MySQL 프로젝트에는 `SECURITY.md`도 포함됩니다.

### basic {#basic}

핵심 패키지로 구성된 최소 설정:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   └── repositories/
├── migrations/
├── tests/
├── package.json
├── tsconfig.json
├── kysera.config.ts
├── .env.example
├── .npmrc
├── .gitignore
├── README.md
└── SECURITY.md
```

### api {#api}

Express.js REST API 설정:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   └── middleware/
├── migrations/
└── ...
```

### graphql {#graphql}

Apollo GraphQL 서버:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── schema/
│   ├── dataloaders/
│   ├── resolvers/
│   └── repositories/
└── ...
```

### monorepo {#monorepo}

모노레포 디렉터리 구조:

```text
my-app/
├── apps/
│   ├── api/
│   └── worker/
├── packages/
│   ├── database/
│   ├── repositories/
│   └── schemas/
└── ...
```

monorepo 템플릿의 경우 `--package-manager pnpm`은 `pnpm-workspace.yaml`에 `apps/*`와 `packages/*`를 추가합니다. 다른 pnpm 템플릿은 `.`을 사용합니다. 작업 오케스트레이션이 필요하다면 직접 Turbo 설정을 추가하세요.

## 사용 가능한 플러그인 {#available-plugins}

선택한 패키지는 의존성으로 추가되고 CLI 설정에서 활성화됨으로 표시됩니다. 스타터의 `database` 모듈은 Kysely 인스턴스를 생성합니다. 런타임 동작을 활성화하려면 [`createExecutor`](/ko/docs/api/executor) 또는 [`createORM`](/ko/docs/api/repository)에 플러그인을 등록하세요.

- `timestamps` - 자동 created_at/updated_at 관리
- `soft-delete` - 소프트 삭제 기능
- `audit` - 감사 로깅
- `rls` - 행 수준 보안(Row-level security)

## 예제 {#examples}

### 대화형 모드 {#interactive-mode}

```bash
kysera init
```

### 비대화형 모드 {#non-interactive}

```bash
# API with PostgreSQL
kysera init my-app -d postgres -t api

# GraphQL with MySQL
kysera init my-app -d mysql -t graphql

# With specific plugins
kysera init my-app -p timestamps,audit,rls

# Current directory (empty)
kysera init . -d postgres --no-git
```

### JavaScript 프로젝트 {#javascript-projects}

Kysera 0.10.7에서 `--no-typescript`는 ESM JavaScript 소스 파일, `kysera.config.js`, `eslint.config.js`를 생성합니다. `tsconfig.json`, TypeScript 빌드 및 타입 검사 스크립트, TypeScript 전용 개발 의존성은 제외됩니다. 생성되는 마이그레이션은 `{timestamp}_{name}.js` 패턴을 사용합니다.

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

생성된 `migrate:create` 스크립트는 `--no-ts`를 전달합니다. CLI를 직접 호출할 때는 `kysera migrate create create_users --no-ts`를 사용하세요. 애플리케이션은 `src/index.js`에서 실행되며, `npm run dev`는 Node의 watch 모드를 사용합니다.

## 생성되는 파일 {#generated-files}

### kysera.config.ts {#kyseraconfigts}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'my-app',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || ''
  },
  migrations: {
    directory: './migrations'
  },
  plugins: {
    timestamps: { enabled: true },
    softDelete: { enabled: true }
  }
}
```

마이그레이션 상태는 기본 `migrations` 테이블에 추적됩니다. 다른 테이블 이름이 필요한 경우에만 `migrations.tableName`을 설정하세요.

### .env.example {#envexample}

```
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=my-app
DB_USER=postgres
DB_PASSWORD=

# Application
NODE_ENV=development
PORT=3000
```

이 파일을 `.env`로 복사하고 기존 데이터베이스의 자격 증명을 설정하세요. CLI는 작업 디렉터리의 `.env`를 읽으며 이미 환경에 설정된 변수는 유지합니다. 독립 실행형 스타터는 `process.env`를 읽습니다. 컴파일된 TypeScript 스타터를 Node로 실행할 때는 환경 파일을 명시적으로 로드하세요.

```bash
npm run build
node --env-file=.env dist/index.js
```
