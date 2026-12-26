---
title: "Hướng dẫn nâng cấp v0.8 → v0.9"
description: "Nâng cấp từ Kysera v0.8 lên v0.9 (kysely 0.29)"
slug: "/vi/docs/guides/migration-v09"
locale: "vi"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# Hướng dẫn nâng cấp: v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

Phiên bản v0.9 nâng cấp bộ công cụ lên **kysely 0.29**, gia cố tầng toán tử truy vấn và khắc phục nhiều lỗ hổng lỗi âm thầm (silent failure) được phát hiện trong đợt rà soát toàn bộ mã nguồn. Hầu hết ứng dụng có thể nâng cấp mà không cần sửa mã nguồn — các thay đổi không tương thích ngược dưới đây thực chất là sự hiệu chỉnh cho những hành vi vốn đã sai hoặc tiềm ẩn rủi ro trước đó.

## Yêu cầu hệ thống {#requirements}

| Yêu cầu | v0.8 | v0.9 |
| ------- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

Các điểm nổi bật của Kysely 0.29 liên quan đến người dùng Kysera: các helper kiểm tra kiểu lúc biên dịch `$pickTables`/`$omitTables`, giao dịch có kiểm soát (controlled transactions) ở mọi nơi, hủy truy vấn qua `AbortSignal`, và các export phục vụ migration được chuyển sang `'kysely/migration'` (Kysera tích hợp sẵn runner riêng nên không cần đổi đường dẫn import đối với `@kysera/migrations`).

## Sửa đổi hành vi không tương thích ngược {#breaking-behavior-corrections}

### 1. Giá trị toán tử sai định dạng giờ sẽ ném lỗi (`InvalidOperatorValueError`) {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

Trước đây, một toán tử hợp lệ nhưng có giá trị sai định dạng sẽ âm thầm **bỏ qua bộ lọc** và trả về toàn bộ bảng:

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

Nếu bạn từng phụ thuộc vào hành vi cũ, hãy sửa lại giá trị toán tử — nó chưa bao giờ lọc đúng như bạn nghĩ.

### 2. `$ne` / `$nin` giờ tuân theo ngữ nghĩa NULL của MongoDB {#2-ne--nin-now-follow-mongodb-null-semantics}

```typescript
// Rows where age IS NULL now MATCH $ne / $nin (as in MongoDB):
await repo.find({ where: { age: { $ne: 30 } } })
// v0.8: WHERE age <> 30            (NULL rows silently dropped)
// v0.9: WHERE (age <> 30 OR age IS NULL)

// Exclude NULLs explicitly when you need SQL semantics:
await repo.find({ where: { age: { $ne: 30, $isNotNull: true } } })
// or include null in the exclusion list:
await repo.find({ where: { age: { $nin: [30, null] } } })
```

`$in: [x, null]` giờ cũng khớp với các hàng có giá trị NULL.

### 3. `$ilike` tương thích đa hệ quản trị cơ sở dữ liệu {#3-ilike-is-portable}

`$ilike` biên dịch thành `LOWER(col) LIKE LOWER(pattern)` và hoạt động trên mọi dialect (trước đây nó sinh ra từ khóa `ILIKE` của PostgreSQL, gây lỗi trên MySQL/SQLite/MSSQL). Người dùng PostgreSQL cần `ILIKE` nguyên bản (ví dụ cho chỉ mục trigram) nên sử dụng DAL hoặc kysely thuần.

### 4. `orderBy` và tên cột động được kiểm tra hợp lệ {#4-orderby-and-dynamic-column-names-are-validated}

`paginate({ orderBy: 'name desc' })` trước đây được truyền thẳng qua và âm thầm sắp xếp sai trên một số dialect; giờ nó sẽ ném lỗi. Hãy truyền tách biệt tên cột và chiều sắp xếp: `paginate({ orderBy: 'name', orderDirection: 'desc' })`.

Việc kiểm tra tên cột không còn phụ thuộc vào `NODE_ENV`: kiểm tra cấu trúc định danh (identifier-shape) luôn chạy (chi phí thấp), và kiểm tra whitelist nghiêm ngặt sẽ chạy khi bạn cung cấp `allowedColumns`. Môi trường phát triển và sản xuất giờ hoạt động giống hệt nhau.

### 5. Sửa lỗi `withTransaction` trong DAL: isolationLevel, lồng giao dịch theo schema {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

