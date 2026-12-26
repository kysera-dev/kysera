---
title: "migrate"
description: "Các lệnh migration cơ sở dữ liệu"
slug: "/vi/docs/cli/migrate"
locale: "vi"
canonicalId: "cli/migrate"
canonicalSha256: "9718f87195749046"
---

# kysera migrate {#kysera-migrate}

Quản lý migration cơ sở dữ liệu. Đây là nhóm lệnh bạn sẽ sử dụng hằng ngày: tạo tệp migration, áp dụng nó, kiểm tra trạng thái hiện tại của cơ sở dữ liệu, và — khi có sự cố xảy ra — rollback, tiếp quản trạng thái hiện có, hoặc xác minh. Nhóm lệnh này được xây dựng trực tiếp trên trình chạy [@kysera/migrations](/vi/docs/api/migrations), do đó ứng dụng sử dụng thư viện và CLI có cùng hành vi và dùng chung bảng theo dõi.

## Tham khảo nhanh {#quick-reference}

| Lệnh       | Mô tả                                                                                 |
| ---------- | ------------------------------------------------------------------------------------- |
| `create`   | Tạo một tệp migration mới                                                             |
| `up`       | Chạy các migration đang chờ xử lý                                                     |
| `down`     | Rollback các migration (mặc định: migration gần nhất)                                 |
| `status`   | Hiển thị các migration đã thực thi và đang chờ xử lý                                  |
| `list`     | Liệt kê tất cả các migration                                                          |
| `baseline` | Đánh dấu các migration là đã thực thi mà không cần chạy chúng                         |
| `verify`   | Xác minh các migration đã thực thi khớp với tệp trên đĩa (kiểm tra sai lệch checksum) |
| `reset`    | Rollback tất cả các migration (nguy hiểm!)                                            |
| `fresh`    | Xóa tất cả các bảng và chạy lại các migration (nguy hiểm!)                            |

## Cách theo dõi và khóa lượt chạy {#how-runs-are-tracked-and-locked}

- **Bảng theo dõi** — các migration đã thực thi được ghi lại trong bảng `migrations` (có thể cấu hình qua `migrations.tableName`): `name` làm khóa chính, `executed_at`, cùng một cột `checksum` có thể null mà CLI duy trì cho lệnh `verify`. Cấu trúc này tương thích với các bảng được tạo trực tiếp bởi `@kysera/migrations` (cột checksum được thêm trực tiếp tại chỗ) và với các bảng từ các phiên bản CLI cũ hơn (các cột bổ sung của chúng vẫn tiếp tục được điền dữ liệu).
- **Advisory lock** — trên PostgreSQL và MySQL, các lượt chạy đồng thời được tuần tự hóa thông qua advisory lock của cơ sở dữ liệu (SQLite về bản chất là single-writer). Một lệnh `kysera migrate up` thứ hai sẽ chờ tối đa `migrations.lockTimeout` (mặc định 10 giây) rồi thất bại với mã lỗi `MIGRATION_LOCKED` — không bao giờ chạy xen kẽ. Có thể tắt bằng `migrations.lockTable: false` (không an toàn).
- **Ghi nhận nguyên tử (atomic bookkeeping)** — mỗi migration chạy bên trong một transaction *cùng với* thao tác ghi vào bảng theo dõi, vì vậy sự cố giữa chừng không thể để lại tình trạng migration đã được áp dụng nhưng chưa được ghi nhận.
- **Lệnh chỉ đọc** — `status`, `list`, `verify`, và mọi lệnh có `--dry-run` đều không thực hiện bất kỳ thao tác ghi nào; chúng thậm chí không tạo bảng theo dõi.

## Tệp migration {#migration-files}

Các tệp nằm trong `migrations.directory` (mặc định `./migrations`) và được đặt tên theo định dạng `YYYYMMDDHHMMSS_name.ts` — các tệp được thực thi theo thứ tự tên tệp, và các đuôi `.ts`, `.js`, `.mjs` đều được tự động phát hiện. Mỗi migration bắt buộc phải export cả `up` và `down`:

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

