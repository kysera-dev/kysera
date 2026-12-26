---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "Referência da API do plugin de log de auditoria"
slug: "/pt-br/docs/api/audit"
locale: "pt-br"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

Plugin de log de auditoria para Kysera - Rastreie automaticamente todas as alterações no banco de dados com registros de auditoria completos.

## Instalação {#installation}

```bash
npm install @kysera/audit
```

## Visão Geral {#overview}

| Métrica                    | Valor                                                                             |
| -------------------------- | --------------------------------------------------------------------------------- |
| **Tamanho do Bundle**      | ~8 KB (minificado)                                                                |
| **Dependências**           | @kysera/core                                                                      |
| **Peer Dependencies**      | @kysera/executor, kysely >=0.29.0, @kysera/repository (opcional), zod (opcional)  |

## Exportações {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { auditPlugin } from './index'

// Deprecated aliases — each simply calls auditPlugin(), which auto-detects the dialect
/** @deprecated Use auditPlugin() instead */
export { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite }

// Types
export type {
  AuditOptions,
  AuditLogEntry,
  AuditFilters,
  AuditRepositoryExtensions,
  ParsedAuditLogEntry,
  AuditPaginationOptions,
  AuditTimestamp
}

// Schema (optional, requires Zod)
export { AuditOptionsSchema, type AuditOptionsSchemaType } from './schema'
```

| Exportação | Finalidade |
| --- | --- |
| `AuditTimestamp` | O timestamp de auditoria pode ser um Date ou uma string |

## auditPlugin {#auditplugin}

Cria uma instância do plugin de log de auditoria.

<!-- doc-snippet: skip -->
```typescript
function auditPlugin(options?: AuditOptions): Plugin
```

### AuditOptions {#auditoptions}

```typescript
interface AuditOptions {
  /**
   * Name of the audit log table
   * @default 'audit_logs'
   */
  auditTable?: string

  /**
   * Name of the primary key column in tracked tables
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Capture old values on UPDATE/DELETE
   * The pre-mutation fetch reads the row via the raw db (v0.10+) and goes
   * through @kysera/core's per-operation row cache, so it is shared with
   * other plugins guarding the same call (e.g. RLS's policy fetch) — one
   * SELECT per operation instead of one per plugin
   * @default true
   */
  captureOldValues?: boolean

  /**
   * Capture new values on INSERT/UPDATE
   * @default true
   */
  captureNewValues?: boolean

  /**
   * Skip audit for system operations (migrations, seeds)
   * @default false
   */
  skipSystemOperations?: boolean

  /**
   * List of tables to audit (whitelist)
   * If not specified, all tables except excludeTables will be audited
   */
  tables?: string[]

  /**
   * List of tables to exclude from auditing (blacklist)
   */
  excludeTables?: string[]

  /**
   * Function to get the current user ID
   */
  getUserId?: () => string | null

  /**
   * Function to get the timestamp for audit entries.
   * By default the plugin stores formatTimestampForDb(new Date(), dialect) —
   * ISO 8601 for PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL.
   * A returned Date is formatted the same way; a returned string is stored as-is.
   */
  getTimestamp?: () => Date | string

