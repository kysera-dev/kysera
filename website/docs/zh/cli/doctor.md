---
title: "doctor"
description: "诊断环境、配置、驱动与数据库健康状况"
slug: "/zh/docs/cli/doctor"
locale: "zh"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

一次性环境健检工具。当你感觉配置或环境有问题时——例如 CLI 找不到配置文件、驱动无法加载、迁移行为异常——都可以运行 `kysera doctor`，也可以将其作为 CI 流水线的第一步，在执行迁移前快速失败（fail fast）。它会探测运行时、配置的发现与校验、数据库驱动、数据库连通性、迁移状态以及已安装的 `@kysera/*` 包版本，然后输出一份包含 pass/warn/fail 的检查报告。

```bash
kysera doctor
```

## 选项 {#options}

| 选项 | 说明 |
| --------------------- | -------------------------- |
| `--json` | 以 JSON 格式输出 |
| `-c, --config <path>` | 配置文件路径 |

## 检查项 {#what-gets-checked}

检查项采用 `<section>.<name>` 命名空间，并分为五个部分：

| 部分 | 检查项 |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime` | 对比 Node 版本与 CLI 的 `engines` 约束（`>=22.18.0`）；平台/架构（在 Bun 下运行时会报告 Bun） |
| `config` | 哪个配置文件在发现过程中生效（`--config` > `KYSERA_CONFIG` > 向上搜索）；可见的环境变量输入（`DATABASE_URL`、`.env`）；配置校验 |
| `drivers` | 所配置方言对应的驱动（`pg`、`mysql2` 或 `better-sqlite3`）是否可导入，以及解析到的版本号 |
| `database` | 连通性及延迟（`SELECT 1`）；迁移状态（跟踪表是否存在、已执行与待执行的迁移数量） |
| `versions` | CLI 自身版本以及 `node_modules` 中找到的每一个 `@kysera/*` 包；当版本与 CLI 不一致时发出警告 |

每个探测项都会报告检查结果而不会直接中止：因为该命令本身就是为诊断异常环境而设计的，所以失败的探测会记为 `fail` 检查项，其余部分仍会继续运行。依赖缺失前置条件的检查项（如未配置数据库、数据库无法连接）会被报告为跳过的警告，而非失败。

## 退出码 {#exit-code}

当没有检查项失败时（允许存在警告），`kysera doctor` 以 `0` 退出；否则以 `1` 退出。这使其可以直接用作 CI 卡点（gate）。

## 示例 {#example}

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

## JSON 输出 {#json-output}

使用 `--json` 时，报告为一个单独的 JSON 对象——`checks` 是由 `{ id, status, detail }` 组成的数组，`summary` 汇总各项计数，其中 `summary.status` 取所有单项中最严重的状态：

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

## CI 实践方案 {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="警告仅作提示信息"}
待执行的迁移、缺失配置文件（将使用默认配置）或 `@kysera/*` 版本偏差都会以 `warn` 而非 `fail` 形式呈现，退出码仍保持 `0`。如果你希望警告也中断构建，请使用更严格的 `jq -e '.summary.status == "pass"'` 形式。
:::

## 另请参阅 {#see-also}

- [health](/zh/docs/cli/health) — 在确认环境正常后进行定期健康检查与指标监控
- [migrate](/zh/docs/cli/migrate) — 处理待执行迁移警告
- [配置](/zh/docs/cli/configuration) — 了解配置发现与优先级规则
