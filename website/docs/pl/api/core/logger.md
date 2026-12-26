---
title: "Logger"
description: "Współdzielony sześciopoziomowy interfejs logowania oraz wbudowane implementacje loggera dla pakietów Kysera."
slug: "/pl/docs/api/core/logger"
locale: "pl"
canonicalId: "api/core/logger"
canonicalSha256: "217352b5b3271e09"
---

# Logger {#logger}

Współdzielony interfejs logowania dla ekosystemu Kysera. Wszystkie pakiety mogą opcjonalnie przyjmować ten logger w celu zapewnienia spójnego logowania w całej aplikacji.

## Instalacja {#installation}

```bash
npm install @kysera/core
```

## Dokumentacja API {#api-reference}

### Interfejs KyseraLogger {#kyseralogger-interface}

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

Prosty sześciopoziomowy interfejs (od `trace` do `fatal`), który może zaimplementować dowolna biblioteka logowania.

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

Wbudowany logger konsolowy z prefiksami `[kysera:level]` (`trace` mapuje się na `console.debug`, a `fatal` na `console.error` z prefiksem `FATAL:`).

### silentLogger {#silentlogger}

```typescript
import { silentLogger } from '@kysera/core'

// No output - useful for testing or disabling logging
silentLogger.debug('This will not print')
silentLogger.info('Neither will this')
```

Logger bez operacji (no-op) do cichego działania. Przydatny w przypadku:

- Testów jednostkowych, w których logi stanowią zbędny szum
- Środowisk produkcyjnych, w których chcesz wyłączyć szczegółowe logowanie
- Ścieżek kodu krytycznych dla wydajności

### createPrefixedLogger {#createprefixedlogger}

```typescript standalone
import { createPrefixedLogger, consoleLogger } from '@kysera/core'

const userLogger = createPrefixedLogger('UserService', consoleLogger)

userLogger.info('Creating user')
// Output: [kysera:info] [UserService] Creating user

userLogger.error('User not found', { id: 123 })
// Output: [kysera:error] [UserService] User not found { id: 123 }
```

**Parametry:**

- `prefix` - Prefiks tekstowy dodawany do wszystkich komunikatów
- `baseLogger` - Bazowy logger do opakowania (domyślnie `consoleLogger`)

**Zwraca:** `KyseraLogger` - Nowy logger z zastosowanym prefiksem

## Przykłady integracji {#integration-examples}

### Z modułem Debug {#with-debug-module}

```typescript
import { withDebug } from '@kysera/debug'
import { createPrefixedLogger } from '@kysera/core'

const debugDb = withDebug(db, {
  logger: createPrefixedLogger('SQL')
})
```

### Z monitorem kondycji (Health Monitor) {#with-health-monitor}

```typescript
import { HealthMonitor } from '@kysera/infra'
import { createPrefixedLogger } from '@kysera/core'

const monitor = new HealthMonitor(db, {
  intervalMs: 30_000,
  logger: createPrefixedLogger('HealthCheck')
})
```

### Niestandardowa implementacja loggera {#custom-logger-implementation}

Zintegruj z preferowaną biblioteką logowania:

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

### Integracja z Winston {#winston-integration}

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

## Dobre praktyki {#best-practices}

### 1. Używaj loggerów z prefiksami dla serwisów {#1-use-prefixed-loggers-for-services}

```typescript
class UserService {
  private logger = createPrefixedLogger('UserService')

  async getUser(id: string) {
    this.logger.debug('Fetching user', { id })
    // ...
  }
}
```

### 2. Używaj silentLogger w testach {#2-use-silent-logger-in-tests}

```typescript
import { silentLogger } from '@kysera/core'

const service = new MyService({
  logger: silentLogger
})
```

### 3. Logowanie zależne od środowiska {#3-environment-based-logging}

```typescript standalone
import { consoleLogger, silentLogger } from '@kysera/core'

const logger = process.env.NODE_ENV === 'test' ? silentLogger : consoleLogger
```

## Powiązane {#related}

- [@kysera/debug](/pl/docs/api/debug) - Profilowanie zapytań z logowaniem
- [@kysera/infra](/pl/docs/api/infra) - Monitorowanie kondycji z logowaniem
