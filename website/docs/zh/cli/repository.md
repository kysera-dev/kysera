---
title: "repository"
description: "Repository 内省与管理工具"
slug: "/zh/docs/cli/repository"
locale: "zh"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

用于分析和验证 Repository 类的 Repository 内省与管理工具。

## 命令 {#commands}

| 命令 | 说明 |
| ---- | ---- |
| `list` | 列出项目中的所有 Repository 类 |
| `inspect` | 详细检查指定的 Repository |
| `validate` | 针对数据库验证 Schema |
| `methods` | 显示可用的 Repository 方法 |

## list {#list}

列出项目中找到的所有 Repository 类。

```bash
kysera repository list [options]
```

### 选项 {#options}

| 选项 | 说明 |
| ---- | ---- |
| `-d, --directory <path>` | 要扫描的目录（默认：`src`） |
| `-p, --pattern <glob>` | 要匹配的文件模式（默认：\**/*Repository.ts） |
| `--show-methods` | 显示 Repository 方法 |
| `--show-schemas` | 显示实体 Schema |
| `--json` | 以 JSON 格式输出 |
| `--config <path>` | 配置文件路径 |

### 示例 {#examples}

```bash
# List all repositories
kysera repository list

# List with method details
kysera repository list --show-methods

# List with schema information
kysera repository list --show-schemas

# Scan a different directory
kysera repository list --directory lib

# Custom file pattern
kysera repository list --pattern "**/*Repo.ts"

# Output as JSON for scripting
kysera repository list --json
```

### 输出 {#output}

**表格视图（默认）：**

| Repository | 表 | 路径 | 方法数 | 特性 |
| ---------- | --- | ---- | ------ | ---- |
| UserRepository | users | src/repos/UserRepository.ts | 12 | V P S |

特性标识：

- `V` - 包含验证（Zod/Valibot）
- `P` - 包含分页
- `S` - 包含软删除

**详细视图（使用 `--show-methods` 或 `--show-schemas`）：**

```
UserRepository
  Path: src/repos/UserRepository.ts
  Table: users
  Entity: UserEntity
  Stats:
    Lines: 150
    Methods: 12
    [OK] Has validation
    [OK] Has pagination
    [OK] Has soft delete

  Methods:
    * findById()
    * findByEmail()
    * create()
    * update()
    ...
```

### 摘要 {#summary}

该命令会提供一份摘要，显示：

- 找到的 Repository 总数
- 包含验证的比例
- 包含分页的比例
- 包含软删除的比例

## inspect {#inspect}

详细检查指定的 Repository。

```bash
kysera repository inspect [options]
```

Repository 通过 `-f/--file` 或 `-c/--className` 指定，不支持位置参数。

### 选项 {#options-1}

| 选项 | 说明 |
| ---- | ---- |
| `-f, --file <path>` | 要检查的 Repository 文件 |
| `-c, --className <name>` | Repository 类名 |
| `--show-ast` | 显示抽象语法树 |
| `--show-dependencies` | 显示依赖关系图 |
| `--show-complexity` | 显示复杂度指标 |
| `--show-database` | 显示数据库表信息 |
| `--json` | 以 JSON 格式输出 |
| `--config <path>` | 配置文件路径 |

### 示例 {#examples-1}

```bash
# Inspect by class name
kysera repository inspect -c UserRepository

# Inspect a specific file
kysera repository inspect -f src/repos/UserRepository.ts

# Include dependency graph and complexity metrics
kysera repository inspect -c UserRepository --show-dependencies --show-complexity

# Cross-check against the database table
kysera repository inspect -c UserRepository --show-database
```

### 输出 {#output-1}

检查结果包括：

- 文件路径与位置
- 表名
- 实体类型
- 所有方法及其签名
- 依赖项
- 使用的插件
- 验证 Schema 详情

## validate {#validate}

针对实际数据库 Schema 验证 Repository Schema。

```bash
kysera repository validate [options]
```

### 选项 {#options-2}

| 选项 | 说明 |
| ---- | ---- |
| `-d, --directory <path>` | 要扫描的目录（默认：`src`） |
| `-p, --pattern <glob>` | 要匹配的文件模式（默认：\**/*Repository.ts） |
| `--fix` | 尝试修复问题 |
| `--force` | 无需确认直接应用自动修复 |
| `--strict` | 严格验证（出现警告时失败） |
| `--show-details` | 显示详细验证结果 |
| `--json` | 以 JSON 格式输出 |
| `--config <path>` | 配置文件路径 |

### 示例 {#examples-2}

```bash
# Validate all repositories
kysera repository validate

