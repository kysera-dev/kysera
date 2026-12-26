---
title: "Logger"
description: "Interfaccia di logging condivisa a sei livelli e implementazioni integrate del logger per i pacchetti Kysera."
slug: "/it/docs/api/core/logger"
locale: "it"
canonicalId: "api/core/logger"
canonicalSha256: "217352b5b3271e09"
---

# Logger {#logger}

Interfaccia di logging condivisa per l'ecosistema Kysera. Tutti i pacchetti possono accettare facoltativamente questo logger per garantire un logging coerente in tutta l'applicazione.

## Installazione {#installation}

```bash
npm install @kysera/core
```

## Riferimento API {#api-reference}

### Interfaccia KyseraLogger {#kyseralogger-interface}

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

Una semplice interfaccia a sei livelli (da `trace` a `fatal`) che qualsiasi libreria di logging può implementare.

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

Logger su console integrato con prefissi `[kysera:level]` (`trace` viene mappato su `console.debug`, `fatal` su `console.error` con il prefisso `FATAL:`).

### silentLogger {#silentlogger}

```typescript
import { silentLogger } from '@kysera/core'

// No output - useful for testing or disabling logging
silentLogger.debug('This will not print')
silentLogger.info('Neither will this')
```

Logger no-op per un funzionamento silenzioso. Utile per:

- Test unitari in cui l'output dei log genera rumore
- Ambienti di produzione in cui vuoi disabilitare il logging dettagliato
- Percorsi di codice critici per le prestazioni

### createPrefixedLogger {#createprefixedlogger}

```typescript standalone
import { createPrefixedLogger, consoleLogger } from '@kysera/core'

const userLogger = createPrefixedLogger('UserService', consoleLogger)

userLogger.info('Creating user')
// Output: [kysera:info] [UserService] Creating user

userLogger.error('User not found', { id: 123 })
// Output: [kysera:error] [UserService] User not found { id: 123 }
```

**Parametri:**

- `prefix` - Prefisso stringa da aggiungere a tutti i messaggi
- `baseLogger` - Logger di base da avvolgere (valore predefinito: `consoleLogger`)

**Restituisce:** `KyseraLogger` - Un nuovo logger con il prefisso applicato

## Esempi di integrazione {#integration-examples}

### Con il modulo Debug {#with-debug-module}

```typescript
import { withDebug } from '@kysera/debug'
import { createPrefixedLogger } from '@kysera/core'

const debugDb = withDebug(db, {
  logger: createPrefixedLogger('SQL')
})
```

### Con Health Monitor {#with-health-monitor}

```typescript
import { HealthMonitor } from '@kysera/infra'
import { createPrefixedLogger } from '@kysera/core'

const monitor = new HealthMonitor(db, {
  intervalMs: 30_000,
  logger: createPrefixedLogger('HealthCheck')
})
```

### Implementazione di un logger personalizzato {#custom-logger-implementation}

Integra la tua libreria di logging preferita:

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

### Integrazione con Winston {#winston-integration}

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

## Best practice {#best-practices}

### 1. Usa logger con prefisso per i servizi {#1-use-prefixed-loggers-for-services}

```typescript
class UserService {
  private logger = createPrefixedLogger('UserService')

  async getUser(id: string) {
    this.logger.debug('Fetching user', { id })
    // ...
  }
}
```

### 2. Usa il logger silenzioso nei test {#2-use-silent-logger-in-tests}

```typescript
import { silentLogger } from '@kysera/core'

const service = new MyService({
  logger: silentLogger
})
```

### 3. Logging basato sull'ambiente {#3-environment-based-logging}

```typescript standalone
import { consoleLogger, silentLogger } from '@kysera/core'

const logger = process.env.NODE_ENV === 'test' ? silentLogger : consoleLogger
```

## Risorse correlate {#related}

- [@kysera/debug](/it/docs/api/debug) - Profilazione delle query con logging
- [@kysera/infra](/it/docs/api/infra) - Monitoraggio dello stato con logging
