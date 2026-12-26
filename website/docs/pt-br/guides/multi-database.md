---
title: "Configuração Multi-Banco de Dados"
description: "Configure e opere o Kysera nos dialetos PostgreSQL, MySQL, SQLite e SQL Server."
slug: "/pt-br/docs/guides/multi-database"
locale: "pt-br"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# Configuração Multi-Banco de Dados {#multi-database-configuration}

O Kysera oferece suporte a múltiplos sistemas de banco de dados por meio do sistema de dialetos do Kysely. Este guia aborda como configurar e trabalhar com PostgreSQL, MySQL, SQLite e MSSQL.

## Visão Geral {#overview}

Escolha o dialeto, o driver e os tipos de tabela em conjunto. Os construtores de consultas compartilham uma mesma API entre os dialetos, mas cada banco de dados ainda determina quais cláusulas SQL aceita e como seu driver representa os valores.

- **PostgreSQL** oferece suporte a `RETURNING`, colunas identity e `ON CONFLICT` direcionado.
- **MySQL** permite que escritas no repositório consultem novamente um registro pela chave primária. Os [helpers de upsert](/pt-br/docs/api/repository#upsert-helpers) exigem um alvo de conflito que o MySQL não consegue expressar.
- **SQLite** comumente armazena flags como inteiros e timestamps como texto. Verifique a versão do seu SQLite para saber se há suporte a `RETURNING`.
- **SQL Server** oferece suporte a `OUTPUT` e exige ordenação para `OFFSET/FETCH`. Use o construtor de consultas do Kysely para escritas que precisem de `OUTPUT`, pois o repositório não gera essa cláusula.

## Configuração de Conexão com o Banco de Dados {#database-connection-setup}

### PostgreSQL {#postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

interface Database {
  users: {
    id: number
    name: string
    email: string
    is_active: boolean
    created_at: Date
  }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10
    })
  })
})
```

**Instalação:**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**Opções de conexão:**

```typescript
const pool = new Pool({
  host: 'localhost',
  port: 5432,
  database: 'mydb',
  user: 'postgres',
  password: process.env.DB_PASSWORD,
  max: 10, // Connection pool size
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
})
```

### MySQL {#mysql}

```typescript
import { Kysely, MysqlDialect } from 'kysely'
import { createPool } from 'mysql2'

const db = new Kysely<Database>({
  dialect: new MysqlDialect({
    pool: createPool({
      uri: process.env.DATABASE_URL,
      connectionLimit: 10
    })
  })
})
```

**Instalação:**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**Opções de conexão:**

```typescript
const pool = createPool({
  host: 'localhost',
  port: 3306,
  database: 'mydb',
  user: 'root',
  password: process.env.DB_PASSWORD,
  connectionLimit: 10,
  waitForConnections: true,
  queueLimit: 0
})
```

### SQLite {#sqlite}

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite('mydb.sqlite')
  })
})
```

**Instalação:**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**Banco de dados em memória:**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**Opções de conexão:**

```typescript standalone
import SQLite from 'better-sqlite3'

const database = new SQLite('mydb.sqlite', {
  readonly: false,
  fileMustExist: false,
  timeout: 5000,
  verbose: console.log // Enable query logging
})
```

### MSSQL {#mssql}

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
        max: 10
      }
    },
    tedious: {
      ...Tedious,
      connectionFactory: () =>
        new Tedious.Connection({
          server: 'localhost',
          authentication: {
            type: 'default',
            options: {
              userName: process.env.DB_USER,
              password: process.env.DB_PASSWORD
            }
          },
          options: {
            database: 'mydb',
            port: 1433
          }
        })
    }
  })
})
```

**Instalação:**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## Considerações Específicas por Dialeto {#dialect-specific-considerations}

### Tratamento de Booleanos {#boolean-handling}

As definições de tabela do Kysely descrevem o que o driver retorna. Uma anotação TypeScript por si só não consegue converter um inteiro em booleano. Por exemplo, o PostgreSQL geralmente retorna booleanos, enquanto colunas `TINYINT(1)` do SQLite e do MySQL comumente retornam números. Rejeite valores inesperados na fronteira de mapeamento.

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### Colunas Auto-Incremento {#auto-increment-columns}

Cada banco de dados possui uma sintaxe diferente para chaves primárias auto-incremento:

**PostgreSQL:**

```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL
);