  /**
   * Function to get additional metadata for audit entries
   */
  metadata?: () => Record<string, unknown>

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### Exemplos de Configuração {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { auditPlugin } from '@kysera/audit'

// Basic setup
const plugin = auditPlugin({
  getUserId: () => currentUser?.id
})

// Full setup with metadata
const plugin = auditPlugin({
  getUserId: () => currentUser?.id,
  captureOldValues: true,
  captureNewValues: true,
  metadata: () => ({
    ip: request.ip,
    userAgent: request.headers['user-agent'],
    requestId: request.id,
    sessionId: session?.id
  }),
  excludeTables: ['sessions', 'audit_logs']
})

// UUID primary keys
const plugin = auditPlugin({
  primaryKeyColumn: 'uuid',
  getUserId: () => currentUser?.uuid
})

// Only specific tables
const plugin = auditPlugin({
  tables: ['users', 'orders', 'payments'],
  getUserId: () => currentUser?.id
})

// Custom audit table name
const plugin = auditPlugin({
  auditTable: 'change_history',
  getUserId: () => currentUser?.id
})
```

## Métodos de Repositório {#repository-methods}

Quando um repositório é estendido pelo plugin de auditoria, os seguintes métodos são adicionados:

### Interface AuditRepositoryExtensions {#auditrepositoryextensions-interface}

```typescript
interface AuditRepositoryExtensions<T> {
  /**
   * Get change history for an entity
   * Returns parsed entries with old_values/new_values as objects
   */
  getAuditHistory(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Alias for getAuditHistory
   */
  getAuditLogs(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Get a specific audit log entry by ID (raw, unparsed)
   */
  getAuditLog(auditId: number): Promise<AuditLogEntry | null>

  /**
   * Get all audit logs for this table with optional filters
   * Returns parsed entries with old_values/new_values as objects
   */
  getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>

  /**
   * Get all changes made by a specific user
   * Returns parsed entries with old_values/new_values as objects
   */
  getUserChanges(
    userId: string,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Restore entity to a previous state from an audit log
   */
  restoreFromAudit(auditId: number): Promise<T>
}
```

### getAuditHistory {#getaudithistory}

Obtém o histórico de alterações de uma entidade específica.

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parâmetros:**

- `entityId` - Chave primária da entidade
- `options.limit` - Número máximo de registros
- `options.offset` - Número de registros a pular

**Retorna:** Array de entradas de log de auditoria analisadas, das mais recentes para as mais antigas. Os campos `old_values`, `new_values` e `metadata` aceitam texto JSON ou objetos decodificados pelo driver.

**Exemplo:**

<!-- doc-snippet: skip -->
```typescript
// Get full history
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Access changes - values are already parsed (no JSON.parse needed)
history.forEach(entry => {
  console.log(`${entry.operation} by ${entry.changed_by} at ${entry.changed_at}`)
  if (entry.old_values) {
    console.log('Before:', entry.old_values) // Already an object
  }
  if (entry.new_values) {
    console.log('After:', entry.new_values) // Already an object
  }
})
```

### getAuditLogs {#getauditlogs}

Alias para `getAuditHistory`.

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

Obtém uma entrada específica do log de auditoria.

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**Parâmetros:**

- `auditId` - ID da entrada do log de auditoria

**Retorna:** A entrada do log de auditoria ou null

**Exemplo:**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

Obtém todos os logs de auditoria da tabela com filtros opcionais.

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**Parâmetros:**

- `filters` - Filtros opcionais para a consulta

**Retorna:** Array de entradas de log de auditoria analisadas que correspondem aos filtros

**Exemplo:**

```typescript
// Get all audit logs for the users table
const allLogs = await userRepo.getTableAuditLogs()

// Filter by operation type
const insertLogs = await userRepo.getTableAuditLogs({
  operation: 'INSERT'
})

// Filter by date range
const recentLogs = await userRepo.getTableAuditLogs({
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-01-31')
})

// Filter by user
const userLogs = await userRepo.getTableAuditLogs({
  userId: 'user-123'
})

// Combine multiple filters with pagination
const filteredLogs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  userId: 'admin',
  limit: 50,
  offset: 0
})
```

### getUserChanges {#getuserchanges}

Obtém todas as alterações feitas por um usuário específico nesta tabela.

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parâmetros:**

- `userId` - ID do usuário cujas alterações devem ser recuperadas (string)
- `options.limit` - Número máximo de registros
- `options.offset` - Número de registros a pular

**Retorna:** Array de entradas de log de auditoria analisadas do usuário

**Exemplo:**

```typescript
// Get all changes made by a specific user
const userChanges = await userRepo.getUserChanges('admin-user-id')

// With pagination
const recentChanges = await userRepo.getUserChanges('admin-user-id', {
  limit: 20,
  offset: 0
})

// Review what a user changed
userChanges.forEach(entry => {
  console.log(`${entry.operation} on entity ${entry.entity_id}`)
  console.log(`At: ${entry.changed_at}`)
})
```

### restoreFromAudit {#restorefromaudit}

Restaura uma entidade para um estado anterior a partir de uma entrada do log de auditoria.

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**Parâmetros:**

- `auditId` - ID da entrada do log de auditoria a partir da qual restaurar

**Retorna:** A entidade restaurada

**Comportamento por tipo de operação:**

- Entradas `UPDATE` — a entidade é atualizada de volta para os `old_values` da entrada, revertendo a alteração. Isso funciona mesmo se a linha tiver sofrido soft delete após a atualização auditada. A restauração é executada por meio do método auditado `update()`, portanto uma nova entrada de auditoria é gravada para ela.
- Entradas `DELETE` — a entidade é recriada a partir de `old_values` por meio do método auditado `create()`, o que registra uma nova entrada INSERT.
- Entradas `INSERT` — não podem ser restauradas (a entidade já existe); lança `AuditRestoreError`.

**Exceções:**

- `NotFoundError` — não existe nenhuma entrada de log de auditoria com o ID informado
- `AuditMissingValuesError` — a entrada não possui `old_values` (ou não podem ser analisados)
- `AuditRestoreError` — entradas INSERT, chave primária ausente em `old_values`, ou um repositório sem o método `create`/`update` necessário

Todas as três classes de erro são exportadas de `@kysera/core`.

**Exemplo:**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

Estrutura das entradas do log de auditoria.

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: string | null // JSON string
  new_values: string | null // JSON string
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON string
}
```

`operation` é tipado como uma `string` simples (não há um tipo `AuditOperation` exportado); o plugin grava os valores convencionais `'INSERT'`, `'UPDATE'` e `'DELETE'`.

## AuditFilters {#auditfilters}

Filtros para consultar logs de auditoria.

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type ('INSERT', 'UPDATE', 'DELETE') */
  operation?: string
  /** Filter by user who made the change */
  userId?: string
  /** Filter changes from this date - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter changes until this date - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of entries to return */
  limit?: number
  /** Number of entries to skip */
  offset?: number
}
```

### ParsedAuditLogEntry {#parsedauditlogentry}

Os métodos de consulta (`getAuditHistory`, `getAuditLogs`, `getTableAuditLogs`, `getUserChanges`) retornam `ParsedAuditLogEntry[]`, em que `old_values`, `new_values` e `metadata` são objetos ou `null`, independentemente de o driver ter retornado texto JSON ou objetos decodificados.

```typescript
interface ParsedAuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: Record<string, unknown> | null  // Parsed from JSON
  new_values: Record<string, unknown> | null  // Parsed from JSON
  changed_by: string | null
  changed_at: Date | string
  metadata: Record<string, unknown> | null    // Parsed from JSON
}
```

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'

async function compareValues(repo: AuditRepositoryExtensions, userId: number) {
  const history = await repo.getAuditHistory(userId)
  // Values are already parsed. Never log private row contents.
  return history.map(entry => ({ before: entry.old_values, after: entry.new_values }))
}
```

