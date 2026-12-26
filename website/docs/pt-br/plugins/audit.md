---
title: "Auditoria"
description: "Plugin de log de auditoria para Kysera"
slug: "/pt-br/docs/plugins/audit"
locale: "pt-br"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# Plugin de Auditoria {#audit-plugin}

Rastreie automaticamente alterações no banco de dados com um registro de auditoria abrangente. Este é um **plugin de nível de repositório**: ele funciona envolvendo os métodos de mutação do repositório via `extendRepository()` e não possui interceptador de consultas — apenas mutações feitas por meio de repositórios são auditadas.

## Instalação {#installation}

```bash
npm install @kysera/audit
```

## Uso Básico {#basic-usage}

### Com o Padrão Repository {#with-repository-pattern}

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

### Escritas Diretas no Executor NÃO São Auditadas {#direct-executor-writes-are-not-audited}

O plugin não possui o hook `interceptQuery` — a auditoria ocorre apenas nos wrappers dos métodos do repositório. Uma escrita emitida diretamente no executor (ou a partir de uma mutação DAL) executa normalmente, mas **não produz nenhum registro no log de auditoria**. Isso acontece de forma silenciosa: nada falha, a linha simplesmente nunca aparece na trilha de auditoria.

```typescript
import { createExecutor } from '@kysera/executor'
import { auditPlugin } from '@kysera/audit'

const executor = await createExecutor(db, [
  auditPlugin({
    getUserId: () => currentUser?.id || null
  })
])

// Executes fine — but NO audit entry is written (silent audit-trail loss)
const user = await executor
  .insertInto('users')
  .values({ email: 'john@example.com', name: 'John' })
  .returningAll()
  .executeTakeFirst()
```

:::warning
Se uma trilha de auditoria completa for importante, direcione **toda mutação** por meio de um repositório e mantenha o uso direto do executor/DAL apenas para leituras.
:::

## Configuração {#configuration}

```typescript
interface AuditOptions {
  auditTable?: string // Default: 'audit_logs'
  primaryKeyColumn?: string // Default: 'id'
  captureOldValues?: boolean // Default: true
  captureNewValues?: boolean // Default: true
  skipSystemOperations?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getUserId?: () => string | null
  getTimestamp?: () => Date | string
  metadata?: () => Record<string, unknown> // Custom metadata
  logger?: KyseraLogger
}
```

### Exemplos de Configuração {#configuration-examples}

```typescript standalone
import { auditPlugin } from '@kysera/audit'

interface RequestInfo { userId: string; requestId: string; ip: string; userAgent: string }

function auditOptions(current: () => RequestInfo | undefined) {
  const getUserId = () => current()?.userId ?? null
  return {
    basic: auditPlugin({ getUserId }),
    detailed: auditPlugin({
      getUserId,
      captureOldValues: true,
      captureNewValues: true,
      metadata: () => ({
        ip: current()?.ip,
        userAgent: current()?.userAgent,
        requestId: current()?.requestId
      }),
      excludeTables: ['sessions', 'audit_logs']
    }),
    uuid: auditPlugin({ primaryKeyColumn: 'uuid', getUserId })
  }
}
```

## Estrutura do Log de Auditoria {#audit-log-structure}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: 'INSERT' | 'UPDATE' | 'DELETE'
  old_values: string | null // JSON
  new_values: string | null // JSON
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON
}
```

## Métodos Adicionados {#added-methods}

| Método                                | Descrição                                         | Retorno                  |
| ------------------------------------- | ------------------------------------------------- | ------------------------ |
| `getAuditHistory(entityId, options?)` | Obtém o histórico de alterações de uma entidade   | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | Alias para `getAuditHistory`                      | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | Obtém uma entrada específica do log (bruta)       | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | Consulta logs de auditoria da tabela com filtros  | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | Alterações feitas por um usuário nesta tabela     | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | Restaura a entidade para o estado anterior        | `T`                      |

:::info{title="Analisado vs. Bruto"}
Os métodos de histórico retornam `ParsedAuditLogEntry[]`. Eles aceitam tanto texto JSON quanto objetos decodificados pelo driver do banco de dados. `restoreFromAudit()` revive datas marcadas e inteiros grandes em qualquer um dos formatos. `getAuditLog()` retorna a linha bruta, com strings para as colunas de texto padrão ou valores específicos do driver para colunas JSON nativas.
:::

## Consultando Logs de Auditoria {#querying-audit-logs}

<!-- doc-snippet: skip -->
```typescript
// Get history for specific entity
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Get specific audit entry
const entry = await userRepo.getAuditLog(auditLogId)

// Values are already parsed from JSON -- no JSON.parse needed
console.log(history[0].old_values) // Record<string, unknown> | null
console.log(history[0].new_values) // Record<string, unknown> | null
```

### Consultas em Toda a Tabela {#table-wide-queries}

```typescript
// Query audit logs across the entire table with filters
const logs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  startDate: new Date('2025-01-01'),
  endDate: new Date('2025-01-31'),
  limit: 100
})

