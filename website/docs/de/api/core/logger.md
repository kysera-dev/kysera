---
title: "Logger"
description: "Gemeinsame sechsstufige Logging-Schnittstelle und integrierte Logger-Implementierungen für Kysera-Pakete."
slug: "/de/docs/api/core/logger"
locale: "de"
canonicalId: "api/core/logger"
canonicalSha256: "217352b5b3271e09"
---

# Logger {#logger}

Gemeinsame Logging-Schnittstelle für das Kysera-Ökosystem. Alle Pakete können diesen Logger optional entgegennehmen, um ein konsistentes Logging in Ihrer gesamten Anwendung zu gewährleisten.

## Installation {#installation}

```bash
npm install @kysera/core
```

## API-Referenz {#api-reference}

### KyseraLogger-Interface {#kyseralogger-interface}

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

Ein einfaches sechsstufiges Interface (`trace` bis `fatal`), das jede Logging-Bibliothek implementieren kann.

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

Integrierter Konsolen-Logger mit `[kysera:level]`-Präfixen (`trace` wird auf `console.debug` abgebildet, `fatal` auf `console.error` mit dem Präfix `FATAL:`).

### silentLogger {#silentlogger}

```typescript
import { silentLogger } from '@kysera/core'

// No output - useful for testing or disabling logging
silentLogger.debug('This will not print')
silentLogger.info('Neither will this')
```

No-Op-Logger für stillen Betrieb. Nützlich für:

- Unit-Tests, bei denen Log-Ausgaben nur Rauschen sind
- Produktionsumgebungen, in denen ausführliches Logging deaktiviert werden soll
- Performance-kritische Codepfade

### createPrefixedLogger {#createprefixedlogger}

```typescript standalone
import { createPrefixedLogger, consoleLogger } from '@kysera/core'

const userLogger = createPrefixedLogger('UserService', consoleLogger)

userLogger.info('Creating user')
// Output: [kysera:info] [UserService] Creating user

userLogger.error('User not found', { id: 123 })
// Output: [kysera:error] [UserService] User not found { id: 123 }
```

**Parameter:**

- `prefix` - String-Präfix, das allen Nachrichten vorangestellt wird
- `baseLogger` - Zu umschließender Basis-Logger (Standardwert: `consoleLogger`)

**Rückgabewert:** `KyseraLogger` – Ein neuer Logger mit angewendetem Präfix

## Integrationsbeispiele {#integration-examples}

### Mit dem Debug-Modul {#with-debug-module}

```typescript
import { withDebug } from '@kysera/debug'
import { createPrefixedLogger } from '@kysera/core'

const debugDb = withDebug(db, {
  logger: createPrefixedLogger('SQL')
})
```

### Mit dem Health Monitor {#with-health-monitor}

```typescript
import { HealthMonitor } from '@kysera/infra'
import { createPrefixedLogger } from '@kysera/core'

const monitor = new HealthMonitor(db, {
  intervalMs: 30_000,
  logger: createPrefixedLogger('HealthCheck')
})
```

### Eigene Logger-Implementierung {#custom-logger-implementation}

Integrieren Sie Ihre bevorzugte Logging-Bibliothek:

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

### Winston-Integration {#winston-integration}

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

## Best Practices {#best-practices}

### 1. Logger mit Präfix für Services verwenden {#1-use-prefixed-loggers-for-services}

```typescript
class UserService {
  private logger = createPrefixedLogger('UserService')

  async getUser(id: string) {
    this.logger.debug('Fetching user', { id })
    // ...
  }
}
```

### 2. Silent Logger in Tests verwenden {#2-use-silent-logger-in-tests}

```typescript
import { silentLogger } from '@kysera/core'

const service = new MyService({
  logger: silentLogger
})
```

### 3. Umgebungsbasiertes Logging {#3-environment-based-logging}

```typescript standalone
import { consoleLogger, silentLogger } from '@kysera/core'

const logger = process.env.NODE_ENV === 'test' ? silentLogger : consoleLogger
```

## Siehe auch {#related}

- [@kysera/debug](/de/docs/api/debug) - Query-Profiling mit Logging
- [@kysera/infra](/de/docs/api/infra) - Health-Monitoring mit Logging