Hai lỗi âm thầm trong `@kysera/dal` đã được khắc phục:

- `withTransaction(db, fn, { isolationLevel })` giờ thực sự áp dụng mức cô lập (isolation level). Các builder của Kysely là bất biến (immutable) — mã cũ đã bỏ qua builder trả về từ `setIsolationLevel()`, khiến mọi giao dịch đều chạy ở mức mặc định của dialect dù trông như đã được cấu hình.
- Ngữ cảnh giới hạn theo schema được tạo bên trong một giao dịch (`createContext(ctx.db.withSchema(...), ...)`) không còn làm mất khả năng phát hiện giao dịch: lời gọi `withTransaction` lồng bên trong nó giờ mở đúng một **savepoint** thay vì cố mở giao dịch cấp cao thứ hai (kysely 0.29 từ chối điều đó; SQLite đơn kết nối thì bị deadlock).

### 6. `testWithIsolation` sử dụng `setIsolationLevel` của kysely {#6-testwithisolation-uses-kyselys-setisolationlevel}

`testWithIsolation` của `@kysera/testing` không còn phát ra câu lệnh thô `SET TRANSACTION ISOLATION LEVEL` (vốn thất bại bên trong giao dịch MySQL đang hoạt động và là lỗi cú pháp trên SQLite). Giờ đây nó ủy thác cho transaction builder nhận biết dialect của kysely.

## Tính năng mới {#new-capabilities}

### Executor bao phủ mọi API tạo instance dẫn xuất (bao gồm kysely 0.29) {#executor-covers-every-derived-instance-api-incl-kysely-029}

Plugin không còn bị mất âm thầm trên:

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)` (trước đây chỉ có `execute` được bọc)
- Giao dịch có kiểm soát `startTransaction()`, bao gồm các giao dịch dẫn xuất từ savepoint
- Callback của `connection()`
- Dạng CTE biểu thức trực tiếp `with(name, query)` (mới trong kysely 0.29)

Các getter `#private` nguyên bản (`db.schema`, introspection) giờ hoạt động bình thường qua proxy — trước đây `executor.schema.createTable(...)` ném lỗi `Cannot read private member`.

### Tham chiếu bảng có alias hoạt động an toàn {#aliased-table-references-are-safe}

`selectFrom('users as u')` trước đây làm sập soft-delete (SQL không hợp lệ) hoặc — tệ hơn — âm thầm bỏ qua bộ lọc của plugin khi thiết lập danh sách cho phép `tables:`. Plugin giờ nhận tên bảng gốc cùng `context.alias` / `context.tableExpression`, và các plugin tích hợp sẵn sẽ gắn tiền tố alias vào điều kiện của chúng. Dạng mảng cross-join áp dụng plugin cho từng phần tử.

Lưu ý cho tác giả plugin tùy chỉnh: hãy định danh điều kiện cột bằng `context.alias ?? context.table`.

### Khóa tư vấn (advisory lock) cho migration runner {#migration-runner-advisory-lock}