Các migration TypeScript được import trực tiếp — không cần bước build. Cơ chế này dựa trên tính năng lược bỏ kiểu (type stripping) của Node (CLI yêu cầu Node >= 22.18, phiên bản có sẵn tính năng này; Bun cũng hoạt động), vì vậy hãy giữ mã nguồn migration ở cú pháp TypeScript có thể xóa kiểu được: type annotation hoàn toàn hợp lệ, còn enum và namespace thì không. Hai tệp có cùng basename (chẳng hạn có cả bản sao `.ts` và `.js`) sẽ gây lỗi.

## create {#create}

Tạo một tệp migration mới. Tiền tố dấu thời gian sẽ được tạo tự động cho bạn.

```bash
kysera migrate create add_users_table
```

**Tùy chọn:**

| Tùy chọn                | Mô tả                                                                           |
| ----------------------- | ------------------------------------------------------------------------------- |
| `-d, --dir <path>`      | Thư mục chứa migration (mặc định: `./migrations`)                               |
| `--directory <path>`    | Bí danh cho `--dir`                                                             |
| `-t, --template <type>` | Mẫu migration (mặc định: `default`)                                             |
| `--ts` / `--no-ts`      | Tạo tệp TypeScript (mặc định) hoặc JavaScript                                   |
| `--table <name>`        | Tên bảng cho các mẫu dựa trên bảng                                              |
| `--columns <list>`      | Danh sách định nghĩa cột phân tách bằng dấu phẩy (`name:type:nullable:default`) |
| `--json`                | Xuất `{ name, filename, path, template, timestamp }` dưới dạng JSON             |

:::note
`migrate create` chấp nhận `--dir` hoặc `--directory`. Nếu cả hai đều được đặt, `--dir` được chỉ định tường minh sẽ được ưu tiên. Lệnh này bỏ qua thiết lập `migrations.directory`. Tất cả các lệnh migrate khác đều tuân theo cấu hình.
:::

**Các mẫu (Templates):** `default`, `create-table`, `alter-table`, `add-columns`, `drop-columns`, `create-index`, `drop-index`, `add-foreign-key`, `seed-data`. Các mẫu `alter-table`, `add-columns`, `drop-columns`, và `add-foreign-key` yêu cầu `--table`; `create-table` sẽ tự suy ra tên bảng từ tên migration (`add_posts` → `posts`) khi bỏ qua `--table`.

Đối với `seed-data`, hãy chỉ định `--table` và điền các hàng dữ liệu trong `up`. Hàm `down` được tạo sẵn sẽ ném lỗi cho đến khi bạn thay thế phần chặn đó bằng thao tác rollback chỉ tác động đúng các hàng dữ liệu ấy. Hãy ghi lại các định danh ổn định và kiểm thử cả hai chiều trên một cơ sở dữ liệu tách biệt trước khi áp dụng migration.

**Ví dụ:**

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

Chạy các migration đang chờ xử lý, theo thứ tự cũ nhất trước.

```bash
kysera migrate up
```

**Tùy chọn:**

| Tùy chọn               | Mô tả                                                      |
| ---------------------- | ---------------------------------------------------------- |
| `-t, --to <migration>` | Migrate tiến tới một migration cụ thể (bao gồm cả nó)      |
| `--steps <number>`     | Số lượng migration cần chạy                                |
| `--count <number>`     | Bí danh cho `--steps`                                      |
| `--dry-run`            | Hiển thị kế hoạch thực thi mà không chạm vào cơ sở dữ liệu |
| `-v, --verbose`        | Hiển thị đầu ra chi tiết                                   |
| `-c, --config <path>`  | Đường dẫn tới tệp cấu hình                                 |
| `--json`               | Xuất kết quả dưới dạng JSON                                |
| `-s, --schema <name>`  | Tên schema PostgreSQL (mặc định: `public`)                 |

**Ví dụ:**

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

Tiến trình được ghi ra stderr, mỗi migration một dòng:

```
Running migrations
↑ 20260802140146_add_posts ✓ (85ms)
↑ 20260802140146_add_users ✓ (5ms)

[OK] 2 migrations completed successfully (90ms)
```

