---
title: "Migrações"
description: "Estratégias de migração de banco de dados"
slug: "/pt-br/docs/guides/migrations"
locale: "pt-br"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# Migrações {#migrations}

Boas práticas para migrações de banco de dados com o Kysera.

## Contrato de execução e recuperação {#execution-and-recovery-contract}

A biblioteca e a CLI compartilham um único motor de execução. Com `useTransactions: true`,
o corpo da migração, o registro no histórico e o checksum são confirmados na mesma transação.
O advisory lock do PostgreSQL e a própria migração usam a **mesma conexão**,
inclusive com um pool de tamanho um. A aquisição do lock precede a configuração inicial e as leituras do plano pendente.
Chamadas que se sobrepõem na mesma instância do runner são rejeitadas; runners separados
se coordenam por meio do lock do banco de dados.

Habilite as transações explicitamente ao usar a biblioteca (o padrão de compatibilidade
é `false`). PostgreSQL e SQLite oferecem suporte a alterações de schema transacionais. O DDL do MySQL
pode realizar commit implícito: uma opção de transação não consegue tornar essas instruções
seguras para rollback. Use uma implantação no padrão expand/contract e um procedimento de recuperação testado.
Consulte o [contrato de advisory lock do PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
e os [commits implícitos do MySQL](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html).
O SQLite não possui advisory lock entre processos; escritores concorrentes podem falhar com um erro de
banco ocupado (busy). Nem o runner nem seus adaptadores de framework tentam reexecutar cegamente corpos de migração
que falharam. Efeitos colaterais externos, incluindo o envio de e-mails, não sofrem rollback com o SQL.

```ts
import { createMigrationRunner, createMigrationHistory } from '@kysera/migrations'

const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  history: createMigrationHistory({
    checksumColumn: 'checksum',
    orderColumn: 'execution_order', // explicit opt-in for a new journal
  }),
  strictRollback: true,
  missingMigrationPolicy: 'error',
})

const report = await runner.inspect() // read-only; also works before setup
// report: executed, pending, drift, missingFiles, unknownChecksums
await runner.up()
```

`status()`, `inspect()` e execuções dry run não criam tabelas nem adotam checksums.
`down(0)` não reverte nada; contagens negativas, fracionárias e não finitas são rejeitadas.
`strictRollback` verifica todo o plano de rollback antes de executar qualquer função `down`.
`upTo` e `reset` usam o mesmo ciclo de vida de plugins que `up` e `down`.

Forneça um `checksum` estável em cada migração para verificar seu conteúdo. A CLI calcula o hash dos
arquivos de migração. A biblioteca deliberadamente não calcula o hash de `Function.toString()`:
closures podem mudar sem alterar essa string, e ferramentas de build podem alterar a
string sem mudar o comportamento. `inspect().unknownChecksums` significa que a integridade
não pôde ser estabelecida, e **não** que a fonte foi verificada. `adoptChecksums()`
é uma decisão explícita de confiança; ela preenche checksums ausentes e nunca substitui um
valor já registrado. `baseline(names)` registra um schema existente já revisado sem
executar DDL. Ambas as operações adquirem o lock de migração e atualizam o histórico de forma atômica.

Um histórico existente pode ser reutilizado em vez de copiado para um segundo registro:

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` armazena digests inline; `checksumTable` oferece suporte a uma tabela auxiliar legada
`name/checksum/recorded_at`. Use apenas uma dessas opções. Uma coluna de checksum inline configurada
é adicionada durante a configuração de escrita, caso esteja ausente. `orderColumn` é mais estrita: um registro (journal)
existente já deve contê-la; o runner nunca adiciona silenciosamente uma coluna de ordenação.
Sem ela, empates de timestamp recorrem à chave da migração. Registros baseados em inteiros podem
usar sua ordem numérica de versão. Preserve sua identidade de lock implantada com
`advisoryLockKey`; identidades de texto no PostgreSQL usam `hashtext`, permitindo compatibilidade
com locks existentes da aplicação.

Um `MigrationChecksumError` impede que uma migração alterada seja executada em qualquer
direção. Um `MigrationHookError` com `applied: true` significa que o SQL foi confirmado (commit) e um
hook posterior falhou. Uma falha ao liberar o lock é um erro, não uma execução bem-sucedida. Em caso de perda de
conexão ou confirmação incerta de commit, reconecte-se e inspecione o histórico
antes de tomar uma ação de recuperação. Mantenha a causa original do banco de dados nos logs operacionais;
não reaplique automaticamente com base apenas em um erro de rede.

O proprietário de um pool do PostgreSQL também deve observar eventos assíncronos de `error` do pool/client.
O tratamento de rejeições de query por si só não cobre todas as falhas de conexão.
Mantenha a entrega de diagnósticos separada do sucesso da migração: uma falha de notificação
não pode transformar uma alteração de schema já confirmada em uma migração não aplicada.

## Criando migrações {#creating-migrations}

### Usando a CLI {#using-cli}

```bash
kysera migrate create add_users_table
```

### Criação manual {#manual-creation}

```typescript example
// migrations/001_create_users.ts
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## Padrões de migração {#migration-patterns}

### Criando tabelas {#creating-tables}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('posts')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('user_id', 'integer', col =>
      col.notNull().references('users.id').onDelete('cascade')
    )
    .addColumn('title', 'varchar(255)', col => col.notNull())
    .addColumn('content', 'text')
    .addColumn('status', 'varchar(20)', col => col.notNull().defaultTo('draft'))
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .addColumn('updated_at', 'timestamp')
    .execute()

  // Create indexes
  await db.schema.createIndex('idx_posts_user_id').on('posts').column('user_id').execute()

  await db.schema.createIndex('idx_posts_status').on('posts').column('status').execute()
}
```

### Adicionando colunas {#adding-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('users')
    .addColumn('avatar_url', 'varchar(500)')
    .addColumn('bio', 'text')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('users').dropColumn('avatar_url').dropColumn('bio').execute()
}
```

