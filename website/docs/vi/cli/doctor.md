---
title: "doctor"
description: "Chẩn đoán tình trạng môi trường, cấu hình, driver và cơ sở dữ liệu"
slug: "/vi/docs/cli/doctor"
locale: "vi"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

Kiểm tra nhanh toàn bộ môi trường trong một lần chạy. Hãy dùng `kysera doctor` khi thấy có gì đó bất thường — CLI không tìm thấy cấu hình của bạn, driver không nạp được, hoặc migration hoạt động không như mong đợi — hoặc dùng làm bước đầu tiên trong pipeline CI để phát hiện lỗi sớm trước khi chạy migration. Lệnh này kiểm tra runtime, quá trình tìm kiếm và xác thực cấu hình, driver cơ sở dữ liệu, khả năng kết nối cơ sở dữ liệu, trạng thái migration và các phiên bản gói `@kysera/*` đã cài đặt, sau đó in ra báo cáo đạt/cảnh báo/lỗi (pass/warn/fail).

```bash
kysera doctor
```

## Tùy chọn {#options}

| Tùy chọn              | Mô tả                      |
| --------------------- | -------------------------- |
| `--json`              | Xuất kết quả dạng JSON     |
| `-c, --config <path>` | Đường dẫn tới tệp cấu hình |

## Những gì được kiểm tra {#what-gets-checked}

Các bước kiểm tra được đặt tên theo không gian tên `<section>.<name>` và chia thành năm nhóm:

| Nhóm       | Nội dung kiểm tra                                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `runtime`  | Phiên bản Node so với ràng buộc `engines` của CLI (`>=22.18.0`); nền tảng/kiến trúc (báo cáo là Bun khi chạy trên Bun)                                  |
| `config`   | Tệp cấu hình nào được chọn (`--config` > `KYSERA_CONFIG` > tìm ngược lên thư mục cha); các biến môi trường hiển thị (`DATABASE_URL`, `.env`); xác thực |
| `drivers`  | Driver cho dialect đã cấu hình (`pg`, `mysql2` hoặc `better-sqlite3`) có thể import được hay không và phiên bản nào được phân giải                    |
| `database` | Kết nối kèm độ trễ (`SELECT 1`); trạng thái migration (bảng theo dõi có tồn tại không, số lượng đã chạy so với đang chờ)                               |
| `versions` | Phiên bản của chính CLI cùng mọi gói `@kysera/*` tìm thấy trong `node_modules`, kèm cảnh báo khi phiên bản bị lệch so với CLI                          |

Mỗi đầu dò đều báo cáo kết quả kiểm tra thay vì dừng đột ngột: môi trường bị lỗi là đầu vào dự kiến ở đây, nên một đầu dò thất bại sẽ trở thành mục kiểm tra `fail` và các nhóm còn lại vẫn tiếp tục chạy. Những mục kiểm tra phụ thuộc vào điều kiện tiên quyết bị thiếu (chưa cấu hình cơ sở dữ liệu, không thể kết nối cơ sở dữ liệu) sẽ được báo cáo là cảnh báo bị bỏ qua thay vì lỗi thất bại.

## Mã thoát {#exit-code}

`kysera doctor` trả về mã thoát `0` khi không có mục kiểm tra nào thất bại — cảnh báo vẫn được phép — và `1` trong trường hợp ngược lại. Nhờ đó bạn có thể dùng trực tiếp lệnh này làm cổng kiểm soát trong CI.

## Ví dụ {#example}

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

## Đầu ra JSON {#json-output}

Với `--json`, báo cáo là một đối tượng duy nhất — `checks` là một mảng gồm các `{ id, status, detail }` và `summary` tổng hợp số lượng, với `summary.status` là trạng thái tệ nhất trong các mục:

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

## Công thức cho CI {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="Cảnh báo chỉ mang tính thông tin"}
Các migration đang chờ, thiếu tệp cấu hình (sẽ dùng mặc định), hoặc lệch phiên bản `@kysera/*` đều hiển thị ở mức `warn`, không phải `fail` — mã thoát vẫn là `0`. Hãy dùng dạng chặt chẽ hơn `jq -e '.summary.status == "pass"'` nếu bạn muốn cảnh báo cũng làm build thất bại.
:::

## Xem thêm {#see-also}

- [health](/vi/docs/cli/health) — kiểm tra tình trạng định kỳ và các chỉ số khi môi trường đã ổn định
- [migrate](/vi/docs/cli/migrate) — xử lý cảnh báo migration đang chờ
- [Cấu hình](/vi/docs/cli/configuration) — cách thức tìm kiếm và thứ tự ưu tiên của cấu hình
