---
title: "Logger"
description: "Interface de journalisation partagée à six niveaux et implémentations de logger intégrées pour les paquets Kysera."
slug: "/fr/docs/api/core/logger"
locale: "fr"
canonicalId: "api/core/logger"
canonicalSha256: "217352b5b3271e09"
---

# Logger {#logger}

Interface de journalisation partagée pour l'écosystème Kysera. Tous les paquets peuvent accepter ce logger en option afin d'assurer une journalisation cohérente dans toute votre application.

## Installation {#installation}

```bash
npm install @kysera/core
```

## Référence de l'API {#api-reference}

### Interface KyseraLogger {#kyseralogger-interface}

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

Une interface simple à six niveaux (de `trace` à `fatal`) que toute bibliothèque de journalisation peut implémenter.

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

Logger console intégré avec les préfixes `[kysera:level]` (`trace` correspond à `console.debug`, `fatal` à `console.error` avec un préfixe `FATAL:`).

### silentLogger {#silentlogger}

```typescript
import { silentLogger } from '@kysera/core'

// No output - useful for testing or disabling logging
silentLogger.debug('This will not print')
silentLogger.info('Neither will this')
```

Logger sans effet (no-op) pour un fonctionnement silencieux. Utile pour :

- Les tests unitaires où les journaux génèrent du bruit
- Les environnements de production où vous souhaitez désactiver la journalisation verbeuse
- Les chemins de code critiques pour les performances

### createPrefixedLogger {#createprefixedlogger}

```typescript standalone
import { createPrefixedLogger, consoleLogger } from '@kysera/core'

const userLogger = createPrefixedLogger('UserService', consoleLogger)

userLogger.info('Creating user')
// Output: [kysera:info] [UserService] Creating user

userLogger.error('User not found', { id: 123 })
// Output: [kysera:error] [UserService] User not found { id: 123 }
```

**Paramètres :**

- `prefix` - Chaîne de préfixe à ajouter à tous les messages
- `baseLogger` - Logger de base à encapsuler (`consoleLogger` par défaut)

**Retourne :** `KyseraLogger` - Un nouveau logger avec le préfixe appliqué

## Exemples d'intégration {#integration-examples}

### Avec le module Debug {#with-debug-module}

```typescript
import { withDebug } from '@kysera/debug'
import { createPrefixedLogger } from '@kysera/core'

const debugDb = withDebug(db, {
  logger: createPrefixedLogger('SQL')
})
```

### Avec Health Monitor {#with-health-monitor}

```typescript
import { HealthMonitor } from '@kysera/infra'
import { createPrefixedLogger } from '@kysera/core'

const monitor = new HealthMonitor(db, {
  intervalMs: 30_000,
  logger: createPrefixedLogger('HealthCheck')
})
```

### Implémentation de logger personnalisé {#custom-logger-implementation}

Intégrez votre bibliothèque de journalisation préférée :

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

### Intégration avec Winston {#winston-integration}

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

## Bonnes pratiques {#best-practices}

### 1. Utiliser des loggers préfixés pour les services {#1-use-prefixed-loggers-for-services}

```typescript
class UserService {
  private logger = createPrefixedLogger('UserService')

  async getUser(id: string) {
    this.logger.debug('Fetching user', { id })
    // ...
  }
}
```

### 2. Utiliser le logger silencieux dans les tests {#2-use-silent-logger-in-tests}

```typescript
import { silentLogger } from '@kysera/core'

const service = new MyService({
  logger: silentLogger
})
```

### 3. Journalisation basée sur l'environnement {#3-environment-based-logging}

```typescript standalone
import { consoleLogger, silentLogger } from '@kysera/core'

const logger = process.env.NODE_ENV === 'test' ? silentLogger : consoleLogger
```

## Voir aussi {#related}

- [@kysera/debug](/fr/docs/api/debug) - Profilage des requêtes avec journalisation
- [@kysera/infra](/fr/docs/api/infra) - Surveillance de la santé avec journalisation
