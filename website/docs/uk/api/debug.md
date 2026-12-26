---
title: "@kysera/debug"
description: "Довідник API утиліт налагодження"
slug: "/uk/docs/api/debug"
locale: "uk"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Утиліти налагодження для Kysera — логування запитів, профілювання, форматування SQL та аналіз продуктивності.

## Встановлення {#installation}

```bash
npm install @kysera/debug
```

## Огляд {#overview}

**Залежності:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Тип пакета"}
Це **пакет утиліт**, що надає можливості налагодження та моніторингу. Він не є частиною патерна Repository/DAL — він обгортає екземпляри Kysely безпосередньо.
:::

## Основні можливості {#key-features}

- **Логування запитів** — автоматичне логування SQL-запитів і часу виконання
- **Метрики продуктивності** — збір та аналіз даних про продуктивність запитів
- **Виявлення повільних запитів** — ідентифікація повільних запитів до бази даних і сповіщення про них
- **Форматування SQL** — форматування та підсвічування SQL для кращої читабельності
- **Профілювання запитів** — детальний аналіз продуктивності зі статистикою
- **Кільцевий буфер** — ефективне за пам'яттю зберігання метрик

## Швидкий старт {#quick-start}

```typescript
import { Kysely } from 'kysely'
import { withDebug } from '@kysera/debug'

// Wrap your database with debug capabilities
const debugDb = withDebug(db)

// Execute queries - they're automatically logged and timed
await debugDb.selectFrom('users').selectAll().execute()

// Get collected metrics
const metrics = debugDb.getMetrics()
console.log(`Executed ${metrics.length} queries`)
```

## withDebug() {#withdebug}

Обгортає екземпляр бази даних Kysely можливостями налагодження.

```typescript
const debugDb = withDebug(db, {
  logQuery: true,
  logParams: true,
  slowQueryThreshold: 100,
  maxMetrics: 1000,
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query detected: ${duration}ms`)
  }
})
```

### DebugOptions {#debugoptions}

```typescript
interface DebugOptions {
  logQuery?: boolean // Log query SQL (default: true)
  logParams?: boolean // Log query parameters (default: false)
  slowQueryThreshold?: number // Threshold in ms (default: 100)
  onSlowQuery?: (sql: string, duration: number) => void
  logger?: KyseraLogger // Custom logger
  maxMetrics?: number // Max metrics in buffer (default: 1000)
}
```

:::caution{title="Дані запиту"}
`logParams: false` вимикає логування параметрів. Буфер метрик у пам'яті все одно містить прив'язані значення. Уникайте експорту сирих метрик у спільні логи. Встановіть `logQuery: false`, щоб вимкнути звичайні логи SQL, і надайте безпечний зворотний виклик `onSlowQuery`, якщо SQL повільних запитів також потребує захисту.
:::

За `logParams: true` значення bigint логуються як десяткові рядки. Цикли та методи `toJSON`, що викидають винятки, дають `<unserializable>`. Діагностичний логер або зворотний виклик повільного запиту, який викидає виняток або відхиляє проміс, не перетворює успішно виконану операцію з базою даних на невдалу.

### Методи DebugDatabase {#debugdatabase-methods}

```typescript
interface DebugDatabase<DB> extends Kysely<DB> {
  getMetrics(): QueryMetrics[] // Get all collected metrics
  clearMetrics(): void // Clear collected metrics
}
```

### QueryMetrics {#querymetrics}

```typescript
interface QueryMetrics {
  sql: string // SQL query string
  params?: unknown[] // Query parameters
  duration: number // Execution time in ms
  timestamp: number // When query was executed
}
```

## QueryProfiler {#queryprofiler}

Розширений профайлер для детального аналізу продуктивності.

```typescript standalone
import { QueryProfiler } from '@kysera/debug'

const profiler = new QueryProfiler({ maxQueries: 500 })

// Record queries
profiler.record({
  sql: 'SELECT * FROM users WHERE id = $1',
  params: [123],
  duration: 10.5,
  timestamp: Date.now()
})

// Get summary
const summary = profiler.getSummary()
console.log(`Total: ${summary.totalQueries}`)
console.log(`Average: ${summary.averageDuration.toFixed(2)}ms`)
console.log(`Slowest: ${summary.slowestQuery?.duration.toFixed(2)}ms`)

// Get slow queries
const slowQueries = profiler.getSlowQueries(50)

// Get top 10 slowest
const top10 = profiler.getSlowestQueries(10)

// Get count of recorded queries
console.log(`Recorded: ${profiler.count} queries`)

// Clear all recorded queries
profiler.clear()
```

### ProfilerOptions {#profileroptions}

```typescript
interface ProfilerOptions {
  maxQueries?: number // Max queries kept in memory (default: 1000)
}
```

Коли ліміт досягнуто, найстаріші записані запити перезаписуються (на базі [CircularBuffer](#circularbuffer)).

### Методи QueryProfiler {#queryprofiler-methods}

| Метод                       | Повертає          | Опис                                          |
| --------------------------- | ----------------- | --------------------------------------------- |
| `record(metrics)`           | `void`            | Записати виконання запиту                     |
| `getSummary()`              | `ProfilerSummary` | Отримати агреговану статистику                |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | Отримати запити, повільніші за поріг (мс)     |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | Отримати топ N найповільніших запитів         |
| `clear()`                   | `void`            | Очистити всі записані запити                  |
| `count` (гетер)             | `number`          | Отримати кількість записаних запитів          |

### ProfilerSummary {#profilersummary}

```typescript
interface ProfilerSummary {
  totalQueries: number
  totalDuration: number
  averageDuration: number
  slowestQuery: QueryMetrics | null
  fastestQuery: QueryMetrics | null
  queries: QueryMetrics[]
}
```

## CircularBuffer {#circularbuffer}

Кільцевий буфер фіксованого розміру, який лежить в основі зберігання метрик, експортується для автономного використання. Коли буфер заповнений, найстаріший запис перезаписується.

```typescript standalone
import { CircularBuffer } from '@kysera/debug'