-- Or with BIGSERIAL for larger IDs
CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL
);
```

**MySQL:**

```sql
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL
);
```

**SQLite:**

```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL
);
```

**MSSQL:**

```sql
CREATE TABLE users (
  id INT IDENTITY(1,1) PRIMARY KEY,
  name NVARCHAR(255) NOT NULL
);
```

### Paginação {#pagination}

O MSSQL exige `ORDER BY` para paginação com `OFFSET`/`FETCH`:

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

Com o dialeto SQL Server, use `offset()` e `fetch()` diretamente quando não precisar de um total. Um `ORDER BY` em uma chave única mantém as páginas determinísticas.

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### Restrições de Chave Estrangeira {#foreign-key-constraints}

**Limitação do MSSQL:** Não é possível ter múltiplos caminhos em cascata (cascade paths) para a mesma tabela.

```sql
-- ❌ ERROR on MSSQL: Multiple cascade paths
CREATE TABLE orders (
  id INT IDENTITY(1,1) PRIMARY KEY,
  user_id INT NOT NULL,
  created_by INT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
);

-- ✅ SOLUTION: Use NO ACTION for one of the constraints
CREATE TABLE orders (
  id INT IDENTITY(1,1) PRIMARY KEY,
  user_id INT NOT NULL,
  created_by INT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE NO ACTION
);
```

### Suporte a JSON {#json-support}

Escolha a expressão adequada para o seu banco de dados. Estes exemplos assumem uma coluna `metadata` com um objeto JSON. No construtor de expressões do Kysely, passe os caminhos JSON como valores, já que uma string simples na lista de argumentos da função indica uma referência de coluna.

```sql
-- PostgreSQL
SELECT metadata ->> 'age' AS age FROM users;

-- MySQL
SELECT JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.age')) AS age FROM users;

-- SQLite with JSON support
SELECT json_extract(metadata, '$.age') AS age FROM users;

-- SQL Server
SELECT JSON_VALUE(metadata, '$.age') AS age FROM users;
```

### Tratamento de Data e Hora {#datetime-handling}

Escolha uma representação compatível com o seu driver. Por exemplo, um driver de PostgreSQL pode retornar um `Date` do JavaScript, enquanto o `better-sqlite3` espera tipos de binding compatíveis com o SQLite, como texto ou números. Ao armazenar timestamps UTC como texto, grave um formato ISO consistente e faça o parse explicitamente na leitura. O `timestamp` do SQL Server é uma versão de linha (row version); use `datetime2` ou `datetimeoffset` para valores temporais.

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## Utilitários de Dialeto (@kysera/dialects) {#dialect-utilities-kyseradialects}

O pacote `@kysera/dialects` agrupa operações específicas de dialeto por trás de uma interface unificada de adaptador, evitando que código multi-banco precise de ramificações por banco de dados:

```bash
pnpm add @kysera/dialects
```

### Adaptadores {#adapters}

`getAdapter(dialect)` retorna um `DialectAdapter` com helpers de introspecção e formatação ciente do dialeto:

```typescript
import { getAdapter, createDialectAdapter } from '@kysera/dialects'

const adapter = getAdapter('postgres')

const exists = await adapter.tableExists(db, 'users')
const tables = await adapter.getTables(db, { schema: 'admin' })
adapter.escapeIdentifier('user-data') // Dialect-correct quoting
adapter.isUniqueConstraintError(error) // Dialect pre-bound

// Adapter with a custom default schema
const authAdapter = createDialectAdapter('postgres', { defaultSchema: 'auth' })
```

Os adaptadores de PostgreSQL e MSSQL também oferecem suporte ao gerenciamento de schemas:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### URLs de Conexão {#connection-urls}

Faça o parse e construa URLs de conexão sem manipulação manual de strings por dialeto:

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### Identificadores de Erro {#error-matchers}

Detecte violações de restrição sem precisar memorizar códigos de erro específicos de cada banco de dados:

```typescript
import { isUniqueConstraintError, errorMatchers, createErrorMatcher } from '@kysera/dialects'

