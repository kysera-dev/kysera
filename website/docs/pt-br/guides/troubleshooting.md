---
title: "Solução de Problemas e Perguntas Frequentes"
description: "Problemas comuns, soluções e perguntas frequentes para o Kysera"
slug: "/pt-br/docs/guides/troubleshooting"
locale: "pt-br"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# Solução de Problemas e Perguntas Frequentes {#troubleshooting-faq}

Este guia aborda problemas comuns que você pode encontrar ao usar o Kysera e apresenta soluções e alternativas.

## Solução de Problemas {#troubleshooting}

### Erros Comuns {#common-errors}

#### "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**Causa:** O Microsoft SQL Server exige uma cláusula `ORDER BY` ao usar paginação por offset.

**Solução:** Sempre inclua `.orderBy()` antes de chamar os métodos de paginação:

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

Ao usar auxiliares de paginação:

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### Erros de "Invalid pagination cursor" {#invalid-pagination-cursor-errors}

**Causa:** O cursor pertence a uma consulta diferente ou foi corrompido/adulterado.

**Solução:** Garanta que o cursor corresponda às colunas especificadas em `orderBy`:

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**Importante:** Cursores são específicos de cada consulta e não podem ser reutilizados entre consultas ou ordens de colunas diferentes.

---

#### "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**Causa:** Dependência ausente. O pacote executor é necessário para o funcionamento dos plugins.

**Solução:** Instale o pacote executor:

```bash
pnpm add @kysera/executor
```

Garanta que todos os pacotes estejam atualizados:

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### Plugin não está interceptando consultas {#plugin-not-intercepting-queries}

**Causa:** Uso da instância bruta do Kysely em vez do executor.

**Solução:** Crie e utilize um executor com seus plugins:

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

Para o padrão Repository:

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

Para o padrão DAL:

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### Erros de tipo com código específico de dialeto {#type-errors-with-dialect-specific-code}

**Causa:** O tratamento de valores booleanos e tipos de dados varia entre bancos de dados.

**Solução:** Use valores ou utilitários específicos do dialeto:

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### Tempo limite de conexão esgotado com MSSQL {#connection-timeout-with-mssql}

**Causa:** O banco de dados não existe, a string de conexão está incorreta ou há problemas de rede.

**Solução:** Verifique sua configuração do Tedious e se o banco de dados existe:

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

Crie o banco de dados caso ele não exista:

```sql
CREATE DATABASE kysera_test;
```

---

### Problemas de Desempenho {#performance-issues}

#### Paginação por offset lenta em conjuntos de dados grandes {#slow-offset-pagination-on-large-datasets}

**Problema:** A paginação por offset fica mais lenta conforme o offset aumenta, pois o banco de dados precisa varrer e pular registros.

**Solução:** Use paginação baseada em cursor para grandes conjuntos de dados:

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**Benchmark:** A paginação por cursor mantém um tempo de consulta de ~1-2ms independentemente da posição, enquanto a paginação por offset pode degradar para 100ms+ em offsets grandes.

---

#### Problemas de memória com conjuntos de resultados grandes {#memory-issues-with-large-result-sets}

**Problema:** Carregar milhares de linhas na memória causa erros de falta de memória (out-of-memory).

**Solução:** Use o streaming nativo do Kysely ou limite o tamanho das páginas:

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**Nota:** O Kysera não fornece um utilitário `executeStream` separado. Use o método nativo `.stream()` do Kysely diretamente para fazer streaming de grandes conjuntos de dados.

---

#### Consultas lentas com plugins {#slow-queries-with-plugins}

**Problema:** Múltiplos plugins encadeados deixam as consultas mais lentas.

**Solução:** A ordem de execução dos plugins é fixada por `priority` (o maior executa primeiro: RLS 1000 → soft-delete 500 → timestamps 100 → audit 50) — a ordem do array que você passa não importa. Otimize fazendo o seguinte:

1. Usando índices de banco de dados nas colunas filtradas pelos plugins
2. Fazendo profiling com `withDebug` de `@kysera/debug`

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## Perguntas Frequentes (FAQ) {#faq}

### Perguntas Gerais {#general-questions}

#### P: Posso usar o Kysera sem o executor? {#q-can-i-use-kysera-without-the-executor}

**R:** Sim, mas os plugins não vão interceptar as consultas. Os utilitários principais (paginação, parsing de erros, logging) funcionam com o Kysely puro:

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

Para funcionalidade completa dos plugins (soft-delete, RLS, audit, etc.), use `createExecutor()`.

---

#### P: Quais bancos de dados são suportados? {#q-which-databases-are-supported}

**R:** O Kysera suporta todos os bancos de dados suportados pelo Kysely:

| Banco de Dados     | Testado | Observações                           |
| ------------------ | ------- | ------------------------------------- |
| PostgreSQL         | ✅      | Alvo principal de desenvolvimento     |
| MySQL              | ✅      | Suporte completo                      |
| SQLite             | ✅      | Valores booleanos usam 1/0            |
| MSSQL (SQL Server) | ✅      | Requer ORDER BY para OFFSET           |
| PlanetScale        | ⚠️      | Compatível com MySQL                  |
| CockroachDB        | ⚠️      | Compatível com PostgreSQL             |
| Oracle             | ❓      | Não testado, deve funcionar via Kysely |

