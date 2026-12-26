---
title: "Робота у продакшені"
description: "Перевірки стану, метрики пулу, повторні спроби, автоматичні запобіжники та коректне завершення роботи з @kysera/infra"
slug: "/uk/docs/guides/production"
locale: "uk"
canonicalId: "guides/production"
canonicalSha256: "780b663fa8665c34"
---

# Робота у продакшені {#production-operations}

`@kysera/infra` об'єднує операційні будівельні блоки, необхідні сервісу з базою даних у продакшені: перевірки стану (health checks), метрики пулу з'єднань, повторні спроби із затримкою, автоматичний запобіжник (circuit breaker) і коректне завершення роботи (graceful shutdown). Пакет не має сторонніх залежностей часу виконання й працює з будь-яким діалектом Kysely.

```bash
pnpm add @kysera/infra
```

Усі можливості доступні з кореня пакета, а також кожен модуль експортується як окремий підшлях для точнішого імпорту:

| Підшлях                    | Вміст                                                          |
| -------------------------- | -------------------------------------------------------------- |
| `@kysera/infra/health`     | `checkDatabaseHealth`, `performHealthCheck`, `HealthMonitor`, `getMetrics`, `hasDatabaseMetrics` |
| `@kysera/infra/resilience` | `withRetry`, `createRetryWrapper`, `isTransientError`, `CircuitBreaker`, `CircuitBreakerError` |
| `@kysera/infra/pool`       | `createMetricsPool`, `isMetricsPool`                            |
| `@kysera/infra/shutdown`   | `gracefulShutdown`, `shutdownDatabase`, `registerShutdownHandlers`, `createShutdownController` |

:::warning

`CircuitBreakerError` експортується **лише** з підшляху `@kysera/infra/resilience`, а не з кореня пакета. Імпортуйте його звідти, коли вам потрібні перевірки через `instanceof`.

:::

## Перевірки стану {#health-checks}

`checkDatabaseHealth` виконує легкий ping-запит (`SELECT 1` із тайм-аутом 5 секунд) і класифікує результат за затримкою: менше 100&nbsp;мс — `healthy`, менше 500&nbsp;мс — `degraded`, усе повільніше — або будь-яка помилка — `unhealthy`.

```typescript
import { checkDatabaseHealth } from '@kysera/infra/health'

const result = await checkDatabaseHealth(db)

console.log(result.status) // 'healthy' | 'degraded' | 'unhealthy'
console.log(result.metrics?.checkLatency) // ping latency in ms
```

Формат результату:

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

`performHealthCheck` — розширений варіант, який приймає об'єкт параметрів (`HealthCheckOptions`): `pool` для метрик з'єднань, `verbose` для додавання розширеної діагностики (поле `databaseVersion` наразі є заглушкою) та власний `logger`.

```typescript
import { performHealthCheck } from '@kysera/infra/health'

const result = await performHealthCheck(db, {
  pool: metricsPool,
  verbose: true
})
```

## Метрики пулу {#pool-metrics}

`createMetricsPool` обгортає пул з'єднань драйвера (не змінюючи його) й додає метод `getMetrics()`, який повертає `{ total, active, idle, waiting }`. Передайте обгорнутий пул до функцій перевірки стану, щоб отримувати `poolMetrics` у результатах.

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

Визначення драйвера відбувається один раз під час створення:

- **`pg`** (PostgreSQL) — реальні метрики з `totalCount` / `idleCount` / `waitingCount`
- **`mysql2`** — реальні метрики із внутрішніх списків з'єднань; `waiting` завжди дорівнює `0` (mysql2 не надає це значення)
- **`better-sqlite3`** — SQLite не використовує пул з'єднань; повертає статичне одне з'єднання (`total: 1`)
- **tarn.js** (пул, що лежить в основі `MssqlDialect` у kysely та knex) — реальні метрики з `numUsed()` / `numFree()` / `numPendingAcquires()`, якщо ви самі тримаєте посилання на об'єкт пулу (`MssqlDialect` у kysely створює свій пул tarn внутрішньо й не відкриває до нього доступ)
- **Усе інше** — статичні значення-заглушки (`{ total: 10, idle: 0, active: 0, waiting: 0 }`)

Кожен результат містить `detected: boolean` — `true`, якщо числа отримано з розпізнаного пулу, і `false` для значень-заглушок. Налаштовуйте сповіщення на реальне насичення пулу й ніколи не реагуйте на значення з `detected: false`.

