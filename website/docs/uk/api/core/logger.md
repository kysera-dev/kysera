---
title: "Логер"
description: "Спільний шестирівневий інтерфейс логування та вбудовані реалізації логера для пакетів Kysera."
slug: "/uk/docs/api/core/logger"
locale: "uk"
canonicalId: "api/core/logger"
canonicalSha256: "217352b5b3271e09"
---

# Логер {#logger}

Спільний інтерфейс логування для екосистеми Kysera. Усі пакети можуть опціонально приймати цей логер для узгодженого логування в усьому застосунку.

## Встановлення {#installation}

```bash
npm install @kysera/core
```

## Довідник API {#api-reference}

### Інтерфейс KyseraLogger {#kyseralogger-interface}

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

Простий шестирівневий інтерфейс (від `trace` до `fatal`), який може реалізувати будь-яка бібліотека логування.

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

Вбудований консольний логер із префіксами `[kysera:level]` (`trace` відповідає `console.debug`, `fatal` — `console.error` із префіксом `FATAL:`).

### silentLogger {#silentlogger}

```typescript
import { silentLogger } from '@kysera/core'

// No output - useful for testing or disabling logging
silentLogger.debug('This will not print')
silentLogger.info('Neither will this')
```

Порожній логер (no-op) для безшумної роботи. Корисний для:

- Модульних тестів, де вивід логів є зайвим шумом
- Production-середовищ, де потрібно вимкнути детальне логування
- Критичних до продуктивності ділянок коду

### createPrefixedLogger {#createprefixedlogger}

```typescript standalone
import { createPrefixedLogger, consoleLogger } from '@kysera/core'

const userLogger = createPrefixedLogger('UserService', consoleLogger)

userLogger.info('Creating user')
// Output: [kysera:info] [UserService] Creating user

userLogger.error('User not found', { id: 123 })
// Output: [kysera:error] [UserService] User not found { id: 123 }
```

**Параметри:**

- `prefix` — рядковий префікс, що додається до всіх повідомлень
- `baseLogger` — базовий логер для обгортання (за замовчуванням `consoleLogger`)

**Повертає:** `KyseraLogger` — новий логер із застосованим префіксом

## Приклади інтеграції {#integration-examples}

### З модулем Debug {#with-debug-module}

```typescript
import { withDebug } from '@kysera/debug'
import { createPrefixedLogger } from '@kysera/core'

const debugDb = withDebug(db, {
  logger: createPrefixedLogger('SQL')
})
```

### З монітором стану (Health Monitor) {#with-health-monitor}

```typescript
import { HealthMonitor } from '@kysera/infra'
import { createPrefixedLogger } from '@kysera/core'

const monitor = new HealthMonitor(db, {
  intervalMs: 30_000,
  logger: createPrefixedLogger('HealthCheck')
})
```

### Власна реалізація логера {#custom-logger-implementation}

Інтегруйте з вашою улюбленою бібліотекою логування:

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

### Інтеграція з Winston {#winston-integration}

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

## Найкращі практики {#best-practices}

### 1. Використовуйте логери з префіксами для сервісів {#1-use-prefixed-loggers-for-services}

```typescript
class UserService {
  private logger = createPrefixedLogger('UserService')

  async getUser(id: string) {
    this.logger.debug('Fetching user', { id })
    // ...
  }
}
```

### 2. Використовуйте silentLogger у тестах {#2-use-silent-logger-in-tests}

```typescript
import { silentLogger } from '@kysera/core'

const service = new MyService({
  logger: silentLogger
})
```

### 3. Логування залежно від середовища {#3-environment-based-logging}

```typescript standalone
import { consoleLogger, silentLogger } from '@kysera/core'

const logger = process.env.NODE_ENV === 'test' ? silentLogger : consoleLogger
```

## Пов'язані матеріали {#related}

- [@kysera/debug](/uk/docs/api/debug) — профілювання запитів із логуванням
- [@kysera/infra](/uk/docs/api/infra) — моніторинг стану з логуванням