**Observação** — `getAuditLog(auditId)` retorna a linha bruta. O tipo `AuditLogEntry` descreve as colunas de texto padrão. Drivers podem retornar objetos para colunas JSON nativas. Use os métodos de histórico para obter valores analisados de forma consistente.

### Serialização de BigInt e Date {#bigint-and-date-serialization}

`old_values` e `new_values` são armazenados como JSON. Valores que o JSON não consegue representar nativamente são gravados em um formato marcado e restaurados de forma transparente por `restoreFromAudit()`:

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

Na restauração, datas marcadas retornam como objetos `Date` e bigints marcados como valores `bigint` — em vez de degradarem para strings (Date) ou lançarem erro durante a serialização (BigInt).

## Registro Automático de Auditoria {#automatic-audit-logging}

O plugin registra alterações automaticamente para operações INSERT, UPDATE e DELETE:

### No INSERT {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### No UPDATE {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### No DELETE {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## Como Funciona {#how-it-works}

O plugin **não possui interceptador de consultas** — ele funciona inteiramente por meio do hook `extendRepository()`. Quando um repositório é criado, o plugin envolve seus métodos de mutação (`create`, `update`, `delete`, suas variantes em lote e os métodos de soft delete quando presentes), de modo que cada chamada capture os valores antigos/novos e grave uma entrada de auditoria:

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async update(id, input) {
      const oldValues = await repo.findById(id) // capture old values
      const result = await originalUpdate(id, input)
      await insertAuditEntry({
        operation: 'UPDATE',
        old_values: oldValues,
        new_values: result
      })
      return result
    }
    // create/delete/bulk methods are wrapped the same way
  }
}
```

Como o plugin envolve métodos de repositório em vez de interceptar consultas, mutações feitas diretamente pelo executor ou pela DAL (`executor.updateTable(...)`, consultas Kysely brutas) **não** são auditadas — apenas métodos de repositório são.

## Uso com Plugin Container {#usage-with-plugin-container}

```typescript standalone
import { createORM } from '@kysera/repository'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function auditChanges(db: Kysely<Database>, actor: () => string | null) {
  const orm = await createORM<Database>(db, [
    auditPlugin({ getUserId: actor, captureOldValues: true, captureNewValues: true })
  ])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  const users = base as typeof base & AuditRepositoryExtensions<Database['users']>
  const created = await users.create({ email: 'john@example.com', name: 'John' })
  await users.update(created.id, { name: 'John Smith' })
  await users.delete(created.id)
  return users.getAuditHistory(created.id)
}
```

## Plugins Específicos de Banco de Dados (Obsoletos) {#database-specific-plugins-deprecated}

:::warning{title="Obsoleto"}
Desde a v0.8.7, `auditPlugin()` detecta automaticamente o dialeto e formata os timestamps corretamente. Use `auditPlugin()` para todos os bancos de dados. `auditPluginPostgreSQL`, `auditPluginMySQL` e `auditPluginSQLite` são aliases finos que simplesmente chamam `auditPlugin()` — eles não contêm nenhum comportamento específico de dialeto por conta própria.
:::

```typescript
// Recommended: works with all databases
import { auditPlugin } from '@kysera/audit'

