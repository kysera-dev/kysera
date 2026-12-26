---
title: "migrate"
description: "Comandos de migração de banco de dados"
slug: "/pt-br/docs/cli/migrate"
locale: "pt-br"
canonicalId: "cli/migrate"
canonicalSha256: "9718f87195749046"
---

# kysera migrate {#kysera-migrate}

Gerenciamento de migrações de banco de dados. Este é o grupo de comandos que você usará no dia a dia: criar um arquivo de migração, aplicá-lo, verificar em que estado o banco de dados está e — quando algo der errado — reverter, adotar ou verificar. Ele é construído diretamente sobre o executor [@kysera/migrations](/pt-br/docs/api/migrations), portanto uma aplicação usando a biblioteca e a CLI compartilham o mesmo comportamento e a mesma tabela de rastreamento.

## Referência Rápida {#quick-reference}

| Comando    | Descrição                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------- |
| `create`   | Criar um novo arquivo de migração                                                         |
| `up`       | Executar migrações pendentes                                                              |
| `down`     | Reverter migrações (padrão: a mais recente)                                               |
| `status`   | Exibir migrações executadas vs. pendentes                                                 |
| `list`     | Listar todas as migrações                                                                 |
| `baseline` | Marcar migrações como executadas sem executá-las                                          |
| `verify`   | Verificar se as migrações executadas correspondem aos arquivos em disco (desvio de checksum) |
| `reset`    | Reverter todas as migrações (perigoso!)                                                   |
| `fresh`    | Remover todas as tabelas e reexecutar as migrações (perigoso!)                            |

## Como as Execuções São Rastreadas e Bloqueadas {#how-runs-are-tracked-and-locked}

- **Tabela de rastreamento** — as migrações executadas são registradas na tabela `migrations` (configurável via `migrations.tableName`): `name` como chave primária, `executed_at`, além de uma coluna `checksum` anulável que a CLI mantém para `verify`. O formato é compatível com tabelas criadas diretamente pelo `@kysera/migrations` (a coluna de checksum é adicionada no local) e com tabelas de versões mais antigas da CLI (suas colunas extras continuam sendo preenchidas).
- **Advisory locks** — no PostgreSQL e no MySQL, execuções concorrentes são serializadas por meio de um advisory lock de banco de dados (o SQLite permite apenas um escritor por vez por natureza). Um segundo `kysera migrate up` aguarda até `migrations.lockTimeout` (padrão de 10s) e então falha com o código de erro `MIGRATION_LOCKED` — ele nunca executa intercalado. Desative com `migrations.lockTable: false` (inseguro).
- **Registro atômico** — cada migração é executada dentro de uma transação *em conjunto com* a escrita na tabela de rastreamento, para que uma falha repentina no meio da execução não possa deixar uma migração aplicada mas não registrada.
- **Leituras somente leitura** — `status`, `list`, `verify` e todo `--dry-run` realizam zero escritas; eles nem sequer criam a tabela de rastreamento.

## Arquivos de Migração {#migration-files}

Os arquivos ficam em `migrations.directory` (padrão `./migrations`) e são nomeados `YYYYMMDDHHMMSS_name.ts` — os arquivos são executados em ordem pelo nome do arquivo, e `.ts`, `.js` e `.mjs` são todos descobertos. Toda migração deve exportar tanto `up` quanto `down`:

