---
title: "日誌記錄器"
description: "適用於 Kysera 套件的共用六級日誌記錄介面與內建日誌記錄器實作。"
slug: "/zh-tw/docs/api/core/logger"
locale: "zh-tw"
canonicalId: "api/core/logger"
canonicalSha256: "217352b5b3271e09"
---

# 日誌記錄器 {#logger}

適用於 Kysera 生態系的共用日誌記錄介面。所有套件皆可選擇性地接收此日誌記錄器，以在整個應用程式中維持一致的日誌記錄。

## 安裝 {#installation}

```bash
npm install @kysera/core
```

## API 參考 {#api-reference}

### KyseraLogger 介面 {#kyseralogger-interface}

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

一個簡潔的六級介面（從 `trace` 到 `fatal`），任何日誌記錄函式庫皆可實作。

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

內建主控台日誌記錄器，帶有 `[kysera:level]` 前綴（`trace` 對應至 `console.debug`，`fatal` 對應至 `console.error` 並加上 `FATAL:` 前綴）。

### silentLogger {#silentlogger}

```typescript
import { silentLogger } from '@kysera/core'

// No output - useful for testing or disabling logging
silentLogger.debug('This will not print')
silentLogger.info('Neither will this')
```

用於靜默運作的空操作（no-op）日誌記錄器。適用於：

- 日誌輸出會造成干擾的單元測試
- 希望停用詳細日誌的正式環境
- 對效能要求極高的程式碼路徑

### createPrefixedLogger {#createprefixedlogger}

```typescript standalone
import { createPrefixedLogger, consoleLogger } from '@kysera/core'

const userLogger = createPrefixedLogger('UserService', consoleLogger)

userLogger.info('Creating user')
// Output: [kysera:info] [UserService] Creating user

userLogger.error('User not found', { id: 123 })
// Output: [kysera:error] [UserService] User not found { id: 123 }
```

**參數：**

- `prefix` - 要加在所有訊息前的字串前綴
- `baseLogger` - 要包裝的基底日誌記錄器（預設為 `consoleLogger`）

**回傳值：** `KyseraLogger` - 已套用前綴的新日誌記錄器

## 整合範例 {#integration-examples}

### 搭配除錯模組 {#with-debug-module}

```typescript
import { withDebug } from '@kysera/debug'
import { createPrefixedLogger } from '@kysera/core'

const debugDb = withDebug(db, {
  logger: createPrefixedLogger('SQL')
})
```

### 搭配健康監視器 {#with-health-monitor}

```typescript
import { HealthMonitor } from '@kysera/infra'
import { createPrefixedLogger } from '@kysera/core'

const monitor = new HealthMonitor(db, {
  intervalMs: 30_000,
  logger: createPrefixedLogger('HealthCheck')
})
```

### 自訂日誌記錄器實作 {#custom-logger-implementation}

與您偏好的日誌記錄函式庫整合：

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

### Winston 整合 {#winston-integration}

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

## 最佳實務 {#best-practices}

### 1. 為服務使用前綴日誌記錄器 {#1-use-prefixed-loggers-for-services}

```typescript
class UserService {
  private logger = createPrefixedLogger('UserService')

  async getUser(id: string) {
    this.logger.debug('Fetching user', { id })
    // ...
  }
}
```

### 2. 在測試中使用靜默日誌記錄器 {#2-use-silent-logger-in-tests}

```typescript
import { silentLogger } from '@kysera/core'

const service = new MyService({
  logger: silentLogger
})
```

### 3. 基於環境的日誌記錄 {#3-environment-based-logging}

```typescript standalone
import { consoleLogger, silentLogger } from '@kysera/core'

const logger = process.env.NODE_ENV === 'test' ? silentLogger : consoleLogger
```

## 相關資源 {#related}

- [@kysera/debug](/zh-tw/docs/api/debug) - 搭配日誌記錄的查詢效能分析
- [@kysera/infra](/zh-tw/docs/api/infra) - 搭配日誌記錄的健康狀態監控
