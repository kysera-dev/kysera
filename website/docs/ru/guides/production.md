---
title: "Работа в продакшене"
description: "Проверки состояния, метрики пула соединений, повторные попытки, автоматические выключатели и плавное завершение работы с @kysera/infra"
slug: "/ru/docs/guides/production"
locale: "ru"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# Работа в продакшене {#production-operations}

`@kysera/infra` объединяет готовые инфраструктурные компоненты, необходимые сервису с базой данных в продакшене: проверки состояния (health checks), метрики пула соединений, повторные попытки с экспоненциальной задержкой, автоматический выключатель (circuit breaker) и плавное завершение работы (graceful shutdown). Пакет не имеет сторонних runtime-зависимостей и работает с любым диалектом Kysely.

```bash
pnpm add @kysera/infra
```

Всё доступно из корня пакета, а каждый модуль также экспортируется как отдельный подпуть для более гранулярного импорта:

| Подпуть                    | Содержимое                                                     |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`, `performHealthCheck`, `HealthMonitor`, `getMetrics`, `hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`, `createRetryWrapper`, `isTransientError`, `CircuitBreaker`, `CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`, `isMetricsPool`                            |
| `@kysera/infra/shutdown`   | `gracefulShutdown`, `shutdownDatabase`, `registerShutdownHandlers`, `createShutdownController` |

:::warning

`CircuitBreakerError` экспортируется **только** из подпути `@kysera/infra/resilience`, а не из корня пакета. Импортируйте его оттуда, когда вам нужны проверки `instanceof`.

:::

## Проверки состояния {#health-checks}

`checkDatabaseHealth` выполняет лёгкий проверочный запрос (`SELECT 1` с таймаутом 5 секунд) и классифицирует результат по задержке: меньше 100&nbsp;мс — `healthy`, меньше 500&nbsp;мс — `degraded`, всё, что медленнее — или любая ошибка — `unhealthy`.

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

Формат результата:

```typescript
interface HealthCheckResult {
  status: 'healthy' | 'degraded' | 'unhealthy' // worst of all checks
  checks: {
    name: string
    status: 'healthy' | 'degraded' | 'unhealthy'
    message?: string
    details?: Record<string, unknown>
  }[]
  errors?: string[]
  metrics?: {
    databaseVersion?: string
    poolMetrics?: {
      totalConnections: number
      activeConnections: number
      idleConnections: number
      waitingRequests: number
    }
    queryMetrics?: {
      totalQueries?: number
      avgResponseTime?: number
      slowQueries?: number
      errors?: number
    }
    checkLatency?: number
  }
  timestamp: Date
}
```

`performHealthCheck` — расширенный вариант, принимающий объект настроек (`HealthCheckOptions`): `pool` для метрик соединений, `verbose` для включения дополнительной диагностики (поле `databaseVersion` в настоящее время является заглушкой) и собственный `logger`.

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## Метрики пула соединений {#pool-metrics}

`createMetricsPool` оборачивает пул соединений драйвера (не изменяя его) и добавляет метод `getMetrics()`, возвращающий `{ total, active, idle, waiting }`. Передайте обёрнутый пул в функции проверки состояния, чтобы получать `poolMetrics` в результатах.

```typescript
import { Pool } from 'pg'
import { createMetricsPool } from '@kysera/infra/pool'
import { checkDatabaseHealth } from '@kysera/infra/health'

const pool = new Pool({ connectionString: 'postgresql://localhost/app', max: 10 })
const metricsPool = createMetricsPool(pool)