try {
  await db.insertInto('users').values({ email: 'taken@example.com' }).execute()
} catch (error) {
  // Standalone helpers take the dialect explicitly
  if (isUniqueConstraintError(error, 'mysql')) {
    // Handle duplicate email
  }

  // Or use the pre-built matcher table
  if (errorMatchers.postgres.uniqueConstraint(error)) {
    // Handle duplicate email
  }
}

// Custom matcher: codes for PostgreSQL/MySQL, numbers for MSSQL, message patterns everywhere
const isDeadlock = createErrorMatcher({ codes: ['40P01'], messages: ['deadlock'] })
```

`isForeignKeyError` e `isNotNullError` seguem a mesma assinatura `(error, dialect)`.

### Helpers de Schema para Tenants {#tenant-schema-helpers}

Para arquiteturas schema-por-tenant (PostgreSQL/MSSQL):

```typescript
import {
  getTenantSchemaName,
  parseTenantSchemaName,
  isTenantSchema,
  filterTenantSchemas,
  extractTenantIds
} from '@kysera/dialects'

getTenantSchemaName('acme') // 'tenant_acme'
parseTenantSchemaName('tenant_acme') // 'acme'
isTenantSchema('tenant_acme') // true

const allSchemas = await pg.getSchemas(db)
const tenantSchemas = filterTenantSchemas(allSchemas) // Only tenant_* schemas
const tenantIds = extractTenantIds(allSchemas) // Tenant IDs without prefix
```

Todos os helpers de tenant aceitam um `TenantSchemaConfig` opcional para personalizar o prefixo `tenant_`, por exemplo `getTenantSchemaName('corp', { prefix: 'org_' })`.

## Configuração Baseada em Ambiente {#environment-based-configuration}

Crie uma configuração flexível de banco de dados que alterne com base no ambiente:

```typescript example standalone
// db.ts
import { Kysely, PostgresDialect, MysqlDialect, SqliteDialect, MssqlDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createPool } from 'mysql2'
import SQLite from 'better-sqlite3'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

export interface Database {
  users: {
    id: Generated<number>
    name: string
    email: string
    is_active: Generated<boolean | 0 | 1>
    created_at: Generated<Date | string>
    deleted_at: Date | string | null
  }
}

function createDialect() {
  const dbType = process.env.DATABASE_TYPE || 'sqlite'

  switch (dbType) {
    case 'postgres':
      return new PostgresDialect({
        pool: new Pool({
          connectionString: process.env.DATABASE_URL,
          max: Number(process.env.DB_POOL_MAX) || 10
        })
      })

    case 'mysql':
      return new MysqlDialect({
        pool: createPool({
          uri: process.env.DATABASE_URL,
          connectionLimit: Number(process.env.DB_POOL_MAX) || 10
        })
      })

    case 'mssql':
      return new MssqlDialect({
        tarn: {
          ...Tarn,
          options: {
            min: 0,
            max: Number(process.env.DB_POOL_MAX) || 10
          }
        },
        tedious: {
          ...Tedious,
          connectionFactory: () => new Tedious.Connection({
            server: process.env.DB_HOST || 'localhost',
            authentication: {
              type: 'default',
              options: {
                userName: process.env.DB_USER || 'sa',
                password: process.env.DB_PASSWORD || ''
              }
            },
            options: {
              database: process.env.DB_NAME || 'mydb',
              port: Number(process.env.DB_PORT) || 1433
            }
          })
        }
      })

    case 'sqlite':
      return new SqliteDialect({
        database: new SQLite(process.env.DATABASE_URL || 'mydb.sqlite')
      })
    default:
      throw new Error('Unknown DATABASE_TYPE: ' + dbType)
  }
}

export const db = new Kysely<Database>({
  dialect: createDialect()
})
```

Escolha um dos seguintes grupos para o seu ambiente. Forneça as credenciais localmente.

```bash
# PostgreSQL
DATABASE_TYPE=postgres
DATABASE_URL=postgresql://user:password@localhost:5432/mydb
DB_POOL_MAX=10

