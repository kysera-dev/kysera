---
title: "Kiến trúc"
description: "Tìm hiểu thiết kế kiến trúc và các mẫu của Kysera"
slug: "/vi/docs/core-concepts/architecture"
locale: "vi"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# Kiến trúc {#architecture}


Kysera tuân theo một kiến trúc mô-đun, phân tầng được thiết kế hướng tới sự linh hoạt, an toàn kiểu dữ liệu (type safety) và sẵn sàng cho môi trường production. Kiến trúc này được xây dựng trên ba tầng cốt lõi: **Core Utilities** → **Executor (Nền tảng)** → **Data Access Patterns (DAL/Repository)**.

## Các Nguyên tắc Thiết kế {#design-principles}

### 1. Phần Lõi Tối giản, Mọi thứ Khác Đều Tùy chọn {#1-minimal-core-optional-everything}

Gói core được thiết kế tối giản có chủ đích (~8KB):

- Xử lý lỗi và mã lỗi
- Các helper phân trang (dựa trên offset và cursor)
- Định nghĩa kiểu (Executor, Timestamps, v.v.)
- Interface cho Logger

Các tiện ích hạ tầng (health, retry, debug, testing) là các gói tách biệt có thể chọn sử dụng (opt-in):

- `@kysera/infra` - Kiểm tra sức khỏe hệ thống (health check), thử lại (retry), circuit breaker, tắt hệ thống (shutdown)
- `@kysera/debug` - Ghi log truy vấn, profiling, định dạng SQL
- `@kysera/testing` - Các tiện ích kiểm thử (rollback transaction, factories)

Mọi thứ khác (mẫu repository, plugin) đều là tùy chọn và hỗ trợ tree-shaking.

### 2. Phụ thuộc Ngoài Tối thiểu {#2-minimal-external-dependencies}

Các gói cốt lõi có số lượng phụ thuộc runtime tối thiểu:

- `@kysera/executor` không có phụ thuộc runtime nào (chỉ yêu cầu `kysely` như một peer dependency)
- `@kysera/core` liệt kê `@kysera/executor` làm dependency nhưng chỉ import các kiểu (types) từ đó
- Tất cả các gói cốt lõi khác chỉ phụ thuộc vào các gói nội bộ của Kysera

```json
{
  "dependencies": {
    "@kysera/executor": "workspace:*"
  },
  "peerDependencies": {
    "kysely": ">=0.29.0"
  }
}
```

Điều này đảm bảo:

- Bề mặt bảo mật tối thiểu
- Không bị phình to bởi các phụ thuộc bắc cầu (transitive dependencies)
- Toàn quyền kiểm soát việc thực thi mã
- Các export hỗ trợ tree-shaking

### 3. Kiến trúc Chỉ Hỗ trợ ESM {#3-esm-only-architecture}

Kysera chỉ sử dụng ESM (ESM-only) cho các môi trường hiện đại:

```json
{
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  }
}
```

Lợi ích:

- Tải mô-đun nhanh hơn
- Tree-shaking hiệu quả hơn
- Tương thích với Deno và Bun
- Không tốn chi phí phụ trội của CommonJS

### 4. Chế độ Strict của TypeScript {#4-typescript-strict-mode}

Tất cả các gói đều sử dụng cấu hình TypeScript nghiêm ngặt nhất:

```json
{
  "compilerOptions": {
    "strict": true,
    "strictNullChecks": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true
  }
}
```

## Kiến trúc 3 Tầng {#3-layer-architecture}

Kiến trúc hiện đại lấy **@kysera/executor** làm tầng nền tảng:

```mermaid
flowchart TB
    app(["User Application"])

    subgraph patterns["Layer 3 · Data access patterns — choose your style"]
        repo["@kysera/repository<br/>CRUD · validation · plugin extensions"]
        dal["@kysera/dal<br/>functional queries · type inference"]
    end

    subgraph plugins["Plugin layer"]
        direction LR
        sd["soft-delete"]
        au["audit"]
        ts["timestamps"]
        rlsp["rls"]
    end

    executor["Layer 2 · Foundation — @kysera/executor<br/>query interception · transaction propagation · plugin validation"]

    subgraph support["Layers 1 and 1.5 · Utility packages"]
        core["@kysera/core<br/>errors · pagination · types · logger"]
        infra["@kysera/infra<br/>health · retry"]
        dbg["@kysera/debug<br/>logging · profiling"]
        tst["@kysera/testing<br/>factories · isolation"]
    end

    kysely["Layer 0 · Kysely<br/>type-safe SQL query builder"]

    subgraph drivers["Database drivers"]
        direction LR
        pg["PostgreSQL"]
        my["MySQL"]
        sq["SQLite"]
        ms["MSSQL"]
    end

    app --> patterns
    patterns --> executor
    plugins -. "register · intercept every query" .-> executor
    patterns -. "uses" .-> core
    executor --> kysely
    kysely --> drivers
```

Đường nét liền biểu thị luồng truy vấn: ứng dụng của bạn gọi một truy vấn repository hoặc DAL, executor áp dụng các plugin đã đăng ký vào query builder, và câu lệnh SQL cuối cùng chạy qua Kysely tới cơ sở dữ liệu. Các chi tiết được lược giản trong sơ đồ:

- **Plugins** đăng ký với executor một lần (`createExecutor(db, [...])`) và từ đó trở đi sẽ chặn mọi truy vấn, bất kể truy vấn đó được phát ra từ mẫu truy cập dữ liệu nào.
- **@kysera/executor** có kích thước ~8KB với 0 phụ thuộc runtime; kiểu `KyseraExecutor` của nó kế thừa `Kysely<DB>`, do đó có thể thay thế trực tiếp ở bất kỳ đâu cần một instance Kysely.
- **Các gói tiện ích** nằm bên cạnh ngăn xếp chứ không nằm trong luồng truy vấn: `@kysera/core` (~8KB) là một phụ thuộc runtime của các gói mẫu truy cập dữ liệu và plugin, trong khi `@kysera/infra`, `@kysera/debug` và `@kysera/testing` là tùy chọn và không bị bất kỳ gói nào khác phụ thuộc vào.