```typescript title="migrations/20260802140146_create_users.ts" example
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

Migrações em TypeScript são importadas diretamente — sem etapa de build. Isso depende da remoção de tipos do Node (a CLI requer Node >= 22.18, onde o recurso está disponível; o Bun também funciona), portanto mantenha as migrações em sintaxe TypeScript removível: anotações de tipo são permitidas, enums e namespaces não. Dois arquivos com o mesmo nome base (por exemplo, cópias `.ts` e `.js`) causam erro.

## create {#create}

Cria um novo arquivo de migração. O prefixo de timestamp é gerado para você.

```bash
kysera migrate create add_users_table
```

**Opções:**

| Opção                   | Descrição                                                                  |
| ----------------------- | -------------------------------------------------------------------------- |
| `-d, --dir <path>`      | Diretório de migrações (padrão: `./migrations`)                            |
| `--directory <path>`    | Alias para `--dir`                                                         |
| `-t, --template <type>` | Template de migração (padrão: `default`)                                   |
| `--ts` / `--no-ts`      | Gerar TypeScript (padrão) ou JavaScript                                    |
| `--table <name>`        | Nome da tabela para templates baseados em tabela                           |
| `--columns <list>`      | Definições de colunas separadas por vírgula (`name:type:nullable:default`) |
| `--json`                | Exibir `{ name, filename, path, template, timestamp }` como JSON           |

:::note
`migrate create` aceita `--dir` ou `--directory`. Um `--dir` explícito prevalece quando ambos são definidos. Este comando ignora a configuração `migrations.directory`. Todos os outros comandos `migrate` respeitam a configuração.
:::

**Templates:** `default`, `create-table`, `alter-table`, `add-columns`, `drop-columns`, `create-index`, `drop-index`, `add-foreign-key`, `seed-data`. Os templates `alter-table`, `add-columns`, `drop-columns` e `add-foreign-key` exigem `--table`; `create-table` deriva o nome da tabela a partir do nome da migração (`add_posts` → `posts`) quando `--table` é omitido.

Para `seed-data`, especifique `--table` e preencha as linhas em `up`. O `down` gerado lança um erro até que você substitua sua guarda por uma reversão com escopo exato nessas linhas. Registre identificadores estáveis e exercite ambas as direções em um banco de dados isolado antes de aplicar a migração.

**Exemplos:**

```bash
# Empty up/down skeleton
kysera migrate create add_users_table

# Create-table skeleton with columns
kysera migrate create create_posts --template create-table --table posts \
  --columns "title:varchar(255),body:text:nullable,views:integer::0"

# JavaScript migration
kysera migrate create add_flags --no-ts
```

## up {#up}

Executa migrações pendentes, das mais antigas às mais recentes.

```bash
kysera migrate up
```

**Opções:**

| Opção                  | Descrição                                              |
| ---------------------- | ------------------------------------------------------ |
| `-t, --to <migration>` | Migrar até uma migração específica (inclusive)         |
| `--steps <number>`     | Número de migrações a executar                         |
| `--count <number>`     | Alias para `--steps`                                   |
| `--dry-run`            | Exibir o plano de execução sem tocar no banco de dados |
| `-v, --verbose`        | Exibir saída detalhada                                 |
| `-c, --config <path>`  | Caminho para o arquivo de configuração                 |
| `--json`               | Exibir resultados como JSON                            |
| `-s, --schema <name>`  | Nome do schema PostgreSQL (padrão: `public`)           |

**Exemplos:**

```bash
# Run everything pending
kysera migrate up

# Only the next two
kysera migrate up --steps 2

# Everything up to and including a target
kysera migrate up --to 20260802140146_add_posts

# See the plan first
kysera migrate up --dry-run
```

O progresso vai para stderr, uma linha por migração:

```
Running migrations
↑ 20260802140146_add_posts ✓ (85ms)
↑ 20260802140146_add_users ✓ (5ms)