# MySQL
DATABASE_TYPE=mysql
DATABASE_URL=mysql://user:password@localhost:3306/mydb
DB_POOL_MAX=10

# SQLite
DATABASE_TYPE=sqlite
DATABASE_URL=mydb.sqlite

# MSSQL
DATABASE_TYPE=mssql
DB_HOST=localhost
DB_PORT=1433
DB_USER=sa
DB_PASSWORD=
DB_NAME=mydb
DB_POOL_MAX=10
```

## Exemplo de Repositório Multi-Banco {#cross-database-repository-example}

Este exemplo utiliza a tabela da migração abaixo. Ele depende dos valores padrão do banco de dados para inserções e normaliza a flag do driver ao ler um registro. O PostgreSQL usa um parâmetro booleano, enquanto MySQL e SQLite usam `1` para a flag inteira. Para SQL Server, use o construtor de consultas diretamente quando a operação precisar de `OUTPUT`.

```typescript
import { detectDialect } from '@kysera/core'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { z } from 'zod'
import { db } from './db'

const storedFlag = z.union([z.boolean(), z.literal(0), z.literal(1)]).transform(Boolean)
const orm = await createORM(db, [softDeletePlugin({ tables: ['users'] })])
const userRepo = orm.createRepository(executor => {
  const factory = createRepositoryFactory(executor)
  return factory.create({
    tableName: 'users',
    mapRow: row => ({ ...row, is_active: storedFlag.parse(row.is_active) }),
    schemas: {
      create: zodAdapter(z.object({ name: z.string(), email: z.email() }))
    }
  })
})

const active = detectDialect(db) === 'postgres' ? true : 1
const users = await userRepo.find({ where: { is_active: active }, orderBy: 'id' })
```

## Testes entre Bancos de Dados {#testing-across-databases}

### Configuração de Testes {#test-configuration}

Use um banco de dados de teste separado por dialeto. Aplique as migrações antes de abrir uma transação de teste. No Vitest, acesse o banco de dados dentro de um teste ou após a conclusão do `beforeEach`. Ler uma variável durante o registro da suíte captura seu valor antes da configuração.

### Exemplo de Teste {#test-example}

Use [`testInTransaction`](/pt-br/docs/api/testing) para DML isolado. Este exemplo assume que o banco de dados de teste possui a tabela `users` da migração abaixo. O helper faz o rollback da transação de teste.

```typescript
import { testInTransaction } from '@kysera/testing'
import { expect, test } from 'vitest'

test('inserts and reads a user', async () => {
  await testInTransaction(db, async trx => {
    const email = 'alice@example.com'
    await trx.insertInto('users').values({ email, name: 'Alice' }).execute()
    const row = await trx.selectFrom('users')
      .select(['id', 'name']).where('email', '=', email).executeTakeFirstOrThrow()
    expect(row.id).toBeGreaterThan(0)
    expect(row.name).toBe('Alice')
  })
})
```

### Configuração com Docker {#docker-setup}

A partir do checkout do Kysera, instale o workspace com lockfile e utilize uma engine Docker local com o plugin Compose. Pré-visualize o projeto sem contatar o Docker e depois execute a suíte.

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

O Xec cria um projeto Compose exclusivo para cada execução. PostgreSQL e MySQL carregam `test/fixtures/database/postgres-init.sql` e `test/fixtures/database/mysql-init.sql` a partir de `docker-compose.test.yml`. Após ambos os serviços passarem nos health checks, o Xec lê as portas atribuídas dinamicamente em `127.0.0.1` e executa `pnpm run test:multi-db` em série. Ele usa as configurações de teste em vez de herdar credenciais do banco de dados. Uma engine indisponível ou uma falha no health check faz a execução falhar.

O alias na raiz `pnpm test:docker` executa o mesmo comando Xec. Use `pnpm test:docker --mssql` para incluir o serviço experimental do SQL Server 2022. A imagem exige suporte a `linux/amd64`. O Xec tenta remover o projeto e seus volumes mesmo após uma falha. Se a limpeza falhar, use o nome do projeto impresso para inspecionar essa execução antes de remover quaisquer recursos.

### Testes em Matriz de CI/CD {#cicd-matrix-testing}

O arquivo `.github/workflows/ci.yml` do Kysera provisiona seus próprios serviços descartáveis. Ele aplica as mesmas fixtures de PostgreSQL e MySQL e executa as suítes compartilhadas em série. O SQL Server possui uma etapa experimental separada.

Para a CI da aplicação, escolha um único responsável pelos bancos de dados de teste. Use `xec test-docker` no checkout do Kysera para uma execução Compose descartável. Quando o runner de CI já fornecer os serviços, configure os hosts e portas de teste e habilite `TEST_POSTGRES=true` ou `TEST_MYSQL=true` somente após os health checks passarem. Aponte a suíte exclusivamente para bancos de dados descartáveis. Use as [configurações de registro do projeto](/pt-br/docs/getting-started#prerequisites) e o lockfile congelado. A instalação pública não exige token.

## Considerações sobre Migrações {#migration-considerations}

Use o sistema de migrações do Kysera com SQL específico do banco de dados quando necessário:

```typescript example
import { Kysely, sql } from 'kysely'
import { detectDialect } from '@kysera/core'

