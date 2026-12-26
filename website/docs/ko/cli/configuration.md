---
title: "구성"
description: "CLI 구성 레퍼런스"
slug: "/ko/docs/cli/configuration"
locale: "ko"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# 구성 {#configuration}

Kysera CLI 구성 파일 레퍼런스입니다.

## 우선순위 {#precedence}

설정은 다음 순서로 결정되며, 먼저 나열된 소스가 우선합니다:

1. **명령줄 플래그** (`--config`, `-s/--schema`, ...)
2. **환경 변수** (`DATABASE_URL`, `KYSERA_CONFIG`)
3. 작업 디렉터리의 **`.env` 파일** — 환경으로 자동 로드되지만, 이미 설정된 변수를 **절대 덮어쓰지 않습니다**
4. **구성 파일** (`kysera.config.ts` 등)
5. **내장 기본값**

두 환경 변수는 특별하게 처리됩니다:

- **`DATABASE_URL`**은 구성 파일의 연결 설정을 재정의합니다. dialect는 `database.dialect`가 구성되어 있으면 해당 값을 사용하고, 그렇지 않으면 URL(`postgres://`/`postgresql://`, `mysql://`/`mysql2://`, `sqlite://` 또는 `.db`/`.sqlite` 접미사)에서 감지합니다. 둘 중 어느 것으로도 dialect를 결정할 수 없으면 명령이 구성 오류와 함께 실패합니다.
- **`KYSERA_CONFIG`**는 `--config`가 지정되지 않았을 때 로드할 구성 파일 이름을 지정합니다.

## 구성 파일 {#configuration-file}

CLI는 현재 디렉터리부터 시작해 각 상위 디렉터리를 차례로 검색하여 가장 먼저 일치하는 파일을 찾습니다:

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

특정 파일을 대신 사용하려면 `--config <path>`를 전달하거나 `KYSERA_CONFIG`를 설정하세요. 파일 내부의 상대 경로(`migrations.directory`, `generate.*`, `testing.*`)는 작업 디렉터리가 아니라 구성 파일이 위치한 디렉터리를 기준으로 해석됩니다.

프로젝트 루트에 `kysera.config.ts`를 생성하세요. 일반 기본 내보내기(default export)도 동작합니다. 편집 중 타입 검사를 받으려면 패키지의 `defineConfig` 헬퍼를 사용하세요.

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig`는 전달된 객체를 변경 없이 반환합니다. CLI는 파일을 로드할 때 유효성을 검사하고 기본값을 적용합니다. `KyseraConfigInput`은 입력 타입을, `KyseraConfig`는 파싱된 결과 타입을 나타냅니다. 같은 패키지에서 시드 함수를 위한 [`SeedContext`](/ko/docs/cli/db#seed-file-structure)도 내보냅니다. 이러한 헬퍼를 임포트해도 명령어 파서는 실행되지 않습니다.

## 전체 구성 {#full-configuration}

```typescript example
export default {
  // Database connection
  database: {
    dialect: 'postgres', // postgres | mysql | sqlite

    // Primary form: connection string or object.
    // ${VAR} and $VAR are interpolated from the environment.
    connection: '${DATABASE_URL}',

    schema: 'public', // PostgreSQL schema (default: 'public')
    pool: {
      min: 2,
      max: 10
    },
    debug: false
  },

  // Migrations
  migrations: {
    directory: './migrations',
    pattern: '{timestamp}_{name}.ts',
    tableName: 'migrations', // default: 'migrations' (same as the library runner)
    lockTable: true,
    lockTimeout: 10000
  },

  // Code generation
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas',
    migrations: './migrations',
    style: {
      quotes: 'single', // single | double
      semi: false,
      indent: 2,
      trailingComma: 'es5' // none | es5 | all
    }
  },

  // Testing
  testing: {
    seeds: './tests/seeds',
    fixtures: './tests/fixtures',
    isolation: {
      useTransactions: true,
      resetSequences: true
    }
  },

  // Plugins
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at'
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: false
    },
    rls: {
      enabled: false
    }
  },

  // Logging
  logging: {
    level: 'info', // debug | info | warn | error
    format: 'pretty', // pretty | json
    destinations: [{ type: 'console' }]
  },

  // Health checks
  health: {
    enabled: true,
    interval: 60000,
    slowQueryThreshold: 100
  }
}
```

## 데이터베이스 구성 {#database-configuration}

`connection`은 URL 또는 객체를 허용합니다. 이 값이 없으면 PostgreSQL과 MySQL은 `database`에서 `host`, `port`, `database`, `user`, `password`, `ssl`을 직접 읽습니다. `connection`이 제공되면 엔드포인트와 자격 증명에 대해 우선 적용됩니다. `DATABASE_URL`이 엔드포인트를 대체할 때도 MySQL은 구성된 신뢰(trust) 설정을 유지합니다.

### MySQL 인증 {#mysql-authentication}

mysql2 3.27에서는 MySQL의 SHA-2 플러그인이 첫 연결 시 또는 서버 재시작 후 전체 인증(full authentication)을 요구할 수 있습니다. 원격 서버의 경우 TLS를 사용하세요. Kysera는 `ssl: true` 또는 TLS 옵션 객체를 통해 인증서 및 호스트 이름 검증을 활성화합니다. 사설 인증 기관(CA)을 사용하는 경우 신뢰할 수 있는 CA 인증서의 PEM 형식 내용을 `ca`에 설정하세요.

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

구성된 MySQL URL에 `?ssl=true`가 포함되어 있으면 `DATABASE_URL`로 엔드포인트를 대체하더라도 인증서 및 호스트 이름 검증이 유지됩니다.

예를 들어 `mysql://alice:p%40ss%23word@db.example.org/app?ssl=true`는 비밀번호 `p@ss#word`를 사용합니다. 사용자 이름, 비밀번호, 데이터베이스 이름은 각각 별도로 퍼센트 인코딩하세요. Kysera는 각 항목을 한 번씩 디코딩합니다. 키와 CA 데이터는 URL 외부에 보관하세요. 지원되지 않는 TLS 매개변수, 비활성화된 인증서 확인, 자동 공개 키 검색(automatic public key retrieval)은 구성 오류를 발생시킵니다.

