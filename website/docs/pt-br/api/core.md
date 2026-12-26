---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "Referência da API do pacote de utilitários principais"
slug: "/pt-br/docs/api/core"
locale: "pt-br"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

Utilitários principais minimalistas para operações de banco de dados com Kysely.

**Versão:** 0.10.7

## Instalação {#installation}

```bash
npm install @kysera/core
```

## Visão geral {#overview}

**Dependências:** `@kysera/executor` (declarado como dependência de runtime, mas usado apenas para importações de tipos — não adiciona caminhos de código em runtime) (peer: kysely >=0.29.0)
**Suporte a bancos de dados:** PostgreSQL, MySQL, SQLite, MSSQL

## Exportações {#exports}

```typescript
// Error handling
export * from './errors'
export * from './error-codes'

// Pagination
export * from './pagination'

// Query Helpers
export * from './helpers'

// Types and Logger
export * from './types'
export * from './logger'

// Cursor Security (only the type is re-exported from main entry)
export type { CursorSecurityOptions } from './cursor-crypto'
// Functions available via '@kysera/core/cursor-crypto' subpath import

// Dialect Detection
export * from './dialect-detection'

// Plugin Base Utilities
export * from './plugin-base'

// Version
export * from './version'
```

:::info{title="Módulos movidos para pacotes separados"}
Os seguintes módulos foram movidos para pacotes dedicados para melhorar o tree-shaking e a separação de responsabilidades:

- **Utilitários de depuração** → [`@kysera/debug`](/pt-br/docs/api/debug)
- **Health checks, retry, circuit breaker e shutdown** → [`@kysera/infra`](/pt-br/docs/api/infra)
- **Utilitários de teste** → [`@kysera/testing`](/pt-br/docs/api/testing)
  :::

## Módulos {#modules}

### [Erros](/pt-br/docs/api/core/errors) {#errors}

Análise de erros multibanco de dados com erros tipados.

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

O sistema unificado de códigos de erro também pode ser importado:

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` - Objeto constante com todos os códigos de erro unificados (`DB_*`, `VALIDATION_*`, `RESOURCE_*`, `MIGRATION_*`, `PLUGIN_*`, ...)
- `ErrorCode` - Tipo união de todas as strings de código
- `isValidErrorCode(code)` - Type guard para strings desconhecidas
- `getErrorCategory(code)` - Retorna o prefixo de categoria do código (por exemplo, `'DB'`, `'VALIDATION'`; `'UNKNOWN'` se não tiver prefixo)

### [Paginação](/pt-br/docs/api/core/pagination) {#pagination}

Paginação baseada em offset e cursor com limites configuráveis.

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(query, { page: 1, limit: 20 })

// Cursor pagination
const result = await paginateCursor(query, {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20
})
```

**Limites de paginação** (constantes internas — aplicadas automaticamente, não exportadas):
- Número máximo de página: 1.000.000
- Máximo de itens por página: 10.000
- Limite padrão: 20 itens
- `limit: 0` é tratado como um caso especial: nenhuma linha é buscada (`data: []`); `paginate()` ainda executa a consulta COUNT e informa `totalPages: 0`
- Esses limites evitam carga excessiva no banco de dados e uso elevado de memória

### Auxiliares de consulta {#query-helpers}

Funções utilitárias leves para padrões comuns de consulta.

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Lightweight offset pagination (without COUNT(*))
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Date range filtering
const posts = await applyDateRange(db.selectFrom('posts').selectAll(), 'created_at', {
  from: new Date('2024-01-01'),
  to: new Date('2024-12-31')
}).execute()

// Combine helpers for paginated date-filtered results
const analytics = await applyOffset(
  applyDateRange(db.selectFrom('events').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: startDate,
    to: endDate
  }),
  { limit: 100, offset: 0 }
).execute()
```

### [Logger](/pt-br/docs/api/core/logger) {#logger}

Interface de logging configurável.

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### Segurança de cursor {#cursor-security}

Funções criptográficas para proteger cursores de paginação com assinatura HMAC e criptografia AES-256-GCM.

:::caution{title="Requisito de comprimento do segredo"}
Todas as funções de criptografia de cursor **lançam erro** se o segredo tiver menos de 32 caracteres. Gere um segredo forte (por exemplo, `openssl rand -hex 32`) e forneça-o por meio da configuração.
:::

```typescript
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'