**Cấu trúc JSON** — một lượt chạy thực tế xuất ra `{ executed, count, duration, dryRun: false }`; một lượt chạy thử (`--dry-run`) xuất ra kế hoạch:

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

Nếu một migration thất bại, lượt chạy sẽ dừng tại đó (các migration đã áp dụng trước đó vẫn được giữ nguyên — mỗi migration chạy trong transaction riêng) và thông báo lỗi sẽ liệt kê chính xác những migration nào đã được áp dụng trước khi lỗi, những migration nào còn lại, cùng đường dẫn tệp gây lỗi.

:::note{title="up --force đã bị loại bỏ"}
Các phiên bản CLI cũ hơn từng có cờ `up --force`; trình chạy được viết lại không có chế độ force cho `up` — hãy sửa migration bị lỗi và chạy lại.
:::

## down {#down}

Rollback các migration, theo thứ tự mới nhất trước. **Mặc định chỉ một migration gần nhất được rollback.**

```bash
kysera migrate down
```

**Tùy chọn:**

| Tùy chọn               | Mô tả                                                      |
| ---------------------- | ---------------------------------------------------------- |
| `--steps <number>`     | Số lượng migration cần rollback                            |
| `--count <number>`     | Bí danh cho `--steps`                                      |
| `-t, --to <migration>` | Rollback mọi thứ *sau* migration được chỉ định             |
| `--all`                | Rollback tất cả các migration                              |
| `--dry-run`            | Hiển thị kế hoạch rollback mà không chạm vào cơ sở dữ liệu |
| `-v, --verbose`        | Hiển thị đầu ra chi tiết                                   |
| `-c, --config <path>`  | Đường dẫn tới tệp cấu hình                                 |
| `--force`              | Bỏ qua lời nhắc xác nhận (dùng bởi `--all`)                |
| `--json`               | Xuất kết quả dưới dạng JSON                                |
| `-s, --schema <name>`  | Tên schema PostgreSQL (mặc định: `public`)                 |

**Ví dụ:**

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

**Cấu trúc JSON** — `{ rolledBack, count, duration, dryRun: false }` cho một lượt chạy thực tế; lượt chạy thử có cùng cấu trúc `{ dryRun: true, count, plan, table, dialect }` như `up --dry-run --json`.

:::warning{title="Ngữ nghĩa rollback"}
- `down` không kèm tùy chọn sẽ rollback chính xác **một** migration — và thực hiện luôn mà không có lời nhắc xác nhận. Hãy dùng `--dry-run` trước nếu bạn không chắc migration nào đang ở trên cùng.
- `--to <name>` rollback mọi thứ đã thực thi *sau* `<name>`, giữ nguyên `<name>` ở trạng thái đã áp dụng.
- `--all` được bảo vệ: nó sẽ hỏi xác nhận trên TTY và **thất bại** trong môi trường CI/pipe/chế độ JSON trừ khi có `--force` — các thao tác phá hủy dữ liệu không bao giờ tự động tiếp tục.
- Nếu tệp của một migration đã được ghi nhận bị xóa, `down` sẽ từ chối (`FILE_NOT_FOUND`) thay vì âm thầm bỏ qua và khiến schema bị lệch với dữ liệu theo dõi. Hãy khôi phục tệp đó, hoặc tiếp quản trạng thái hiện tại bằng `baseline`.
:::

## status {#status}

Hiển thị các migration đã thực thi và đang chờ xử lý. Chỉ đọc.

```bash
kysera migrate status
```

**Tùy chọn:**

| Tùy chọn              | Mô tả                                         |
| --------------------- | --------------------------------------------- |
| `--json`              | Xuất dưới dạng JSON                           |
| `-v, --verbose`       | Hiển thị chi tiết dialect/schema/thư mục/bảng |
| `-c, --config <path>` | Đường dẫn tới tệp cấu hình                    |
| `-s, --schema <name>` | Tên schema PostgreSQL (mặc định: `public`)    |

Đầu ra dạng văn bản liệt kê các migration đã thực thi (kèm dấu thời gian, đánh dấu bất kỳ migration nào có tệp đã biến mất) và các migration đang chờ xử lý. Cấu trúc JSON ổn định cho các công cụ tích hợp CI:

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