// Filter by specific operations
const deletions = await userRepo.getTableAuditLogs({
  operation: 'DELETE',
  limit: 50
})
```

### Rastreamento de Atividade do Usuário {#user-activity-tracking}

```typescript
// Get changes made by a specific user to THIS repository's table
// (scoped with WHERE table_name = 'users' — query each repo for cross-table activity)
const userActivity = await userRepo.getUserChanges('admin-123', {
  limit: 100,
  offset: 0
})

// Track what a user modified
for (const change of userActivity) {
  console.log(`${change.operation} on ${change.entity_id} at ${change.changed_at}`)
}
```

### Tipos de Filtro {#filter-types}

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type */
  operation?: 'INSERT' | 'UPDATE' | 'DELETE'
  /** Filter by user ID (changed_by field) */
  userId?: string
  /** Filter by start date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter by end date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of records to return */
  limit?: number
  /** Number of records to skip */
  offset?: number
}
```

## Restaurando a partir da Auditoria {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

O que acontece depende da operação registrada na entrada de auditoria:

| Operação da entrada | Comportamento da restauração                                           |
| ------------------- | ---------------------------------------------------------------------- |
| `UPDATE`            | Reverte a entidade para `old_values` por meio de uma atualização auditada. Funciona mesmo se a linha tiver sofrido soft-delete após a alteração auditada — a atualização é reenviada por meio de um executor com escopo `includeDeleted`. |
| `DELETE`            | Recria a entidade a partir de `old_values` por meio de uma criação auditada. |
| `INSERT`            | Lança `AuditRestoreError` — a entidade já existe; não há estado anterior para reverter. |

A restauração é executada pelo caminho auditado de criação/atualização, portanto produz uma nova entrada de auditoria e é atômica como qualquer outra mutação.

## Esquema do Banco de Dados {#database-schema}

Durante `onInit`, o plugin verifica `auditTable` (padrão `audit_logs`). Ele mantém tabelas existentes inalteradas. Para uma tabela ausente, ele cria uma chave primária inteira gerada (`GENERATED BY DEFAULT AS IDENTITY` no PostgreSQL, `AUTO_INCREMENT` no MySQL) e colunas `TEXT` para os campos de auditoria. Ele não cria índices secundários.

No MySQL, inicialize o plugin no banco de dados **antes de abrir uma transação**, ou crie a tabela em uma migração. DDL no MySQL confirma (commit) implicitamente escritas pendentes. A inicialização dentro de uma transação recusa criar uma tabela ausente e aceita uma existente.

Criar a tabela manualmente é opcional — faça isso quando quiser tipos nativos do banco de dados (por exemplo, `JSONB` no PostgreSQL) ou quando o seu sistema de migração deva ser o responsável pelo esquema:

```sql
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
```

## Suporte a Transações {#transaction-support}

Os logs de auditoria têm suporte a transações:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Atomicidade Fora de Transações Explícitas {#atomicity-outside-explicit-transactions}

Quando uma mutação é executada no **executor raiz** (sem transação aberta), o plugin a reenvia dentro de uma transação implícita com toda a cadeia de plugins reaplicada, para que a mutação e sua entrada de auditoria sejam confirmadas ou revertidas **juntas**.

- **Dentro de uma transação explícita**: o chamador já controla a atomicidade — a mutação e a entrada de auditoria são gravadas na mesma transação.
- **Transação implícita indisponível** (por exemplo, o repositório não pode ser reconstruído em uma transação): o plugin recorre ao registro sequencial de melhor esforço — mutação primeiro, entrada de auditoria depois.

## Otimização de Operações em Lote {#bulk-operation-optimization}

:::tip{title="Otimizações de Desempenho (v0.7.3)"}
O plugin de auditoria inclui otimizações significativas de desempenho para operações em lote, alcançando execução **~100x mais rápida** para lotes grandes em comparação com implementações ingênuas.
:::

O plugin de auditoria otimiza operações em lote usando INSERT em lote para todas as entradas de auditoria:

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])
// 1 query to fetch old values
// 1 query to update
// 1 query to insert audit logs (batch INSERT)
```

### Comparação de Desempenho {#performance-comparison}

| Abordagem      | 100 registros      | Contagem de Consultas   |
| -------------- | ------------------ | ----------------------- |
| **Antiga (N+1)** | 100 consultas INSERT | ~102 consultas        |
| **Nova (lote)**  | 1 INSERT em lote   | ~3 consultas            |
| **Melhoria**     | **~100x mais rápido** | **~97% menos consultas** |

### Métodos Otimizados {#optimized-methods}

O plugin de auditoria envolve os métodos em lote do repositório base com registro de auditoria em lote:

- `bulkCreate(inputs)` - INSERT em lote único para entradas de auditoria
- `bulkUpdate(updates)` - Busca em lote de valores antigos, INSERT de auditoria em lote
- `bulkDelete(ids)` - Verificação em lote pré-exclusão (também captura valores antigos), INSERT de auditoria em lote

:::warning{title="createMany / updateMany NÃO são auditados"}
`createMany()` e `updateMany()` são adicionados pelo **plugin de timestamps** e escrevem diretamente pelo executor — eles nunca passam pelos wrappers de auditoria, portanto não produzem entradas de auditoria. Para escritas em lote auditadas, use `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`.
:::

### Busca Compartilhada de Linhas com Outros Plugins (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

A busca de valores antigos para `update()`, `delete()` e `bulkUpdate()` é executada
por meio do **cache de linhas por operação** em `@kysera/core` e lê a linha
via db bruto (interceptação de plugins ignorada). Empilhado com `@kysera/rls`,
uma mutação protegida agora emite um único SELECT de pré-busca compartilhado — a captura
de valores antigos da auditoria e a verificação da política de valor do RLS reutilizam a mesma linha — em vez
de um SELECT por plugin. O cache tem escopo limitado a exatamente uma chamada de repositório
e nunca é reutilizado entre chamadas.

Como as entradas de auditoria só são gravadas quando a mutação realmente teve sucesso
(uma linha bem-sucedida correspondeu a toda restrição em nível de SQL — filtros RLS,
predicado de soft-delete — no momento da mutação), mudar a busca para o db bruto
não altera quais entradas são gravadas. Em janelas de condição de corrida check-then-act, os
`old_values` capturados passam a ser a pré-imagem verdadeira da linha em vez de
`null` quando filtrada.

### Cobertura de Operações de Soft-Delete {#soft-delete-operation-coverage}

Quando o plugin de soft-delete estende o mesmo repositório (ele executa primeiro — prioridade maior), o plugin de auditoria envolve seus métodos também:

| Método                                   | Auditado Como |
| ---------------------------------------- | ------------- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`      |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`      |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`      |