TLS가 없는 격리된 서버의 경우 신뢰할 수 있는 관리자 또는 배포 시스템에서 RSA 공개 키를 확보하세요. PEM 텍스트를 객체 내의 `database.serverPublicKey` 또는 `database.connection.serverPublicKey`로 전달하세요. 키 피닝(pinning)은 비밀번호 교환만 보호합니다. SQL 문과 결과는 암호화되지 않은 상태로 유지됩니다.

`kysera init`으로 생성된 새 MySQL 프로젝트는 기본적으로 검증된 TLS를 사용합니다. 생성된 CLI 구성과 애플리케이션 풀은 `MYSQL_SSL_CA` 및 `MYSQL_SERVER_PUBLIC_KEY`를 PEM 내용으로 읽습니다. TLS 없이 피닝된 인증을 사용하려면 `MYSQL_TRANSPORT=pinned`를 설정하고 `MYSQL_SERVER_PUBLIC_KEY`를 제공하며 `MYSQL_SSL_CA`는 설정하지 마세요. 키만 제공하면 TLS는 계속 활성화된 상태로 유지됩니다. 기존 프로젝트는 자체 구성에서 이러한 환경 변수를 명시적으로 참조해야 합니다.

### 연결 문자열 {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

환경 변수는 `${VAR}` 또는 `$VAR` 구문으로 보간됩니다:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### 연결 객체 {#connection-object}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: {
      host: 'localhost',
      port: 5432,
      database: 'myapp',
      user: 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      ssl: true
    }
  }
}
```

### 구조화된 필드 (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: 'localhost',
    port: 5432,
    database: 'myapp',
    user: 'postgres',
    password: process.env.DB_PASSWORD,
    ssl: true,
    schema: 'public', // Default schema for operations
    pool: { min: 2, max: 10 }
  }
}
```

### 스키마가 포함된 PostgreSQL (멀티 테넌트) {#postgresql-with-schema-multi-tenant}

테넌트별 스키마(schema-per-tenant) 패턴을 사용하는 멀티 테넌트 애플리케이션의 경우:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="스키마 재정의"}
`--schema` CLI 옵션은 항상 구성 파일 설정보다 우선합니다. 이를 통해 구성을 수정하지 않고도 서로 다른 스키마에서 작업을 실행할 수 있습니다:

```bash
# Run migrations on tenant schema
kysera migrate up --schema tenant_acme

# List tables in specific schema
kysera db tables --schema auth
```
:::

### MySQL {#mysql}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'mysql',
  host: 'localhost',
  port: 3306,
  database: 'myapp',
  user: 'root',
  password: 'secret'
}
```

### SQLite {#sqlite}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'sqlite',
  database: './data/app.db'
}
```

## 마이그레이션 구성 {#migrations-configuration}

<!-- doc-snippet: skip -->
```typescript
migrations: {
  directory: './migrations',        // Migration file location
  pattern: '{timestamp}_{name}.ts', // Filename pattern
  tableName: 'migrations',          // Tracking table (default: 'migrations')
  schema: 'public',                 // PostgreSQL schema for the tracking table
  lockTable: true,                  // Serialize concurrent runs via a database
                                    // advisory lock (postgres/mysql; sqlite is
                                    // single-writer anyway). false = unsafe
  lockTimeout: 10000,               // Max wait for the advisory lock, in ms
  templates: {
    create: './templates/migration.ts', // Optional custom templates
    table: './templates/table.ts'
  }
}
```

:::note
`kysera migrate create`는 기본적으로 `./migrations`에 파일을 생성합니다. 다른 위치를 선택하려면 `--dir` 또는 그 별칭인 `--directory`를 설정하세요. 명시적인 `--dir`이 우선 적용되며, 이 명령은 `migrations.directory`를 무시합니다. 다른 모든 migrate 명령은 구성 파일의 설정을 따릅니다.
:::

