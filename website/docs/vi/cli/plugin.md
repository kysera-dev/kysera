---
title: "plugin"
description: "Quản lý và cấu hình plugin"
slug: "/vi/docs/cli/plugin"
locale: "vi"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

Các công cụ quản lý và cấu hình plugin dùng để khám phá, bật và cấu hình các plugin của Kysera.

## Các lệnh {#commands}

| Lệnh      | Mô tả                                           |
| --------- | ----------------------------------------------- |
| `list`    | Liệt kê các plugin hiện có và đã cài đặt       |
| `enable`  | Bật một plugin                                  |
| `disable` | Tắt một plugin                                  |
| `config`  | Cấu hình các thiết lập cho plugin               |

## list {#list}

Danh sách mặc định sẽ kiểm tra các gói đã cài đặt trong `node_modules/@kysera` và các mục trong thư mục cục bộ `plugins/`. Cờ `--available` hiển thị danh mục tích hợp sẵn có phiên bản mẫu không phản ánh đúng registry. Nếu cả hai cờ đều được đặt, `--installed` sẽ được ưu tiên.

```bash
kysera plugin list [options]
```

### Tùy chọn {#options}

| Tùy chọn                | Mô tả                                          |
| ----------------------- | ---------------------------------------------- |
| `--installed`           | Chỉ hiển thị các plugin đã cài đặt             |
| `--available`           | Hiển thị danh mục tích hợp sẵn                 |
| `--enabled`             | Chỉ hiển thị các plugin đang bật               |
| `--disabled`            | Chỉ hiển thị các plugin đang tắt               |
| `-c, --category <type>` | Lọc theo danh mục                              |
| `-s, --search <query>`  | Tìm kiếm plugin theo tên hoặc mô tả            |
| `--show-details`        | Hiển thị thông tin chi tiết của plugin         |
| `--json`                | Xuất kết quả dưới dạng JSON                    |
| `--config <path>`       | Đường dẫn đến tệp cấu hình                     |

### Danh mục plugin {#plugin-categories}

| Danh mục     | Mô tả                             |
| ------------ | --------------------------------- |
| `database`   | Plugin cấp cơ sở dữ liệu          |
| `schema`     | Plugin chỉnh sửa schema           |
| `query`      | Plugin tăng cường truy vấn        |
| `audit`      | Plugin kiểm toán và ghi nhật ký   |
| `cache`      | Plugin bộ nhớ đệm (cache)         |
| `validation` | Plugin xác thực dữ liệu           |

### Ví dụ {#examples}

```bash
# List local plugins
kysera plugin list

# List installed plugins only
kysera plugin list --installed

# Show the built-in catalog
kysera plugin list --available

# Filter by category
kysera plugin list --category audit

# Search plugins
kysera plugin list --search "soft delete"

# Show detailed information
kysera plugin list --show-details

# Show only enabled plugins
kysera plugin list --enabled
```

### Đầu ra {#output}

Danh sách cục bộ lấy tên và phiên bản từ tệp manifest của gói. Dùng `--show-details` để xem thêm siêu dữ liệu khi có sẵn. Trạng thái bật được hiển thị phản ánh cấu hình đã nạp. Hãy kiểm tra phần thiết lập executor của ứng dụng để xác minh hành vi khi chạy (runtime).

### Trạng thái plugin {#plugin-status}

| Trạng thái | Ký hiệu | Mô tả                                               |
| ---------- | ------- | --------------------------------------------------- |
| Đã bật     | ●       | Đã bật trong cấu hình                               |
| Đã tắt     | ●       | Plugin đã được cài đặt nhưng chưa kích hoạt         |
| Đã cài đặt | ●       | Plugin đã được cài đặt, chưa rõ trạng thái          |
| Khả dụng   | ◯       | Được liệt kê trong danh mục tích hợp sẵn            |

## enable {#enable}

Bật một plugin đã cài đặt.

```bash
kysera plugin enable [name] [options]
```

### Tham số {#arguments}

| Tham số | Mô tả                                                       |
| ------- | ----------------------------------------------------------- |
| `name`  | Tên plugin (ví dụ: @kysera/audit); tùy chọn khi dùng `--all` |

### Tùy chọn {#options-1}

| Tùy chọn          | Mô tả                                  |
| ----------------- | -------------------------------------- |
| `--all`           | Bật tất cả các plugin đã cài đặt       |
| `-f, --force`     | Bắt buộc bật mà không kiểm tra         |
| `--configure`     | Cấu hình plugin sau khi bật            |
| `--restart`       | Hiển thị lời nhắc khởi động lại        |
| `--json`          | Xuất kết quả dưới dạng JSON            |
| `--config <path>` | Đường dẫn đến tệp cấu hình             |

### Ví dụ {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### Tác dụng {#effect}

CLI sẽ xác thực plugin và lưu trạng thái đã bật của nó vào tệp cấu hình được chọn. Cờ `--restart` sẽ in ra một lời nhắc. Hãy áp dụng cấu hình mới trong ứng dụng của bạn và khởi động lại ứng dụng riêng khi cần.

## disable {#disable}

Tắt một plugin đang bật mà không gỡ cài đặt.

```bash
kysera plugin disable [name] [options]
```

### Tham số {#arguments-1}

| Tham số | Mô tả                                                       |
| ------- | ----------------------------------------------------------- |
| `name`  | Tên plugin (ví dụ: @kysera/audit); tùy chọn khi dùng `--all` |