Os valores antigos para essas entradas são capturados por meio de um executor com escopo `includeDeleted`, para que linhas ocultas pelo filtro de soft-delete (um alvo de restauração ou exclusão definitiva) ainda possam ser lidas para a entrada de auditoria — todos os outros plugins (RLS, ...) permanecem ativos. Para `softDelete(id)` e `restore(id)`, essa busca também passa pelo cache de linhas por operação: a própria sonda de existência de `restore()` do soft-delete tem visibilidade idêntica e o reutiliza (um SELECT compartilhado em vez de dois).

## Plugins Específicos por Banco de Dados {#database-specific-plugins}

Para compatibilidade ideal, use o plugin de auditoria específico para o banco de dados:

:::info{title="Detecção Automática de Dialeto"}
Desde a v0.8.7, `auditPlugin()` detecta automaticamente o dialeto do banco de dados via `detectDialect()` de `@kysera/core` e formata timestamps adequadamente para cada banco de dados. As variantes específicas por dialeto estão descontinuadas.
:::

| Banco de Dados | Plugin                        | Observações                                           |
| -------------- | ----------------------------- | ----------------------------------------------------- |
| Todos          | `auditPlugin()`               | Detecta o dialeto automaticamente, formata timestamps corretamente |
| PostgreSQL     | ~~`auditPluginPostgreSQL()`~~ | **Descontinuado** — use `auditPlugin()`               |
| MySQL          | ~~`auditPluginMySQL()`~~      | **Descontinuado** — use `auditPlugin()`               |
| SQLite         | ~~`auditPluginSQLite()`~~     | **Descontinuado** — use `auditPlugin()`               |

### Uso Recomendado (Todos os Bancos de Dados) {#recommended-usage-all-databases}

```typescript
import { auditPlugin } from '@kysera/audit'

// Works with PostgreSQL, MySQL, SQLite — dialect auto-detected
const plugins = [
  auditPlugin({
    getUserId: () => getCurrentUserId()
  })
]

const executor = await createExecutor(db, plugins)
```

### Variantes Específicas por Banco de Dados Descontinuadas {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
Todos os plugins específicos por banco de dados usam atualmente a mesma implementação central com formatação de timestamp apropriada ao banco de dados. O `auditPlugin()` genérico também funciona em todos os bancos de dados. As variantes específicas por banco de dados são fornecidas para futuras otimizações e clareza explícita de tipos.
:::

## Boas Práticas {#best-practices}

### 1. Exclua a Tabela de Auditoria da Auditoria {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Inclua o Contexto da Requisição {#2-include-request-context}

```typescript
auditPlugin({
  getUserId: () => currentUser?.id,
  metadata: () => ({
    ip: request.ip,
    sessionId: session.id,
    userAgent: request.headers['user-agent']
  })
})
```

### 3. Particione Tabelas de Auditoria Grandes {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');
```

### 4. Arquive Logs de Auditoria Antigos {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

## Veja Também {#see-also}

- [Referência da API @kysera/audit](/pt-br/docs/api/audit)
- [Guia do Plugin de Timestamps](/pt-br/docs/plugins/timestamps)
