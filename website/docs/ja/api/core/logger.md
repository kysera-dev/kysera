---
title: "ロガー"
description: "Kysera パッケージ向けの共通 6 段階ロギングインターフェースと組み込みロガー実装。"
slug: "/ja/docs/api/core/logger"
locale: "ja"
canonicalId: "api/core/logger"
canonicalSha256: "217352b5b3271e09"
---

# ロガー {#logger}

Kysera エコシステム向けの共通ロギングインターフェースです。すべてのパッケージでオプションとしてこのロガーを受け取り、アプリケーション全体で一貫したロギングを行えます。

## インストール {#installation}

```bash
npm install @kysera/core
```

## API リファレンス {#api-reference}

### KyseraLogger インターフェース {#kyseralogger-interface}

```typescript
interface KyseraLogger {
  trace(message: string, ...args: unknown[]): void
  debug(message: string, ...args: unknown[]): void
  info(message: string, ...args: unknown[]): void
  warn(message: string, ...args: unknown[]): void
  error(message: string, ...args: unknown[]): void
  fatal(message: string, ...args: unknown[]): void
}
```

あらゆるロギングライブラリで実装可能な、シンプルな 6 段階（`trace` から `fatal` まで）のインターフェースです。

### consoleLogger {#consolelogger}

```typescript
import { consoleLogger } from '@kysera/core'

consoleLogger.trace('Entering createUser')
// Output: [kysera:trace] Entering createUser

consoleLogger.debug('Fetching user', { id: 1 })
// Output: [kysera:debug] Fetching user { id: 1 }

consoleLogger.info('User created')
// Output: [kysera:info] User created

consoleLogger.warn('Deprecated method used')
// Output: [kysera:warn] Deprecated method used

consoleLogger.error('Failed to connect', error)
// Output: [kysera:error] Failed to connect Error: ...

consoleLogger.fatal('Unrecoverable failure', error)
// Output: [kysera:fatal] FATAL: Unrecoverable failure Error: ...
```

`[kysera:level]` プレフィックス付きの組み込みコンソールロガーです（`trace` は `console.debug` に、`fatal` は `FATAL:` プレフィックス付きで `console.error` にマッピングされます）。

### silentLogger {#silentlogger}

```typescript
import { silentLogger } from '@kysera/core'

// No output - useful for testing or disabling logging
silentLogger.debug('This will not print')
silentLogger.info('Neither will this')
```

サイレント動作のための No-op ロガーです。以下の場合に便利です:

- ログ出力がノイズになるユニットテスト
- 詳細なログ出力を無効にしたい本番環境
- パフォーマンスが重視されるコードパス

### createPrefixedLogger {#createprefixedlogger}

```typescript standalone
import { createPrefixedLogger, consoleLogger } from '@kysera/core'

const userLogger = createPrefixedLogger('UserService', consoleLogger)

userLogger.info('Creating user')
// Output: [kysera:info] [UserService] Creating user

userLogger.error('User not found', { id: 123 })
// Output: [kysera:error] [UserService] User not found { id: 123 }
```

**パラメータ:**

- `prefix` - すべてのメッセージに付与する文字列プレフィックス
- `baseLogger` - ラップするベースロガー（デフォルトは `consoleLogger`）

**戻り値:** `KyseraLogger` - プレフィックスが適用された新しいロガー

## 統合例 {#integration-examples}

### デバッグモジュールとの統合 {#with-debug-module}

```typescript
import { withDebug } from '@kysera/debug'
import { createPrefixedLogger } from '@kysera/core'

const debugDb = withDebug(db, {
  logger: createPrefixedLogger('SQL')
})
```

### ヘルスモニターとの統合 {#with-health-monitor}

```typescript
import { HealthMonitor } from '@kysera/infra'
import { createPrefixedLogger } from '@kysera/core'

const monitor = new HealthMonitor(db, {
  intervalMs: 30_000,
  logger: createPrefixedLogger('HealthCheck')
})
```

### カスタムロガー実装 {#custom-logger-implementation}

お好みのロギングライブラリと統合できます:

```typescript
import pino from 'pino'
import type { KyseraLogger } from '@kysera/core'

const pinoLogger = pino({ level: 'trace' })

const kyseraLogger: KyseraLogger = {
  trace: (msg, ...args) => pinoLogger.trace({ args }, msg),
  debug: (msg, ...args) => pinoLogger.debug({ args }, msg),
  info: (msg, ...args) => pinoLogger.info({ args }, msg),
  warn: (msg, ...args) => pinoLogger.warn({ args }, msg),
  error: (msg, ...args) => pinoLogger.error({ args }, msg),
  fatal: (msg, ...args) => pinoLogger.fatal({ args }, msg)
}
```

### Winston との統合 {#winston-integration}

```typescript
import winston from 'winston'
import type { KyseraLogger } from '@kysera/core'

const winstonLogger = winston.createLogger({
  level: 'silly',
  transports: [new winston.transports.Console()]
})

const kyseraLogger: KyseraLogger = {
  trace: (msg, ...args) => winstonLogger.silly(msg, ...args), // Winston uses 'silly' for trace
  debug: (msg, ...args) => winstonLogger.debug(msg, ...args),
  info: (msg, ...args) => winstonLogger.info(msg, ...args),
  warn: (msg, ...args) => winstonLogger.warn(msg, ...args),
  error: (msg, ...args) => winstonLogger.error(msg, ...args),
  fatal: (msg, ...args) => winstonLogger.error(msg, ...args) // Winston has no fatal level
}
```

## ベストプラクティス {#best-practices}

### 1. サービスにはプレフィックス付きロガーを使用する {#1-use-prefixed-loggers-for-services}

```typescript
class UserService {
  private logger = createPrefixedLogger('UserService')

  async getUser(id: string) {
    this.logger.debug('Fetching user', { id })
    // ...
  }
}
```

### 2. テストではサイレントロガーを使用する {#2-use-silent-logger-in-tests}

```typescript
import { silentLogger } from '@kysera/core'

const service = new MyService({
  logger: silentLogger
})
```

### 3. 環境ベースのロギング {#3-environment-based-logging}

```typescript standalone
import { consoleLogger, silentLogger } from '@kysera/core'

const logger = process.env.NODE_ENV === 'test' ? silentLogger : consoleLogger
```

## 関連項目 {#related}

- [@kysera/debug](/ja/docs/api/debug) - ロギング機能付きクエリプロファイリング
- [@kysera/infra](/ja/docs/api/infra) - ロギング機能付きヘルスモニタリング