## 코드 생성 {#code-generation}

<!-- doc-snippet: skip -->
```typescript
generate: {
  repositories: './src/repositories', // Repository output directory
  models: './src/models',             // Model output directory
  schemas: './src/schemas',           // Zod schema output directory
  migrations: './migrations',         // Generated migration directory
  style: {
    quotes: 'single',
    semi: false,
    indent: 2,
    trailingComma: 'es5'
  },
  templates: {
    repository: './templates/repository.ts', // Optional custom templates
    model: './templates/model.ts',
    schema: './templates/schema.ts'
  }
}
```

## 테스트 구성 {#testing-configuration}

<!-- doc-snippet: skip -->
```typescript
testing: {
  database: '${TEST_DATABASE_URL}', // Optional dedicated test database
  seeds: './tests/seeds',
  fixtures: './tests/fixtures',
  isolation: {
    useTransactions: true,            // Wrap tests in rolled-back transactions
    truncateTables: ['users', 'posts'], // Tables to truncate between tests
    resetSequences: true              // Reset auto-increment sequences
  }
}
```

## 플러그인 구성 {#plugin-configuration}

플러그인 키는 `softDelete`, `timestamps`, `audit`, `rls`입니다.

### 소프트 삭제 {#soft-delete}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  softDelete: {
    enabled: true,
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']      // Only these tables
  }
}
```

### 타임스탬프 {#timestamps}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  timestamps: {
    enabled: true,
    createdAtColumn: 'created_at',
    updatedAtColumn: 'updated_at',
    dateFormat: 'iso'               // iso | unix | date
  }
}
```

### 감사 {#audit}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  audit: {
    enabled: true,
    auditTable: 'audit_logs',
    excludeTables: ['audit_logs', 'sessions']
  }
}
```

### 행 수준 보안 {#row-level-security}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  rls: {
    enabled: true,
    bypassRoles: ['admin'],
    requireContext: true,
    defaultDeny: true
  }
}
```

## 로깅 구성 {#logging-configuration}

<!-- doc-snippet: skip -->
```typescript
logging: {
  level: 'info',    // debug | info | warn | error
  format: 'pretty', // pretty | json
  destinations: [
    { type: 'console' },
    { type: 'file', path: './logs/kysera.log' }
  ],
  queries: {
    enabled: false,
    slowQueryThreshold: 100, // ms
    includeParams: false
  }
}
```

## 헬스 체크 구성 {#health-configuration}

<!-- doc-snippet: skip -->
```typescript
health: {
  enabled: true,
  interval: 60000,          // Check interval in ms
  slowQueryThreshold: 100,  // ms
  collectMetrics: true,
  metricsRetention: 3600000 // ms
}
```

## 환경 변수 {#environment-variables}

민감한 데이터에는 환경 변수를 사용하세요. TypeScript 구성의 `process.env` 또는 연결 문자열의 `${VAR}` 보간을 통해 사용할 수 있습니다:

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title=".env 자동 로드"}
시작 시 CLI는 현재 작업 디렉터리에 `.env` 파일이 있으면 자동으로 로드하므로, 연결 문자열의 `${VAR}` 보간과 TypeScript 구성의 `process.env` 모두 해당 값을 참조할 수 있습니다. 실제 환경에 이미 설정된 변수는 `.env`에 의해 **절대 덮어쓰이지 않으므로** CI에서 제공한 값이 항상 우선합니다.
:::

가장 빠른 무구성(zero-config) 설정은 파일에 `connection`을 아예 두지 않는 것입니다:

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL`은 구성 파일에 지정된 연결 설정을 무엇이든 재정의합니다([우선순위](#precedence) 참조).

## 다중 환경 {#multiple-environments}

로컬 데이터베이스 이름은 명시적으로 유지하세요. 구성을 인덱싱하기 전에 알 수 없는 `NODE_ENV`를 거부하고, 프로덕션 환경에서만 프로덕션 호스트와 데이터베이스 이름을 요구하도록 하세요.

```typescript example standalone
import { defineConfig } from '@kysera/cli'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error('Missing ' + name)
  return value
}

const env = process.env['NODE_ENV'] ?? 'development'
if (env !== 'development' && env !== 'test' && env !== 'production') {
  throw new Error('Unsupported NODE_ENV: ' + env)
}

const local = {
  development: { host: 'localhost', database: 'myapp_dev' },
  test: { host: 'localhost', database: 'myapp_test' }
}

export default defineConfig({
  database: {
    dialect: 'postgres',
    ...(env === 'production'
      ? { host: required('DB_HOST'), database: required('DB_NAME') }
      : local[env]),
    user: required('DB_USER'),
    password: required('DB_PASSWORD')
  }
})
```

## TypeScript 구성 {#typescript-configuration}

구성 파일은 TypeScript를 사용합니다. `tsconfig.json`이 이를 지원하는지 확인하세요:

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## CLI 재정의 {#cli-overrides}

명령줄 옵션은 구성 파일을 재정의합니다:

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
