---
title: "Node.js, Bun và Deno"
description: "Chạy Kysera trên các runtime JavaScript — những gì được đảm bảo, những gì đã kiểm thử và cách thiết lập theo từng runtime"
slug: "/vi/docs/guides/runtimes"
locale: "vi"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js, Bun và Deno {#node-js-bun-and-deno}

Kysera hướng đến cả ba runtime JavaScript phía máy chủ. Tài liệu này giải thích cụ thể ý nghĩa của "đa runtime" đối với các package này, phần nào phụ thuộc vào từng runtime (chủ yếu là driver), và cách khởi tạo trên mỗi runtime.

## Ý nghĩa của đa runtime ở đây {#what-cross-runtime-means-here}

- **Chỉ hỗ trợ ESM.** Mọi package đều phát hành với `"type": "module"` và chỉ xuất ESM — không có bản build CommonJS.
- **Bản build trung lập nền tảng.** Các package được đóng gói dưới dạng ESM hiện đại thuần túy, không nhúng shim riêng của Node hay lớp tương thích CJS; mọi thứ phụ thuộc runtime (module tích hợp sẵn của Node, driver cơ sở dữ liệu) đều được giữ bên ngoài bundle.
- **Kysely là peer dependency của cả 13 thư viện.** Hãy cài đặt nó cùng với driver cho cơ sở dữ liệu của bạn. Công cụ CLI khai báo trực tiếp Kysely và các driver được hỗ trợ.
- **Các module tích hợp sẵn của Node được dùng có chọn lọc với tiền tố `node:`**, vốn được cả Node, Bun và Deno phân giải:
  - `node:crypto` hỗ trợ phân trang cursor có chữ ký trong `@kysera/core/cursor-crypto` và xác thực khóa công khai trong CLI và `@kysera/testing`.
  - `node:async_hooks` — `AsyncLocalStorage` trong `@kysera/rls` để lan truyền ngữ cảnh. Được hỗ trợ bởi cả ba runtime.
- **Nhận diện runtime thay vì giả định runtime** ở những nơi môi trường thực sự khác biệt: `getEnv` (bên dưới) cho biến môi trường, và các helper tắt ứng dụng của `@kysera/infra`, vốn thăm dò khả năng hỗ trợ tín hiệu tiến trình và quay về cảnh báo kèm tắt thủ công (`createShutdownController`) khi không có sẵn.

Các thư viện khai báo yêu cầu **Node.js >= 22** và **Bun >= 1.0**. CLI và các dự án do CLI tạo ra yêu cầu **Node.js >= 22.18.0**. Deno không có trường tương đương `engines`; giả định sử dụng các phiên bản Deno gần đây có hỗ trợ specifier `npm:`.

### Được kiểm thử so với kỳ vọng hoạt động {#tested-vs-expected-to-work}

Để nói chính xác về các cam kết:

- Bộ kiểm thử đầy đủ (unit test + tích hợp đa cơ sở dữ liệu với PostgreSQL, MySQL và SQLite) chạy trên **Node.js**; CI sử dụng Node 22.x và 24.x.
- **Bun** và **Deno** được xác minh bằng cùng một bài kiểm thử nhanh (`test/runtime-compatibility.mjs`). Bài kiểm thử này import cả 13 package trên từng runtime và kiểm tra các tính năng nhạy cảm với runtime (ký cursor bằng `node:crypto`, ngữ cảnh RLS bằng `node:async_hooks`):

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- Các **driver** cơ sở dữ liệu chỉ được bộ kiểm thử tự động thực thi trên Node. Trên Bun và Deno, các driver liệt kê bên dưới được kỳ vọng hoạt động theo mức độ hỗ trợ của chính runtime đó, nhưng không nằm trong ma trận kiểm thử tự động của repository này.

## Biến môi trường: `getEnv` {#environment-variables-getenv}

`getEnv` từ `@kysera/core` đọc biến môi trường trên mọi runtime — `process.env` trên Node.js và Bun, `Deno.env.get()` trên Deno — và trả về `undefined` (thay vì ném lỗi) trên trình duyệt hoặc khi Deno chạy mà không có cờ `--allow-env`:

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## Driver là phần phụ thuộc vào runtime {#drivers-are-the-runtime-specific-part}

Bản thân Kysera không phụ thuộc vào dialect; các ràng buộc về runtime đến từ các dialect của Kysely và driver bên dưới của chúng. Kysely 0.29 cung cấp sẵn `PostgresDialect` (`pg`), `MysqlDialect` (`mysql2`), `SqliteDialect` (handle tương thích `better-sqlite3`) và `MssqlDialect` (`tedious` + `tarn`).

| Dialect / driver                   | Node.js ≥ 22             | Bun ≥ 1.0                          | Deno                                    |
| ---------------------------------- | ------------------------ | ---------------------------------- | --------------------------------------- |
| `PostgresDialect` + `pg`           | Đã kiểm thử trong repo   | Kỳ vọng hoạt động                  | Kỳ vọng hoạt động qua `npm:pg`          |
| `SqliteDialect` + `better-sqlite3` | Đã kiểm thử trong repo   | Kỳ vọng hoạt động (Node-API)       | Không khuyến nghị (native addon)        |
| `MysqlDialect` + `mysql2`          | Đã kiểm thử trong repo   | Kỳ vọng hoạt động                  | Chưa được kiểm chứng tại đây            |
| `MssqlDialect` + `tedious`         | Được hỗ trợ              | Chưa được kiểm chứng tại đây       | Chưa được kiểm chứng tại đây            |

:::tip

Trên Bun, hãy ưu tiên `better-sqlite3` cho SQLite — đây là driver mà chính các bộ kiểm thử của repository này sử dụng, và Bun nạp nó như một module Node-API thông thường. `bun:sqlite` tích hợp sẵn của Bun đòi hỏi một Kysely dialect của bên thứ ba mà dự án này không sử dụng cũng như không kiểm thử; nếu bạn áp dụng, hãy tự xác thực nó với khối lượng công việc của mình.

:::

Trên Deno, hãy tránh các native addon: chọn một cơ sở dữ liệu mạng (PostgreSQL qua `npm:pg` là lựa chọn trực tiếp nhất) thay cho SQLite.

## Khởi tạo theo từng Runtime {#per-runtime-bootstrap}

Cùng một mã nguồn Kysera chạy ở mọi nơi; chỉ phần import driver và thiết lập kết nối là khác nhau.

### Node.js (PostgreSQL) {#nodejs-postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { getEnv } from '@kysera/core'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

### Bun (SQLite qua better-sqlite3) {#bun-sqlite-via-better-sqlite3}

```typescript standalone
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'
import { createExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new SqliteDialect({ database: new SQLite('app.db') })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Chạy bằng `bun run app.ts` — không cần bước build; Bun thực thi trực tiếp TypeScript.

### Deno (PostgreSQL qua npm: specifier) {#deno-postgresql-via-npm-specifiers}

Trỏ tệp `.npmrc` của dự án tới [registry Omnitron](/vi/docs/getting-started#prerequisites) trước khi phân giải các import `npm:`. Commit tệp lockfile của Deno sau khi tạo.

```typescript
// app.ts — run with: deno run --allow-env --allow-net app.ts
import { Kysely, PostgresDialect } from 'npm:kysely@^0.29.10'
import pg from 'npm:pg@^8.23.1'
import { createExecutor } from 'npm:@kysera/executor@0.10.7'
import { getEnv } from 'npm:@kysera/core@0.10.7'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Với các dự án lớn hơn, hãy chuyển các specifier `npm:` vào bảng ánh xạ `imports` trong `deno.json` để các tệp mã nguồn dùng import trần dạng `kysely` / `@kysera/*` và giữ được tính di động giữa các runtime.

Hai lưu ý về Deno:

- `getEnv` cần cờ `--allow-env`; nếu không có, hàm sẽ trả về `undefined` thay vì ném lỗi.
- Deno yêu cầu tiền tố `node:` trên các import module tích hợp sẵn. Các bản build đã phát hành của Kysera đảm bảo sẵn điều này — một bước hậu xử lý sau build sẽ khôi phục các tiền tố mà bundler đã lược bỏ — nhờ đó `@kysera/core/cursor-crypto` và `@kysera/rls` nạp mượt mà trên Deno.

## Tài liệu liên quan {#related}

- [Bắt đầu](/vi/docs/getting-started)
- [Cấu hình đa cơ sở dữ liệu](/vi/docs/guides/multi-database) — thiết lập kết nối chuyên sâu cho từng dialect
- [Vận hành Production](/vi/docs/guides/production) — kiểm tra sức khỏe (health check), khả năng phục hồi, tắt ứng dụng
- [Xử lý sự cố](/vi/docs/guides/troubleshooting)
