---
title: "发布 Kysera"
description: "准备带标签的 Kysera 发布批次，要求 CI 通过，并通过 Xec 验证包仓库与 GitHub Release。"
slug: "/zh/docs/guides/releasing"
locale: "zh"
canonicalId: "guides/releasing"
canonicalSha256: "030ea3539e7870f1"
---

# 发布 Kysera {#releasing-kysera}

Kysera 会将各个库与 `@kysera/cli` 一起发布。一次发布由同一个版本号、同一个提交和同一组归档包唯一标识。在 Xec 同时确认包仓库和 GitHub 之前，请保留这些归档文件。

## 前置条件 {#private-registry-release}

在包含完整 Git 历史的干净 `main` 分支检出目录中操作，并准备好 Node.js
22.18 或更高版本、`package.json` 中锁定的 pnpm 版本、npm 以及 `tar`。
确认 `origin` 指向 Kysera 仓库，且你拥有推送分支和标签的权限。
对 `gh` 完成身份认证，使其具备读取工作流运行记录和创建 Release 的权限。

将 `VERSION` 设置为不带 `v` 前缀的 `MAJOR.MINOR.PATCH` 形式稳定版本号。
在 CI 之外使用本地 Omnitron 控制器执行发布。[包安装](/zh/docs/getting-started#prerequisites)与包仓库验证均使用公共访问通道。

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

检查全部 13 个库和 CLI 的清单。在使用 `--yes` 之前，请先核查每一次
`--dry-run` 的输出。预演仅检查本地计划，不会做出任何实际变更，也无法确认远程标签、CI 状态、包仓库内容或 GitHub Release。

## 包含远程 Git 变更的发布流程 {#release-with-remote-git-changes}

**1. 本地准备。** 在开始前提交预期变更和发布说明。
Xec 会提交版本变更、校验干净快照，并在归档包通过验证后创建本地发布标签。

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

核查 `.release-artifacts/<version>/<commit>/` 目录中的提交、`v$VERSION` 标签和 `release.json`。
将该目录连同归档包一并备份。保持工作区干净并停留在发布提交上。

**2. 推送已核查的提交和标签。** 保持当前位于 `main` 分支。Xec 会以原子方式将分支和选定标签推送到 `origin`。
此步骤既不会发布软件包，也不会创建 GitHub Release。

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

等待 `main` 分支上对应 `.github/workflows/ci.yml` 在该精确提交上的最新 `push` 运行成功。
Pull Request 检查、标签构建或其他提交上的成功运行均无法满足此要求。

**3. 发布并验证两个目标平台。** 使用原始工作区和已保存的归档包。

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

检查最终输出的 JSON，确认其中包含已核查的版本和提交、预期的包数量、包含 `registry` 与 `github` 的 `sources`，以及 GitHub Release URL。仅成功推送标签并不能完成整个发布流程。

## 发布边界 {#release-boundaries}

- **准备阶段。** 共享的 `workspaceRelease` 命令会更新公共包版本并最终确定适用的变更日志条目。
  它对工作区使用冻结的 lockfile 以及该提交的隔离副本。Kysera 的 `xec run release:check` 会运行
  `pnpm -r --include-workspace-root rebuild --pending`，使用 Turbo 进行构建，
  审计锁定版本，检查 README 示例，并以最多两个并行的 Turbo 任务运行包测试。
  审计过程会访问 OSV。`--prepare` 上的可选 `--offline` 标志可将 pnpm 安装限制为仅使用本地存储。
- **CLI 验收。** Xec 会检查打包后的文件。一个隔离的使用方环境会解包候选 CLI，使用 `--version` 运行其可执行文件，导入公共 API，并对照打包后的声明文件检查配置和种子数据类型。任意检查失败都会阻止创建本地标签。
- **发布阶段。** Xec 会对比本地、远程和 GitHub 的标签对象，检查仓库与现有 Release，然后要求 CI 运行成功。仅缺失的上传项需要发布者会话。Xec 会对整批包新拉取的公共下载内容验证元数据、分发通道和 SHA-512。更新版本的 `latest` 标签会被保留。
- **GitHub 阶段。** 在包仓库验证完成后，Xec 会创建缺失的 Release，并回读检查其标签、URL、发布状态、Release 类型和发布说明。若已存在草稿或正文内容不一致，则需要人工核查；Xec 会保持其原样不做改动。

GitHub 发布说明包含包列表和已提交的变更历史。若要仅描述自某个已验证的已发布祖先提交以来的变更，请向两条发布命令都添加 `--notes-from` 并传入其完整的小写提交 ID。每次重试和 GitHub 恢复都必须使用相同的基准提交。

最新的稳定版 GitHub Release 会触发一次独立的 Pages 部署。请确认 `main` 分支上 **Deploy Documentation** 运行中的 **verify** 作业成功，并打开其 Pages URL。若需重试或包含文档变更，请参阅[网站发布指南](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish)。

如需构建 CLI 镜像，请在稳定发布标签 `v$VERSION` 上手动触发 `cli-image.yml`。它会检查已发布的 Release 和 CLI 清单，然后推送 `ghcr.io/kysera-dev/cli:$VERSION`，而不会额外创建新的 GitHub Release。

## 恢复部分完成的发布 {#recover-a-partial-release}

首先确认已完成到哪一步。保留 `release.json`、完全一致的归档包以及所有 `publication.jsonl` 回执。切勿移动已发布的标签或覆盖已发布的版本。

| 最后已知结果 | 下一步操作 |
| --- | --- |
| 在打标签前准备阶段失败 | 检查本地提交及首个失败的检查项。修复原因后重新执行并核查准备阶段。 |
| 推送结果不明确 | 将本地分支和标签与 `origin` 进行对比。如有需要，在同一个提交上重复执行 `--push`。 |
| CI 正在运行或已失败 | 等待该精确提交上的 push 运行成功。任何源码修改都需要重新生成候选版本。 |
| 上传或 GitHub 请求未收到响应 | 重复执行相同的 `--ship --managed-registry` 操作。`--resume --managed-registry` 会选择同一路径。 |
| 已保存的归档包缺失或摘要不一致 | 从备份恢复原始批次。若已发布的字节内容存在冲突，请停止操作并在选择新版本前展开排查。 |

各个包的上传状态独立可见。重试时，Xec 会在发送缺失包之前先检查已存在的包和已记录的上传回执。如果包仓库仍在对某个上传建立索引，请保留其回执并稍后重试验证。

**仅恢复 GitHub Release。** 当远程标签已存在且全套软件包均已发布时使用此方式。请先预览本地计划。

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

确认执行的命令可以创建缺失的 GitHub Release。它会以匿名方式重新检查已发布的批次，而无需重新上传、请求发布者会话、移动标签或要求新的 CI 运行。如果有任意包缺失，恢复将被阻止；此时请使用正常发布路径完成未完成的上传。

如需使用较新的工具链恢复较早的发布，请向两条仅恢复 GitHub 的命令同时添加 `--workspace /path/to/clean-tagged-checkout`。该历史检出目录必须包含原始标签、提交和已保存的归档批次。此选项仅适用于 `--github-only`。

## 验证工具链 {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

本地检查涵盖项目命令和 README 示例。tests 分组还会运行整个工作区的测试套件。关于独立的集成测试环境，请参阅[跨数据库测试](/zh/docs/guides/multi-database#testing-across-databases)。
