---
title: "Arquitetura"
description: "Entendendo o design arquitetural e os padrões do Kysera"
slug: "/pt-br/docs/core-concepts/architecture"
locale: "pt-br"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# Arquitetura {#architecture}


O Kysera segue uma arquitetura modular em camadas, projetada para oferecer flexibilidade, segurança de tipos e prontidão para produção. A arquitetura é construída sobre três camadas principais: **Utilitários Principais** → **Executor (Fundação)** → **Padrões de Acesso a Dados (DAL/Repository)**.

## Princípios de Design {#design-principles}

### 1. Núcleo Mínimo, Tudo Opcional {#1-minimal-core-optional-everything}

O pacote principal é intencionalmente mínimo (~8KB):

- Tratamento de erros e códigos de erro
- Auxiliares de paginação (baseada em offset e em cursor)
- Definições de tipos (Executor, Timestamps, etc.)
- Interface de Logger

Utilitários de infraestrutura (saúde, retentativas, depuração, testes) são pacotes opcionais separados:

- `@kysera/infra` - Verificações de saúde, retentativas, circuit breaker, encerramento gracioso
- `@kysera/debug` - Registro de consultas, profiling, formatação de SQL
- `@kysera/testing` - Utilitários de teste (rollback de transações, factories)

Todo o restante (padrão repository, plugins) é opcional e compatível com tree-shaking.

### 2. Mínimas Dependências Externas {#2-minimal-external-dependencies}

Os pacotes principais possuem o mínimo de dependências em tempo de execução:

- `@kysera/executor` possui zero dependências em tempo de execução (apenas `kysely` como dependência peer)
- `@kysera/core` lista `@kysera/executor` como dependência, mas importa apenas tipos dele
- Todos os outros pacotes principais dependem apenas de pacotes internos do Kysera

```json
{
  "dependencies": {
    "@kysera/executor": "workspace:*"
  },
  "peerDependencies": {
    "kysely": ">=0.29.0"
  }
}
```

Isso garante:

- Superfície de segurança mínima
- Sem inchaço por dependências transitivas
- Controle total sobre a execução de código
- Exportações compatíveis com tree-shaking

### 3. Arquitetura Somente ESM {#3-esm-only-architecture}

O Kysera é exclusivamente ESM para ambientes modernos:

```json
{
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  }
}
```

Benefícios:

- Carregamento de módulos mais rápido
- Melhor tree-shaking
- Compatível com Deno e Bun
- Sem sobrecarga de CommonJS

### 4. Modo Estrito do TypeScript {#4-typescript-strict-mode}

Todos os pacotes utilizam a configuração mais estrita do TypeScript:

```json
{
  "compilerOptions": {
    "strict": true,
    "strictNullChecks": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true
  }
}
```

## Arquitetura em 3 Camadas {#3-layer-architecture}

A arquitetura moderna apresenta o **@kysera/executor** como a camada fundamental:

```mermaid
flowchart TB
    app(["User Application"])

    subgraph patterns["Layer 3 · Data access patterns — choose your style"]
        repo["@kysera/repository<br/>CRUD · validation · plugin extensions"]
        dal["@kysera/dal<br/>functional queries · type inference"]
    end

    subgraph plugins["Plugin layer"]
        direction LR
        sd["soft-delete"]
        au["audit"]
        ts["timestamps"]
        rlsp["rls"]
    end

    executor["Layer 2 · Foundation — @kysera/executor<br/>query interception · transaction propagation · plugin validation"]

    subgraph support["Layers 1 and 1.5 · Utility packages"]
        core["@kysera/core<br/>errors · pagination · types · logger"]
        infra["@kysera/infra<br/>health · retry"]
        dbg["@kysera/debug<br/>logging · profiling"]
        tst["@kysera/testing<br/>factories · isolation"]
    end

    kysely["Layer 0 · Kysely<br/>type-safe SQL query builder"]

    subgraph drivers["Database drivers"]
        direction LR
        pg["PostgreSQL"]
        my["MySQL"]
        sq["SQLite"]
        ms["MSSQL"]
    end

    app --> patterns
    patterns --> executor
    plugins -. "register · intercept every query" .-> executor
    patterns -. "uses" .-> core
    executor --> kysely
    kysely --> drivers
```

O caminho sólido representa o fluxo da consulta: sua aplicação chama uma consulta de repositório ou DAL, o executor aplica os plugins registrados ao query builder e o SQL final é executado através do Kysely contra o banco de dados. Detalhes que o diagrama resume:

- **Plugins** são registrados no executor uma única vez (`createExecutor(db, [...])`) e, a partir daí, interceptam todas as consultas, independentemente de qual padrão de acesso a dados as emitiu.
- **@kysera/executor** tem ~8KB com zero dependências em tempo de execução; seu tipo `KyseraExecutor` estende `Kysely<DB>`, de modo que se encaixa em qualquer lugar onde uma instância do Kysely é esperada.
- **Pacotes utilitários** ficam ao lado da pilha, não dentro do fluxo da consulta: `@kysera/core` (~8KB) é uma dependência em tempo de execução dos pacotes de padrões e plugins, enquanto `@kysera/infra`, `@kysera/debug` e `@kysera/testing` são opcionais e nada mais depende deles.

