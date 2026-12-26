---
title: "Configuração"
description: "Referência de configuração da CLI"
slug: "/pt-br/docs/cli/configuration"
locale: "pt-br"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# Configuração {#configuration}

Referência do arquivo de configuração da CLI do Kysera.

## Precedência {#precedence}

As configurações são resolvidas nesta ordem — fontes anteriores têm prioridade:

1. **Flags de linha de comando** (`--config`, `-s/--schema`, ...)
2. **Variáveis de ambiente** (`DATABASE_URL`, `KYSERA_CONFIG`)
3. **Arquivo `.env`** no diretório de trabalho — carregado automaticamente no ambiente, mas **nunca sobrescreve** variáveis que já estão definidas
4. **Arquivo de configuração** (`kysera.config.ts` e similares)
5. **Padrões integrados**

Duas variáveis de ambiente recebem tratamento especial:

- **`DATABASE_URL`** sobrescreve a conexão do arquivo de configuração. O dialeto é obtido de `database.dialect` quando configurado; caso contrário, é detectado pela URL (`postgres://`/`postgresql://`, `mysql://`/`mysql2://`, `sqlite://` ou um sufixo `.db`/`.sqlite`); se nenhum dos dois fornecer um dialeto, o comando falha com um erro de configuração.
- **`KYSERA_CONFIG`** define o arquivo de configuração a ser carregado quando `--config` não é informado.

## Arquivo de Configuração {#configuration-file}

A CLI procura no diretório atual e depois em cada diretório pai pelo primeiro arquivo correspondente:

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

Passe `--config <path>` (ou defina `KYSERA_CONFIG`) para usar um arquivo específico. Caminhos relativos dentro do arquivo (`migrations.directory`, `generate.*`, `testing.*`) são resolvidos em relação ao diretório do arquivo de configuração, e não ao diretório de trabalho.

Crie `kysera.config.ts` na raiz do projeto. Um `export default` simples funciona. Para verificação de tipos durante a edição, use o helper `defineConfig` do pacote.

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` retorna o objeto fornecido sem alterações. A CLI valida o arquivo e aplica os padrões ao carregá-lo. `KyseraConfigInput` descreve a entrada e `KyseraConfig` descreve o resultado analisado. O mesmo pacote exporta [`SeedContext`](/pt-br/docs/cli/db#seed-file-structure) para funções de seed. Importar esses helpers não aciona o parser de comandos.

## Configuração Completa {#full-configuration}

```typescript example
export default {
  // Database connection
  database: {
    dialect: 'postgres', // postgres | mysql | sqlite

    // Primary form: connection string or object.
    // ${VAR} and $VAR are interpolated from the environment.
    connection: '${DATABASE_URL}',

    schema: 'public', // PostgreSQL schema (default: 'public')
    pool: {
      min: 2,
      max: 10
    },
    debug: false
  },

  // Migrations
  migrations: {
    directory: './migrations',
    pattern: '{timestamp}_{name}.ts',
    tableName: 'migrations', // default: 'migrations' (same as the library runner)
    lockTable: true,
    lockTimeout: 10000
  },

  // Code generation
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas',
    migrations: './migrations',
    style: {
      quotes: 'single', // single | double
      semi: false,
      indent: 2,
      trailingComma: 'es5' // none | es5 | all
    }
  },

  // Testing
  testing: {
    seeds: './tests/seeds',
    fixtures: './tests/fixtures',
    isolation: {
      useTransactions: true,
      resetSequences: true
    }
  },

  // Plugins
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at'
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: false
    },
    rls: {
      enabled: false
    }
  },

  // Logging
  logging: {
    level: 'info', // debug | info | warn | error
    format: 'pretty', // pretty | json
    destinations: [{ type: 'console' }]
  },

  // Health checks
  health: {
    enabled: true,
    interval: 60000,
    slowQueryThreshold: 100
  }
}
```

## Configuração de Banco de Dados {#database-configuration}

`connection` aceita uma URL ou um objeto. Quando ausente, PostgreSQL e MySQL leem `host`, `port`, `database`, `user`, `password` e `ssl` diretamente de `database`. Uma conexão fornecida tem precedência para o endpoint e as credenciais. O MySQL mantém as configurações de confiança configuradas quando `DATABASE_URL` substitui o endpoint.

### Autenticação MySQL {#mysql-authentication}

Com mysql2 3.27, os plugins SHA-2 do MySQL podem exigir autenticação completa na primeira conexão ou após uma reinicialização do servidor. Para um servidor remoto, use TLS. O Kysera habilita a verificação de certificado e de nome do host com `ssl: true` ou um objeto de opções TLS. Defina `ca` com o conteúdo de um certificado de CA confiável no formato PEM para uma autoridade certificadora privada.

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

Se a URL do MySQL configurada incluir `?ssl=true`, substituir o endpoint com `DATABASE_URL` preserva a verificação de certificado e de nome do host.

Por exemplo, `mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` usa a senha `p@ss#word`. Codifique por porcentagem (percent-encode) o nome de usuário, a senha e o nome do banco de dados separadamente. O Kysera decodifica cada um uma única vez. Mantenha chaves e dados de CA fora da URL. Parâmetros TLS não suportados, verificações de certificado desabilitadas e recuperação automática de chave pública produzem um erro de configuração.