Các đợt triển khai đồng thời không còn chạy trùng lặp migration nữa: runner sẽ lấy khóa `pg_try_advisory_lock` của PostgreSQL / `GET_LOCK` của MySQL bao quanh mỗi lần chạy (`advisoryLock: true` theo mặc định, `lockTimeoutMs: 60000`). Xem [hướng dẫn Migrations](/vi/docs/guides/migrations#concurrent-deployments-advisory-lock).

### `detectDialect` nhận diện đúng các instance SQLite/MSSQL thực tế {#detectdialect-identifies-real-sqlitemssql-instances}

Việc nhận diện giờ dựa trên kiểu placeholder tham số (`$1` / `?` / `@1`), vốn rõ ràng và không nhập nhằng giữa các trình biên dịch của kysely. Các instance SQLite thực tế trước đây bị báo nhầm là `postgres` (cả hai đều dùng ngoặc kép cho định danh), dẫn đến truyền sai định dạng timestamp cho plugin trên SQLite.

### Sửa lỗi adapter MySQL (`@kysera/dialects`) {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns` xử lý khóa kết quả viết hoa từ `information_schema` của MySQL 8 (trước đây trả về các phần tử `undefined`)
- `getDatabaseSize` chuyển đổi chuỗi DECIMAL/BIGINT mà driver trả về thành kiểu số (cả adapter PostgreSQL cũng vậy)

## Tăng cường bảo mật (Tầng Plugin) {#security-hardening-plugin-layer}

### RLS giờ thực thi chính sách lọc trên các thao tác ghi qua đường dẫn DAL {#rls-now-enforces-filter-policies-on-dal-path-mutations}

Trước đây `executor.updateTable(...)` / `executor.deleteFrom(...)` (đường dẫn DAL) **hoàn toàn không được kiểm tra RLS** — một ngữ cảnh của tenant-1 có thể ghi đè hoặc xóa các hàng của tenant-2. Các câu lệnh UPDATE và DELETE giờ nhận cùng điều kiện lọc như SELECT được gắn thêm ở cấp SQL; khi thiếu ngữ cảnh (và `allowUnfilteredQueries: false`), chúng sẽ không khớp hàng nào.

**Giới hạn với INSERT:** câu lệnh INSERT không có mệnh đề WHERE để thu hẹp. Các kiểm tra chính sách ở cấp giá trị (`allow`/`validate`) chạy trong các lớp bọc repository — hãy điều hướng thao tác chèn qua repository, hoặc sử dụng RLS nguyên bản của cơ sở dữ liệu làm lớp bảo vệ dự phòng.

### soft-delete: các phương thức "with deleted" không còn bỏ qua plugin khác {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` / `hardDelete()` từng dùng instance Kysely thuần, âm thầm bỏ qua **mọi** plugin — khi kết hợp với RLS điều này làm rò rỉ dữ liệu của tenant khác. Giờ đây chúng sử dụng cơ chế opt-out theo phạm vi (`withPluginMetadata(executor, { includeDeleted: true })` từ `@kysera/executor`): chỉ bỏ qua điều kiện lọc soft-delete, còn RLS và các plugin khác vẫn được thực thi.

### soft-delete thu hẹp phạm vi UPDATE/DELETE {#soft-delete-narrows-updatedelete}

Các thao tác cập nhật/xóa tổng quát qua executor giờ mang theo điều kiện `deleted_at IS NULL` — các hàng đã xóa mềm không còn có thể bị sửa đổi hoặc xóa cứng âm thầm qua đường dẫn tổng quát. `softDelete`/`restore`/`hardDelete` tự opt-out ở bên trong (`softDelete` vẫn giữ tính lũy đẳng).

### Tên CTE được loại trừ khỏi việc chặn bắt của plugin {#cte-names-are-excluded-from-plugin-interception}

`executor.with('t', qb => ...)` trước đây xem `t` như một bảng thực — soft-delete phát sinh `t.deleted_at` (SQL không hợp lệ). Phần thân CTE vẫn được chặn bắt xử lý bình thường; tên CTE đã đăng ký sẽ được bỏ qua. Dạng callback đặt tên (`with(cte => cte('name')...)`) không có tên biết trước ở thời điểm tĩnh nên không được theo dõi.

### Repository của ORM giữ nguyên plugin bên trong giao dịch {#orm-repositories-keep-plugins-inside-transactions}

`repo.withTransaction(trx)` trên một repository tạo bởi `createORM` trước đây trả về một repository **không gắn plugin** — không có phương thức soft-delete, không timestamps, không bản ghi audit, không kiểm tra RLS, một cách âm thầm. Giờ đây nó chạy lại toàn bộ chuỗi mở rộng plugin trên một giao dịch đã được bọc plugin.

## Nhắc nhở về mẫu thiết kế khuyến nghị {#recommended-pattern-reminder}

`repo.transaction(fn)` truyền vào callback một `Transaction` thuần của kysely. Mọi lời gọi trên repository **bên ngoài** ở trong callback vẫn gắn với executor gốc — chúng thoát ra khỏi giao dịch, và với mutex đơn kết nối nghiêm ngặt của kysely 0.29 chúng sẽ gây deadlock trên SQLite. Hãy luôn gắn lại giao dịch (rebind):

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## Thay đổi về đóng gói {#packaging-changes}

- `@kysera/executor` giờ là peer dependency **bắt buộc** của soft-delete / timestamps / audit / rls (cả bốn gói đều import giá trị runtime từ nó; việc cài đặt thiếu nó trước đây gây lỗi lúc import).
- `RLSPluginOptionsSchema` được chuyển từ entry chính `@kysera/rls` sang `@kysera/rls/schema` — entry chính không còn import cứng `zod` (vốn là peer dependency tùy chọn), đồng bộ với các plugin khác.
