---
title: "로거"
description: "Kysera 패키지를 위한 공용 6단계 로깅 인터페이스 및 내장 로거 구현체입니다."
slug: "/ko/docs/api/core/logger"
locale: "ko"
canonicalId: "api/core/logger"
canonicalSha256: "217352b5b3271e09"
---

# 로거 {#logger}

Kysera 생태계를 위한 공용 로깅 인터페이스입니다. 모든 패키지는 애플리케이션 전반에 걸쳐 일관된 로깅을 제공하기 위해 선택적으로 이 로거를 전달받을 수 있습니다.

## 설치 {#installation}

```bash
npm install @kysera/core
```

## API 레퍼런스 {#api-reference}

### KyseraLogger 인터페이스 {#kyseralogger-interface}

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

모든 로깅 라이브러리가 구현할 수 있는 간단한 6단계 인터페이스(`trace`부터 `fatal`까지)입니다.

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

`[kysera:level]` 접두사가 붙는 내장 콘솔 로거입니다(`trace`는 `console.debug`에 매핑되고, `fatal`은 `FATAL:` 접두사와 함께 `console.error`에 매핑됩니다).

### silentLogger {#silentlogger}

```typescript
import { silentLogger } from '@kysera/core'

// No output - useful for testing or disabling logging
silentLogger.debug('This will not print')
silentLogger.info('Neither will this')
```

아무 동작도 하지 않는(no-op) 무음 로거입니다. 다음과 같은 경우에 유용합니다:

- 로깅 출력이 방해가 되는 단위 테스트
- 상세 로깅을 비활성화하려는 프로덕션 환경
- 성능이 중요한 코드 경로

### createPrefixedLogger {#createprefixedlogger}

```typescript standalone
import { createPrefixedLogger, consoleLogger } from '@kysera/core'

const userLogger = createPrefixedLogger('UserService', consoleLogger)

userLogger.info('Creating user')
// Output: [kysera:info] [UserService] Creating user

userLogger.error('User not found', { id: 123 })
// Output: [kysera:error] [UserService] User not found { id: 123 }
```

**매개변수:**

- `prefix` - 모든 메시지에 추가할 문자열 접두사
- `baseLogger` - 감쌀 기본 로거(기본값: `consoleLogger`)

**반환값:** `KyseraLogger` - 접두사가 적용된 새 로거

## 통합 예제 {#integration-examples}

### Debug 모듈과 함께 사용하기 {#with-debug-module}

```typescript
import { withDebug } from '@kysera/debug'
import { createPrefixedLogger } from '@kysera/core'

const debugDb = withDebug(db, {
  logger: createPrefixedLogger('SQL')
})
```

### Health Monitor와 함께 사용하기 {#with-health-monitor}

```typescript
import { HealthMonitor } from '@kysera/infra'
import { createPrefixedLogger } from '@kysera/core'

const monitor = new HealthMonitor(db, {
  intervalMs: 30_000,
  logger: createPrefixedLogger('HealthCheck')
})
```

### 커스텀 로거 구현 {#custom-logger-implementation}

선호하는 로깅 라이브러리와 연동합니다:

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

### Winston 연동 {#winston-integration}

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

## 모범 사례 {#best-practices}

### 1. 서비스에 접두사 로거 사용하기 {#1-use-prefixed-loggers-for-services}

```typescript
class UserService {
  private logger = createPrefixedLogger('UserService')

  async getUser(id: string) {
    this.logger.debug('Fetching user', { id })
    // ...
  }
}
```

### 2. 테스트에서 Silent Logger 사용하기 {#2-use-silent-logger-in-tests}

```typescript
import { silentLogger } from '@kysera/core'

const service = new MyService({
  logger: silentLogger
})
```

### 3. 환경 기반 로깅 {#3-environment-based-logging}

```typescript standalone
import { consoleLogger, silentLogger } from '@kysera/core'

const logger = process.env.NODE_ENV === 'test' ? silentLogger : consoleLogger
```

## 관련 문서 {#related}

- [@kysera/debug](/ko/docs/api/debug) - 로깅을 활용한 쿼리 프로파일링
- [@kysera/infra](/ko/docs/api/infra) - 로깅을 활용한 상태 모니터링
