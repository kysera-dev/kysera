---
title: "Tổng quan CLI"
description: "Tổng quan và hướng dẫn cài đặt công cụ Kysera CLI"
slug: "/vi/docs/cli/overview"
locale: "vi"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# Kysera CLI {#kysera-cli}

Giao diện dòng lệnh cho Kysera - quản lý cơ sở dữ liệu, migration, sinh mã nguồn và nhiều tính năng khác.

## Cài đặt {#installation}

Sử dụng Node.js 22.18 trở lên cho CLI. Cấu hình [Omnitron registry](/vi/docs/getting-started#prerequisites) ở thư mục gốc của dự án. Registry này cũng cung cấp `@xec-sh/kit` và proxy các dependency bên thứ ba. Việc đọc gói không yêu cầu đăng nhập.

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## Bắt đầu nhanh {#quick-start}

Chạy các lệnh sau từ dự án đã được cấu hình. Template khởi tạo sẽ tự tạo cấu hình registry riêng. Hãy sử dụng một thư mục mới và một cơ sở dữ liệu phát triển trống. Để kiểm tra các tệp trước khi cài đặt dependency, hãy thêm `--no-install` và chạy `npm install` trong dự án đã được tạo sau đó.

```bash
npm exec -- kysera init my-app --database postgres --package-manager npm --no-git
cd my-app
cp .env.example .env
# Set credentials and DB_NAME in .env for an existing PostgreSQL database.
npm exec -- kysera doctor

npm exec -- kysera migrate create add_users_table
# Implement up and down in the generated migration to create and drop users.
npm exec -- kysera migrate up

# Generate database types, then CRUD operations for the users table.
npm exec -- kysera generate database
npm exec -- kysera generate crud users
npm exec -- kysera health check
```

## Tùy chọn toàn cục {#global-options}

```
--version              Show CLI version
--verbose              Detailed output
--quiet                Minimal output
--dry-run              Preview when the selected command supports it
--config <path>        Custom configuration file
--json                 Output as JSON
--no-color             Disable colors
--env <environment>    Set environment (default: development)
-h, --help             Display help
```

Các cờ toàn cục được nhận diện **cả trước và sau** lệnh con — `kysera --json migrate status` và `kysera migrate status --json` hoạt động giống hệt nhau. Khi một lệnh con tự định nghĩa cùng một cờ, giá trị truyền cho lệnh con sẽ được ưu tiên.

Lệnh gốc cố tình đăng ký `--version` và `--quiet` chỉ dưới dạng cờ dài, để các cờ viết tắt một ký tự như `-v` và `-q` luôn thuộc về lệnh con bạn gọi: `kysera migrate status -v` bật đầu ra chi tiết, và `kysera query analyze -q "SELECT 1"` truyền câu truy vấn.

## Quy ước CLI {#cli-contracts}

Các quy ước này được áp dụng xuyên suốt mọi lệnh — bạn có thể yên tâm viết script dựa trên chúng:

- **stdout là dữ liệu, stderr là chẩn đoán.** Kết quả (JSON, bảng, SQL được sinh ra) đi ra stdout; thông báo tiến trình, cảnh báo và lỗi đi ra stderr. `kysera migrate list --json > list.json` không bao giờ dính nhiễu từ spinner.
- **JSON là định dạng đầu ra, không phải sự xác nhận.** Các lệnh có kết quả JSON sẽ xuất kết quả ra stdout; lỗi sử dụng tài liệu JSON (`{ "error": { name, message, code, suggestions } }`) trên stderr. Chỉnh sửa tương tác không thể chạy ở chế độ JSON; `init --json` sẽ thất bại trước khi ghi vì việc khởi tạo khung dự án không có quy ước kết quả JSON.
- **Mã thoát (Exit codes).** `0` khi thành công, `1` khi có bất kỳ lỗi nào. `--help` và `--version` thoát với mã `0`. `kysera doctor` thoát với mã `0` khi không có kiểm tra nào thất bại (cho phép có cảnh báo).
- **Xác nhận phải rõ ràng.** Các thao tác tạo/sao chép lược đồ có bảo vệ, dọn dẹp dữ liệu (purge), khôi phục audit, thay đổi plugin hàng loạt, đặt lại cấu hình và sửa lỗi tự động đều yêu cầu xác nhận đồng ý rõ ràng. Nếu thiếu cả hai luồng TTY, hoặc đang ở chế độ JSON, chúng sẽ thất bại với lỗi `CONFIRMATION_REQUIRED` trừ khi truyền thêm `--force`. Việc từ chối hoặc hủy prompt không bao giờ được coi là đồng ý.
- **Hỗ trợ dry-run được khai báo rõ.** Lệnh được chọn phải liệt kê `--dry-run` trong phần trợ giúp của nó; nếu không `DRY_RUN_UNSUPPORTED` sẽ dừng thực thi trước khi chạy hành động. Các lệnh migration và trình sinh audit/RLS có hỗ trợ xem trước mà không ghi dữ liệu.
- **Khởi động.** Cây lệnh được đăng ký ngay lập tức và các dependency nặng được tải lười (lazy load).
- **Phiên bản lấy từ package.** `kysera --version` báo cáo phiên bản của gói `@kysera/cli`.

## Các nhóm lệnh {#command-groups}

### [init](/vi/docs/cli/init) {#init}

Bỏ qua tên để bắt đầu thiết lập tương tác, hoặc truyền tên và các tùy chọn cho một lần chạy theo script.

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/vi/docs/cli/doctor) {#doctor}

Chẩn đoán môi trường, cấu hình, driver và tình trạng cơ sở dữ liệu.

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/vi/docs/cli/migrate) {#migrate}

Quản lý migration cơ sở dữ liệu, xây dựng trên `@kysera/migrations` (có advisory lock và xác minh checksum).

```bash
kysera migrate create <name>
kysera migrate up
kysera migrate down              # rolls back the most recent migration
kysera migrate status --json
kysera migrate list
kysera migrate baseline --all    # adopt an existing schema
kysera migrate verify            # detect drift in executed migrations
kysera migrate reset             # rollback everything (dangerous)
kysera migrate fresh             # drop all tables and re-run (dangerous)
```

### [generate](/vi/docs/cli/generate) {#generate}

Sinh mã nguồn từ lược đồ cơ sở dữ liệu (bí danh: `kysera g`).

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/vi/docs/cli/db) {#db}

Các tiện ích cơ sở dữ liệu.

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/vi/docs/cli/schema) {#schema}

Quản lý schema PostgreSQL cho các kiến trúc multi-tenant.

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/vi/docs/cli/health) {#health}

Giám sát tình trạng hoạt động (health monitoring).

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/vi/docs/cli/test) {#test}

Quản lý môi trường kiểm thử.

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/vi/docs/cli/audit) {#audit}

Ghi nhật ký kiểm toán (audit logging) và theo dõi lịch sử.

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/vi/docs/cli/rls) {#rls}

Bảo mật cấp hàng (Row-Level Security) gốc của PostgreSQL từ một module `defineRLSSchema`.

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/vi/docs/cli/debug) {#debug}

Các công cụ gỡ lỗi và phân tích hiệu năng.

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/vi/docs/cli/query) {#query}

Các tiện ích truy vấn cơ sở dữ liệu.

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/vi/docs/cli/repository) {#repository}

Kiểm tra nội tại (introspection) và quản lý repository.

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/vi/docs/cli/plugin) {#plugin}

Quản lý và cấu hình plugin.

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## Cấu hình {#configuration}

Tạo tệp `kysera.config.ts` trong thư mục gốc của dự án. Export một đối tượng thuần hoặc sử dụng [`defineConfig`](/vi/docs/cli/configuration#configuration-file) để kiểm tra kiểu.

```typescript example
export default {
  database: {
    dialect: 'postgres',
    // Connection string or object; ${VAR} is interpolated from the environment
    connection: '${DATABASE_URL}'
    // Alternatively for postgres/mysql: host, port, database, user, password, ssl
  },
  migrations: {
    directory: './migrations'
  },
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

Các thiết lập được phân giải theo thứ tự ưu tiên **flags > environment > `.env` > config file > defaults**: tệp `.env` trong thư mục làm việc được tải tự động (không bao giờ ghi đè các biến đã được đặt sẵn trong môi trường), `DATABASE_URL` ghi đè kết nối đã cấu hình, và `KYSERA_CONFIG` chỉ định tệp cấu hình khi không truyền `--config`. Xem [Cấu hình](/vi/docs/cli/configuration) để biết tài liệu tham khảo đầy đủ.

## Tự động hoàn thành lệnh Shell {#shell-completions}

Các script tự động hoàn thành (tab-completion) cho bash, zsh và fish được sinh ra từ cây lệnh thực tế (toàn bộ 15 lệnh cấp cao nhất và 61 lệnh con, bao gồm các tùy chọn theo từng lệnh con và giá trị enum). Chúng nằm trong repository của Kysera tại [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) — hãy tải tệp tương ứng cho shell của bạn:

```bash
# Bash — add to ~/.bashrc or ~/.bash_profile
source /path/to/kysera.bash

# Zsh
mkdir -p ~/.zsh/completions
cp kysera.zsh ~/.zsh/completions/_kysera
echo 'fpath=(~/.zsh/completions $fpath)' >> ~/.zshrc
echo 'autoload -U compinit && compinit' >> ~/.zshrc

# Fish
cp kysera.fish ~/.config/fish/completions/
```

Tính năng hoàn thành lệnh cũng hỗ trợ các giá trị tùy chọn dạng liệt kê, ví dụ `kysera init --database <TAB>` sẽ gợi ý `postgres mysql sqlite`.

## Hỗ trợ môi trường {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **Cơ sở dữ liệu**: PostgreSQL, MySQL, SQLite