# Strict validation with details
kysera repository validate --strict --show-details

# Validate a different directory
kysera repository validate -d lib

# Attempt automatic fixes
kysera repository validate --fix
```

### 验证检查项 {#validation-checks}

验证器会检查以下内容：

| 检查项 | 说明 |
| ------ | ---- |
| 列存在性 | Schema 属性与数据库列匹配 |
| 类型兼容性 | TypeScript 类型与 SQL 类型匹配 |
| 可空字段 | 可选属性与 NULL 约束匹配 |
| 主键 | ID 字段与主键定义匹配 |
| 外键 | 引用关系与外键约束匹配 |

### 输出 {#output-2}

```
Validating repositories against database schema...

UserRepository → users
  [OK] All 8 columns match

OrderRepository → orders
  [WARN] Column 'shipping_address' is nullable in DB but required in schema
  [ERR] Column 'legacy_id' exists in DB but not in schema

ProductRepository → products
  [OK] All 12 columns match

Summary:
  Validated: 3 repositories
  Passed: 2
  Warnings: 1
  Errors: 1
```

## methods {#methods}

显示所有 Repository 中的可用方法。

```bash
kysera repository methods [options]
```

### 选项 {#options-3}

| 选项 | 说明 |
| ---- | ---- |
| `-r, --repository <name>` | Repository 类名 |
| `-f, --file <path>` | Repository 文件路径 |
| `-g, --group-by <type>` | 分组方式：visibility、type、category（默认：visibility） |
| `--filter <pattern>` | 按名称模式筛选方法 |
| `--show-signatures` | 显示完整方法签名 |
| `--show-examples` | 显示使用示例 |
| `--show-complexity` | 显示复杂度指标 |
| `--markdown` | 以 Markdown 文档格式输出 |
| `--json` | 以 JSON 格式输出 |
| `--config <path>` | 配置文件路径 |

### 示例 {#examples-3}

```bash
# List all methods
kysera repository methods

# Show full signatures
kysera repository methods --show-signatures

# Filter by pattern
kysera repository methods --filter "find*"

# Group by method type
kysera repository methods --group-by type

# Methods of a single repository, as markdown docs
kysera repository methods -r UserRepository --markdown
```

### 输出 {#output-3}

**默认视图：**

```
Repository Methods

UserRepository:
  • findById
  • findByEmail
  • findActive
  • create
  • update
  • delete
  • softDelete

OrderRepository:
  • findById
  • findByUser
  • findByStatus
  • create
  • updateStatus
  ...
```

**带签名视图：**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## 使用场景 {#use-cases}

### 代码审查 {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### 数据库同步 {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### 文档生成 {#documentation}

```bash
# Generate method inventory
kysera repository methods --file src/repositories/UserRepository.ts --json > repository-methods.json

# Export repository details
kysera repository list --json --show-methods > repositories.json
```

### 新人上手 {#onboarding}

```bash
# Understand available queries
kysera repository methods --filter "find*"

# Inspect specific repository
kysera repository inspect -c UserRepository
```

## 配置 {#configuration}

Repository 命令会使用 `-p/--pattern` glob 模式（默认：`**/*Repository.ts`）扫描 `-d/--directory` 指定的目录（默认：`src`）。生成代码的输出位置来自 `kysera.config.ts` 中的 `generate` 部分：

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## 另请参阅 {#see-also}

- [Generate 命令](/zh/docs/cli/generate) - 生成 Repository 代码
- [@kysera/repository](/zh/docs/api/repository) - Repository API
- [Repository 模式](/zh/docs/core-concepts/repository-pattern) - Repository 概念
