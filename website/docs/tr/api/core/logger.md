---
title: "Logger"
description: "Kysera paketleri için paylaşılan altı seviyeli loglama arayüzü ve yerleşik logger uygulamaları."
slug: "/tr/docs/api/core/logger"
locale: "tr"
canonicalId: "api/core/logger"
canonicalSha256: "217352b5b3271e09"
---

# Logger {#logger}

Kysera ekosistemi için paylaşılan loglama arayüzü. Tüm paketler, uygulamanız genelinde tutarlı loglama için isteğe bağlı olarak bu logger'ı kabul edebilir.

## Kurulum {#installation}

```bash
npm install @kysera/core
```

## API Referansı {#api-reference}

### KyseraLogger Arayüzü {#kyseralogger-interface}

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

Herhangi bir loglama kütüphanesinin uygulayabileceği basit altı seviyeli bir arayüz (`trace`'den `fatal`'a kadar).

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

`[kysera:level]` ön eklerine sahip yerleşik konsol logger'ı (`trace` `console.debug` ile, `fatal` ise `FATAL:` ön ekiyle `console.error` ile eşleşir).

### silentLogger {#silentlogger}

```typescript
import { silentLogger } from '@kysera/core'

// No output - useful for testing or disabling logging
silentLogger.debug('This will not print')
silentLogger.info('Neither will this')
```

Sessiz çalışma için işlem yapmayan (no-op) logger. Şunlar için kullanışlıdır:

- Log çıktısının gürültü oluşturduğu birim testleri
- Ayrıntılı loglamayı devre dışı bırakmak istediğiniz üretim ortamları
- Performans açısından kritik kod yolları

### createPrefixedLogger {#createprefixedlogger}

```typescript standalone
import { createPrefixedLogger, consoleLogger } from '@kysera/core'

const userLogger = createPrefixedLogger('UserService', consoleLogger)

userLogger.info('Creating user')
// Output: [kysera:info] [UserService] Creating user

userLogger.error('User not found', { id: 123 })
// Output: [kysera:error] [UserService] User not found { id: 123 }
```

**Parametreler:**

- `prefix` - Tüm mesajlara eklenecek dize ön eki
- `baseLogger` - Sarmalanacak temel logger (varsayılan olarak `consoleLogger`)

**Dönüş Değeri:** `KyseraLogger` - Ön ek uygulanmış yeni bir logger

## Entegrasyon Örnekleri {#integration-examples}

### Debug Modülü ile {#with-debug-module}

```typescript
import { withDebug } from '@kysera/debug'
import { createPrefixedLogger } from '@kysera/core'

const debugDb = withDebug(db, {
  logger: createPrefixedLogger('SQL')
})
```

### Health Monitor ile {#with-health-monitor}

```typescript
import { HealthMonitor } from '@kysera/infra'
import { createPrefixedLogger } from '@kysera/core'

const monitor = new HealthMonitor(db, {
  intervalMs: 30_000,
  logger: createPrefixedLogger('HealthCheck')
})
```

### Özel Logger Uygulaması {#custom-logger-implementation}

Tercih ettiğiniz loglama kütüphanesiyle entegre edin:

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

### Winston Entegrasyonu {#winston-integration}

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

## En İyi Uygulamalar {#best-practices}

### 1. Servisler İçin Ön Ekli Logger'lar Kullanın {#1-use-prefixed-loggers-for-services}

```typescript
class UserService {
  private logger = createPrefixedLogger('UserService')

  async getUser(id: string) {
    this.logger.debug('Fetching user', { id })
    // ...
  }
}
```

### 2. Testlerde Silent Logger Kullanın {#2-use-silent-logger-in-tests}

```typescript
import { silentLogger } from '@kysera/core'

const service = new MyService({
  logger: silentLogger
})
```

### 3. Ortama Dayalı Loglama {#3-environment-based-logging}

```typescript standalone
import { consoleLogger, silentLogger } from '@kysera/core'

const logger = process.env.NODE_ENV === 'test' ? silentLogger : consoleLogger
```

## İlgili Kaynaklar {#related}

- [@kysera/debug](/tr/docs/api/debug) - Loglama ile sorgu profilleme
- [@kysera/infra](/tr/docs/api/infra) - Loglama ile sağlık izleme
