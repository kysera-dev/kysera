---
title: "Cấu hình"
description: "Tài liệu tham chiếu cấu hình CLI"
slug: "/vi/docs/cli/configuration"
locale: "vi"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# Cấu hình {#configuration}

Tài liệu tham chiếu tệp cấu hình Kysera CLI.

## Thứ tự ưu tiên {#precedence}

Các thiết lập được phân giải theo thứ tự sau — nguồn đứng trước sẽ được ưu tiên:

1. **Cờ dòng lệnh** (`--config`, `-s/--schema`, ...)
2. **Biến môi trường** (`DATABASE_URL`, `KYSERA_CONFIG`)
3. **Tệp `.env`** trong thư mục làm việc — được nạp tự động vào môi trường, nhưng **không bao giờ ghi đè** các biến đã được thiết lập sẵn
4. **Tệp cấu hình** (`kysera.config.ts` và các tệp tương tự)
5. **Giá trị mặc định tích hợp sẵn**

Hai biến môi trường được xử lý đặc biệt:

- **`DATABASE_URL`** ghi đè kết nối từ tệp cấu hình. Dialect được lấy từ `database.dialect` khi đã cấu hình, nếu không sẽ được nhận diện từ URL (`postgres://`/`postgresql://`, `mysql://`/`mysql2://`, `sqlite://` hoặc hậu tố `.db`/`.sqlite`); nếu cả hai đều không xác định được dialect, lệnh sẽ thất bại với lỗi cấu hình.
- **`KYSERA_CONFIG`** chỉ định tên tệp cấu hình cần nạp khi không truyền `--config`.

## Tệp cấu hình {#configuration-file}

CLI tìm kiếm trong thư mục hiện tại và sau đó lần lượt các thư mục cha để lấy tệp khớp đầu tiên:

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

Truyền `--config <path>` (hoặc đặt `KYSERA_CONFIG`) để sử dụng một tệp cụ thể thay thế. Các đường dẫn tương đối bên trong tệp (`migrations.directory`, `generate.*`, `testing.*`) được phân giải theo thư mục chứa tệp cấu hình, không phải thư mục làm việc.

Tạo `kysera.config.ts` ở thư mục gốc của dự án. Một default export thông thường là đủ. Để kiểm tra kiểu trong khi chỉnh sửa, hãy dùng hàm trợ giúp `defineConfig` của gói.

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` trả về nguyên vẹn đối tượng được truyền vào. CLI sẽ xác thực tệp và áp dụng các giá trị mặc định khi nạp. `KyseraConfigInput` mô tả dữ liệu đầu vào, còn `KyseraConfig` mô tả kết quả sau khi phân tích. Cùng gói này cũng xuất [`SeedContext`](/vi/docs/cli/db#seed-file-structure) cho các hàm seed. Việc import các hàm trợ giúp này không kích hoạt trình phân tích lệnh.

## Cấu hình đầy đủ {#full-configuration}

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

## Cấu hình cơ sở dữ liệu {#database-configuration}

`connection` chấp nhận một URL hoặc một đối tượng. Khi không có trường này, PostgreSQL và MySQL đọc `host`, `port`, `database`, `user`, `password` và `ssl` trực tiếp từ `database`. Một `connection` được cung cấp sẽ được ưu tiên cho endpoint và thông tin xác thực. MySQL giữ nguyên các thiết lập tin cậy đã cấu hình khi `DATABASE_URL` thay thế endpoint.

### Xác thực MySQL {#mysql-authentication}

Với mysql2 3.27, các plugin SHA-2 của MySQL có thể yêu cầu xác thực đầy đủ ở kết nối đầu tiên hoặc sau khi máy chủ khởi động lại. Đối với máy chủ từ xa, hãy dùng TLS. Kysera bật xác minh chứng chỉ và tên máy chủ với `ssl: true` hoặc một đối tượng tùy chọn TLS. Đặt `ca` thành nội dung của chứng chỉ CA đáng tin cậy ở định dạng PEM cho tổ chức cấp chứng chỉ riêng.

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

Nếu URL MySQL đã cấu hình có `?ssl=true`, việc thay thế endpoint bằng `DATABASE_URL` vẫn giữ nguyên bước xác minh chứng chỉ và tên máy chủ.

Ví dụ, `mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` sử dụng mật khẩu `p@ss#word`. Hãy mã hóa phần trăm (percent-encode) riêng cho tên người dùng, mật khẩu và tên cơ sở dữ liệu. Kysera giải mã mỗi phần một lần. Giữ khóa và dữ liệu CA bên ngoài URL. Các tham số TLS không được hỗ trợ, việc tắt kiểm tra chứng chỉ và tự động lấy khóa công khai sẽ gây ra lỗi cấu hình.

