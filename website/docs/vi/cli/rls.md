---
title: "rls"
description: "Tạo các chính sách Row-Level Security gốc của PostgreSQL"
slug: "/vi/docs/cli/rls"
locale: "vi"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

Các tiện ích Row-Level Security cho chính sách PostgreSQL gốc. Khi bạn định nghĩa chính sách bằng `defineRLSSchema` từ [@kysera/rls](/vi/docs/plugins/rls), plugin có thể thực thi chúng ở tầng ORM — nhưng PostgreSQL cũng có thể thực thi trực tiếp trong chính cơ sở dữ liệu bằng `CREATE POLICY`. Các lệnh này chuyển đổi module schema RLS của bạn thành SQL gốc đó: `rls generate` in ra (hoặc ghi ra) các câu lệnh thô, còn `rls migration` gói chúng vào một file migration Kysely sẵn sàng chạy.

Cả hai lệnh đều không kết nối tới cơ sở dữ liệu — chúng chỉ tải cấu hình của bạn (để xác nhận dialect là PostgreSQL) và module schema của bạn.

## Tham khảo nhanh {#quick-reference}

| Lệnh | Mô tả |
| ------------------------------ | ------------------------------------------------------------------ |
| `rls generate <schema-module>` | Tạo các câu lệnh RLS PostgreSQL gốc từ một module schema RLS |
| `rls migration <schema-module>` | Tạo một file migration Kysely áp dụng các chính sách |

:::warning{title="Chỉ dành cho PostgreSQL"}
RLS gốc nhắm tới các tính năng bảo mật cấp hàng của PostgreSQL. Với bất kỳ dialect nào khác được cấu hình, cả hai lệnh sẽ báo lỗi ngay từ đầu (`RLS_DIALECT_ERROR`). Đối với MySQL và SQLite, hãy sử dụng `rlsPlugin()` ở cấp độ ORM từ `@kysera/rls` để thay thế.
:::

## Module Schema {#the-schema-module}

Cả hai lệnh nhận đường dẫn đến một module export mặc định (default export) kết quả của `defineRLSSchema(...)` (các named export `rlsSchema` hoặc `schema` được chấp nhận làm phương án dự phòng). Chỉ những chính sách có mang SQL gốc trong `using` và/hoặc `withCheck` mới trở thành câu lệnh `CREATE POLICY` — các chính sách chỉ dành cho ORM (`filter`/`validate`, hoặc điều kiện dạng hàm không có SQL) sẽ bị bỏ qua kèm theo thông báo.

```typescript title="rls/schema.ts" example standalone
import { defineRLSSchema } from '@kysera/rls'

export default defineRLSSchema({
  posts: {
    policies: [
      {
        type: 'allow',
        operation: 'read',
        role: 'app_user',
        condition: '', // ORM-side rule; empty string for native-only policies
        using: "tenant_id = current_setting('app.tenant_id')::uuid"
      },
      {
        type: 'allow',
        operation: 'create',
        role: 'app_user',
        condition: '',
        withCheck: "tenant_id = current_setting('app.tenant_id')::uuid"
      }
    ]
  }
})
```

:::tip{title="condition là bắt buộc"}
`defineRLSSchema` kiểm tra tính hợp lệ của mọi chính sách và yêu cầu một `condition` (quy tắc mà plugin ORM đánh giá — dạng hàm hoặc chuỗi). Đối với các chính sách chỉ tồn tại dưới dạng SQL gốc, hãy truyền `condition: ''` và đặt SQL vào trong `using`/`withCheck`.
:::

Quy tắc tải module:

- Các module `.js`/`.mjs`/`.cjs` đã biên dịch luôn tải được.
- Các module `.ts`/`.mts` tải được khi runtime có thể import TypeScript — Node.js >= 22.18 (loại bỏ kiểu có thể xóa được) hoặc Bun. Vì bản thân CLI yêu cầu Node >= 22.18, các module chỉ có chú thích kiểu thuần túy hoạt động ngay lập tức; các module sử dụng cú pháp không thể xóa (enum, namespace) phải được biên dịch trước.
- Các lệnh import của chính module đó phải phân giải được — `@kysera/rls` phải được cài đặt trong dự án của bạn.

## rls generate {#rls-generate}

In SQL gốc ra stdout hoặc ghi vào một tệp.

```bash
kysera rls generate ./rls/schema.ts
```

### Tùy chọn {#options}

| Tùy chọn | Mô tả |
| -------------------------- | -------------------------------------------------------------------- |
| `-o, --output <file>` | Ghi SQL vào tệp thay vì stdout |
| `--drop` | Tạo các câu lệnh DROP/DISABLE thay vì CREATE/ENABLE |
| `--functions` | Thêm các hàm trợ giúp ngữ cảnh RLS vào đầu (`rls_current_user_id`, ...) |
| `-s, --schema <name>` | Tên schema PostgreSQL (mặc định: `public`) |
| `--policy-prefix <prefix>` | Tiền tố cho tên chính sách được tạo (mặc định: `rls`) |
| `--no-force` | Bỏ qua `FORCE ROW LEVEL SECURITY` (chủ sở hữu bảng bỏ qua RLS) |
| `--json` | Xuất `{ statements: [...] }` dưới dạng JSON |
| `-c, --config <path>` | Đường dẫn đến tệp cấu hình |

