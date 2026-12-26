---
title: "Logger"
description: "Interfaz de registro compartida de seis niveles e implementaciones de logger integradas para los paquetes de Kysera."
slug: "/es/docs/api/core/logger"
locale: "es"
canonicalId: "api/core/logger"
canonicalSha256: "217352b5b3271e09"
---

# Logger {#logger}

Interfaz de registro (logging) compartida para el ecosistema de Kysera. Todos los paquetes pueden aceptar opcionalmente este logger para lograr un registro coherente en toda tu aplicación.

## Instalación {#installation}

```bash
npm install @kysera/core
```

## Referencia de la API {#api-reference}

### Interfaz KyseraLogger {#kyseralogger-interface}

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

Una interfaz sencilla de seis niveles (desde `trace` hasta `fatal`) que cualquier biblioteca de registro puede implementar.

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

Logger de consola integrado con prefijos `[kysera:level]` (`trace` se asigna a `console.debug` y `fatal` a `console.error` con el prefijo `FATAL:`).

### silentLogger {#silentlogger}

```typescript
import { silentLogger } from '@kysera/core'

// No output - useful for testing or disabling logging
silentLogger.debug('This will not print')
silentLogger.info('Neither will this')
```

Logger sin operación (no-op) para un funcionamiento silencioso. Útil para:

- Pruebas unitarias donde la salida de registro es ruido
- Entornos de producción donde deseas desactivar el registro detallado
- Rutas de código críticas para el rendimiento

### createPrefixedLogger {#createprefixedlogger}

```typescript standalone
import { createPrefixedLogger, consoleLogger } from '@kysera/core'

const userLogger = createPrefixedLogger('UserService', consoleLogger)

userLogger.info('Creating user')
// Output: [kysera:info] [UserService] Creating user

userLogger.error('User not found', { id: 123 })
// Output: [kysera:error] [UserService] User not found { id: 123 }
```

**Parámetros:**

- `prefix` - Cadena de prefijo que se añade a todos los mensajes
- `baseLogger` - Logger base que se va a envolver (su valor predeterminado es `consoleLogger`)

**Devuelve:** `KyseraLogger` - Un nuevo logger con el prefijo aplicado

## Ejemplos de integración {#integration-examples}

### Con el módulo de depuración {#with-debug-module}

```typescript
import { withDebug } from '@kysera/debug'
import { createPrefixedLogger } from '@kysera/core'

const debugDb = withDebug(db, {
  logger: createPrefixedLogger('SQL')
})
```

### Con el monitor de salud {#with-health-monitor}

```typescript
import { HealthMonitor } from '@kysera/infra'
import { createPrefixedLogger } from '@kysera/core'

const monitor = new HealthMonitor(db, {
  intervalMs: 30_000,
  logger: createPrefixedLogger('HealthCheck')
})
```

### Implementación de un logger personalizado {#custom-logger-implementation}

Intégralo con tu biblioteca de registro preferida:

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

### Integración con Winston {#winston-integration}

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

## Mejores prácticas {#best-practices}

### 1. Usa loggers con prefijo para los servicios {#1-use-prefixed-loggers-for-services}

```typescript
class UserService {
  private logger = createPrefixedLogger('UserService')

  async getUser(id: string) {
    this.logger.debug('Fetching user', { id })
    // ...
  }
}
```

### 2. Usa silentLogger en pruebas {#2-use-silent-logger-in-tests}

```typescript
import { silentLogger } from '@kysera/core'

const service = new MyService({
  logger: silentLogger
})
```

### 3. Registro basado en el entorno {#3-environment-based-logging}

```typescript standalone
import { consoleLogger, silentLogger } from '@kysera/core'

const logger = process.env.NODE_ENV === 'test' ? silentLogger : consoleLogger
```

## Relacionado {#related}

- [@kysera/debug](/es/docs/api/debug) - Perfilado de consultas con registro
- [@kysera/infra](/es/docs/api/infra) - Monitorización de salud con registro
