---
title: "@kysera/debug"
description: "Справочник API утилит отладки"
slug: "/ru/docs/api/debug"
locale: "ru"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Утилиты отладки для Kysera — логирование запросов, профилирование, форматирование SQL и анализ производительности.

## Установка {#installation}

```bash
npm install @kysera/debug
```

## Обзор {#overview}

**Зависимости:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Тип пакета"}
Это **пакет утилит**, предоставляющий возможности отладки и мониторинга. Он не является частью паттерна Repository/DAL и напрямую оборачивает экземпляры Kysely.
:::

## Ключевые возможности {#key-features}

- **Логирование запросов** — автоматическое логирование SQL-запросов и времени их выполнения
- **Метрики производительности** — сбор и анализ данных о производительности запросов
- **Обнаружение медленных запросов** — выявление медленных запросов к базе данных и оповещение о них
- **Форматирование SQL** — форматирование и подсветка SQL для лучшей читаемости
- **Профилирование запросов** — подробный анализ производительности со статистикой
- **Кольцевой буфер** — эффективное по памяти хранение метрик

## Быстрый старт {#quick-start}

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

Оборачивает экземпляр базы данных Kysely, добавляя возможности отладки.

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

:::caution{title="Данные запросов"}
`logParams: false` подавляет логирование параметров. Буфер метрик в памяти всё равно сохраняет привязанные значения. Избегайте экспорта необработанных метрик в общие логи. Установите `logQuery: false`, чтобы отключить логирование обычных SQL-запросов, и передайте безопасный колбэк `onSlowQuery`, если SQL медленных запросов также требует защиты.
:::

При `logParams: true` значения `bigint` логируются как десятичные строки. Циклические ссылки и методы `toJSON`, выбрасывающие исключения, приводят к выводу `<unserializable>`. Диагностический логгер или колбэк медленных запросов, который выбрасывает исключение или возвращает отклонённый промис, не превращает успешно выполненную операцию с базой данных в ошибку.

### Методы DebugDatabase {#debugdatabase-methods}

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

Продвинутый профилировщик для детального анализа производительности.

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

При достижении лимита самые старые записанные запросы перезаписываются (на основе [CircularBuffer](#circularbuffer)).

### Методы QueryProfiler {#queryprofiler-methods}

| Метод                       | Возвращает        | Описание                                        |
| --------------------------- | ----------------- | ----------------------------------------------- |
| `record(metrics)`           | `void`            | Записать выполнение запроса                     |
| `getSummary()`              | `ProfilerSummary` | Получить агрегированную статистику              |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | Получить запросы медленнее порога (мс)          |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | Получить N самых медленных запросов             |
| `clear()`                   | `void`            | Очистить все записанные запросы                 |
| `count` (геттер)            | `number`          | Получить количество записанных запросов         |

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

Кольцевой буфер фиксированного размера, используемый для хранения метрик, экспортируется для самостоятельного применения. При заполнении самая старая запись перезаписывается.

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

| Элемент             | Возвращает | Описание                                                          |
| ------------------- | ---------- | ----------------------------------------------------------------- |
| `add(item)`         | `void`     | Добавить элемент, перезаписывая самый старый при заполнении — O(1)|
| `getOrdered()`      | `T[]`      | Копия элементов в хронологическом порядке — O(n)                  |
| `getRaw()`          | `T[]`      | Копия элементов в порядке хранения — O(n)                         |
| `clear()`           | `void`     | Удалить все элементы                                              |
| `size` (геттер)     | `number`   | Текущее количество элементов                                      |
| `capacity` (геттер) | `number`   | Максимальное количество элементов                                 |
| `isFull` (геттер)   | `boolean`  | Заполнен ли буфер до предела                                      |
| `isEmpty` (геттер)  | `boolean`  | Пуст ли буфер                                                     |

Конструктор выбрасывает исключение, если `maxSize` не является положительным целым числом.

## Функции форматирования SQL {#sql-formatting-functions}

### formatSQL() {#formatsql}

Форматирует SQL с переносами строк перед основными ключевыми словами.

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

Форматирует SQL с отступами для вложенных запросов.

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

Удаляет лишние пробельные символы.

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

Подсвечивает ключевые слова SQL с помощью цветовых ANSI-кодов для терминала.

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## Примеры использования {#usage-examples}

### Обнаружение медленных запросов {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### Мониторинг в production {#production-monitoring}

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

### Пользовательский логгер {#custom-logger}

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

## Вопросы производительности {#performance-considerations}

### Управление памятью {#memory-management}

Плагин отладки использует **кольцевой буфер** для эффективного хранения метрик:

- Лимит по умолчанию: 1000 метрик
- Самые старые метрики автоматически перезаписываются при достижении лимита
- Настраивается через параметр `maxMetrics`
- **Вставка за O(1)** — без сдвига массивов и перевыделения памяти
- **Извлечение за O(n)** — `getMetrics()` копирует записи в хронологическом порядке (с учётом циклического перехода)
- Минимальные накладные расходы по памяти — массив фиксированного размера
- Отсутствие нагрузки на сборщик мусора из-за изменения размера массива

### Использование в production {#production-usage}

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