---

#### P: Como lidar com diferentes tipos booleanos entre bancos de dados? {#q-how-do-i-handle-different-boolean-types-across-databases}

**R:** Use valores específicos do dialeto ou crie utilitários de abstração:

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### P: Posso usar múltiplos plugins juntos? {#q-can-i-use-multiple-plugins-together}

**R:** Sim, passe um array para `createExecutor()`:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

Observe que `timestampsPlugin` e `auditPlugin` funcionam apenas por meio de `extendRepository` — eles não fazem nada em consultas diretas do executor ou DAL. Para obter timestamps automáticos e registro de auditoria, use `createORM()` e repositórios criados com `orm.createRepository()`.

A ordem no array não importa: a ordem de execução é resolvida a partir da `priority` de cada plugin (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50).

---

#### P: Como executo testes contra múltiplos bancos de dados? {#q-how-do-i-run-tests-against-multiple-databases}

Execute estes comandos na raiz do repositório do Kysera com uma engine Docker local e o Compose. A prévia lista os passos sem contatar o Docker.

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

O script `test:docker` invoca `xec test-docker`. Ele inicia um projeto descartável de PostgreSQL e MySQL, aguarda a prontidão, executa a suíte serializada e faz a limpeza. A opção `--mssql` adiciona o SQL Server experimental.
Veja [Configuração do Docker](/pt-br/docs/guides/multi-database#docker-setup) para detalhes.

Para serviços de teste dedicados já existentes, defina primeiro seus hosts e portas.
Use `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db`
para selecionar o PostgreSQL e desativar a descoberta dos outros serviços de rede.
Uma flag não definida pode disparar uma sondagem de porta local.

Em uma suíte de aplicação separada, use flags explícitas de habilitação (opt-in) para cada serviço.

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### P: Qual é o tamanho máximo de página? {#q-whats-the-maximum-page-size}

**R:** O máximo é de **10.000 itens por página**. Limites maiores são limitados internamente — o teto é privado ao módulo, portanto não pode ser importado ou configurado:

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**Por que esse limite?**

- Evita problemas acidentais de memória
- Protege o banco de dados contra consultas custosas
- Incentiva a paginação por cursor para grandes conjuntos de dados

**Para sobrescrever (não recomendado):**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Perguntas sobre Repository e DAL {#repository--dal-questions}

#### P: Devo usar Repository ou DAL? {#q-should-i-use-repository-or-dal}

**R:** Use ambos juntos (padrão CQRS-lite):

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**Use Repository quando:**
- Operações CRUD
- Validação com Zod for necessária
- Mutações com segurança de tipos
- Trabalho com entidades únicas

**Use DAL quando:**
- Joins complexos
- Agregações
- Consultas personalizadas
- Operações somente leitura

---

#### P: Como compartilho plugins entre Repository e DAL? {#q-how-do-i-share-plugins-between-repository-and-dal}

**R:** O executor permite o compartilhamento de plugins:

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### P: Posso desativar plugins para consultas específicas? {#q-can-i-disable-plugins-for-specific-queries}

**R:** Sim — ignore todos os plugins usando a instância bruta do Kysely ou desative o comportamento de um único plugin com metadados por consulta:

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

Alternativamente, use metadados de plugin por consulta — o soft-delete ignora seu filtro quando `includeDeleted` está definido:

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### Perguntas sobre Plugins {#plugin-questions}

#### P: Como crio plugins personalizados? {#q-how-do-i-create-custom-plugins}

**R:** Implemente a interface `Plugin` de `@kysera/executor`:

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

Os plugins do Kysera interceptam **query builders** (`interceptQuery`), não as ASTs das consultas. Um hook `transformQuery` pertence à própria API `KyselyPlugin` do Kysely — se você precisar de transformações no nível da AST, escreva um plugin do Kysely e anexe-o com `db.withPlugin()`.

Veja os plugins existentes como exemplo:
- `@kysera/soft-delete` - Injeção simples de cláusula WHERE
- `@kysera/rls` - Filtragem baseada em tenant
- `@kysera/audit` - Métodos de extensão de Repository (registro de auditoria + restauração)

---

#### P: Os plugins funcionam com transações? {#q-do-plugins-work-with-transactions}

**R:** Sim, os plugins são preservados em transações:

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

Para Repository:

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## Recursos Adicionais {#additional-resources}

- [Conceitos Fundamentais](/pt-br/docs/core-concepts/overview)
- [Guia de Paginação](/pt-br/docs/guides/pagination)
- [Guia de Tratamento de Erros](/pt-br/docs/core-concepts/error-handling)
- [Desenvolvimento de Plugins](/pt-br/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**Ainda com problemas?** [Abra uma issue no GitHub](https://github.com/kysera-dev/kysera/issues/new) informando:
- Versão do Kysera (`@kysera/core`, `@kysera/executor`, etc.)
- Tipo e versão do banco de dados
- Código mínimo de reprodução
- Mensagens de erro e stack traces