Para um servidor isolado sem TLS, obtenha sua chave pública RSA de um administrador confiável ou sistema de implantação. Passe o texto PEM como `database.serverPublicKey` ou `database.connection.serverPublicKey` em um objeto. O pinning protege apenas a troca de senha. Instruções SQL e resultados permanecem sem criptografia.

Novos projetos MySQL criados por `kysera init` usam TLS verificado por padrão. A configuração da CLI gerada e o pool da aplicação leem `MYSQL_SSL_CA` e `MYSQL_SERVER_PUBLIC_KEY` como conteúdo PEM. Para usar autenticação com pinning sem TLS, defina `MYSQL_TRANSPORT=pinned`, forneça `MYSQL_SERVER_PUBLIC_KEY` e deixe `MYSQL_SSL_CA` sem definição. Fornecer apenas uma chave mantém o TLS habilitado. Projetos existentes devem referenciar explicitamente essas variáveis de ambiente em sua própria configuração.

### String de Conexão {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

Variáveis de ambiente são interpoladas com a sintaxe `${VAR}` ou `$VAR`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### Objeto de Conexão {#connection-object}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: {
      host: 'localhost',
      port: 5432,
      database: 'myapp',
      user: 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      ssl: true
    }
  }
}
```

### Campos Estruturados (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: 'localhost',
    port: 5432,
    database: 'myapp',
    user: 'postgres',
    password: process.env.DB_PASSWORD,
    ssl: true,
    schema: 'public', // Default schema for operations
    pool: { min: 2, max: 10 }
  }
}
```

### PostgreSQL com Schema (Multi-Tenant) {#postgresql-with-schema-multi-tenant}

Para aplicações multi-tenant usando o padrão schema-per-tenant:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="Sobrescrita de Schema"}
A opção `--schema` da CLI sempre tem precedência sobre a configuração do arquivo. Isso permite executar operações em diferentes schemas sem modificar a configuração:

```bash
# Run migrations on tenant schema
kysera migrate up --schema tenant_acme

# List tables in specific schema
kysera db tables --schema auth
```
:::

### MySQL {#mysql}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'mysql',
  host: 'localhost',
  port: 3306,
  database: 'myapp',
  user: 'root',
  password: 'secret'
}
```

### SQLite {#sqlite}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'sqlite',
  database: './data/app.db'
}
```

## Configuração de Migrações {#migrations-configuration}

<!-- doc-snippet: skip -->
```typescript
migrations: {
  directory: './migrations',        // Migration file location
  pattern: '{timestamp}_{name}.ts', // Filename pattern
  tableName: 'migrations',          // Tracking table (default: 'migrations')
  schema: 'public',                 // PostgreSQL schema for the tracking table
  lockTable: true,                  // Serialize concurrent runs via a database
                                    // advisory lock (postgres/mysql; sqlite is
                                    // single-writer anyway). false = unsafe
  lockTimeout: 10000,               // Max wait for the advisory lock, in ms
  templates: {
    create: './templates/migration.ts', // Optional custom templates
    table: './templates/table.ts'
  }
}
```

:::note
`kysera migrate create` grava em `./migrations` por padrão. Defina `--dir` ou seu alias `--directory` para escolher outro local. Um `--dir` explícito tem precedência e esse comando ignora `migrations.directory`. Todos os outros comandos `migrate` respeitam a configuração.
:::

## Geração de Código {#code-generation}