### Luồng Phụ thuộc {#dependency-flow}

Các mũi tên trỏ từ một gói tới gói mà nó phụ thuộc vào:

```mermaid
flowchart TD
    repository["@kysera/repository"]
    dal["@kysera/dal"]
    plugins["Plugins<br/>soft-delete · audit · rls · timestamps"]
    core["@kysera/core"]
    executor["@kysera/executor<br/>0 runtime deps · kysely as peer"]

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    plugins --> core
    plugins -. "required peer" .-> executor
    core -. "type-only import" .-> executor
```

Có hai cạnh đáng chú ý: `@kysera/core` khai báo `@kysera/executor` làm dependency nhưng chỉ import các kiểu từ đó, nên không có mã của executor nào bị đóng gói vào bundle của core. Ngoài ra, `@kysera/audit`, `@kysera/rls` và `@kysera/timestamps` khai báo thêm `@kysera/repository` làm peer dependency cho các phần mở rộng repository của chúng — riêng `@kysera/soft-delete` không cần phụ thuộc này.

## Mẫu Repository Factory {#repository-factory-pattern}

Mẫu factory cho phép thực hiện dependency injection một cách gọn gàng:

```typescript standalone
import { createSimpleRepository, type Executor } from '@kysera/repository'
import type { Generated, Selectable } from 'kysely'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: Generated<number> }
  posts: { id: number; user_id: number; title: string }
}
type User = Selectable<Database['users']>

// Factory function - creates repository with injected executor
function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()
      return row ?? null
    },
    async create(input: CreateUserInput): Promise<User> {
      return executor.insertInto('users').values(input).returningAll().executeTakeFirstOrThrow()
    }
  }
}

// Factory of factories - creates all repositories
function createRepositories(executor: Executor<Database>) {
  return {
    users: createUserRepository(executor),
    posts: createSimpleRepository<Database, 'posts', Database['posts']>(executor, 'posts', row => row)
  } as const
}
```

## Kiến trúc Plugin {#plugin-architecture}

Các plugin mở rộng chức năng thông qua tầng nền tảng `@kysera/executor`:

### Luồng Plugin Qua Executor {#plugin-flow-through-executor}

```mermaid
flowchart TB
    subgraph setup["Setup — runs once"]
        create["createExecutor(db, [softDeletePlugin(), rlsPlugin()])"]
        validate["Plugin validation<br/>conflicts · dependencies · circular deps"]
        ready["KyseraExecutor created"]
        create --> validate --> ready
    end

    subgraph perquery["Every query"]
        runq["executor.selectFrom('users').execute()"]
        intercept["Query interception<br/>plugins modify the builder"]
        sql["Final query<br/>WHERE deleted_at IS NULL AND tenant_id = ?"]
        runq --> intercept --> sql
    end

    ready --> runq
    sql --> db[(Database)]
```

### 1. Bộ chặn Truy vấn (Hoạt động với Cả Repository & DAL) {#1-query-interceptors-work-with-both-repository--dal}

Sửa đổi các truy vấn trước khi thực thi thông qua executor:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      // Qualify with the alias when the table reference has one
      // ('users as u' exposes only 'u' as correlation name)
      return qb.where(`${context.alias ?? context.table}.deleted_at`, 'is', null)
    }
    return qb
  }
}

// Automatic application through executor
const executor = await createExecutor(db, [softDeletePlugin()])
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL
```

### 2. Mở rộng Repository (Chỉ Hoạt động với Repository) {#2-repository-extensions-work-with-repository-only}

Thêm các phương thức mới vào các repository:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  extendRepository(repo) {
    return {
      ...repo,
      async softDelete(id: number) {
        return repo.executor
          .updateTable(repo.tableName)
          .set({ deleted_at: new Date() })
          .where('id', '=', id)
          .execute()
      },
      async restore(id: number) { /* ... */ }
    }
  }
}

// Usage
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Extension method
```

## Đặc tính Hiệu năng {#performance-characteristics}

| Gói                | Kích thước  | Chi phí phụ trội          | Phụ thuộc           |
| ------------------ | ----------- | ------------------------- | ------------------- |
| @kysera/core       | ~8KB        | Tối thiểu                 | executor            |
| @kysera/executor   | ~8KB        | &lt;0.1ms (không có interceptor) | 0            |
|                    |             | &lt;0.2ms (có interceptor) | (kysely peer)       |
| @kysera/repository | ~22KB       | &lt;0.3ms mỗi truy vấn    | executor, dal, core |
| @kysera/dal        | ~4KB        | &lt;0.2ms mỗi truy vấn    | executor, core      |
| @kysera/infra      | ~12KB       | &lt;0.2ms mỗi truy vấn    | core                |
| @kysera/debug      | ~5KB        | &lt;0.1ms mỗi truy vấn    | core                |
| @kysera/testing    | ~6KB        | Chỉ dùng khi phát triển   | core                |
| Plugins            | 4-12KB mỗi gói | &lt;0.1ms mỗi truy vấn | executor, core      |

### Kết quả Benchmark {#benchmarks}

- Phân trang bằng cursor: 72K truy vấn/giây
- Debug plugin: 18K truy vấn/giây với cơ chế quản lý bộ nhớ
- Mã hóa cursor: 4-5M thao tác/giây