const buffer = new CircularBuffer<number>(3)

buffer.add(1)
buffer.add(2)
buffer.add(3)
buffer.add(4) // Overwrites oldest (1)

buffer.getOrdered() // [2, 3, 4] - chronological order
buffer.getRaw() // Storage order (not chronological)
buffer.size // 3 (current item count)
buffer.capacity // 3 (maximum size)
buffer.isFull // true
buffer.isEmpty // false
buffer.clear() // Remove all items
```

### API CircularBuffer {#circularbuffer-api}

| Член               | Повертає  | Опис                                                     |
| ------------------ | --------- | -------------------------------------------------------- |
| `add(item)`        | `void`    | Додати елемент, перезаписуючи найстаріший при заповненні — O(1) |
| `getOrdered()`     | `T[]`     | Копія елементів у хронологічному порядку — O(n)          |
| `getRaw()`         | `T[]`     | Копія елементів у порядку зберігання — O(n)              |
| `clear()`          | `void`    | Видалити всі елементи                                    |
| `size` (гетер)     | `number`  | Поточна кількість елементів                              |
| `capacity` (гетер) | `number`  | Максимальна кількість елементів                          |
| `isFull` (гетер)   | `boolean` | Чи заповнений буфер до максимальної ємності              |
| `isEmpty` (гетер)  | `boolean` | Чи не містить буфер жодного елемента                     |

Конструктор викидає виняток, якщо `maxSize` не є додатним цілим числом.

## Функції форматування SQL {#sql-formatting-functions}

### formatSQL() {#formatsql}

Форматувати SQL із переносами рядків перед основними ключовими словами.

```typescript standalone
import { formatSQL } from '@kysera/debug'

const sql = 'SELECT id, name FROM users WHERE active = true ORDER BY name'
console.log(formatSQL(sql))
// SELECT id, name
// FROM users
// WHERE active = true
// ORDER BY name
```

### formatSQLPretty() {#formatsqlpretty}

Форматувати SQL із відступами для вкладених запитів.

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

Видалити зайві пробіли.

```typescript standalone
import { minifySQL } from '@kysera/debug'

const sql = `
  SELECT id, name
  FROM users
`
console.log(minifySQL(sql))
// SELECT id, name FROM users
```

### highlightSQL() {#highlightsql}

Підсвітити ключові слова SQL за допомогою ANSI-кодів кольорів для термінала.

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## Приклади використання {#usage-examples}

### Виявлення повільних запитів {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### Моніторинг у продакшені {#production-monitoring}

```typescript
const debugDb = withDebug(db, {
  logQuery: false, // Don't log in production
  slowQueryThreshold: 200,
  maxMetrics: 100,
  onSlowQuery: (sql, duration) => {
    apm.recordTransaction({
      type: 'db.query',
      duration,
      metadata: { sql }
    })

    if (duration > 1000) {
      alerting.critical('Query exceeded 1 second', { sql, duration })
    }
  }
})

// Periodic metrics reporting
setInterval(() => {
  const metrics = debugDb.getMetrics()
  if (metrics.length > 0) {
    const avgDuration = metrics.reduce((sum, m) => sum + m.duration, 0) / metrics.length
    monitoring.gauge('db.query.avg_duration', avgDuration)
    debugDb.clearMetrics()
  }
}, 60000)
```

### Власний логер {#custom-logger}

```typescript
import type { KyseraLogger } from '@kysera/core'

const customLogger: KyseraLogger = {
  trace: message => loggingService.trace('db-query', message),
  debug: message => loggingService.debug('db-query', message),
  info: message => loggingService.info('db-query', message),
  warn: message => loggingService.warn('db-query', message),
  error: message => loggingService.error('db-query', message),
  fatal: message => loggingService.fatal('db-query', message)
}

const debugDb = withDebug(db, { logger: customLogger })
```

## Міркування щодо продуктивності {#performance-considerations}

### Управління пам'яттю {#memory-management}

Плагін налагодження використовує **кільцевий буфер** для ефективного зберігання метрик:

- Ліміт за замовчуванням: 1000 метрик
- Найстаріші метрики автоматично перезаписуються при досягненні ліміту
- Налаштовується через параметр `maxMetrics`
- **Вставка за O(1)** — без зсуву масиву чи перерозподілу пам'яті
- **Отримання за O(n)** — `getMetrics()` копіює записи в хронологічному порядку (з урахуванням циклічного переходу)
- Мінімальні накладні витрати пам'яті — масив фіксованого розміру
- Відсутність навантаження на збирач сміття через зміну розміру масиву

### Використання у продакшені {#production-usage}

<!-- doc-snippet: skip -->
```typescript
// Disable verbose logging
const debugDb = withDebug(db, {
  logQuery: false,
  logParams: false
})

// Use slow query detection only
const debugDb = withDebug(db, {
  logQuery: false,
  slowQueryThreshold: 500,
  onSlowQuery: (sql, duration) => monitoring.recordSlowQuery({ sql, duration })
})

// Smaller buffer for production
const debugDb = withDebug(db, {
  maxMetrics: 100
})
```