// Secret must be at least 32 characters (throws otherwise)
const secret = process.env.CURSOR_SECRET! // e.g. 64 hex chars from `openssl rand -hex 32`

// Sign a cursor with HMAC
const signed = signCursor(cursor, secret)

// Verify and extract cursor
const original = verifyCursor(signed, secret)

// Encrypt cursor with AES-256-GCM
const encrypted = encryptCursor(cursor, secret)

// Decrypt cursor
const decrypted = decryptCursor(encrypted, secret)
```

**Exportações:**
- `signCursor(cursor, secret, algorithm?)` - Assina o cursor com HMAC
- `verifyCursor(signedCursor, secret, algorithm?)` - Verifica e extrai o cursor
- `encryptCursor(cursor, secret)` - Criptografa o cursor com AES-256-GCM
- `decryptCursor(encryptedCursor, secret)` - Descriptografa o cursor
- `CursorSecurityOptions` - Tipo das opções de segurança

**CursorSecurityOptions** (aceito por `paginateCursor` por meio da opção `security`):

```typescript
interface CursorSecurityOptions {
  /** Secret key for signing/encryption - MUST be at least 32 characters (functions throw otherwise) */
  secret: string
  /** Enable AES-256-GCM encryption in addition to HMAC signing (default: false) */
  encrypt?: boolean
  /** HMAC algorithm for signing (default: 'sha256') */
  algorithm?: 'sha256' | 'sha384' | 'sha512'
}
```

### Detecção de dialeto {#dialect-detection}

Detecção automática do dialeto do banco de dados a partir de instâncias do Kysely.

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**Exportações:**
- `detectDialect(executor)` - Detecta o dialeto do banco de dados a partir de uma instância do Kysely
- `Dialect` - Tipo para os dialetos suportados

### Versão {#version}

Informações de versão do pacote.

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**Exportações:**
- `VERSION` - Constante da versão atual do pacote

## Tipos {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

O tipo de parâmetro correto para funções que devem aceitar executores compatíveis com plugins, bem como instâncias simples do Kysely e transações. Use-o em vez de `Executor<DB>` sempre que um `KyseraExecutor` (de `@kysera/executor`) puder ser passado:

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### Interfaces comuns {#common-interfaces}

```typescript
interface Timestamps {
  created_at: Date
  updated_at?: Date
}

interface SoftDelete {
  deleted_at: Date | null
}

interface AuditFields {
  created_by?: number
  updated_by?: number
}
```

### Interface Logger {#logger-interface}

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

### Interfaces de auxiliares de consulta {#query-helper-interfaces}

```typescript
interface OffsetOptions {
  /** Maximum rows to return (max: 100). No default - omitting it applies no LIMIT */
  limit?: number
  /** Rows to skip (default: 0) */
  offset?: number
  /** Database dialect - lets the SQLite OFFSET workaround be skipped for other databases */
  dialect?: Dialect
}

