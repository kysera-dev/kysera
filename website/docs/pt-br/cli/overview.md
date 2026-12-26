---
title: "Visão Geral da CLI"
description: "Visão geral e instalação da ferramenta Kysera CLI"
slug: "/pt-br/docs/cli/overview"
locale: "pt-br"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# Kysera CLI {#kysera-cli}

Interface de linha de comando para Kysera - gerenciamento de banco de dados, migrações, geração de código e muito mais.

## Instalação {#installation}

Use Node.js 22.18 ou posterior para a CLI. Configure o [registro Omnitron](/pt-br/docs/getting-started#prerequisites) na raiz do projeto. O registro também fornece `@xec-sh/kit` e atua como proxy para dependências de terceiros. A leitura de pacotes não exige login.

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## Início Rápido {#quick-start}

Execute estes comandos a partir do projeto configurado. O starter cria suas próprias configurações de registro. Use um novo diretório e um banco de dados de desenvolvimento vazio. Para inspecionar os arquivos antes de instalar as dependências, adicione `--no-install` e execute `npm install` no projeto gerado em seguida.

```bash
npm exec -- kysera init my-app --database postgres --package-manager npm --no-git
cd my-app
cp .env.example .env
# Set credentials and DB_NAME in .env for an existing PostgreSQL database.
npm exec -- kysera doctor

npm exec -- kysera migrate create add_users_table
# Implement up and down in the generated migration to create and drop users.
npm exec -- kysera migrate up

# Generate database types, then CRUD operations for the users table.
npm exec -- kysera generate database
npm exec -- kysera generate crud users
npm exec -- kysera health check
```

## Opções Globais {#global-options}

```
--version              Show CLI version
--verbose              Detailed output
--quiet                Minimal output
--dry-run              Preview when the selected command supports it
--config <path>        Custom configuration file
--json                 Output as JSON
--no-color             Disable colors
--env <environment>    Set environment (default: development)
-h, --help             Display help
```

As flags globais são reconhecidas **tanto antes quanto depois** do subcomando — `kysera --json migrate status` e `kysera migrate status --json` comportam-se de forma idêntica. Quando um subcomando define a mesma flag por conta própria, o valor informado no subcomando prevalece.

O comando raiz registra deliberadamente `--version` e `--quiet` apenas como flags longas, de modo que abreviações de uma única letra como `-v` e `-q` sempre pertençam ao subcomando invocado: `kysera migrate status -v` habilita a saída detalhada e `kysera query analyze -q "SELECT 1"` passa a consulta.

## Contratos da CLI {#cli-contracts}

Estes contratos são válidos para todos os comandos — crie scripts baseados neles com confiança:

- **stdout é dado, stderr é diagnóstico.** Resultados (JSON, tabelas, SQL gerado) vão para stdout; notas de progresso, avisos e erros vão para stderr. `kysera migrate list --json > list.json` nunca captura ruído de indicadores de progresso.
- **JSON é um formato de saída, não consentimento.** Comandos com resultados JSON os emitem em stdout; erros usam um documento JSON (`{ "error": { name, message, code, suggestions } }`) em stderr. A edição interativa não pode ser executada no modo JSON; `init --json` falha antes de gravar porque a criação inicial de projetos não possui um contrato de resultado JSON.
- **Códigos de saída.** `0` em caso de sucesso, `1` em qualquer falha. `--help` e `--version` retornam `0`. `kysera doctor` retorna `0` quando nenhuma verificação falha (avisos são permitidos).
- **A confirmação é explícita.** Criação/clonagem protegida de schemas, expurgos, restauração de auditoria, alterações em lote de plugins, redefinições de configuração e correções automáticas exigem uma confirmação positiva. Sem ambos os fluxos TTY, ou no modo JSON, eles falham com `CONFIRMATION_REQUIRED`, a menos que `--force` seja passado. Recusas e cancelamentos de prompt nunca se tornam consentimento.
- **O suporte a dry-run é declarado.** O comando selecionado deve listar `--dry-run` em sua ajuda; caso contrário, `DRY_RUN_UNSUPPORTED` interrompe a execução antes da sua ação. As migrações e os geradores de auditoria/RLS implementam visualizações prévias sem escrita.
- **Inicialização.** A árvore de comandos é registrada imediatamente e as dependências pesadas são carregadas sob demanda.
- **Versão do pacote.** `kysera --version` informa a versão do pacote `@kysera/cli`.

## Grupos de Comandos {#command-groups}

### [init](/pt-br/docs/cli/init) {#init}

Omita o nome para iniciar a configuração interativa ou passe um nome e opções para uma execução automatizada via script.

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/pt-br/docs/cli/doctor) {#doctor}

Diagnostica a integridade do ambiente, da configuração, do driver e do banco de dados.

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/pt-br/docs/cli/migrate) {#migrate}

Gerenciamento de migrações de banco de dados, construído sobre `@kysera/migrations` (com bloqueio consultivo e verificação por checksum).

```bash
kysera migrate create <name>
kysera migrate up
kysera migrate down              # rolls back the most recent migration
kysera migrate status --json
kysera migrate list
kysera migrate baseline --all    # adopt an existing schema
kysera migrate verify            # detect drift in executed migrations
kysera migrate reset             # rollback everything (dangerous)
kysera migrate fresh             # drop all tables and re-run (dangerous)
```

### [generate](/pt-br/docs/cli/generate) {#generate}

Geração de código a partir do schema do banco de dados (alias: `kysera g`).

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/pt-br/docs/cli/db) {#db}

Utilitários de banco de dados.

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/pt-br/docs/cli/schema) {#schema}

Gerenciamento de schemas do PostgreSQL para arquiteturas multi-tenant.

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/pt-br/docs/cli/health) {#health}

Monitoramento de saúde e integridade.

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/pt-br/docs/cli/test) {#test}

Gerenciamento de ambientes de teste.

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/pt-br/docs/cli/audit) {#audit}

Registro de auditoria e rastreamento de histórico.

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/pt-br/docs/cli/rls) {#rls}

Row-Level Security nativo do PostgreSQL a partir de um módulo `defineRLSSchema`.

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/pt-br/docs/cli/debug) {#debug}

Ferramentas de depuração e análise de desempenho.

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/pt-br/docs/cli/query) {#query}

Utilitários de consulta ao banco de dados.

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/pt-br/docs/cli/repository) {#repository}

Introspecção e gerenciamento de repositórios.

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/pt-br/docs/cli/plugin) {#plugin}

Gerenciamento e configuração de plugins.

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## Configuração {#configuration}

Crie `kysera.config.ts` na raiz do seu projeto. Exporte um objeto simples ou use [`defineConfig`](/pt-br/docs/cli/configuration#configuration-file) para verificação de tipos.

```typescript example
export default {
  database: {
    dialect: 'postgres',
    // Connection string or object; ${VAR} is interpolated from the environment
    connection: '${DATABASE_URL}'
    // Alternatively for postgres/mysql: host, port, database, user, password, ssl
  },
  migrations: {
    directory: './migrations'
  },
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

As configurações são resolvidas com a precedência **flags > ambiente > `.env` > arquivo de configuração > padrões**: um arquivo `.env` no diretório de trabalho é carregado automaticamente (ele nunca sobrescreve variáveis já definidas no ambiente), `DATABASE_URL` sobrescreve a conexão configurada e `KYSERA_CONFIG` indica um arquivo de configuração quando `--config` não é informado. Consulte [Configuração](/pt-br/docs/cli/configuration) para a referência completa.

## Autocompletar no Shell {#shell-completions}

Scripts de autocompletar com Tab para bash, zsh e fish são gerados a partir da árvore de comandos real (todos os 15 comandos de nível superior e 61 subcomandos, incluindo opções por subcomando e valores de enumeração). Eles ficam no repositório do Kysera em [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) — baixe o arquivo para o seu shell:

```bash
# Bash — add to ~/.bashrc or ~/.bash_profile
source /path/to/kysera.bash

# Zsh
mkdir -p ~/.zsh/completions
cp kysera.zsh ~/.zsh/completions/_kysera
echo 'fpath=(~/.zsh/completions $fpath)' >> ~/.zshrc
echo 'autoload -U compinit && compinit' >> ~/.zshrc

# Fish
cp kysera.fish ~/.config/fish/completions/
```

O autocompletar também abrange valores de opções enumerados, por exemplo, `kysera init --database <TAB>` oferece `postgres mysql sqlite`.

## Suporte de Ambiente {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **Banco de Dados**: PostgreSQL, MySQL, SQLite