## Безперервний моніторинг {#continuous-monitoring}

`HealthMonitor` виконує `checkDatabaseHealth` із заданим інтервалом і передає кожен результат у функцію зворотного виклику. Перевірки, що накладаються одна на одну, пропускаються (якщо перевірка триває довше за інтервал, наступний запуск відкидається, а не ставиться в чергу).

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

`HealthMonitor` реалізує `Disposable`, тому з явним керуванням ресурсами (TypeScript 5.2+) він автоматично зупиняється при виході з області видимості:

```typescript
{
  using monitor = new HealthMonitor(db, { intervalMs: 30_000 })
  monitor.start()
  // ...
} // Symbol.dispose runs automatically and stops the monitor
```

## Повторні спроби із затримкою {#retry-with-backoff}

`withRetry` повторно виконує функцію в разі тимчасових збоїв з експоненційною затримкою та випадковим розкидом (jitter):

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

`RetryOptions` та їхні значення за замовчуванням:

| Параметр       | За замовчуванням   | Значення                                                                 |
| -------------- | ------------------ | ------------------------------------------------------------------------ |
| `maxAttempts`  | `3`                | Загальна кількість спроб (має бути не менше 1)                           |
| `delayMs`      | `1000`             | Початкова затримка між спробами                                          |
| `maxDelayMs`   | `30000`            | Максимальна межа експоненційної затримки (має бути ≥ `delayMs`)          |
| `backoff`      | `true`             | Експоненційна затримка (`delayMs * 2^attempt`)                           |
| `jitterFactor` | `0.25`             | Додає випадковий розкид ±25% до кожної затримки, щоб уникнути лавиноподібних повторів |
| `shouldRetry`  | `isTransientError` | Предикат, який визначає, чи варто повторювати спробу для цієї помилки    |
| `onRetry`      | —                  | Функція зворотного виклику `(attempt, error)` перед кожною повторною спробою |

Предикат за замовчуванням, `isTransientError`, перевіряє `code` помилки (та `number` для MSSQL) на відповідність відомим родинам тимчасових помилок:

- **Мережа**: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `EPIPE`
- **PostgreSQL**: клас помилок з'єднання (`08000`, `08001`, `08003`, `08004`, `08006`, `57P01`–`57P03`), помилка серіалізації `40001`, взаємне блокування (deadlock) `40P01`
- **MySQL**: `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`, `PROTOCOL_CONNECTION_LOST`
- **SQLite**: `SQLITE_BUSY`, `SQLITE_LOCKED`
- **MSSQL**: тайм-аут (`-2`), взаємне блокування (`1205`), тайм-аут блокування (`1222`), помилки з'єднання (`-1`, `233`, `10054`, `10053`)

Щоб створити багаторазову функцію з повторними спробами замість обгортання кожного місця виклику, використовуйте `createRetryWrapper`:

```typescript
import { createRetryWrapper } from '@kysera/infra/resilience'

const fetchUser = (id: number) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()

const fetchUserWithRetry = createRetryWrapper(fetchUser, { maxAttempts: 3 })

const user = await fetchUserWithRetry(42)
```

### Повторні спроби для цілих транзакцій {#retrying-whole-transactions}

`withRetry` повторно запускає *функцію*; це неправильний підхід для транзакцій, які програли гонку серіалізації — невдала транзакція відкочується, і повторна спроба має бути **новою транзакцією**, яка перечитує актуальні дані. Використовуйте для цього `withTransactionRetry`:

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

Вона повторює лише справжні помилки, що потребують перезапуску (`isSerializationError`): PostgreSQL `40001`/`40P01`, MySQL 1213/1205, MSSQL 1205 (жертва взаємного блокування), SQLite `SQLITE_BUSY*`. Помилки з'єднання навмисно **не** повторюються — транзакція, що обірвалася посеред фіксації (commit), могла вже зафіксуватися, тому сліпий повтор міг би застосувати зміни двічі. Тримайте зовнішні побічні ефекти (надсилання листів, публікацію в чергу) поза межами функції зворотного виклику: кожна спроба виконує її заново з самого початку.

## Автоматичний запобіжник {#circuit-breaker}

`CircuitBreaker` завершує виклики швидкою відмовою після досягнення порогу помилок, замість того щоб навантажувати базу даних, яка вже недоступна. Стани: `closed` (звичайна робота), `open` (негайне відхилення запитів), `half-open` (після `resetTimeMs` пропускається один пробний запит; успіх закриває запобіжник, а помилка знову його відкриває). Успішне виконання в стані `closed` скидає лічильник послідовних помилок.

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