interface DateRangeOptions {
  /** Start of date range (inclusive) */
  from?: Date
  /** End of date range (inclusive) */
  to?: Date
}
```

## API de auxiliares de consulta {#query-helpers-api}

### applyOffset {#applyoffset}

Aplica limit/offset a uma consulta sem contar o total. Alternativa leve ao `paginate()`.

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**Recursos:**

- Sem consulta COUNT(\*) (~50% mais rápido que paginate em tabelas grandes)
- Sem limite padrão — omitir `limit` deixa a consulta sem limite; quando fornecido, é restrito a 1-100 (evita consultas acidentalmente grandes)
- O offset deve ser não negativo
- Compatível com SQLite: quando `offset` é usado sem `limit`, um LIMIT grande é adicionado automaticamente porque o SQLite exige LIMIT com OFFSET. Essa solução alternativa também se aplica quando o dialeto é desconhecido (padrão seguro) — passe `dialect` para ignorá-la em bancos de dados que sabidamente não são SQLite

**Casos de uso:** Rolagem infinita, botões "Carregar mais", listas simples sem contagem total.

### formatTimestampForDb {#formattimestampfordb}

Formata um `Date` como uma string de timestamp compatível com o banco de dados.

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**Saída específica por dialeto:**

- `mysql` / `mssql`: `YYYY-MM-DD HH:MM:SS.mmm` — esses bancos de dados rejeitam o separador `T` e o sufixo `Z` da ISO 8601 em colunas DATETIME/TIMESTAMP
- `postgres` / `sqlite` (e o padrão): ISO 8601 (`YYYY-MM-DDTHH:MM:SS.mmmZ`)

**Exemplo:**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

Use esta função em vez de `new Date().toISOString()` ao gravar timestamps manualmente, para que o formato permaneça correto entre diferentes dialetos.

### applyDateRange {#applydaterange}

Aplica um filtro de intervalo de datas a uma consulta.

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**Recursos:**

- Ambos os limites inclusivos (`>=` e `<=`)
- Trata objetos Date (converte para string ISO)
- Retorna a consulta inalterada se nem `from` nem `to` forem fornecidos

### executeCount {#executecount}

Executa uma consulta de contagem e retorna o resultado numérico.

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**Exemplo:**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

Executa uma consulta de contagem agrupada e retorna as contagens por grupo.

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**Exemplo:**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

Paginação simples baseada em cursor que usa a coluna `id` em ordem crescente. Um wrapper de conveniência em torno de `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**Exemplo:**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## Utilitários base de plugins {#plugin-base-utilities}

O core fornece abstrações base para criar plugins do Kysera, reduzindo boilerplate e garantindo comportamento consistente em todo o ecossistema de plugins.

### BasePluginOptions {#basepluginoptions}

Opções comuns compartilhadas por todos os plugins do Kysera.

```typescript
import type { BasePluginOptions, BasePluginOptionsWithPrimaryKey } from '@kysera/core'

// Define plugin-specific options by extending base options
interface MyPluginOptions extends BasePluginOptions {
  customOption: string
  anotherOption?: number
}

// With primary key support
interface AuditPluginOptions extends BasePluginOptionsWithPrimaryKey {
  auditTable?: string
  captureOldValues?: boolean
}
```

**Interface BasePluginOptions:**

```typescript
interface BasePluginOptions extends TableFilterConfig {
  /** Logger for plugin operations. @default silentLogger */
  logger?: KyseraLogger
  /** Tables to apply plugin to (whitelist) */
  tables?: string[]
  /** Tables to exclude from plugin processing */
  excludeTables?: string[]
}

interface BasePluginOptionsWithPrimaryKey extends BasePluginOptions {
  /** Primary key column name. @default 'id' */
  primaryKeyColumn?: string
}
```

### createPluginConfig() {#createpluginconfig}

Cria uma configuração de plugin resolvida com os padrões aplicados.

```typescript standalone
import { createPluginConfig, type BasePluginOptionsWithPrimaryKey } from '@kysera/core'
import { softDeletePlugin } from '@kysera/soft-delete'

interface SoftDeleteOptions extends BasePluginOptionsWithPrimaryKey {
  deletedAtColumn?: string
}

function configureSoftDelete(options: SoftDeleteOptions = {}) {
  const config = createPluginConfig('soft-delete', options)
  config.logger.debug('Initializing soft-delete plugin')
  // Keep the resolved table selection and primary key (default: id).
  return softDeletePlugin({ ...options, primaryKeyColumn: config.primaryKeyColumn })
}
```

**Retorna:**

```typescript
interface ResolvedPluginConfig {
  readonly name: string
  readonly logger: KyseraLogger
  readonly tables: string[] | undefined
  readonly excludeTables: string[]
  readonly primaryKeyColumn: string
}
```

### shouldApplyToTable() {#shouldapplytotable}