### Tùy chọn {#options-2}

| Tùy chọn          | Mô tả                                                    |
| ----------------- | -------------------------------------------------------- |
| `--all`           | Tắt tất cả các plugin đang bật                           |
| `-f, --force`     | Bắt buộc tắt mà không kiểm tra các phụ thuộc             |
| `--keep-config`   | Giữ lại cấu hình của plugin                              |
| `--restart`       | Hiển thị lời nhắc khởi động lại                          |
| `--json`          | Xuất kết quả dưới dạng JSON                              |
| `--config <path>` | Đường dẫn đến tệp cấu hình                               |

### Ví dụ {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### Tác dụng {#effect-1}

CLI sẽ lưu `enabled: false` và giữ nguyên gói đã cài đặt. Dùng `--keep-config` để giữ lại các thiết lập. Một ứng dụng đang chạy vẫn tiếp tục sử dụng các plugin hiện có cho đến khi nạp lại cấu hình.

## config {#config}

Cấu hình các thiết lập của plugin.

```bash
kysera plugin config [name] [options]
```

### Tham số {#arguments-2}

| Tham số | Mô tả                                     |
| ------- | ----------------------------------------- |
| `name`  | Tên plugin (ví dụ: @kysera/soft-delete)   |

### Tùy chọn {#options-3}

| Tùy chọn          | Mô tả                                          |
| ----------------- | ---------------------------------------------- |
| `-g, --get <key>` | Lấy giá trị cấu hình                           |
| `-s, --set <key>` | Đặt một khóa cấu hình                          |
| `--value <value>` | Giá trị cho khóa được truyền qua `--set`       |
| `--reset`         | Đặt lại về cấu hình mặc định                   |
| `--force`         | Xác nhận đặt lại mà không hỏi lại              |
| `--show`          | Hiển thị cấu hình hiện tại                     |
| `--edit`          | Chỉnh sửa cấu hình theo chế độ tương tác       |
| `--validate`      | Xác thực cấu hình                              |
| `--export <file>` | Xuất cấu hình ra tệp                           |
| `--import <file>` | Nhập cấu hình từ tệp                           |
| `--json`          | Xuất kết quả dưới dạng JSON                    |
| `--config <path>` | Đường dẫn đến tệp cấu hình                     |

Việc đặt giá trị sử dụng cặp `--set <key> --value <value>` — mỗi lần gọi chỉ áp dụng cho một khóa; hãy chạy lại lệnh cho mỗi khóa bổ sung.

### Ví dụ {#examples-3}

```bash
# Show current configuration
kysera plugin config @kysera/soft-delete --show

# Set a configuration value (one key per invocation)
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at

# Get a specific value
kysera plugin config @kysera/soft-delete --get deletedAtColumn

# Edit interactively
kysera plugin config @kysera/audit --edit

# Reset to defaults
kysera plugin config @kysera/soft-delete --reset
```

### Cấu hình trong kysera.config.ts {#configuration-in-kyseraconfigts}

Cấu hình plugin được lưu trong tệp cấu hình dưới các khóa `softDelete`, `timestamps`, `audit` và `rls`:

```typescript example
export default {
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at',
      includeDeleted: false
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: true,
      auditTable: 'audit_logs'
    }
  }
}
```

## Plugin chính thức {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

Hỗ trợ xóa mềm (soft delete) kèm lọc tự động.

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

Tự động cập nhật các dấu thời gian `created_at` và `updated_at`.

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

Ghi nhật ký kiểm toán (audit log) toàn diện.

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

Row-Level Security (bảo mật cấp hàng) dành cho các ứng dụng đa đối tượng thuê (multi-tenant).

```bash
kysera plugin enable @kysera/rls
```

## Plugin tùy chỉnh {#custom-plugins}

Bạn có thể tạo các plugin tùy chỉnh trong thư mục `plugins/`:

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

Các plugin tùy chỉnh sẽ được `kysera plugin list` tự động phát hiện.

## Xem thêm {#see-also}

- [Tổng quan về Plugin](/vi/docs/plugins/overview) - Kiến trúc plugin
- [@kysera/soft-delete](/vi/docs/plugins/soft-delete) - Plugin xóa mềm
- [@kysera/audit](/vi/docs/plugins/audit) - Plugin kiểm toán
- [@kysera/timestamps](/vi/docs/plugins/timestamps) - Plugin dấu thời gian
- [Hướng dẫn viết Plugin](/vi/docs/plugins/authoring-guide) - Tạo plugin tùy chỉnh

## Sử dụng không tương tác và hủy thao tác {#non-interactive-use-and-cancellation}

`plugin enable --all`, `plugin disable --all` và `plugin config --reset`
yêu cầu xác nhận đồng ý. Trong CI, pipe hoặc chế độ `--json`, hãy thêm `--force`
một cách tường minh. Đối với `enable`/`disable`, `--force` cũng bỏ qua các bước
kiểm tra plugin đã được mô tả; đây không chỉ đơn thuần là một tùy chọn hiển thị.
Việc chọn plugin và chỉnh sửa các trường của nó yêu cầu terminal tương tác.
Hãy sử dụng tên tường minh và `--set --value` trong các tác vụ tự động hóa.
Việc hủy bất kỳ lựa chọn hoặc trường đang chỉnh sửa nào sẽ dừng lại mà không
lưu cấu hình dang dở.

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