Khi dùng `--verbose --json`, một đối tượng `database` sẽ được thêm vào (dialect, schema, connection) — chuỗi kết nối luôn được che thông tin xác thực.

## list {#list}

Liệt kê các migration, hỗ trợ lọc tùy chọn. Chỉ đọc; hoạt động ngay cả khi không kết nối được cơ sở dữ liệu nếu thư mục migration chưa tồn tại (xuất ra `[]`).

```bash
kysera migrate list
```

**Tùy chọn:**

| Tùy chọn              | Mô tả                                      |
| --------------------- | ------------------------------------------ |
| `--pending`           | Chỉ hiển thị các migration đang chờ xử lý  |
| `--executed`          | Chỉ hiển thị các migration đã thực thi     |
| `--json`              | Xuất dưới dạng JSON                        |
| `-c, --config <path>` | Đường dẫn tới tệp cấu hình                 |
| `-s, --schema <name>` | Tên schema PostgreSQL (mặc định: `public`) |

`list --json` là một **mảng** phẳng — mỗi phần tử tương ứng với một migration:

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

Đánh dấu các migration là đã thực thi **mà không cần chạy chúng** — dùng để tiếp quản một schema đã tồn tại sẵn (được tạo thủ công, bởi công cụ khác, hoặc từ bản khôi phục cơ sở dữ liệu).

```bash
kysera migrate baseline <names...>
kysera migrate baseline --all
```

**Tùy chọn:**

| Tùy chọn              | Mô tả                                      |
| --------------------- | ------------------------------------------ |
| `--all`               | Baseline mọi migration đang chờ xử lý      |
| `-v, --verbose`       | Hiển thị đầu ra chi tiết                   |
| `-c, --config <path>` | Đường dẫn tới tệp cấu hình                 |
| `--json`              | Xuất kết quả dưới dạng JSON                |
| `-s, --schema <name>` | Tên schema PostgreSQL (mặc định: `public`) |

Các tên đã thực thi trước đó sẽ được bỏ qua (được báo cáo lại, không coi là lỗi); các tên không tồn tại sẽ thất bại kèm theo danh sách các migration khả dụng. Cấu trúc JSON: `{ marked, skipped, count, table, dialect }`.

**Luồng điển hình — tiếp quản một cơ sở dữ liệu hiện có:**

```bash
# The schema already matches migrations 1..N; record that fact:
kysera migrate baseline --all

# From here on, only new migrations actually run:
kysera migrate up
```
## verify {#verify}

Đối chiếu các migration đã thực thi với các tệp trên đĩa bằng checksum SHA-256 được ghi lại tại thời điểm chạy. Đây là lớp bảo vệ giúp bạn tránh việc viết lại lịch sử: một migration bị chỉnh sửa *sau* khi đã chạy đồng nghĩa với việc tệp không còn phản ánh đúng những gì cơ sở dữ liệu đã trải qua.

```bash
kysera migrate verify
```

**Tùy chọn:**

| Tùy chọn              | Mô tả                                                                   |
| --------------------- | ----------------------------------------------------------------------- |
| `--update`            | Lưu checksum của tệp hiện tại cho các bản ghi đã thực thi chưa có checksum |
| `-v, --verbose`       | Hiển thị đầu ra chi tiết                                                |
| `-c, --config <path>` | Đường dẫn đến tệp cấu hình                                              |
| `--json`              | Xuất kết quả dưới dạng JSON                                             |
| `-s, --schema <name>` | Tên schema PostgreSQL (mặc định: `public`)                              |

Ba loại phát hiện:

| Loại               | Ý nghĩa                                                                   | Làm kiểm tra thất bại |
| ------------------ | ------------------------------------------------------------------------- | --------------------- |
| `modified`         | Nội dung tệp khác với checksum được ghi lại khi thực thi                  | Có                    |
| `missing_file`     | Tệp của một migration đã thực thi không còn tồn tại                       | Có                    |
| `unknown_checksum` | Bản ghi có từ trước khi dùng checksum (CLI cũ hơn hoặc do thư viện ghi)   | Không (chỉ cảnh báo)  |

