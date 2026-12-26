---
title: "Introdução"
description: "Repositórios type-safe, consultas funcionais e plugins para Kysely"
slug: "/pt-br/docs/introduction"
locale: "pt-br"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

Use repositórios para escritas validadas e consultas funcionais para leituras, compartilhando um único executor Kysely.

## O que é o Kysera? {#what-is-kysera}

O Kysera é construído sobre o [Kysely](https://kysely.dev). Você define os tipos das tabelas e escolhe quais repositórios, consultas e plugins usar. O Kysera deixa o rastreamento de entidades, o carregamento preguiçoso (lazy loading) e os limites de transação sob responsabilidade da aplicação.

- **Camada de Execução Unificada** (`@kysera/executor`) - Base para interceptação por plugins em todos os padrões de consulta
- **Padrão Repository** com design agnóstico à validação (Zod, Valibot, TypeBox ou nativo)
- **DAL Funcional** para consultas com inferência de tipos e transações baseadas em contexto
- **Sistema de Plugins** com interceptadores de consulta compartilhados e extensões específicas para repositórios, oferecendo soft delete, auditoria, timestamps e RLS
- **Utilitários de Infraestrutura** (health checks, retry, circuit breaker) como pacotes opcionais
- **Zero Dependências Externas** nos pacotes principais
- **TypeScript Completo** com suporte ao modo strict
- **Compatibilidade Multi-Runtime** - Node.js >=22.0.0, Bun >=1.0.0, Deno (experimental)

## Filosofia {#philosophy}

> "Comece pequeno, cresça conforme a necessidade, mantenha a transparência."

### Princípios fundamentais {#core-principles}

1. **Núcleo Mínimo, Tudo Opcional**
   - O núcleo contém apenas utilitários essenciais (~8KB): erros, paginação, tipos, logger
   - Infraestrutura (health, retry, shutdown) é um pacote separado e opcional
   - O padrão Repository é opcional
   - Todos os recursos são plugins opcionais
   - Arquitetura ESM compatível com tree-shaking

2. **Explícito em Vez de Implícito**
   - Cada operação é rastreável
   - Nenhuma propagação oculta de contexto
   - Os limites de transação são claros
   - Nenhum comportamento automático

3. **Design Agnóstico à Validação**
   - Use qualquer biblioteca de validação: Zod, Valibot, TypeBox ou nenhuma
   - Interface de adaptador `ValidationSchema` para independência de biblioteca
   - Compatibilidade retroativa com schemas Zod existentes

4. **Abordagem de API Dupla**
   - **Padrão Repository**: Operações CRUD com validação para acesso estruturado
   - **DAL Funcional**: Consultas com inferência de tipos e passagem de contexto para operações complexas

5. **Design Orientado à Produção**
   - Health checks via `@kysera/infra` (opcional)
   - Suporte a encerramento gracioso (graceful shutdown)
   - Lógica de circuit breaker e retry
   - Tratamento abrangente de erros

## Visão geral dos pacotes {#package-overview}

### Pacotes principais {#core-packages}

| Pacote                                           | Descrição                                                 | Tamanho |
| ------------------------------------------------ | --------------------------------------------------------- | ------- |
| [@kysera/core](/pt-br/docs/api/core)             | Tratamento de erros, paginação, tipos, logger             | ~8KB    |
| [@kysera/executor](/pt-br/docs/api/executor)     | Camada de Execução Unificada (base para plugins)          | ~9KB    |
| [@kysera/repository](/pt-br/docs/api/repository) | Padrão Repository com adaptadores de validação            | ~22KB   |
| [@kysera/dal](/pt-br/docs/api/dal)               | Camada de Acesso a Dados Funcional (DAL)                  | ~4KB    |

### Pacotes de infraestrutura (opcionais) {#infrastructure-packages-opt-in}

| Pacote                                           | Descrição                                                       | Tamanho |
| ------------------------------------------------ | --------------------------------------------------------------- | ------- |
| [@kysera/dialects](/pt-br/docs/api/dialects)     | Adaptadores de banco de dados e introspecção de schema          | ~22KB   |
| [@kysera/infra](/pt-br/docs/api/infra)           | Health checks, retry, circuit breaker, shutdown                 | ~12KB   |
| [@kysera/debug](/pt-br/docs/api/debug)           | Logging de consultas, profiling, formatação SQL                 | ~5KB    |
| [@kysera/testing](/pt-br/docs/api/testing)       | Utilitários de teste (rollback de transação, factories)         | ~6KB    |
| [@kysera/migrations](/pt-br/docs/api/migrations) | Sistema de migrações com suporte a dry-run                      | ~14KB   |

### Plugins {#plugins}

| Pacote                                                 | Descrição                        | Tamanho |
| ------------------------------------------------------ | -------------------------------- | ------- |
| [@kysera/soft-delete](/pt-br/docs/plugins/soft-delete) | Plugin de soft delete            | ~4KB    |
| [@kysera/audit](/pt-br/docs/plugins/audit)             | Plugin de log de auditoria       | ~11KB   |
| [@kysera/timestamps](/pt-br/docs/plugins/timestamps)   | Plugin de timestamps automáticos | ~4KB    |
| [@kysera/rls](/pt-br/docs/plugins/rls)                 | Plugin de row-level security     | ~53KB   |

## Arquitetura {#architecture}

```
Layer 5: Plugins (@kysera/soft-delete, @kysera/audit, @kysera/timestamps, @kysera/rls)
         ↓
Layer 4: Data Access (@kysera/repository OR @kysera/dal - choose your style)
         ↓
Layer 3: Unified Execution (@kysera/executor - plugin interception foundation)
         ↓
Layer 2: Infrastructure (@kysera/infra, @kysera/debug, @kysera/testing - opt-in)
         ↓
Layer 1: Core Utilities (@kysera/core - minimal)
         ↓
Layer 0: Kysely Foundation (Direct usage, no wrapper)
```

## Exemplo rápido {#quick-example}

### Padrão Repository com plugins {#repository-pattern-with-plugins}

```typescript
import { Kysely, PostgresDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

// Define schema
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}

// Create connection
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) })
})

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin(),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Keep the timestamp fields injected by the plugin during validation.
const userSchema = z.object({
  email: z.email(),
  name: z.string(),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>

// Use repository - plugins apply automatically
const user = await userRepo.create({ email: 'john@example.com', name: 'John' })
// created_at, updated_at set automatically by timestampsPlugin

await userRepo.softDelete(user.id)  // Sets deleted_at instead of hard delete
const activeUsers = await userRepo.findAll()  // Automatically excludes soft-deleted
```

### DAL funcional com plugins {#functional-dal-with-plugins}

```typescript
import { createQuery, createContext, withTransaction, type DbContext } from '@kysera/dal'

// Define queries
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Create context with executor (plugins apply automatically)
const ctx = createContext(executor)

// Queries automatically filtered by soft-delete plugin
const visibleUser = await getUser(ctx, 1)  // undefined if missing or soft-deleted
const users = await listActiveUsers(ctx)  // Excludes soft-deleted records

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  const user = await getUser(txCtx, 1)
  // All queries in transaction have plugin filters
})
```

## Requisitos {#requirements}

- **Runtime**: Node.js >=22.0.0, Bun >=1.0.0 ou Deno (experimental)
- **TypeScript**: ^6.0.3 (recomendado para melhor inferência de tipos)
- **Kysely**: >=0.29.0 (peer dependency)
- **Validação em repositórios** é opcional. Use Zod ^4.3.6, Valibot, TypeBox ou um adaptador customizado. `@kysera/migrations` requer Zod ^4.3.6.
- **Sistema de Módulos**: Somente ESM (sem CommonJS)

## Suporte a bancos de dados {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## Próximos passos {#next-steps}

- [Primeiros Passos](/pt-br/docs/getting-started) - Guia rápido de configuração em 5 minutos
- [Conceitos Fundamentais](/pt-br/docs/core-concepts/overview) - Entenda a arquitetura
- [Referência da API](/pt-br/docs/api/overview) - Navegue por todos os pacotes
- [CLI](/pt-br/docs/cli/overview) - Inicialize um projeto e execute migrações
