---
title: "init"
description: "Khởi tạo một dự án Kysera mới"
slug: "/vi/docs/cli/init"
locale: "vi"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

Tạo dự án khởi đầu bằng [Kysera CLI](/vi/docs/cli/overview#installation) thông qua các câu hỏi tương tác hoặc tùy chọn dòng lệnh. CLI sẽ ghi [URL registry Omnitron](/vi/docs/getting-started#prerequisites) vào tệp `.npmrc` của dự án mới. Nó cũng tạo `pnpm-workspace.yaml` cho pnpm hoặc `.yarnrc.yml` cho Yarn. Các thiết lập được tạo không chứa thông tin xác thực và giữ nguyên cấu hình người dùng của bạn.

Dự án khởi đầu yêu cầu Node.js 22.18.0 trở lên. Nó ghim các gói Kysera theo phiên bản CLI và sử dụng dải phiên bản phụ thuộc của CLI cho Kysely và driver được chọn. Các mẫu TypeScript cho PostgreSQL và SQLite có bao gồm sẵn type của driver tương ứng.

Hàm `checkConnection()` được tạo sẵn chạy `SELECT 1`, hoạt động ngay cả trước khi chạy migration đầu tiên. Nếu truy vấn thất bại, dự án mẫu basic sẽ thoát với mã trạng thái khác 0, route kiểm tra sức khỏe REST trả về HTTP 503 và resolver kiểm tra sức khỏe GraphQL báo cáo `unhealthy`.

## Cách sử dụng {#usage}

```bash
kysera init [project-name]
```

Bỏ qua tên dự án để thiết lập ở chế độ tương tác trong terminal. Trong script, hãy truyền tường minh tên dự án và các tùy chọn. `--json` không được hỗ trợ và sẽ báo lỗi trước khi ghi tệp.

:::caution{title="Thư mục hiện tại"}
Một thư mục được chỉ định tên phải là thư mục mới hoặc đang trống. `kysera init .` có thể dùng chung với các tệp không liên quan. Lệnh sẽ kiểm tra các đường dẫn dự kiến trước khi ghi và từ chối ghi đè lên các tệp đã tồn tại. Cấu hình trình quản lý gói, tệp lockfile hoặc `node_modules` có thể gây ra lỗi `REGISTRY_CONFLICT`. Trong trường hợp đó, hãy chọn một thư mục mới.

Khi bật Git, một thư mục `.git` đã tồn tại hoặc đích Git tường minh trong môi trường sẽ gây ra `GIT_TARGET_CONFLICT`. Quá trình khởi tạo sẽ cố gắng chỉ commit các tệp vừa được tạo. Dùng `--no-git --no-install` để xem trước các tệp trước khi chạy một trong hai bước trên. Nếu trình cài đặt thất bại, hãy khắc phục vấn đề được báo cáo rồi chạy lệnh cài đặt của trình quản lý gói bạn đã chọn trong dự án vừa tạo.
:::

## Tùy chọn {#options}

```
-t, --template <name>         Project template (default: basic)
                              Options: basic, api, graphql, monorepo
-d, --database <dialect>      Database dialect (default: postgres)
                              Options: postgres, mysql, sqlite
-p, --plugins <list>          Comma-separated plugin names
                              Default: timestamps,soft-delete
--package-manager <pm>        Package manager (npm/pnpm/yarn/bun)
--typescript                  Use TypeScript (default: true)
--no-typescript               Use JavaScript
--git                         Initialize git repository (default: true)
--no-git                      Skip git initialization
--install                     Install dependencies (default: true)
--no-install                  Skip dependency installation
```

## Mẫu dự án (Templates) {#templates}

Các cây thư mục dưới đây minh họa các mẫu dự án TypeScript. Tất cả đều bao gồm một module cơ sở dữ liệu và một tệp biến môi trường mẫu. Các dự án PostgreSQL và MySQL còn có thêm `SECURITY.md`.

### basic {#basic}

Thiết lập tối giản với các gói cốt lõi:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   └── repositories/
├── migrations/
├── tests/
├── package.json
├── tsconfig.json
├── kysera.config.ts
├── .env.example
├── .npmrc
├── .gitignore
├── README.md
└── SECURITY.md
```

### api {#api}

Thiết lập REST API với Express.js:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   └── middleware/
├── migrations/
└── ...
```

### graphql {#graphql}

Thiết lập máy chủ Apollo GraphQL:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── schema/
│   ├── dataloaders/
│   ├── resolvers/
│   └── repositories/
└── ...
```

### monorepo {#monorepo}

Cấu trúc thư mục monorepo:

```text
my-app/
├── apps/
│   ├── api/
│   └── worker/
├── packages/
│   ├── database/
│   ├── repositories/
│   └── schemas/
└── ...
```

Với mẫu monorepo, `--package-manager pnpm` sẽ thêm `apps/*` và `packages/*` vào `pnpm-workspace.yaml`. Các mẫu pnpm khác sử dụng `.`. Hãy tự thêm cấu hình Turbo nếu bạn muốn điều phối tác vụ.

## Các plugin khả dụng {#available-plugins}

Các gói được chọn sẽ được thêm vào danh sách phụ thuộc và đánh dấu kích hoạt trong cấu hình CLI. Module `database` của dự án khởi đầu sẽ tạo một instance Kysely. Hãy đăng ký các plugin với [`createExecutor`](/vi/docs/api/executor) hoặc [`createORM`](/vi/docs/api/repository) để bật hành vi runtime của chúng.

- `timestamps` - Tự động quản lý `created_at`/`updated_at`
- `soft-delete` - Chức năng xóa mềm
- `audit` - Ghi nhật ký kiểm toán (audit logging)
- `rls` - Bảo mật cấp hàng (Row-level security)

## Ví dụ {#examples}

### Chế độ tương tác {#interactive-mode}

```bash
kysera init
```

### Chế độ không tương tác {#non-interactive}

```bash
# API with PostgreSQL
kysera init my-app -d postgres -t api

# GraphQL with MySQL
kysera init my-app -d mysql -t graphql

# With specific plugins
kysera init my-app -p timestamps,audit,rls

# Current directory (empty)
kysera init . -d postgres --no-git
```

### Dự án JavaScript {#javascript-projects}

Từ Kysera 0.10.7, `--no-typescript` tạo các tệp mã nguồn ESM JavaScript, `kysera.config.js` và `eslint.config.js`. Tùy chọn này bỏ qua `tsconfig.json`, các script build và kiểm tra kiểu TypeScript, cùng các dev dependency chỉ dành cho TypeScript. Các migration được tạo ra sẽ dùng mẫu tên `{timestamp}_{name}.js`.

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

Script `migrate:create` được tạo sẵn có truyền cờ `--no-ts`. Khi gọi trực tiếp qua CLI, hãy dùng `kysera migrate create create_users --no-ts`. Ứng dụng chạy từ `src/index.js`, và `npm run dev` sử dụng chế độ watch của Node.

## Các tệp được tạo {#generated-files}

### kysera.config.ts {#kyseraconfigts}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'my-app',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || ''
  },
  migrations: {
    directory: './migrations'
  },
  plugins: {
    timestamps: { enabled: true },
    softDelete: { enabled: true }
  }
}
```

Trạng thái migration được theo dõi trong bảng mặc định `migrations`; chỉ thiết lập `migrations.tableName` nếu bạn cần một tên bảng khác.

### .env.example {#envexample}

```
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=my-app
DB_USER=postgres
DB_PASSWORD=

# Application
NODE_ENV=development
PORT=3000
```

Hãy sao chép tệp này sang `.env` và điền thông tin xác thực cho cơ sở dữ liệu hiện có. CLI đọc tệp `.env` trong thư mục làm việc và giữ nguyên các biến đã được đặt sẵn trong môi trường. Dự án khởi đầu độc lập đọc `process.env`. Với dự án TypeScript đã biên dịch, hãy nạp tệp này một cách tường minh khi chạy Node.

```bash
npm run build
node --env-file=.env dist/index.js
```