Verifica se um plugin deve processar uma determinada tabela, respeitando a configuração de lista de permissões/bloqueios (whitelist/blacklist). Use esta função em vez de implementar manualmente a filtragem de tabelas em plugins personalizados.

<!-- doc-snippet: skip -->
```typescript
function shouldApplyToTable(tableName: string, config: TableFilterConfig): boolean

interface TableFilterConfig {
  /** Tables to apply to (whitelist). When non-empty, takes precedence over excludeTables */
  tables?: string[]
  /** Tables to exclude (blacklist). Only consulted when no whitelist is set */
  excludeTables?: string[]
}
```

**Regras:** uma lista de permissões `tables` não vazia tem prioridade (apenas as tabelas listadas correspondem, `excludeTables` é ignorado); caso contrário, uma lista de bloqueios `excludeTables` não vazia rejeita suas entradas; sem nenhuma definida (ou com arrays vazios), todas as tabelas correspondem.

**Exemplo:**

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { shouldApplyToTable, type TableFilterConfig } from '@kysera/core'

const config: TableFilterConfig = { excludeTables: ['migrations', 'audit_logs'] }

shouldApplyToTable('users', config)      // true
shouldApplyToTable('migrations', config) // false

const logPlugin: Plugin = {
  name: 'query-log',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (shouldApplyToTable(context.table, config)) console.log(context.operation, context.table)
    return qb
  }
}
```

Como `BasePluginOptions` estende `TableFilterConfig`, o objeto de configuração produzido por `createPluginConfig()` pode ser passado diretamente.

### createPluginMetadata() {#createpluginmetadata}

Cria metadados de plugin com padrões opcionais.

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**Retorna:**

```typescript
interface PluginMetadata {
  name: string
  version: string
  dependencies?: readonly string[]
  priority?: number
  conflictsWith?: readonly string[]
}
```

### PLUGIN_PRIORITIES {#plugin_priorities}

Valores de prioridade recomendados para diferentes tipos de plugins. Prioridade maior = executa primeiro.

```typescript standalone
import { PLUGIN_PRIORITIES, type PluginPriority } from '@kysera/core'

const priorities = {
  CONTEXT: 1100,   // Schema routing, request scoping - run before security
  SECURITY: 1000,  // RLS, auth filters - run first among enforcement tiers
  FILTER: 500,     // Soft delete, tenant isolation
  TRANSFORM: 100,  // Timestamps, data transformation
  AUDIT: 50,       // Audit logging, change tracking
  DEFAULT: 0,      // Default priority
  DEBUG: -100      // Query logging, profiling - run last
} satisfies Record<keyof typeof PLUGIN_PRIORITIES, PluginPriority>
```

**Ordem de execução:**

1. **CONTEXT (1100)** - Roteamento de schema, escopo de requisição (por exemplo, `schemaPlugin` de `@kysera/executor`) — executa antes da segurança para que plugins de segurança possam ler o contexto resolvido (como `metadata.__resolvedSchema`)
2. **SECURITY (1000)** - RLS, filtros de autenticação
3. **FILTER (500)** - Soft delete, isolamento de tenant
4. **TRANSFORM (100)** - Timestamps, transformação de dados
5. **AUDIT (50)** - Log de auditoria, rastreamento de alterações
6. **DEFAULT (0)** - Plugins sem prioridade explícita
7. **DEBUG (-100)** - Log de consultas, profiling

**Exemplo:**

```typescript standalone
import { PLUGIN_PRIORITIES, createPluginMetadata } from '@kysera/core'

// Security plugin - runs first
const rlsMetadata = createPluginMetadata('rls', '1.0.0', {
  priority: PLUGIN_PRIORITIES.SECURITY
})

// Audit plugin - runs after transforms
const auditMetadata = createPluginMetadata('audit', '1.0.0', {
  priority: PLUGIN_PRIORITIES.AUDIT
})
```

## Guia de migração {#migration-guide}

Se você estiver atualizando de uma versão anterior em que esses utilitários estavam em `@kysera/core`:

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