### Fluxo de Dependências {#dependency-flow}

As setas apontam de um pacote para aquilo do qual ele depende:

```mermaid
flowchart TD
    repository["@kysera/repository"]
    dal["@kysera/dal"]
    plugins["Plugins<br/>soft-delete · audit · rls · timestamps"]
    core["@kysera/core"]
    executor["@kysera/executor<br/>0 runtime deps · kysely as peer"]

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    plugins --> core
    plugins -. "required peer" .-> executor
    core -. "type-only import" .-> executor
```

Duas arestas merecem destaque: `@kysera/core` lista `@kysera/executor` como dependência, mas importa apenas tipos dele, portanto nenhum código do executor vai parar nos bundles do core. Além disso, `@kysera/audit`, `@kysera/rls` e `@kysera/timestamps` declaram adicionalmente `@kysera/repository` como dependência peer para suas extensões de repositório — `@kysera/soft-delete` não precisa dela.

## Padrão Repository Factory {#repository-factory-pattern}

O padrão factory permite uma injeção de dependências limpa:

```typescript standalone
import { createSimpleRepository, type Executor } from '@kysera/repository'
import type { Generated, Selectable } from 'kysely'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: Generated<number> }
  posts: { id: number; user_id: number; title: string }
}
type User = Selectable<Database['users']>

// Factory function - creates repository with injected executor
function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()
      return row ?? null
    },
    async create(input: CreateUserInput): Promise<User> {
      return executor.insertInto('users').values(input).returningAll().executeTakeFirstOrThrow()
    }
  }
}

// Factory of factories - creates all repositories
function createRepositories(executor: Executor<Database>) {
  return {
    users: createUserRepository(executor),
    posts: createSimpleRepository<Database, 'posts', Database['posts']>(executor, 'posts', row => row)
  } as const
}
```

## Arquitetura de Plugins {#plugin-architecture}

Os plugins estendem funcionalidades através da camada fundamental `@kysera/executor`:

### Fluxo de Plugins pelo Executor {#plugin-flow-through-executor}

```mermaid
flowchart TB
    subgraph setup["Setup — runs once"]
        create["createExecutor(db, [softDeletePlugin(), rlsPlugin()])"]
        validate["Plugin validation<br/>conflicts · dependencies · circular deps"]
        ready["KyseraExecutor created"]
        create --> validate --> ready
    end

    subgraph perquery["Every query"]
        runq["executor.selectFrom('users').execute()"]
        intercept["Query interception<br/>plugins modify the builder"]
        sql["Final query<br/>WHERE deleted_at IS NULL AND tenant_id = ?"]
        runq --> intercept --> sql
    end

    ready --> runq
    sql --> db[(Database)]
```

### 1. Interceptadores de Consultas (Funcionam com Repository e DAL) {#1-query-interceptors-work-with-both-repository--dal}

Modifique consultas antes da execução através do executor:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      // Qualify with the alias when the table reference has one
      // ('users as u' exposes only 'u' as correlation name)
      return qb.where(`${context.alias ?? context.table}.deleted_at`, 'is', null)
    }
    return qb
  }
}

// Automatic application through executor
const executor = await createExecutor(db, [softDeletePlugin()])
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL
```

### 2. Extensões de Repositório (Funcionam Apenas com Repository) {#2-repository-extensions-work-with-repository-only}

Adicione novos métodos aos repositórios:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  extendRepository(repo) {
    return {
      ...repo,
      async softDelete(id: number) {
        return repo.executor
          .updateTable(repo.tableName)
          .set({ deleted_at: new Date() })
          .where('id', '=', id)
          .execute()
      },
      async restore(id: number) { /* ... */ }
    }
  }
}

// Usage
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Extension method
```

## Características de Desempenho {#performance-characteristics}

| Pacote             | Tamanho     | Sobrecarga                 | Dependências        |
| ------------------ | ----------- | -------------------------- | ------------------- |
| @kysera/core       | ~8KB        | Mínima                     | executor            |
| @kysera/executor   | ~8KB        | &lt;0.1ms (sem interceptadores) | 0              |
|                    |             | &lt;0.2ms (com interceptadores) | (peer kysely)  |
| @kysera/repository | ~22KB       | &lt;0.3ms por consulta     | executor, dal, core |
| @kysera/dal        | ~4KB        | &lt;0.2ms por consulta     | executor, core      |
| @kysera/infra      | ~12KB       | &lt;0.2ms por consulta     | core                |
| @kysera/debug      | ~5KB        | &lt;0.1ms por consulta     | core                |
| @kysera/testing    | ~6KB        | Apenas dev                 | core                |
| Plugins            | 4-12KB cada | &lt;0.1ms por consulta     | executor, core      |

### Benchmarks {#benchmarks}

- Paginação por cursor: 72K consultas/segundo
- Plugin de depuração: 18K consultas/segundo com gerenciamento de memória
- Codificação de cursor: 4-5M operações/segundo