### Modificando colunas {#modifying-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // PostgreSQL
  await sql`ALTER TABLE users ALTER COLUMN name TYPE varchar(200)`.execute(db)

  // Or using schema builder
  await db.schema
    .alterTable('users')
    .alterColumn('name', col => col.setDataType('varchar(200)'))
    .execute()
}
```

### Adicionando índices {#adding-indexes}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // Simple index
  await db.schema.createIndex('idx_users_email').on('users').column('email').execute()

  // Composite index
  await db.schema
    .createIndex('idx_posts_created_user')
    .on('posts')
    .columns(['created_at', 'user_id'])
    .execute()

  // Unique index
  await db.schema
    .createIndex('idx_users_username')
    .on('users')
    .column('username')
    .unique()
    .execute()

  // Partial index (PostgreSQL)
  await sql`
    CREATE INDEX idx_active_users ON users (id)
    WHERE status = 'active'
  `.execute(db)
}
```

### Adicionando chaves estrangeiras {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## Executando migrações {#running-migrations}

### Usando a API {#using-api}

<!-- doc-snippet: skip -->
```typescript
import { createMigrationRunner, runMigrations } from '@kysera/migrations'
import type { Kysely } from 'kysely'

// Full control
const runner = createMigrationRunner(db, migrations)
const result = await runner.up()
const status = await runner.status()
await runner.down(1)

// One-liner
await runMigrations(db, migrations)

// With options
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true, // Wrap each migration in transaction
  logger: console // Enable logging
})
```

### Implantações concorrentes (Advisory Lock) {#concurrent-deployments-advisory-lock}

Duas instâncias da aplicação migrando ao mesmo tempo veriam ambas a mesma lista de
pendentes e executariam cada migração duas vezes. Desde a v0.9, o runner serializa
execuções concorrentes com um advisory lock de banco de dados (habilitado por padrão):

- **PostgreSQL** — `pg_try_advisory_lock` consultado em polling até `lockTimeoutMs`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — no-op (escritor único por design)
- **MSSQL** — ainda não suportado (no-op)

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

Se o lock não puder ser adquirido a tempo, `up()`/`down()` lançam
`MigrationLockError` — outro runner provavelmente ainda está migrando.

### Usando a CLI {#using-cli-1}

```bash
# Run all pending
kysera migrate up

# Run specific number
kysera migrate up --steps 2

# Preview
kysera migrate up --dry-run

# Rollback
kysera migrate down --steps 1

# Status
kysera migrate status
```

## Avançado {#advanced}

### Definindo migrações com helpers {#defining-migrations-with-helpers}

`createMigration` e `createMigrationWithMeta` constroem objetos de migração; `defineMigrations` transforma um objeto literal em um array de migrações com metadados:

```typescript standalone
import { createMigration, createMigrationWithMeta, defineMigrations } from '@kysera/migrations'

// Simple: name + up + optional down
const createUsers = createMigration(
  '001_create_users',
  async db => {
    await db.schema
      .createTable('users')
      .addColumn('id', 'serial', col => col.primaryKey())
      .execute()
  },
  async db => {
    await db.schema.dropTable('users').execute()
  }
)

// With metadata
const addPhone = createMigrationWithMeta('002_add_users_phone', {
  up: async db => {
    await db.schema.alterTable('users').addColumn('phone', 'varchar(20)').execute()
  },
  down: async db => {
    await db.schema.alterTable('users').dropColumn('phone').execute()
  },
  description: 'Add phone number to users',
  breaking: false,
  estimatedDuration: 100, // ms
  tags: ['users']
})

// Object syntax - keys become migration names
const migrations = defineMigrations({
  '001_create_users': {
    up: async db => { /* ... */ },
    down: async db => { /* ... */ },
    description: 'Create users table'
  },
  '002_add_users_phone': {
    up: async db => { /* ... */ },
    tags: ['users']
  }
})
```

### Execuções parciais e baselining {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### Plugins do runner {#runner-plugins}

`MigrationRunnerWithPlugins` chama hooks de ciclo de vida (`onInit`, `beforeMigration`, `afterMigration`, `onMigrationError`) em torno de cada migração. Dois plugins vêm incluídos no pacote:

```typescript standalone
import type { Kysely } from 'kysely'
import { consoleLogger } from '@kysera/core'
import {
  createMigrationRunnerWithPlugins, createLoggingPlugin, createMetricsPlugin, type Migration
} from '@kysera/migrations'

async function apply<DB>(db: Kysely<DB>, migrations: Migration<DB>[]) {
  const metrics = createMetricsPlugin<DB>()
  const runner = await createMigrationRunnerWithPlugins<DB>(db, migrations, {
    plugins: [createLoggingPlugin<DB>(consoleLogger), metrics]
  })
  await runner.up()
  return metrics.getMetrics()
}
```

Plugins customizados implementam a interface `MigrationPlugin`:

```typescript
import type { MigrationPlugin } from '@kysera/migrations'

const slackNotifier: MigrationPlugin = {
  name: 'slack-notifier',
  version: '1.0.0',
  async afterMigration(migration, operation, duration) {
    await notifySlack(`${migration.name} ${operation} completed in ${duration}ms`)
  },
  async onMigrationError(migration, operation, error) {
    await notifySlack(`${migration.name} ${operation} FAILED: ${String(error)}`)
  }
}
```

## Migrações seguras {#safe-migrations}

### Alterações não destrutivas {#non-destructive-changes}

Seguras para executar em produção sem tempo de inatividade (downtime):

<!-- doc-snippet: skip -->
```typescript
// Safe: Add nullable column
await db.schema
  .alterTable('users')
  .addColumn('phone', 'varchar(20)')  // Nullable by default
  .execute()

// Safe: Add index concurrently (PostgreSQL)
await sql`
  CREATE INDEX CONCURRENTLY idx_users_phone ON users (phone)
`.execute(db)

// Safe: Add new table
await db.schema.createTable('audit_logs')./* ... */.execute()
```

### Alterações destrutivas {#destructive-changes}

Exigem planejamento cuidadoso:

```typescript
// Dangerous: Drop column
await db.schema.alterTable('users').dropColumn('legacy_field').execute()

// Dangerous: Change column type
await sql`ALTER TABLE users ALTER COLUMN age TYPE bigint`.execute(db)

// Dangerous: Add NOT NULL constraint
await db.schema
  .alterTable('users')
  .alterColumn('email', col => col.setNotNull())
  .execute()
```

### Padrões seguros para alterações destrutivas {#safe-patterns-for-destructive-changes}

<!-- doc-snippet: skip -->
```typescript example
// Step 1: Add new nullable column
export async function up(db: Kysely<any>) {
  await db.schema.alterTable('users').addColumn('email_new', 'varchar(255)').execute()
}

// Step 2: Migrate data (separate migration)
export async function up(db: Kysely<any>) {
  await db
    .updateTable('users')
    .set(eb => ({ email_new: eb.ref('email') }))
    .execute()
}

// Step 3: Make new column not null, drop old (separate migration)
export async function up(db: Kysely<any>) {
  await db.schema
    .alterTable('users')
    .alterColumn('email_new', col => col.setNotNull())
    .dropColumn('email')
    .execute()

  await sql`ALTER TABLE users RENAME COLUMN email_new TO email`.execute(db)
}
```

## Boas práticas {#best-practices}

### 1. Uma alteração por migração {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. Sempre inclua a migração down {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. Use transações (quando possível) {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. Teste as migrações {#4-test-migrations}

```typescript
it('should migrate up and down', async () => {
  const result = await runner.up()
  expect(result.executed.length).toBeGreaterThan(0)

  const status = await runner.status()
  expect(status.pending).toHaveLength(0)

  await runner.reset()
  const statusAfterReset = await runner.status()
  expect(statusAfterReset.pending).toHaveLength(migrations.length)
})
```

### 5. Use dry run primeiro {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. Faça backup antes de migrações em produção {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### Lotes atômicos de migração {#atomic-migration-batches}

Use `useTransactions: true, transactionMode: 'batch', stopOnError: true` para confirmar
uma operação inteira de `up`, `upTo`, `down` ou `reset` de forma conjunta. O runner adquire o
advisory lock, inicia uma transação nessa mesma conexão e confirma todas as
alterações de schema e histórico antes de liberar o lock. Uma migração com falha reverte
todo o lote; hooks `afterMigration` de plugins são executados somente após o commit. Uma
falha em um hook posterior ainda reporta `MigrationHookError` com `applied: true`.

O padrão `transactionMode: 'migration'` confirma cada migração separadamente.
O modo em lote recusa MySQL (commits implícitos de DDL) e uma transação controlada pelo chamador;
ele exige uma instância raiz do Kysely e `stopOnError: true`. Execuções dry run permanecem somente leitura.
Lotes longos mantêm os locks por mais tempo, portanto escolha este modo apenas quando a atomicidade
de todo o lote fizer parte do contrato de implantação da aplicação.

### Resolução de schema no PostgreSQL {#postgresql-schema-resolution}

O adaptador de histórico resolve nomes de journal não qualificados por meio do
`search_path` da conexão, incluindo fallback para schemas posteriores. Defina `schema` explicitamente quando
o journal precisar residir em um schema fixo. A inspeção e as escritas resolvem a mesma
relação, para que um journal de tenant não seja confundido com um journal público.