// @deprecated — aliases of auditPlugin(), kept for backwards compatibility
import { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite } from '@kysera/audit'

const orm = await createORM(db, [
  auditPluginPostgreSQL({
    getUserId: () => currentUser?.id
  })
])
```

## Esquema do Banco de Dados {#database-schema}

:::info{title="Criação automática de tabela"}
Durante o `onInit`, o plugin verifica `auditTable` (padrão `audit_logs`). Ele mantém tabelas existentes inalteradas. Para uma tabela ausente, ele cria uma chave primária inteira gerada (`GENERATED BY DEFAULT AS IDENTITY` no PostgreSQL, `AUTO_INCREMENT` no MySQL) e colunas `TEXT` para os campos de auditoria. Ele não cria índices secundários.

No MySQL, inicialize o plugin no banco de dados **antes de abrir uma transação**, ou crie a tabela em uma migração. DDL no MySQL confirma implicitamente escritas pendentes. A inicialização dentro de uma transação recusa criar uma tabela ausente e aceita uma existente.
:::

Use um destes esquemas de migração opcionais para colunas JSON nativas ou índices. Escolha um `auditTable` distinto se sua aplicação já possuir um esquema `audit_logs` diferente.

```sql
-- PostgreSQL
CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSONB,
  new_values JSONB,
  changed_by VARCHAR(255),
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSONB
);

-- Indexes for common queries
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at);

-- MySQL
CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSON,
  new_values JSON,
  changed_by VARCHAR(255),
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSON
);

-- SQLite
CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  old_values TEXT,
  new_values TEXT,
  changed_by TEXT,
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata TEXT
);
```

## Suporte a Transações {#transaction-support}

Logs de auditoria são compatíveis com transações:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Entradas de Auditoria Atômicas (v0.9) {#atomic-audit-entries-v09}

Desde a v0.9, mutações no **executor raiz** (fora de qualquer transação) são reencaminhadas por meio de uma transação implícita, de modo que a mutação e sua entrada de auditoria sejam confirmadas ou revertidas juntas. Se o repositório não puder ser revinculado a uma transação (por exemplo, formatos de repositório customizados sem `withTransaction`), o plugin recorre a escritas sequenciais de melhor esforço — a mutação é confirmada primeiro e a entrada de auditoria é gravada em seguida. Dentro de uma transação explícita, ambas as escritas simplesmente participam dela e quem chama controla a atomicidade.

## Otimização de Operações em Lote {#bulk-operation-optimization}

O plugin de auditoria otimiza operações em lote:

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])

// Execution:
// 1 query to fetch old values (SELECT ... WHERE id IN (1, 2, 3))
// 1 query to update
// 1 query to insert audit logs (bulk insert)
```

## Tipos TypeScript {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