Đối với máy chủ cô lập không dùng TLS, hãy lấy khóa công khai RSA của máy chủ từ quản trị viên đáng tin cậy hoặc hệ thống triển khai. Truyền văn bản PEM vào `database.serverPublicKey` hoặc `database.connection.serverPublicKey` trong một đối tượng. Việc ghim khóa (pinning) chỉ bảo vệ quá trình trao đổi mật khẩu. Các câu lệnh SQL và kết quả vẫn không được mã hóa.

Các dự án MySQL mới được tạo bằng `kysera init` mặc định dùng TLS có xác minh. Cấu hình CLI và pool ứng dụng được tạo ra sẽ đọc `MYSQL_SSL_CA` và `MYSQL_SERVER_PUBLIC_KEY` dưới dạng nội dung PEM. Để sử dụng xác thực ghim khóa không có TLS, hãy đặt `MYSQL_TRANSPORT=pinned`, cung cấp `MYSQL_SERVER_PUBLIC_KEY` và không đặt `MYSQL_SSL_CA`. Nếu chỉ cung cấp khóa, TLS vẫn tiếp tục được bật. Các dự án hiện có phải tự tham chiếu rõ ràng các biến môi trường này trong cấu hình của mình.

### Chuỗi kết nối {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

Các biến môi trường được nội suy bằng cú pháp `${VAR}` hoặc `$VAR`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### Đối tượng kết nối {#connection-object}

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

### Các trường có cấu trúc (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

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

### PostgreSQL với Schema (Multi-Tenant) {#postgresql-with-schema-multi-tenant}

Đối với các ứng dụng multi-tenant sử dụng mô hình schema-per-tenant:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="Ghi đè Schema"}
Tùy chọn CLI `--schema` luôn được ưu tiên hơn thiết lập trong tệp cấu hình. Điều này cho phép bạn chạy thao tác trên các schema khác nhau mà không cần sửa cấu hình:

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

## Cấu hình Migration {#migrations-configuration}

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
`kysera migrate create` mặc định ghi vào `./migrations`. Đặt `--dir` hoặc bí danh `--directory` để chọn vị trí khác. Cờ `--dir` truyền tường minh được ưu tiên hơn và lệnh này bỏ qua `migrations.directory`. Tất cả các lệnh migrate khác đều tuân theo cấu hình.
:::

## Sinh mã {#code-generation}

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

## Cấu hình kiểm thử {#testing-configuration}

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

## Cấu hình Plugin {#plugin-configuration}

Các khóa plugin gồm `softDelete`, `timestamps`, `audit` và `rls`.

### Soft Delete {#soft-delete}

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

### Timestamps {#timestamps}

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

### Audit {#audit}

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

### Row-Level Security {#row-level-security}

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

## Cấu hình ghi log {#logging-configuration}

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

## Cấu hình kiểm tra sức khỏe {#health-configuration}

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

## Biến môi trường {#environment-variables}

Sử dụng biến môi trường cho dữ liệu nhạy cảm — thông qua `process.env` trong tệp cấu hình TypeScript hoặc nội suy `${VAR}` trong chuỗi kết nối:

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title=".env được nạp tự động"}
Khi khởi động, CLI tự động nạp tệp `.env` từ thư mục làm việc hiện tại (nếu có), vì vậy cả phép nội suy `${VAR}` và `process.env` trong cấu hình TypeScript đều thấy được giá trị của nó. Các biến đã được đặt sẵn trong môi trường thực tế **không bao giờ bị ghi đè** bởi `.env` — giá trị do CI cung cấp luôn được ưu tiên.
:::

Thiết lập không cần cấu hình nhanh nhất thường là không đặt `connection` trong tệp:

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` ghi đè bất kỳ kết nối nào được chỉ định trong tệp cấu hình (xem [Thứ tự ưu tiên](#precedence)).

## Nhiều môi trường {#multiple-environments}

Giữ tên cơ sở dữ liệu cục bộ rõ ràng. Từ chối `NODE_ENV` không xác định trước khi truy cập vào cấu hình, và chỉ yêu cầu host cùng tên cơ sở dữ liệu production khi ở môi trường production.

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

## Cấu hình TypeScript {#typescript-configuration}

Tệp cấu hình sử dụng TypeScript. Hãy đảm bảo `tsconfig.json` của bạn hỗ trợ nó:

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## Ghi đè qua CLI {#cli-overrides}

Các tùy chọn dòng lệnh ghi đè tệp cấu hình:

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
