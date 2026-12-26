---
title: "Logger"
description: "Giao diện ghi log sáu cấp độ dùng chung và các trình triển khai logger tích hợp sẵn cho các gói Kysera."
slug: "/vi/docs/api/core/logger"
locale: "vi"
canonicalId: "api/core/logger"
canonicalSha256: "217352b5b3271e09"
---

# Logger {#logger}

Giao diện ghi log dùng chung cho hệ sinh thái Kysera. Tất cả các gói đều có thể tùy chọn nhận logger này để đảm bảo việc ghi log nhất quán trên toàn bộ ứng dụng của bạn.

## Cài đặt {#installation}

```bash
npm install @kysera/core
```

## Tài liệu tham chiếu API {#api-reference}

### Giao diện KyseraLogger {#kyseralogger-interface}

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

Một giao diện đơn giản gồm sáu cấp độ (`trace` đến `fatal`) mà bất kỳ thư viện ghi log nào cũng có thể triển khai.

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

Logger tích hợp sẵn ghi ra console với tiền tố `[kysera:level]` (`trace` ánh xạ sang `console.debug`, `fatal` sang `console.error` kèm tiền tố `FATAL:`).

### silentLogger {#silentlogger}

```typescript
import { silentLogger } from '@kysera/core'

// No output - useful for testing or disabling logging
silentLogger.debug('This will not print')
silentLogger.info('Neither will this')
```

Logger không thực hiện thao tác nào (no-op) để chạy im lặng. Hữu ích cho:

- Các bài kiểm thử đơn vị (unit test) nơi log đầu ra gây nhiễu
- Môi trường production nơi bạn muốn tắt ghi log chi tiết
- Các đoạn mã nhạy cảm về hiệu năng

### createPrefixedLogger {#createprefixedlogger}

```typescript standalone
import { createPrefixedLogger, consoleLogger } from '@kysera/core'

const userLogger = createPrefixedLogger('UserService', consoleLogger)

userLogger.info('Creating user')
// Output: [kysera:info] [UserService] Creating user

userLogger.error('User not found', { id: 123 })
// Output: [kysera:error] [UserService] User not found { id: 123 }
```

**Tham số:**

- `prefix` - Chuỗi tiền tố thêm vào trước mọi thông điệp
- `baseLogger` - Logger cơ sở để bọc (mặc định là `consoleLogger`)

**Giá trị trả về:** `KyseraLogger` - Một logger mới đã được gắn tiền tố

## Ví dụ tích hợp {#integration-examples}

### Với mô-đun Debug {#with-debug-module}

```typescript
import { withDebug } from '@kysera/debug'
import { createPrefixedLogger } from '@kysera/core'

const debugDb = withDebug(db, {
  logger: createPrefixedLogger('SQL')
})
```

### Với Health Monitor {#with-health-monitor}

```typescript
import { HealthMonitor } from '@kysera/infra'
import { createPrefixedLogger } from '@kysera/core'

const monitor = new HealthMonitor(db, {
  intervalMs: 30_000,
  logger: createPrefixedLogger('HealthCheck')
})
```

### Triển khai Logger tùy chỉnh {#custom-logger-implementation}

Tích hợp với thư viện ghi log ưa thích của bạn:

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

### Tích hợp Winston {#winston-integration}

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

## Các thực hành tốt nhất {#best-practices}

### 1. Sử dụng Prefixed Logger cho các Service {#1-use-prefixed-loggers-for-services}

```typescript
class UserService {
  private logger = createPrefixedLogger('UserService')

  async getUser(id: string) {
    this.logger.debug('Fetching user', { id })
    // ...
  }
}
```

### 2. Sử dụng Silent Logger trong kiểm thử {#2-use-silent-logger-in-tests}

```typescript
import { silentLogger } from '@kysera/core'

const service = new MyService({
  logger: silentLogger
})
```

### 3. Ghi log theo biến môi trường {#3-environment-based-logging}

```typescript standalone
import { consoleLogger, silentLogger } from '@kysera/core'

const logger = process.env.NODE_ENV === 'test' ? silentLogger : consoleLogger
```

## Liên quan {#related}

- [@kysera/debug](/vi/docs/api/debug) - Phân tích hiệu năng truy vấn kèm ghi log
- [@kysera/infra](/vi/docs/api/infra) - Giám sát sức khỏe hệ thống kèm ghi log