O pacote não exporta um tipo `AuditRepository` — em vez disso, componha a interface `AuditRepositoryExtensions<T>` com o tipo do seu repositório:

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'
import type { Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

type User = Database['users']
type AuditedUserRepo = Repository<User, Database> & AuditRepositoryExtensions<User>

function getHistory(users: AuditedUserRepo, id: number) {
  return users.getAuditHistory(id)
}
```

### AuditLogEntry {#auditlogentry-1}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string // 'INSERT' | 'UPDATE' | 'DELETE' by convention
  old_values: string | null
  new_values: string | null
  changed_by: string | null
  changed_at: string
  metadata: string | null
}
```

## Boas Práticas {#best-practices}

### 1. Excluir a Tabela de Auditoria do Rastreamento {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Incluir Contexto da Requisição {#2-include-request-context}

```typescript
auditPlugin({
  getUserId: () => currentUser?.id,
  metadata: () => ({
    ip: request.ip,
    sessionId: session.id,
    userAgent: request.headers['user-agent'],
    requestId: request.id
  })
})
```

### 3. Particionar Tabelas de Auditoria Grandes {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');

CREATE TABLE audit_logs_2024_q2 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-04-01') TO ('2024-07-01');
```

### 4. Arquivar Logs de Auditoria Antigos {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

### 5. Usar Índices para Consultas Comuns {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## Considerações de Desempenho {#performance-considerations}

### Gerenciamento de Memória {#memory-management}

- Valores antigos/novos são capturados por operação
- Use `captureOldValues: false` se não for necessário
- Use `captureNewValues: false` se não for necessário

### Otimização de Consultas {#query-optimization}

- Operações em lote usam consultas únicas para valores antigos
- Entradas de auditoria são inseridas em lote
- Índices em `(table_name, entity_id)` são essenciais

### Crescimento de Armazenamento {#storage-growth}

- Logs de auditoria crescem a cada alteração
- Planeje o arquivamento ou particionamento
- Considere políticas de TTL para entradas antigas

## Combinando com Outros Plugins {#combining-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Auto timestamps
  softDeletePlugin(), // Soft delete (audited)
  auditPlugin({
    // Comprehensive audit
    getUserId: () => currentUser?.id,
    excludeTables: ['audit_logs']
  })
])

// All plugins work together:
// - Soft delete creates audit entry
// - Timestamps are included in audit values
```

### Cobertura de Soft Delete {#soft-delete-coverage}

Quando o plugin de soft delete está instalado junto com o de auditoria, seus métodos também são auditados:

- `softDelete()` e `restore()` (além de `softDeleteMany()` / `restoreMany()`) são registrados como entradas `UPDATE` — são transições de estado na coluna `deleted_at`
- `hardDelete()` e `hardDeleteMany()` são registrados como entradas `DELETE`
- Os valores antigos são buscados por meio de um executor com escopo `includeDeleted`, de modo que as entradas fiquem completas mesmo quando a linha de destino já tiver sofrido soft delete (por exemplo, um `restore()` ou `hardDelete()` de uma linha invisível)

## Validação de Schema (Opcional) {#schema-validation-optional}

O plugin de auditoria fornece schemas Zod opcionais para validação de configuração. Isso é útil para ferramentas de CLI, análise de arquivos de configuração e validação em tempo de execução.

:::info{title="Exportação Separada"}
Os schemas são exportados de `@kysera/audit/schema` para manter o Zod como uma dependência opcional. A exportação principal `@kysera/audit` funciona sem o Zod instalado.
:::

### AuditOptionsSchema {#auditoptionsschema}

Schema Zod para validar a configuração `AuditOptions`.

```typescript standalone
import { AuditOptionsSchema } from '@kysera/audit/schema'

// Validate configuration
const result = AuditOptionsSchema.safeParse({
  auditTable: 'audit_logs',
  captureOldValues: true,
  captureNewValues: true,
  excludeTables: ['migrations', 'sessions']
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Campos do Schema {#schema-fields}

```typescript
const AuditOptionsSchema = z.object({
  auditTable: z.string().optional(),
  primaryKeyColumn: z.string().optional(),
  captureOldValues: z.boolean().optional(),
  captureNewValues: z.boolean().optional(),
  skipSystemOperations: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getUserId: z.function().optional(),
  getTimestamp: z.function().optional(),
  metadata: z.function().optional()
})
```

### Inferência de Tipos {#type-inference}

```typescript standalone
import { AuditOptionsSchema, type AuditOptionsSchemaType } from '@kysera/audit/schema'

// Type inferred from schema
type Options = AuditOptionsSchemaType

// Same as AuditOptions interface
const config: Options = {
  auditTable: 'change_history',
  captureOldValues: true
}
```

## Veja Também {#see-also}

- [Guia do Plugin de Auditoria](/pt-br/docs/plugins/audit)
- [@kysera/repository](/pt-br/docs/api/repository)
- [@kysera/soft-delete](/pt-br/docs/api/soft-delete)