export async function up(db: Kysely<any>): Promise<void> {
  const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

  // Common structure
  await db.schema
    .createTable('users')
    .addColumn('id', 'integer', col => {
      // Dialect-specific auto-increment
      if (dialect === 'postgres') {
        return col.generatedAlwaysAsIdentity().primaryKey()
      } else if (dialect === 'mysql') {
        return col.autoIncrement().primaryKey()
      } else if (dialect === 'mssql') {
        return col.identity().primaryKey()
      } else {
        // SQLite
        return col.autoIncrement().primaryKey()
      }
    })
    .addColumn('name', 'varchar(255)', col => col.notNull())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('is_active', dialect === 'postgres' ? 'boolean' : 'integer', col =>
      col.notNull().defaultTo(dialect === 'postgres' ? true : 1)
    )
    .addColumn('created_at', dialect === 'mssql' ? sql`datetime2` : 'timestamp', col =>
      col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`)
    )
    .addColumn('deleted_at', dialect === 'mssql' ? sql`datetime2` : 'timestamp')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## Boas Práticas {#best-practices}

1. **Sempre use ORDER BY com paginação** - Obrigatório no MSSQL e boa prática para todos os bancos de dados

2. **Teste no banco de dados de destino** - Embora o Kysera abstraia as diferenças, sempre teste no tipo de banco de dados de produção

3. **Verifique a semântica das colunas** em relação ao driver e dialeto de destino, especialmente IDs gerados e campos temporais.

4. **Mapeie flags explicitamente** quando os drivers expuserem valores inteiros.

5. **Evite recursos específicos de banco de dados na lógica principal** - Mantenha o código específico de dialeto nas migrações

6. **Use variáveis de ambiente** - Torne a seleção do banco de dados configurável

7. **Pool de conexões** - Configure tamanhos de pool adequados à sua carga de trabalho

8. **Restrições de chave estrangeira** - Esteja atento às limitações de cascata do MSSQL

9. **Operações JSON** - Abstraia por trás de funções ao utilizar recursos JSON

10. **Fusos horários de data/hora** - Armazene timestamps UTC e faça a conversão na camada de aplicação

## Próximos Passos {#next-steps}

- [Guia de Migrações](/pt-br/docs/guides/migrations) - Versionamento de schema do banco de dados
- [Padrão Repository](/pt-br/docs/api/repository) - Repositórios type-safe
- [Padrão DAL](/pt-br/docs/api/dal) - Acesso funcional a dados
- [Plugins](/pt-br/docs/plugins/overview) - Recursos multi-banco

## Recursos {#resources}

- [Documentação de Dialetos do Kysely](https://kysely.dev/docs/dialects)
- [Dialeto PostgreSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [Dialeto MySQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [Dialeto SQLite](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [Dialeto MSSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
