---
title: "init"
description: "Inicialize um novo projeto Kysera"
slug: "/pt-br/docs/cli/init"
locale: "pt-br"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

Gere um projeto inicial com a [CLI do Kysera](/pt-br/docs/cli/overview#installation) usando prompts interativos ou opções de linha de comando. A CLI grava a [URL do registro Omnitron](/pt-br/docs/getting-started#prerequisites) no `.npmrc` do novo projeto. Ela também grava `pnpm-workspace.yaml` para pnpm ou `.yarnrc.yml` para Yarn. As configurações geradas não contêm credenciais e mantêm a sua configuração de usuário intacta.

O projeto inicial requer Node.js 22.18.0 ou superior. Ele fixa os pacotes do Kysera na versão da CLI e usa os intervalos de dependências da CLI para o Kysely e o driver selecionado. Os templates TypeScript para PostgreSQL e SQLite incluem os tipos de seus respectivos drivers.

A função gerada `checkConnection()` executa `SELECT 1`, que funciona antes da primeira migração. Uma consulta com falha faz o projeto inicial básico encerrar com status diferente de zero, a rota de saúde REST retornar HTTP 503 e o resolver de saúde GraphQL reportar `unhealthy`.

## Uso {#usage}

```bash
kysera init [project-name]
```

Omita o nome do projeto para configuração interativa em um terminal. Em um script, passe o nome do projeto e as opções explicitamente. `--json` não é suportado e falha antes que arquivos sejam gravados.

:::caution{title="Diretório atual"}
Um diretório nomeado deve ser novo ou estar vazio. `kysera init .` pode coexistir com arquivos não relacionados. Ele verifica os caminhos planejados antes de gravar e recusa sobrescrever arquivos existentes. Uma configuração de gerenciador de pacotes, lockfile ou `node_modules` pode causar `REGISTRY_CONFLICT`. Escolha um novo diretório nesse caso.

Com o Git habilitado, um `.git` existente ou um destino Git explícito no ambiente causa `GIT_TARGET_CONFLICT`. A inicialização tenta fazer commit apenas dos arquivos gerados. Use `--no-git --no-install` para revisá-los antes de executar qualquer uma das etapas. Se o instalador falhar, corrija o problema relatado e execute o comando de instalação do gerenciador de pacotes selecionado no projeto gerado.
:::

## Opções {#options}

```
-t, --template <name>         Project template (default: basic)
                              Options: basic, api, graphql, monorepo
-d, --database <dialect>      Database dialect (default: postgres)
                              Options: postgres, mysql, sqlite
-p, --plugins <list>          Comma-separated plugin names
                              Default: timestamps,soft-delete
--package-manager <pm>        Package manager (npm/pnpm/yarn/bun)
--typescript                  Use TypeScript (default: true)
--no-typescript               Use JavaScript
--git                         Initialize git repository (default: true)
--no-git                      Skip git initialization
--install                     Install dependencies (default: true)
--no-install                  Skip dependency installation
```

## Templates {#templates}

As árvores abaixo mostram os templates TypeScript. Todos incluem um módulo de banco de dados e um arquivo de ambiente de exemplo. Projetos PostgreSQL e MySQL também incluem `SECURITY.md`.

### basic {#basic}

Configuração mínima com os pacotes principais:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   └── repositories/
├── migrations/
├── tests/
├── package.json
├── tsconfig.json
├── kysera.config.ts
├── .env.example
├── .npmrc
├── .gitignore
├── README.md
└── SECURITY.md
```

### api {#api}

Configuração de API REST com Express.js:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   └── middleware/
├── migrations/
└── ...
```

### graphql {#graphql}

Servidor GraphQL com Apollo:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── schema/
│   ├── dataloaders/
│   ├── resolvers/
│   └── repositories/
└── ...
```

### monorepo {#monorepo}

Estrutura de diretórios de monorepo:

```text
my-app/
├── apps/
│   ├── api/
│   └── worker/
├── packages/
│   ├── database/
│   ├── repositories/
│   └── schemas/
└── ...
```

Para o template monorepo, `--package-manager pnpm` adiciona `apps/*` e `packages/*` ao `pnpm-workspace.yaml`. Outros templates pnpm usam `.`. Adicione sua própria configuração do Turbo se desejar orquestração de tarefas.

## Plugins Disponíveis {#available-plugins}

Os pacotes selecionados são adicionados como dependências e marcados como habilitados na configuração da CLI. O módulo `database` do projeto inicial cria uma instância do Kysely. Registre os plugins com [`createExecutor`](/pt-br/docs/api/executor) ou [`createORM`](/pt-br/docs/api/repository) para habilitar seu comportamento em tempo de execução.

- `timestamps` - `created_at`/`updated_at` automáticos
- `soft-delete` - Funcionalidade de exclusão lógica (soft delete)
- `audit` - Registro de auditoria
- `rls` - Segurança em nível de linha (Row-level security)

## Exemplos {#examples}

### Modo Interativo {#interactive-mode}

```bash
kysera init
```

### Não Interativo {#non-interactive}

```bash
# API with PostgreSQL
kysera init my-app -d postgres -t api

# GraphQL with MySQL
kysera init my-app -d mysql -t graphql

# With specific plugins
kysera init my-app -p timestamps,audit,rls

# Current directory (empty)
kysera init . -d postgres --no-git
```

### Projetos JavaScript {#javascript-projects}

No Kysera 0.10.7, `--no-typescript` cria arquivos-fonte JavaScript ESM, `kysera.config.js` e `eslint.config.js`. Ele omite `tsconfig.json`, os scripts de build e verificação de tipos TypeScript e dependências de desenvolvimento exclusivas de TypeScript. As migrações geradas usam o padrão `{timestamp}_{name}.js`.

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

O script `migrate:create` gerado passa `--no-ts`. Para uma invocação direta da CLI, use `kysera migrate create create_users --no-ts`. A aplicação é executada a partir de `src/index.js`, e `npm run dev` usa o modo watch do Node.

## Arquivos Gerados {#generated-files}

### kysera.config.ts {#kyseraconfigts}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'my-app',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || ''
  },
  migrations: {
    directory: './migrations'
  },
  plugins: {
    timestamps: { enabled: true },
    softDelete: { enabled: true }
  }
}
```

O estado das migrações é rastreado na tabela padrão `migrations`; defina `migrations.tableName` apenas se precisar de uma tabela diferente.

### .env.example {#envexample}

```
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=my-app
DB_USER=postgres
DB_PASSWORD=

# Application
NODE_ENV=development
PORT=3000
```

Copie o arquivo para `.env` e defina as credenciais para um banco de dados existente. A CLI lê `.env` no diretório de trabalho e preserva variáveis já definidas no ambiente. O projeto inicial autônomo lê `process.env`. Para um projeto inicial TypeScript compilado, carregue o arquivo explicitamente ao executar o Node.

```bash
npm run build
node --env-file=.env dist/index.js
```
