---
title: "發佈 Kysera"
description: "準備已標記的 Kysera 發佈批次、要求 CI 通過，並透過 Xec 驗證套件庫與 GitHub Release。"
slug: "/zh-tw/docs/guides/releasing"
locale: "zh-tw"
canonicalId: "guides/releasing"
canonicalSha256: "030ea3539e7870f1"
---

# 發佈 Kysera {#releasing-kysera}

Kysera 會將其函式庫與 `@kysera/cli` 一併發佈。單一版本、單一 commit 以及一組封存檔（archives）即代表該次發佈。在 Xec 確認套件庫（registry）與 GitHub 兩端皆完成之前，請保留這些封存檔。

## 先決條件 {#private-registry-release}

請在具備完整 Git 歷史紀錄的乾淨 `main` 簽出環境中作業，並確保已安裝 Node.js 22.18 或更新版本、`package.json` 所鎖定的 pnpm 版本、npm 與 `tar`。請確認 `origin` 指向 Kysera 儲存庫，且您具備推送分支與標籤（tag）的權限。請先驗證 `gh` CLI，確保其擁有讀取工作流程執行紀錄及建立發佈（release）的權限。

請將 `VERSION` 設為不帶 `v` 前綴的 `MAJOR.MINOR.PATCH` 穩定版本格式。於 CI 之外執行發佈時，請使用本機的 Omnitron 控制器。[套件安裝](/zh-tw/docs/getting-started#prerequisites)與套件庫驗證會透過公開存取執行。

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

請檢查全部 13 個函式庫與 CLI 的清單。在使用 `--yes` 之前，請先檢視每個 `--dry-run` 輸出。預覽僅會檢查本機計畫，不會進行任何變更，也無法確認遠端標籤、CI、套件庫內容或 GitHub Release。

## 搭配遠端 Git 變更進行發佈 {#release-with-remote-git-changes}

**1. 本機準備。** 在開始前先提交預定的變更與發佈說明。Xec 會提交版本變更、驗證乾淨的快照，並在封存檔通過驗證後建立本機發佈標籤。

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

請檢視 `.release-artifacts/<version>/<commit>/` 中的 commit、`v$VERSION` 標籤與 `release.json`。請將該目錄與封存檔一併備份，並保持簽出環境乾淨且停留在發佈 commit 上。

**2. 推送已檢視的 commit 與標籤。** 請維持在 `main` 分支。Xec 會以原子操作將分支與選定的標籤推送至 `origin`。此步驟不會發佈套件，也不會建立 GitHub Release。

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

請等待 `main` 分支上針對該精確 commit 的最新 `.github/workflows/ci.yml` `push` 執行成功。Pull Request 檢查、標籤建置或不同 commit 上的成功執行均無法滿足此項要求。

**3. 發佈並驗證兩個目標端。** 請使用原始的簽出目錄與已保存的封存檔。

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

請檢查最終 JSON 中的已檢視版本與 commit、預期的套件數量、包含 `registry` 與 `github` 的 `sources`，以及 GitHub Release URL。僅成功推送標籤並不會完成整個發佈流程。

## 發佈邊界 {#release-boundaries}

- **準備階段。** 共用的 `workspaceRelease` 命令會更新公開套件版本，並完成適用的更新日誌（changelog）項目。它會使用工作區的鎖定相依檔案（frozen lockfile）與該 commit 的隔離複本。Kysera 的 `xec run release:check` 會執行 `pnpm -r --include-workspace-root rebuild --pending`、透過 Turbo 建置、稽核鎖定版本、檢查 README 範例，並以最多兩個並行 Turbo 任務執行套件測試。該稽核會連線至 OSV。在 `--prepare` 上使用選用的 `--offline` 旗標，可將 pnpm 安裝限制於本機儲存區。
- **CLI 驗收。** Xec 會檢查打包後的檔案。隔離的取用端會解開候選 CLI、以 `--version` 執行其可執行檔、匯入公開 API，並針對打包的型別宣告檢查組態與種子（seed）型別。只要檢查失敗，就會阻擋建立本機標籤。
- **發佈階段。** Xec 會比對本機、遠端與 GitHub 標籤物件，檢查儲存庫及任何現有發佈，接著要求 CI 執行成功。只有缺少的上傳項目才需要發佈者工作階段（publisher session）。Xec 會為整批套件驗證全新公開下載項目的中繼資料、發佈通道與 SHA-512 雜湊值。較新的 `latest` 標籤會被保留。
- **GitHub。** 在套件庫驗證完成後，Xec 會建立缺少的發佈並讀回確認，檢查其標籤、URL、發佈狀態、發佈類型與說明。若存在草稿或內文不同，則需要人工檢視；Xec 會保留原狀不予更動。

GitHub 說明包含套件清單與已提交的歷史紀錄。若要僅描述自某個已驗證的發佈祖先以來的變更，請在兩個出貨命令中加上 `--notes-from` 並帶入其完整的小寫 commit ID。每次重試與 GitHub 復原時請使用相同的基準。

最新的穩定版 GitHub Release 會觸發一次獨立的 Pages 部署。請確認 `main` 分支上 **Deploy Documentation** 執行中的 **verify** 工作，並開啟其 Pages URL。若要重試或納入文件變更，請依照[網站發佈指南](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish)操作。

若要建置 CLI 映像檔，請在穩定發佈標籤 `v$VERSION` 上手動觸發 `cli-image.yml`。它會檢查已發佈的 release 與 CLI manifest，接著推送 `ghcr.io/kysera-dev/cli:$VERSION`，而不會另外建立 GitHub Release。

## 復原部分完成的發佈 {#recover-a-partial-release}

首先確認已完成哪個步驟。請保留 `release.json`、確切的封存檔以及任何 `publication.jsonl` 收據。切勿移動已發佈的標籤或取代已發佈的版本。

| 最後已知結果 | 下一步動作 |
| --- | --- |
| 準備階段在建立標籤前失敗 | 檢查本機 commit 與第一個失敗的檢查項目。修正原因後重新檢視準備流程。 |
| 推送結果不明確 | 將分支與標籤與 `origin` 進行比對。如有需要，在同一個 commit 上重複執行 `--push`。 |
| CI 正在執行或失敗 | 等待該精確 commit 的 push 執行成功。若更改了原始碼，則需要建立新的候選版本。 |
| 上傳或 GitHub 請求遺失回應 | 重複執行相同的 `--ship --managed-registry` 操作。`--resume --managed-registry` 會選擇相同的路徑。 |
| 保存的封存檔遺失或摘要不一致 | 從備份還原原始批次。若已發佈的位元組發生衝突，請停止並在選擇新版本前進行調查。 |

上傳項目皆可單獨檢視。在重試時，Xec 會先檢查現有套件與已記錄的上傳項目，再傳送任何缺少的項目。若套件庫仍在為某個上傳建立索引，請保留其收據並於稍後重試驗證。

**僅限 GitHub 的復原。** 當遠端標籤已存在且整組套件皆已發佈完成時，請使用此方式。請先檢視本機計畫。

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

確認後的命令可建立缺少的 GitHub Release。它會以匿名方式重新檢查已發佈的批次，不會進行上傳、請求發佈者工作階段、移動標籤或要求重新執行 CI。若有缺少的套件，復原將會遭到阻擋；此時請使用正常的出貨路徑來完成未完成的上傳。

若要使用較新的工具復原較舊的發佈，請在兩個僅限 GitHub 的命令中加上 `--workspace /path/to/clean-tagged-checkout`。歷史簽出目錄必須包含原始標籤、commit 與保存的批次。此選項僅適用於 `--github-only`。

## 驗證工具 {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

本機檢查涵蓋專案命令與 README 範例。測試群組也會執行工作區測試套件。如需獨立的整合測試環境，請參閱[跨資料庫測試](/zh-tw/docs/guides/multi-database#testing-across-databases)。