<!-- doc-snippet: skip -->
```typescript
generate: {
  repositories: './src/repositories', // Repository output directory
  models: './src/models',             // Model output directory
  schemas: './src/schemas',           // Zod schema output directory
  migrations: './migrations',         // Generated migration directory
  style: {
    quotes: 'single',
    semi: false,
    indent: 2,
    trailingComma: 'es5'
  },
  templates: {
    repository: './templates/repository.ts', // Optional custom templates
    model: './templates/model.ts',
    schema: './templates/schema.ts'
  }
}
```

## Configuração de Testes {#testing-configuration}

<!-- doc-snippet: skip -->
```typescript
testing: {
  database: '${TEST_DATABASE_URL}', // Optional dedicated test database
  seeds: './tests/seeds',
  fixtures: './tests/fixtures',
  isolation: {
    useTransactions: true,            // Wrap tests in rolled-back transactions
    truncateTables: ['users', 'posts'], // Tables to truncate between tests
    resetSequences: true              // Reset auto-increment sequences
  }
}
```

## Configuração de Plugins {#plugin-configuration}

As chaves de plugin são `softDelete`, `timestamps`, `audit` e `rls`.

### Soft Delete {#soft-delete}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  softDelete: {
    enabled: true,
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']      // Only these tables
  }
}
```

### Timestamps {#timestamps}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  timestamps: {
    enabled: true,
    createdAtColumn: 'created_at',
    updatedAtColumn: 'updated_at',
    dateFormat: 'iso'               // iso | unix | date
  }
}
```

### Auditoria {#audit}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  audit: {
    enabled: true,
    auditTable: 'audit_logs',
    excludeTables: ['audit_logs', 'sessions']
  }
}
```

### Row-Level Security {#row-level-security}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  rls: {
    enabled: true,
    bypassRoles: ['admin'],
    requireContext: true,
    defaultDeny: true
  }
}
```

## Configuração de Logs {#logging-configuration}

<!-- doc-snippet: skip -->
```typescript
logging: {
  level: 'info',    // debug | info | warn | error
  format: 'pretty', // pretty | json
  destinations: [
    { type: 'console' },
    { type: 'file', path: './logs/kysera.log' }
  ],
  queries: {
    enabled: false,
    slowQueryThreshold: 100, // ms
    includeParams: false
  }
}
```

## Configuração de Saúde {#health-configuration}

<!-- doc-snippet: skip -->
```typescript
health: {
  enabled: true,
  interval: 60000,          // Check interval in ms
  slowQueryThreshold: 100,  // ms
  collectMetrics: true,
  metricsRetention: 3600000 // ms
}
```

## Variáveis de Ambiente {#environment-variables}

Use variáveis de ambiente para dados sensíveis — seja via `process.env` em uma configuração TypeScript ou interpolação `${VAR}` em strings de conexão:

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title=".env é carregado automaticamente"}
Na inicialização, a CLI carrega um arquivo `.env` do diretório de trabalho atual (se presente), portanto a interpolação `${VAR}` e `process.env` em uma configuração TypeScript veem seus valores. Variáveis já definidas no ambiente real **nunca são sobrescritas** pelo `.env` — valores fornecidos pelo CI sempre vencem.
:::

A configuração zero-config mais rápida muitas vezes é não ter nenhum `connection` no arquivo:

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` sobrescreve qualquer conexão especificada pelo arquivo de configuração (consulte [Precedência](#precedence)).

## Múltiplos Ambientes {#multiple-environments}

Mantenha os nomes de bancos de dados locais explícitos. Rejeite um `NODE_ENV` desconhecido antes de indexar a configuração e exija o host de produção e o nome do banco de dados apenas em produção.

```typescript example standalone
import { defineConfig } from '@kysera/cli'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error('Missing ' + name)
  return value
}

const env = process.env['NODE_ENV'] ?? 'development'
if (env !== 'development' && env !== 'test' && env !== 'production') {
  throw new Error('Unsupported NODE_ENV: ' + env)
}

const local = {
  development: { host: 'localhost', database: 'myapp_dev' },
  test: { host: 'localhost', database: 'myapp_test' }
}

export default defineConfig({
  database: {
    dialect: 'postgres',
    ...(env === 'production'
      ? { host: required('DB_HOST'), database: required('DB_NAME') }
      : local[env]),
    user: required('DB_USER'),
    password: required('DB_PASSWORD')
  }
})
```

## Configuração do TypeScript {#typescript-configuration}

O arquivo de configuração usa TypeScript. Certifique-se de que seu `tsconfig.json` ofereça suporte a ele:

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## Sobrescritas via CLI {#cli-overrides}

Opções de linha de comando sobrescrevem o arquivo de configuração:

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
