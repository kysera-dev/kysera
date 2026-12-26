---
title: "@kysera/debug"
description: "Referência da API de utilitários de depuração"
slug: "/pt-br/docs/api/debug"
locale: "pt-br"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Utilitários de depuração para o Kysera — log de consultas, profiling, formatação de SQL e análise de desempenho.

## Instalação {#installation}

```bash
npm install @kysera/debug
```

## Visão geral {#overview}

**Dependências:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Tipo de pacote"}
Este é um **pacote de utilitários** que fornece recursos de depuração e monitoramento. Ele não faz parte do padrão Repository/DAL — ele envolve instâncias do Kysely diretamente.
:::

## Principais recursos {#key-features}

- **Log de consultas** - Log automático de consultas SQL e tempos de execução
- **Métricas de desempenho** - Coleta e análise de dados de desempenho de consultas
- **Detecção de consultas lentas** - Identificação e alertas para consultas lentas no banco de dados
- **Formatação de SQL** - Formatação e destaque de SQL para melhor legibilidade
- **Profiling de consultas** - Análise detalhada de desempenho com estatísticas
- **Buffer circular** - Armazenamento de métricas eficiente em memória

## Início rápido {#quick-start}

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

Envolve uma instância de banco de dados do Kysely com recursos de depuração.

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

:::caution{title="Dados da consulta"}
`logParams: false` suprime o log de parâmetros. O buffer de métricas em memória ainda inclui os valores vinculados. Evite exportar métricas brutas para logs compartilhados. Defina `logQuery: false` para silenciar os logs comuns de SQL e forneça um callback `onSlowQuery` seguro se o SQL de consultas lentas também precisar de proteção.
:::

Com `logParams: true`, valores bigint são registrados como strings decimais. Ciclos e hooks `toJSON` que lançam erro produzem `<unserializable>`. Um logger de diagnóstico ou callback de consulta lenta que lança exceção ou rejeita não transforma uma operação de banco de dados concluída em uma falha.

### Métodos de DebugDatabase {#debugdatabase-methods}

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

Profiler avançado para análise detalhada de desempenho.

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

Quando o limite é atingido, as consultas registradas mais antigas são sobrescritas (apoiado por um [CircularBuffer](#circularbuffer)).

### Métodos de QueryProfiler {#queryprofiler-methods}

| Método                      | Retorno           | Descrição                                             |
| --------------------------- | ----------------- | ----------------------------------------------------- |
| `record(metrics)`           | `void`            | Registra a execução de uma consulta                   |
| `getSummary()`              | `ProfilerSummary` | Obtém estatísticas agregadas                          |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | Obtém consultas mais lentas que o limite (ms)         |
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | Obtém as N consultas mais lentas                      |
| `clear()`                   | `void`            | Limpa todas as consultas registradas                  |
| `count` (getter)            | `number`          | Obtém o número de consultas registradas               |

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

O buffer em anel de tamanho fixo que dá suporte ao armazenamento de métricas é exportado para uso independente. Quando cheio, a entrada mais antiga é sobrescrita.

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

### API de CircularBuffer {#circularbuffer-api}

| Membro             | Retorno   | Descrição                                                        |
| ------------------ | --------- | ---------------------------------------------------------------- |
| `add(item)`        | `void`    | Adiciona um item, sobrescrevendo o mais antigo quando cheio - O(1) |
| `getOrdered()`     | `T[]`     | Cópia dos itens em ordem cronológica - O(n)                      |
| `getRaw()`         | `T[]`     | Cópia dos itens na ordem de armazenamento - O(n)                 |
| `clear()`          | `void`    | Remove todos os itens                                            |
| `size` (getter)    | `number`  | Número atual de itens                                            |
| `capacity` (getter)| `number`  | Número máximo de itens                                           |
| `isFull` (getter)  | `boolean` | Indica se o buffer está na capacidade máxima                     |
| `isEmpty` (getter) | `boolean` | Indica se o buffer não possui itens                              |

O construtor lança um erro se `maxSize` não for um inteiro positivo.

## Funções de formatação SQL {#sql-formatting-functions}

### formatSQL() {#formatsql}

Formata o SQL com quebras de linha antes das principais palavras-chave.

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

Formata o SQL com indentação para consultas aninhadas.

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

Remove espaços em branco desnecessários.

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

Destaca palavras-chave SQL com códigos de cores ANSI para terminal.

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## Exemplos de uso {#usage-examples}

### Detecção de consultas lentas {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### Monitoramento em produção {#production-monitoring}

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

### Logger personalizado {#custom-logger}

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

## Considerações de desempenho {#performance-considerations}

### Gerenciamento de memória {#memory-management}

O plugin de depuração usa um **buffer circular** para armazenamento eficiente de métricas:

- Limite padrão: 1000 métricas
- As métricas mais antigas são sobrescritas automaticamente quando o limite é atingido
- Configurável por meio da opção `maxMetrics`
- **Inserção O(1)** - sem deslocamento ou realocação de array
- **Recuperação O(n)** - `getMetrics()` copia as entradas em ordem cronológica (tratando o wrap-around)
- Sobrecarga mínima de memória - array de tamanho fixo
- Sem pressão no garbage collector por redimensionamento de array

### Uso em produção {#production-usage}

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