### Ví dụ {#example}

```bash
$ kysera rls generate ./rls/schema.ts
ALTER TABLE "public"."posts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."posts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "rls_posts_allow_0"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR SELECT
  USING (tenant_id = current_setting('app.tenant_id')::uuid);

CREATE POLICY "rls_posts_allow_1"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR INSERT
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

Tên chính sách tuân theo định dạng `<prefix>_<table>_<type>_<index>` trừ khi chính sách tự đặt `name` riêng.

Đối với nhiều lệnh, chính sách đầu tiên giữ nguyên tên gốc. Các lệnh sau thêm hậu tố như `_update`. Cả bốn lệnh riêng biệt sẽ tạo ra một chính sách `FOR ALL`.

Sử dụng cùng schema và các tùy chọn tương tự khi rollback. Lệnh `--drop` chỉ nhắm mục tiêu đến các tên chính sách được tạo từ schema đó, bao gồm cả các tên được chỉ định tường minh. Bảo mật cấp hàng vẫn được bật nếu còn bất kỳ chính sách nào khác trên bảng.

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

`--functions` thêm vào đầu các hàm trợ giúp SQL `STABLE` mà các chính sách có thể dựa vào (`rls_current_user_id()`, `rls_current_tenant_id()`, `rls_current_roles()`, `rls_has_role()`, `rls_current_permissions()`, `rls_has_permission()`), mỗi hàm đọc một biến phiên `app.*`. Không thể kết hợp tùy chọn này với `--drop`.

Với `-o/--output`, thư mục đích sẽ được tạo nếu cần và một bản tóm tắt được in ra stdout; tùy chọn toàn cục `--dry-run` báo cáo những gì sẽ được ghi mà không chạm vào tệp.

:::warning{title="FORCE được bật mặc định"}
SQL được tạo bao gồm `FORCE ROW LEVEL SECURITY`, vì vậy ngay cả chủ sở hữu bảng cũng chịu sự chi phối của các chính sách. Hãy truyền `--no-force` nếu ứng dụng của bạn kết nối bằng vai trò chủ sở hữu và bắt buộc phải bỏ qua RLS — và hãy hiểu rõ điều đó ảnh hưởng thế nào đến việc thực thi bảo mật.
:::

## rls migration {#rls-migration}

Tạo một tệp migration Kysely thay vì SQL thô — cùng các câu lệnh đó được bọc trong `up()`/`down()`, ghi vào thư mục migrations cùng với các migration khác của bạn.

```bash
kysera rls migration ./rls/schema.ts
```

### Tùy chọn {#options-1}

| Tùy chọn | Mô tả |
| -------------------------- | ---------------------------------------------------------------- |
| `-d, --dir <path>` | Thư mục migrations (mặc định: lấy từ cấu hình) |
| `-n, --name <name>` | Tên migration (mặc định: `rls_policies`) |
| `-s, --schema <name>` | Tên schema PostgreSQL (mặc định: `public`) |
| `--policy-prefix <prefix>` | Tiền tố cho tên chính sách được tạo (mặc định: `rls`) |
| `--no-force` | Bỏ qua `FORCE ROW LEVEL SECURITY` (chủ sở hữu bảng bỏ qua RLS) |
| `--no-functions` | Bỏ các hàm trợ giúp ngữ cảnh RLS khỏi migration |
| `-c, --config <path>` | Đường dẫn đến tệp cấu hình |

### Ví dụ {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

Tệp được đặt tên `<timestamp>_<name>.ts`, khớp với tên tệp của `kysera migrate create`, nhờ vậy [`kysera migrate up`](/vi/docs/cli/migrate) sẽ nạp nó theo đúng thứ tự. Hàm `up()` của tệp tạo các hàm ngữ cảnh (trừ khi truyền `--no-functions`), bật row security và tạo các chính sách; `down()` sẽ xóa chúng đi. Nếu đã tồn tại tệp có cùng tên, lệnh sẽ báo lỗi thay vì ghi đè; tùy chọn toàn cục `--dry-run` xem trước mà không ghi tệp.

Lưu ý các giá trị mặc định khác nhau có chủ đích: `rls generate` bỏ qua các hàm trợ giúp trừ khi bạn truyền `--functions`, trong khi `rls migration` bao gồm chúng trừ khi bạn truyền `--no-functions` — một migration nên có tính tự chứa đầy đủ.

## Quy trình điển hình {#typical-workflow}

```bash
# 1. Define policies once, in code
#    (rls/schema.ts default-exporting defineRLSSchema({...}))

# 2. Emit a migration and apply it
kysera rls migration ./rls/schema.ts -n enable_rls
kysera migrate up

# 3. In the application, set the session variables the policies read
#    (app.tenant_id etc.) — the @kysera/rls plugin does this for you
#    when configured with the same schema.
```

## Xem thêm {#see-also}

- [Plugin @kysera/rls](/vi/docs/plugins/rls) — thực thi ở cấp độ ORM cho cùng schema đó và cách thiết lập ngữ cảnh phiên
- [migrate](/vi/docs/cli/migrate) — áp dụng migration vừa tạo
- [schema](/vi/docs/cli/schema) — quản lý multi-tenant theo từng schema riêng cho mỗi tenant, một chiến lược cô lập thay thế