Khi phát hiện sai lệch, lệnh sẽ thoát với mã `1` và mã lỗi `MIGRATION_DRIFT`. Các bản ghi chưa có checksum có thể áp dụng mã băm tệp hiện tại thông qua `--update` (các checksum hiện có nhưng không khớp sẽ không bao giờ bị ghi đè).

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

Hoàn tác **tất cả** các migration. Tùy chọn chạy lại và seed lại dữ liệu sau đó.

```bash
kysera migrate reset --force
```

**Tùy chọn:**

| Tùy chọn              | Mô tả                                      |
| --------------------- | ------------------------------------------ |
| `--force`             | Bỏ qua lời nhắc xác nhận                   |
| `--run`               | Chạy lại các migration sau khi đặt lại     |
| `--seed`              | Chạy các seed sau khi đặt lại              |
| `-c, --config <path>` | Đường dẫn đến tệp cấu hình                 |
| `-v, --verbose`       | Hiển thị đầu ra chi tiết                   |
| `--json`              | Xuất kết quả dưới dạng JSON                |
| `-s, --schema <name>` | Tên schema PostgreSQL (mặc định: `public`) |

## fresh {#fresh}

Xóa **tất cả các bảng** trong schema (không chỉ các bảng do migration tạo), sau đó chạy lại toàn bộ migration từ đầu.

```bash
kysera migrate fresh --force
```

**Tùy chọn:**

| Tùy chọn              | Mô tả                                      |
| --------------------- | ------------------------------------------ |
| `--seed`              | Chạy các seed sau khi migrate              |
| `--force`             | Bỏ qua lời nhắc xác nhận                   |
| `-c, --config <path>` | Đường dẫn đến tệp cấu hình                 |
| `-v, --verbose`       | Hiển thị đầu ra chi tiết                   |
| `--json`              | Xuất kết quả dưới dạng JSON                |
| `-s, --schema <name>` | Tên schema PostgreSQL (mặc định: `public`) |

:::danger{title="reset và fresh sẽ phá hủy dữ liệu"}
`reset` chạy tất cả `down()` theo thứ tự đảo ngược; `fresh` xóa mọi bảng trong schema đích (CASCADE trên PostgreSQL), bao gồm cả những bảng không phải do migration tạo ra. Cả hai đều hiển thị lời nhắc xác nhận trên TTY và **thất bại nếu thiếu `--force`** khi chạy ở chế độ không tương tác. Hãy sao lưu trước (`kysera db dump -o backup.sql`).
:::

## Công thức CI {#ci-recipes}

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

Các tác vụ triển khai đồng thời đều an toàn trên PostgreSQL/MySQL: khóa tư vấn (advisory lock) khiến trình chạy thứ hai phải chờ, sau đó thất bại với mã lỗi `MIGRATION_LOCKED` (cũng xuất hiện dưới dạng `error.code` ở chế độ `--json` trên stderr) nếu trình chạy đầu tiên vẫn đang thực thi sau thời gian `migrations.lockTimeout`.

## Schema Multi-Tenant {#multi-tenant-schemas}

Mọi lệnh con đều chấp nhận `-s, --schema <name>` để thao tác trên một schema PostgreSQL khác ngoài `public` — mỗi schema có bảng theo dõi riêng. Thứ tự ưu tiên: cờ `--schema` > `migrations.schema` > `database.schema` > `public`. Xem [schema](/vi/docs/cli/schema) để biết cách cấp phát schema cho tenant.

```bash
kysera migrate up --schema tenant_acme
kysera migrate status --schema tenant_acme --json
```

## Xem thêm {#see-also}

- [@kysera/migrations](/vi/docs/api/migrations) — bộ chạy dạng thư viện mà CLI được xây dựng trên đó
- [db](/vi/docs/cli/db) — sao lưu/khôi phục trước và sau các thao tác phá hủy dữ liệu
- [doctor](/vi/docs/cli/doctor) — bao gồm bước kiểm tra trạng thái migration
- [Cấu hình](/vi/docs/cli/configuration) — các thiết lập `migrations.*`