const result = await checkDatabaseHealth(db, metricsPool)
console.log(result.metrics?.poolMetrics)
// { totalConnections: 10, activeConnections: 2, idleConnections: 8, waitingRequests: 0 }
```

Определение драйвера происходит один раз при создании:

- **`pg`** (PostgreSQL) — реальные метрики из `totalCount` / `idleCount` / `waitingCount`
- **`mysql2`** — реальные метрики из внутренних списков соединений; `waiting` всегда равно `0` (`mysql2` не предоставляет это значение)
- **`better-sqlite3`** — в SQLite нет пулинга; возвращается статическое одиночное соединение (`total: 1`)
- **tarn.js** (пул, используемый в `MssqlDialect` из Kysely и в knex) — реальные метрики из `numUsed()` / `numFree()` / `numPendingAcquires()`, если у вас есть прямой доступ к объекту пула (`MssqlDialect` в Kysely создаёт свой пул tarn внутри и не открывает к нему доступ)
- **Всё остальное** — статические значения-заглушки (`{ total: 10, idle: 0, active: 0, waiting: 0 }`)

Каждый результат содержит `detected: boolean` — `true`, если числа получены от распознанного пула, и `false` для значений-заглушек. Настраивайте оповещения только на реальную нагрузку и никогда не срабатывайте по метрикам с `detected: false`.

## Непрерывный мониторинг {#continuous-monitoring}

`HealthMonitor` запускает `checkDatabaseHealth` с заданным интервалом и передаёт каждый результат в callback. Пересекающиеся проверки пропускаются (если проверка длится дольше интервала, следующий тик отбрасывается, а не ставится в очередь).

```typescript
import { HealthMonitor } from '@kysera/infra/health'

const monitor = new HealthMonitor(db, {
  intervalMs: 30_000, // default: 30000
  pool: metricsPool,  // optional
  logger: myLogger    // optional
})

monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.notify(`Database ${result.status}`, result.errors)
  }
})

monitor.isRunning()      // true
monitor.getLastCheck()   // last HealthCheckResult (or undefined)
await monitor.checkNow() // immediate out-of-band check

monitor.destroy() // stops the interval (alias for stop())
```

`HealthMonitor` реализует `Disposable`, поэтому при использовании явного управления ресурсами (TypeScript 5.2+) он автоматически останавливается при выходе из области видимости:

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## Повторные попытки с задержкой {#retry-with-backoff}

`withRetry` перезапускает функцию при временных сбоях с экспоненциальной задержкой и джиттером:

```typescript
import { withRetry } from '@kysera/infra/resilience'

const users = await withRetry(() => db.selectFrom('users').selectAll().execute())

const order = await withRetry(
  () => db.insertInto('orders').values(orderData).execute(),
  {
    maxAttempts: 5,
    delayMs: 500,
    maxDelayMs: 10_000,
    onRetry: (attempt, error) => console.warn(`Retry #${attempt}`, error)
  }
)
```

`RetryOptions` и их значения по умолчанию:

| Параметр       | По умолчанию       | Описание                                                            |
| -------------- | ------------------ | ------------------------------------------------------------------- |
| `maxAttempts`  | `3`                | Общее число попыток (должно быть не меньше 1)                       |
| `delayMs`      | `1000`             | Начальная задержка между попытками                                  |
| `maxDelayMs`   | `30000`            | Ограничение для экспоненциальной задержки (должно быть ≥ `delayMs`) |
| `backoff`      | `true`             | Экспоненциальная задержка (`delayMs * 2^attempt`)                    |
| `jitterFactor` | `0.25`             | Варьирует каждую задержку на ±25% во избежание эффекта «громового стада» |
| `shouldRetry`  | `isTransientError` | Предикат, определяющий, можно ли повторить операцию при этой ошибке |
| `onRetry`      | —                  | Callback `(attempt, error)`, вызываемый перед каждым повтором       |

Предикат по умолчанию, `isTransientError`, проверяет `code` ошибки (и `number` для MSSQL) на соответствие известным семействам временных ошибок:

- **Сеть**: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- **PostgreSQL**: класс ошибок соединения (`08000`, `08001`, `08003`, `08004`, `08006`, `57P01`–`57P03`), ошибка сериализации `40001`, взаимоблокировка (deadlock) `40P01`
- **MySQL**: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`, `PROTOCOL_CONNECTION_LOST`
- **SQLite**: `SQLITE_BUSY`, `SQLITE_LOCKED`
- **MSSQL**: таймаут (`-2`), взаимоблокировка (`1205`), таймаут блокировки (`1222`), ошибки соединения (`-1`, `233`, `10054`, `10053`)

Чтобы создать переиспользуемую функцию с повторами вместо оборачивания каждого вызова, используйте `createRetryWrapper`:

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### Повторный запуск транзакций целиком {#retrying-whole-transactions}

`withRetry` перезапускает *функцию*, что не подходит для транзакций,
проигравших гонку сериализации: неудавшаяся транзакция откатывается, а
повтор должен представлять собой **новую транзакцию**, которая заново
считывает актуальные данные. Используйте для этого `withTransactionRetry`:

```typescript
import { withTransactionRetry } from '@kysera/infra/resilience'

await withTransactionRetry(
  db, // Kysely or KyseraExecutor — plugins stay active inside attempts
  async trx => {
    // Optional: escalate isolation — re-applied on every attempt because
    // each attempt is a brand-new transaction
    // await sql`SET TRANSACTION ISOLATION LEVEL SERIALIZABLE`.execute(trx)

    const seat = await trx
      .selectFrom('seats')
      .where('id', '=', seatId)
      .where('status', '=', 'free')
      .selectAll()
      .executeTakeFirst()
    if (!seat) throw new SeatTakenError(seatId)
    await trx.updateTable('seats').where('id', '=', seatId)
      .set({ status: 'held', held_by: userId }).execute()
  },
  { maxAttempts: 5, onRetry: attempt => metrics.increment('txn_retry') }
)
```

Функция повторяет выполнение только при подлинных ошибках, требующих перезапуска
(`isSerializationError`): PostgreSQL `40001`/`40P01`, MySQL 1213/1205, MSSQL
1205 (жертва взаимоблокировки), SQLite `SQLITE_BUSY*`. Ошибки соединения
намеренно **не** повторяются: транзакция, оборвавшаяся во время фиксации,
могла уже зафиксироваться, поэтому слепой перезапуск привёл бы к повторному
применению. Не помещайте внешние побочные эффекты (отправка писем, публикация
в очередь) внутрь callback-функции — при каждой попытке она выполняется с самого начала.

## Автоматический выключатель (Circuit Breaker) {#circuit-breaker}

`CircuitBreaker` быстро отклоняет запросы при достижении порога сбоев, вместо того чтобы перегружать уже недоступную базу данных. Состояния: `closed` (обычная работа), `open` (немедленный отказ), `half-open` (после `resetTimeMs` пропускается один пробный запрос; успех переводит выключатель в `closed`, сбой — обратно в `open`). Успешное выполнение в состоянии `closed` сбрасывает счётчик последовательных сбоев.

```typescript
import { CircuitBreaker, CircuitBreakerError } from '@kysera/infra/resilience'

// Positional form: threshold, resetTimeMs
const breaker = new CircuitBreaker(5, 60_000)

// Or the options form
const breaker2 = new CircuitBreaker({
  threshold: 5,       // default: 5 failures
  resetTimeMs: 60_000, // default: 60000
  onStateChange: (next, prev) => console.log(`circuit: ${prev} -> ${next}`)
})

try {
  const orders = await breaker.execute(() =>
    db.selectFrom('orders').selectAll().execute()
  )
} catch (error) {
  if (error instanceof CircuitBreakerError) {
    // Circuit is open — serve a fallback, do not retry immediately
  } else {
    throw error
  }
}
```

Чтение состояния синхронно; изменение состояния асинхронно (защищено мьютексом):

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

Повторные попытки и автоматический выключатель естественно сочетаются друг с другом — помещайте повторы *внутрь* выключателя, чтобы серия повторов учитывалась как один защищённый вызов:

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## Плавное завершение работы {#graceful-shutdown}

`gracefulShutdown` выполняет необязательный хук `onShutdown`, а затем `db.destroy()`, ограничивая ожидание таймаутом (по умолчанию 30 с; при превышении отклоняет промис с ошибкой таймаута). `registerShutdownHandlers` привязывает это поведение к сигналам процесса:

```typescript
import { registerShutdownHandlers } from '@kysera/infra/shutdown'

registerShutdownHandlers(db, {
  signals: ['SIGTERM', 'SIGINT'], // default
  timeout: 10_000,                // default: 30000
  onShutdown: async () => {
    monitor.destroy()
    await flushPendingWork()
  }
})
```