Перевірка стану є синхронною; зміна стану — асинхронна (захищена м'ютексом):

```typescript
breaker.getState() // { state, failures, lastFailureTime, isTestingHalfOpen }
breaker.isOpen()   // boolean
breaker.isClosed() // boolean

await breaker.reset()     // force back to closed
await breaker.forceOpen() // manual intervention: trip the circuit
```

Повторні спроби та запобіжник природно поєднуються — розміщуйте повторні спроби *всередині* запобіжника, щоб серія спроб рахувалася як один захищений виклик:

```typescript
const rows = await breaker.execute(() =>
  withRetry(() => db.selectFrom('users').selectAll().execute())
)
```

## Коректне завершення роботи {#graceful-shutdown}

`gracefulShutdown` виконує необов'язковий хук `onShutdown`, а потім `db.destroy()`, змагаючись із тайм-аутом (за замовчуванням 30 с; у разі перевищення повертає відхилений проміс із помилкою тайм-ауту). `registerShutdownHandlers` прив'язує це до сигналів процесу:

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

Після отримання сигналу обробник закриває базу даних і завершує процес із кодом 0 (або 1 у разі збою). Повторні сигнали під час завершення роботи ігноруються. У середовищах виконання без підтримки сигналів процесу функція записує попередження в лог і нічого не реєструє — у таких випадках використовуйте `createShutdownController` для ручного керування:

```typescript
import { createShutdownController } from '@kysera/infra/shutdown'

const shutdown = createShutdownController(db, { timeout: 10_000 })

shutdown.registerSignals()   // same as registerShutdownHandlers
await shutdown.execute()     // or trigger manually (idempotent)
shutdown.isShuttingDown()    // boolean
```

`shutdownDatabase(db)` — це проста обгортка над `db.destroy()` для симетрії API.

### Що насправді завершується коректно (а що — ні) {#what-actually-drains-and-what-doesnt}

`gracefulShutdown` додає тайм-аут і хук навколо `db.destroy()` — саме ж вивільнення з'єднань визначається поведінкою драйвера:

- **Поточні запити завершуються.** У драйвері `pg` метод `destroy()` викликає `pool.end()`, який чекає на зайняті з'єднання замість того, щоб примусово їх переривати (перевірено інтеграційним тестом на живому PostgreSQL); `mysql2` поводиться так само.
- **Нові запити не блокуються.** Будь-який запит, запущений після початку знищення пулу, завершується помилкою «driver has already been destroyed». Завершення роботи не є шлюзом для вхідних запитів.
- **`timeout` відхиляє проміс, але не скасовує операцію.** Після відхилення за тайм-аутом фонове виконання `destroy()` триває далі.

Тому порядок зупинки залежить від вас: **спершу припиніть приймати нове навантаження** (закрийте HTTP-сервер, зупиніть отримання завдань із черги), **дочекайтеся завершення поточної роботи** і лише потім викликайте `gracefulShutdown` — саме для цього і призначений хук `onShutdown`.

## Метрики запитів {#query-metrics}

`getMetrics` із `@kysera/infra/health` агрегує реальну статистику запитів — але лише для бази даних, обгорнутої через `withDebug` із [`@kysera/debug`](/uk/docs/api/debug), який саме й збирає таймінги кожного запиту.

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

`getMetrics` **викидає помилку**, якщо екземпляр не було обгорнуто через `withDebug` — інакше немає чого агрегувати. Захищайте виклик перевіркою `hasDatabaseMetrics(db)`, коли обгортання є умовним (наприклад, увімкнене лише на staging).

:::

## Усе разом {#putting-it-together}

Мінімальна ініціалізація для продакшену, що поєднує всі компоненти:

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

Винесіть перевірку стану на окремий ендпоінт (`/healthz`, який повертає 200 або 503 залежно від `result.status`), і ви отримаєте повний цикл: перевірку життєздатності для оркестратора, метрики для планування потужностей, стійкість до тимчасових збоїв і чисте закриття з'єднань під час деплоїв.

## Пов'язані матеріали {#related}

- [Найкращі практики](/uk/docs/guides/best-practices) — загальні патерни для продакшену
- [Довідник API @kysera/infra](/uk/docs/api/infra)
- [Довідник API @kysera/debug](/uk/docs/api/debug) — логування та профілювання запитів
- [Усунення несправностей](/uk/docs/guides/troubleshooting)