[OK] 2 migrations completed successfully (90ms)
```

**Formatos JSON** — uma execução real emite `{ executed, count, duration, dryRun: false }`; um dry run emite o plano:

```bash
$ kysera migrate up --dry-run --json
{
  "dryRun": true,
  "count": 2,
  "plan": [
    { "name": "20260802140146_add_posts", "path": "/work/my-app/migrations/20260802140146_add_posts.ts" },
    { "name": "20260802140146_add_users", "path": "/work/my-app/migrations/20260802140146_add_users.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

Se uma migração falhar, a execução para nesse ponto (migrações já aplicadas permanecem aplicadas — cada uma é executada em sua própria transação) e o erro lista exatamente quais migrações foram aplicadas antes da falha e quais restam, além do caminho do arquivo que falhou.

:::note{title="up --force foi removido"}
Versões anteriores da CLI tinham uma flag `up --force`; o executor reconstruído não possui modo force para `up` — corrija a migração com falha e execute novamente.
:::

## down {#down}

Reverte migrações, das mais recentes às mais antigas. **Por padrão, apenas a única migração mais recente é revertida.**

```bash
kysera migrate down
```

**Opções:**

| Opção                  | Descrição                                              |
| ---------------------- | ------------------------------------------------------ |
| `--steps <number>`     | Número de migrações a reverter                         |
| `--count <number>`     | Alias para `--steps`                                   |
| `-t, --to <migration>` | Reverter tudo *após* a migração informada              |
| `--all`                | Reverter todas as migrações                            |
| `--dry-run`            | Exibir o plano de reversão sem tocar no banco de dados |
| `-v, --verbose`        | Exibir saída detalhada                                 |
| `-c, --config <path>`  | Caminho para o arquivo de configuração                 |
| `--force`              | Pular prompt de confirmação (usado por `--all`)        |
| `--json`               | Exibir resultados como JSON                            |
| `-s, --schema <name>`  | Nome do schema PostgreSQL (padrão: `public`)           |

**Exemplos:**

```bash
# Rollback the most recent migration (no prompt)
kysera migrate down

# Rollback the last three
kysera migrate down --steps 3

# Rollback everything applied after a target (the target itself stays)
kysera migrate down --to 20260802140146_add_posts

# Rollback everything — prompts in a terminal, requires --force headless
kysera migrate down --all --force

# Preview
kysera migrate down --dry-run
```

**Formatos JSON** — `{ rolledBack, count, duration, dryRun: false }` para uma execução real; um dry run tem o mesmo formato `{ dryRun: true, count, plan, table, dialect }` que `up --dry-run --json`.

:::warning{title="Semântica de reversão"}
- `down` sem opções reverte exatamente **uma** migração — e faz isso sem um prompt de confirmação. Use `--dry-run` primeiro se não tiver certeza do que está no topo.
- `--to <name>` reverte tudo o que foi executado *após* `<name>`, deixando o próprio `<name>` aplicado.
- `--all` é protegido: ele solicita confirmação em um TTY e **falha** em CI/pipes/modo JSON a menos que `--force` seja informado — operações destrutivas nunca prosseguem automaticamente.
- Se o arquivo de uma migração registrada tiver sido excluído, `down` recusa (`FILE_NOT_FOUND`) em vez de ignorá-lo silenciosamente e deixar o schema e o registro fora de sincronia. Restaure o arquivo ou adote o estado atual com `baseline`.
:::

## status {#status}

Exibe migrações executadas vs. pendentes. Somente leitura.

```bash
kysera migrate status
```

**Opções:**

| Opção                 | Descrição                                          |
| --------------------- | -------------------------------------------------- |
| `--json`              | Exibir como JSON                                   |
| `-v, --verbose`       | Exibir detalhes de dialeto/schema/diretório/tabela |
| `-c, --config <path>` | Caminho para o arquivo de configuração             |
| `-s, --schema <name>` | Nome do schema PostgreSQL (padrão: `public`)       |

A saída em texto lista as migrações executadas (com timestamps, sinalizando qualquer uma cujo arquivo tenha desaparecido) e as pendentes. O formato JSON é estável para consumidores de CI:

```bash
$ kysera migrate status --json
{
  "total": 2,
  "executed": [
    {
      "name": "20260802140146_add_posts",
      "executedAt": "2026-08-02T08:01:47.000Z",
      "checksum": "818423de0f33a778218558a64d0524c3e95193aa..."
    }
  ],
  "pending": [
    { "name": "20260802150000_add_comments", "path": "/work/my-app/migrations/20260802150000_add_comments.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

Com `--verbose --json`, um objeto `database` é adicionado (dialect, schema, connection) — a string de conexão sempre tem as credenciais ocultadas.

## list {#list}

Lista migrações, opcionalmente filtradas. Somente leitura; funciona sem um banco de dados acessível quando o diretório de migrações ainda não existe (emite `[]`).

```bash
kysera migrate list
```

**Opções:**

| Opção                 | Descrição                                    |
| --------------------- | -------------------------------------------- |
| `--pending`           | Exibir apenas migrações pendentes            |
| `--executed`          | Exibir apenas migrações executadas           |
| `--json`              | Exibir como JSON                             |
| `-c, --config <path>` | Caminho para o arquivo de configuração       |
| `-s, --schema <name>` | Nome do schema PostgreSQL (padrão: `public`) |

`list --json` é um **array** simples — uma entrada por migração:

```bash
$ kysera migrate list --json
[
  {
    "name": "20260802140146_add_posts",
    "timestamp": "20260802140146",
    "status": "executed",
    "executedAt": "2026-08-02T08:01:47.000Z",
    "path": "/work/my-app/migrations/20260802140146_add_posts.ts"
  }
]
```

## baseline {#baseline}

Marca migrações como executadas **sem executá-las** — para adotar um schema que já existe (criado manualmente, por outra ferramenta ou por uma restauração de banco de dados).

```bash
kysera migrate baseline <names...>
kysera migrate baseline --all
```

**Opções:**

| Opção                 | Descrição                                      |
| --------------------- | ---------------------------------------------- |
| `--all`               | Fazer baseline de todas as migrações pendentes |
| `-v, --verbose`       | Exibir saída detalhada                         |
| `-c, --config <path>` | Caminho para o arquivo de configuração         |
| `--json`              | Exibir resultados como JSON                    |
| `-s, --schema <name>` | Nome do schema PostgreSQL (padrão: `public`)   |

Nomes já executados são ignorados (reportados, não são um erro); nomes desconhecidos falham com a lista de migrações disponíveis. Formato JSON: `{ marked, skipped, count, table, dialect }`.

**Fluxo típico — adotando um banco de dados existente:**

```bash
# The schema already matches migrations 1..N; record that fact:
kysera migrate baseline --all

# From here on, only new migrations actually run:
kysera migrate up
```
## verify {#verify}

Compara as migrações executadas com os arquivos em disco usando os checksums SHA-256 registrados no momento da execução. Essa é a sua proteção contra reescritas de histórico: uma migração editada *depois* de ter sido executada significa que o arquivo não descreve mais o que foi aplicado ao banco de dados.

```bash
kysera migrate verify
```

**Opções:**

| Opção                 | Descrição                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------ |
| `--update`            | Armazena os checksums atuais dos arquivos para registros executados que não possuem nenhum |
| `-v, --verbose`       | Exibe saída detalhada                                                                      |
| `-c, --config <path>` | Caminho para o arquivo de configuração                                                     |
| `--json`              | Exibe os resultados em formato JSON                                                        |
| `-s, --schema <name>` | Nome do schema no PostgreSQL (padrão: `public`)                                            |

Três tipos de ocorrências:

| Tipo               | Significado                                                                       | Falha na verificação |
| ------------------ | --------------------------------------------------------------------------------- | -------------------- |
| `modified`         | O conteúdo do arquivo difere do checksum registrado na execução                   | Sim                  |
| `missing_file`     | O arquivo de uma migração executada não existe mais                               | Sim                  |
| `unknown_checksum` | O registro é anterior aos checksums (CLI mais antiga ou gravado pela biblioteca)  | Não (apenas aviso)   |

Em caso de divergência, o comando encerra com código `1` e código de erro `MIGRATION_DRIFT`. Registros sem checksums podem adotar os hashes atuais dos arquivos usando `--update` (checksums existentes que não correspondem nunca são sobrescritos).

```bash
$ kysera migrate verify --json
{
  "ok": true,
  "checked": 2,
  "pending": 0,
  "adopted": [],
  "issues": [],
  "table": "migrations",
  "dialect": "postgres"
}
```

## reset {#reset}

Reverte **todas** as migrações. Opcionalmente, executa novamente as migrações e os seeds em seguida.

```bash
kysera migrate reset --force
```

**Opções:**

| Opção                 | Descrição                                      |
| --------------------- | ---------------------------------------------- |
| `--force`             | Pula a solicitação de confirmação              |
| `--run`               | Executa as migrações novamente após o reset    |
| `--seed`              | Executa os seeds após o reset                  |
| `-c, --config <path>` | Caminho para o arquivo de configuração         |
| `-v, --verbose`       | Exibe saída detalhada                          |
| `--json`              | Exibe os resultados em formato JSON            |
| `-s, --schema <name>` | Nome do schema no PostgreSQL (padrão: `public`) |

## fresh {#fresh}

Remove **todas as tabelas** no schema (não apenas as criadas por migrações) e, em seguida, executa todas as migrações do zero.

```bash
kysera migrate fresh --force
```

**Opções:**

| Opção                 | Descrição                                      |
| --------------------- | ---------------------------------------------- |
| `--seed`              | Executa os seeds após a migração               |
| `--force`             | Pula a solicitação de confirmação              |
| `-c, --config <path>` | Caminho para o arquivo de configuração         |
| `-v, --verbose`       | Exibe saída detalhada                          |
| `--json`              | Exibe os resultados em formato JSON            |
| `-s, --schema <name>` | Nome do schema no PostgreSQL (padrão: `public`) |

:::danger{title="reset e fresh destroem dados"}
`reset` executa cada `down()` na ordem inversa; `fresh` remove todas as tabelas no schema de destino (CASCADE no PostgreSQL), incluindo aquelas que nenhuma migração criou. Ambos solicitam confirmação em um TTY e **falham sem `--force`** em ambientes não interativos. Faça um backup antes (`kysera db dump -o backup.sql`).
:::

## Receitas de CI {#ci-recipes}

```bash
# Fail the pipeline when migrations are pending
test "$(kysera migrate status --json | jq '.pending | length')" -eq 0

# Detect migration-history tampering
kysera migrate verify        # exits 1 on drift

# Review what a deploy would do
kysera migrate up --dry-run --json | jq -r '.plan[].name'

# Apply, with machine-readable result
kysera migrate up --json
```

Jobs de deploy concorrentes são seguros no PostgreSQL/MySQL: o advisory lock faz com que o segundo runner aguarde e, depois, falhe com `MIGRATION_LOCKED` (também presente como `error.code` no modo `--json` em stderr) caso o primeiro ainda esteja em execução após `migrations.lockTimeout`.

## Schemas multi-tenant {#multi-tenant-schemas}

Todo subcomando aceita `-s, --schema <name>` para operar em um schema do PostgreSQL diferente de `public` — cada schema recebe sua própria tabela de controle. Precedência: flag `--schema` > `migrations.schema` > `database.schema` > `public`. Consulte [schema](/pt-br/docs/cli/schema) para provisionar schemas de tenants.

```bash
kysera migrate up --schema tenant_acme
kysera migrate status --schema tenant_acme --json
```

## Veja também {#see-also}

- [@kysera/migrations](/pt-br/docs/api/migrations) — o runner da biblioteca sobre o qual a CLI é construída
- [db](/pt-br/docs/cli/db) — dump/restore antes e depois de operações destrutivas
- [doctor](/pt-br/docs/cli/doctor) — inclui uma verificação do estado das migrações
- [Configuração](/pt-br/docs/cli/configuration) — definições de `migrations.*`