При получении сигнала обработчик закрывает базу данных и завершает процесс с кодом 0 (или 1 при ошибке). Повторные сигналы во время завершения игнорируются. В средах без поддержки сигналов процесса выводится предупреждение и ничего не регистрируется — в таких случаях используйте `createShutdownController` для ручного управления:

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)` — простая обёртка над `db.destroy()` для единообразия API.

### Что именно завершается корректно (а что нет) {#what-actually-drains-and-what-doesnt}

`gracefulShutdown` добавляет таймаут и хук вокруг `db.destroy()` — само
завершение соединений определяется поведением драйвера:

- **Текущие запросы завершаются.** Метод `destroy()` драйвера `pg` вызывает
  `pool.end()`, который дожидается освобождения выданных соединений вместо
  их принудительного обрыва (подтверждено интеграционным тестом на живом
  PostgreSQL); `mysql2` ведёт себя так же.
- **Новые запросы не блокируются.** Всё, что отправлено после начала
  уничтожения пула, завершается с ошибкой `"driver has already been destroyed"`.
  Завершение работы не является шлюзом для входящих запросов.
- **`timeout` отклоняет промис, а не отменяет операцию.** После отклонения
  по таймауту базовый `destroy()` продолжает выполняться в фоне.

Поэтому порядок остановки остаётся за вами: **сначала прекратите приём новой нагрузки**
(закройте HTTP-сервер, остановите разбор задач), **дождитесь завершения текущей работы**
и только затем вызывайте `gracefulShutdown` — именно для этого и предназначен хук `onShutdown`.

## Метрики запросов {#query-metrics}

`getMetrics` из `@kysera/infra/health` агрегирует реальную статистику запросов — но только для базы данных, обёрнутой в `withDebug` из [`@kysera/debug`](/ru/docs/api/debug), который отвечает за сбор длительности каждого запроса.

```typescript standalone
import { withDebug } from '@kysera/debug'
import { getMetrics, hasDatabaseMetrics, type MetricsPool } from '@kysera/infra'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

async function sample(db: Kysely<Database>, pool?: MetricsPool) {
  const traced = withDebug(db, { maxMetrics: 1000, logQuery: false })
  await traced.selectFrom('users').select('id').limit(10).execute()
  if (!hasDatabaseMetrics<Database>(traced)) throw new Error('Missing metrics')
  // getMetrics is synchronous. Supply a metrics pool to include connection stats.
  const metrics = getMetrics<Database>(traced, { slowQueryThreshold: 100, pool })
  return { queries: metrics.queries, recommendations: metrics.recommendations }
}
```

:::warning

`getMetrics` **выбрасывает исключение**, если экземпляр не был обёрнут в `withDebug` — иначе агрегировать нечего. Используйте проверку `hasDatabaseMetrics(db)`, когда обёртывание включается по условию (например, только в staging-среде).

:::

## Собираем всё вместе {#putting-it-together}

Минимальный пример запуска сервиса в продакшене, объединяющий все компоненты:

```typescript example standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createMetricsPool } from '@kysera/infra/pool'
import { HealthMonitor } from '@kysera/infra/health'
import { withRetry, CircuitBreaker } from '@kysera/infra/resilience'
import { registerShutdownHandlers } from '@kysera/infra/shutdown'

interface Database {
  users: { id: number; email: string; name: string }
  orders: { id: number; user_id: number; status: string }
}

const pool = new Pool({ connectionString: 'postgresql://localhost/app', max: 10 })
const metricsPool = createMetricsPool(pool)

const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })

// Periodic health checks feeding your alerting
const monitor = new HealthMonitor(db, { pool: metricsPool, intervalMs: 30_000 })
monitor.start(result => {
  if (result.status === 'unhealthy') console.error('DB unhealthy', result.errors)
})

// One breaker for the database as a dependency
const breaker = new CircuitBreaker({ threshold: 5, resetTimeMs: 60_000 })

export function resilient<T>(fn: () => Promise<T>): Promise<T> {
  return breaker.execute(() => withRetry(fn))
}

// Clean exit on SIGTERM/SIGINT
registerShutdownHandlers(db, {
  timeout: 10_000,
  onShutdown: () => {
    monitor.destroy()
  }
})
```

Отдайте результат проверки состояния через эндпоинт (`/healthz`, возвращающий 200 или 503 в зависимости от `result.status`), и вы получите полный цикл: проверку живучести для оркестратора, метрики для планирования ёмкости, отказоустойчивость при временных сбоях и чистое закрытие соединений при деплоях.

## См. также {#related}

- [Рекомендации](/ru/docs/guides/best-practices) — общие паттерны для продакшена
- [Справочник API @kysera/infra](/ru/docs/api/infra)
- [Справочник API @kysera/debug](/ru/docs/api/debug) — логирование и профилирование запросов
- [Устранение неполадок](/ru/docs/guides/troubleshooting)
