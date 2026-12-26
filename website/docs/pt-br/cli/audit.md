---
title: "audit"
description: "Registro de auditoria e rastreamento de histórico"
slug: "/pt-br/docs/cli/audit"
locale: "pt-br"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

Comandos de registro de auditoria e rastreamento de histórico para visualizar, gerenciar e analisar logs de auditoria.

## Comandos {#commands}

| Comando   | Descrição                                               |
| --------- | ------------------------------------------------------- |
| `init`    | Gera uma migração que cria a tabela de auditoria        |
| `logs`    | Consulta logs de auditoria com filtros                  |
| `history` | Exibe a linha do tempo do histórico da entidade         |
| `restore` | Restaura uma entidade a partir do log de auditoria      |
| `stats`   | Estatísticas dos logs de auditoria                      |
| `cleanup` | Limpa logs de auditoria antigos                         |
| `compare` | Compara versões de uma entidade                         |
| `diff`    | Exibe diferenças entre versões                          |

## init {#init}

Gera uma migração que cria a tabela de logs de auditoria — a alternativa gerenciada por esquema em vez de deixar o [@kysera/audit](/pt-br/docs/plugins/audit) criar a tabela automaticamente no primeiro uso.

```bash
kysera audit init
```

### Opções {#options}

| Opção                 | Descrição                                                               |
| --------------------- | ----------------------------------------------------------------------- |
| `--table <name>`      | Nome da tabela de auditoria (padrão: da configuração ou `audit_logs`)   |
| `--dialect-ddl`       | Emite DDL ajustado ao dialeto em vez do esquema portável do plugin      |
| `-d, --dir <path>`    | Diretório de migrações (padrão: da configuração)                        |
| `-c, --config <path>` | Caminho para o arquivo de configuração                                  |

### DDL Portável vs Ajustado ao Dialeto {#portable-vs-dialect-tuned-ddl}

Por padrão, a migração corresponde ao esquema **portável** que o plugin cria automaticamente: colunas `TEXT` em tudo, payloads JSON armazenados como texto serializado e `changed_at` como uma string ISO-8601. Isso funciona de forma idêntica no PostgreSQL, MySQL e SQLite.

`--dialect-ddl` troca portabilidade por capacidade de consulta no dialeto configurado:

| Dialeto    | Tipos ajustados                                               | Extras                                                        |
| ---------- | ------------------------------------------------------------- | ------------------------------------------------------------- |
| PostgreSQL | Payloads `JSONB`, `TIMESTAMPTZ`, chave primária `IDENTITY`    | Índices em `(table_name, entity_id)` e `changed_at`           |
| MySQL      | Payloads `JSON`, `DATETIME(3)`, `AUTO_INCREMENT`              | Mesmos índices                                                |
| SQLite     | Tipos portáveis (TEXT já é nativo de qualquer forma)          | Mesmos índices                                                |

O plugin grava os mesmos valores de qualquer maneira (strings JSON e timestamps ISO são convertidos pelo banco de dados) — mas uma migração ajustada ao dialeto fica vinculada àquele dialeto. `--dialect-ddl` exige `database.dialect` na sua configuração.

### Exemplo {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

O comando respeita `--dry-run` global (relata sem gravar) e `--json` global (emite `{ file, table, mode, dialect }`, onde `mode` é `"portable"` ou `"dialect"`). Ele se recusa a sobrescrever um arquivo de migração existente com o mesmo nome.

## logs {#logs}

Consulta logs de auditoria com opções flexíveis de filtragem.

```bash
kysera audit logs [options]
```

### Opções {#options-1}

| Opção                    | Descrição                                               |
| ------------------------ | ------------------------------------------------------- |
| `-t, --table <name>`     | Filtra pelo nome da tabela                              |
| `-u, --user <id>`        | Filtra pelo ID do usuário                               |
| `-a, --action <type>`    | Filtra pela ação: INSERT, UPDATE, DELETE                |
| `-l, --limit <n>`        | Limita o número de resultados (padrão: 50)              |
| `--since <datetime>`     | Exibe logs a partir da data/hora (ISO 8601)             |
| `--until <datetime>`     | Exibe logs até a data/hora (ISO 8601)                   |
| `-e, --entity-id <id>`   | Filtra pelo ID da entidade                              |
| `--json`                 | Saída em JSON                                           |
| `-v, --verbose`          | Exibe informações detalhadas, incluindo alterações      |
| `-c, --config <path>`    | Caminho para o arquivo de configuração                  |
| `-s, --schema <name>`    | Nome do esquema PostgreSQL (padrão: public)             |

### Exemplos {#examples}

```bash
# View recent audit logs
kysera audit logs

# Filter by table
kysera audit logs --table users

# Filter by action type
kysera audit logs --action UPDATE

# Filter by user
kysera audit logs --user "admin-123"

# Filter by time range
kysera audit logs --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by entity
kysera audit logs --table orders --entity-id "order-456"

# Verbose output with change details
kysera audit logs --table users --verbose

# Output as JSON
kysera audit logs --json
```

### Saída {#output}

**Visualização em Tabela (padrão):**

| ID  | Hora             | Tabela | Ação | Entidade | Usuário | Alterações |
| --- | ---------------- | ------ | ---- | -------- | ------- | ---------- |
| 123 | `2025-01-15 10:00` | users  | ~    | user-1   | admin   | 3          |
| 122 | `2025-01-15 09:45` | orders | +    | order-5  | system  | -          |

Símbolos de ação:

- `+` INSERT (verde)
- `~` UPDATE (amarelo)
- `-` DELETE (vermelho)

**Visualização Detalhada (com `--verbose`):**

```
Audit Log #123
--------------------------------------------------
  Timestamp: 2025-01-15 10:00:00
  Table: users
  Action: UPDATE
  Entity ID: user-1
  User: admin

  Changes:
      email: "old@example.com" -> "new@example.com"
      name: "Old Name" -> "New Name"
      updated_at: 2025-01-14... -> 2025-01-15...
```

## history {#history}

Exibe a linha do tempo completa do histórico de uma entidade específica.

```bash
kysera audit history <table> <id> [options]
```

### Argumentos {#arguments}

| Argumento | Descrição      |
| --------- | -------------- |
| `table`   | Nome da tabela |
| `id`      | ID da entidade |

### Opções {#options-2}

| Opção                 | Descrição                                                             |
| --------------------- | --------------------------------------------------------------------- |
| `-l, --limit <n>`     | Limita o número de resultados (padrão: 20)                            |
| `--show-values`       | Exibe os valores alterados                                            |
| `--json`              | Saída em JSON                                                         |
| `--reverse`           | Exibe do mais antigo para o mais novo (padrão: mais novo primeiro)    |
| `-c, --config <path>` | Caminho para o arquivo de configuração                                |
| `-s, --schema <name>` | Nome do esquema PostgreSQL (padrão: public)                           |

### Exemplos {#examples-1}

```bash
# View entity history
kysera audit history users user-123

# Show with change details
kysera audit history users user-123 --show-values

# Show more history
kysera audit history orders order-456 --limit 50

# Chronological order
kysera audit history users user-123 --reverse
```

### Saída {#output-1}

```
Entity History: users #user-123

Current State
  {"id": "user-123", "email": "current@example.com", ...}

|- 2025-01-15 10:00:00 | UPDATE | admin
|   Audit #123
|   Changed fields:
|     email: "old@example.com" -> "current@example.com"
|
|- 2025-01-10 14:30:00 | UPDATE | system
|   Audit #120
|   Changed fields:
|     last_login: NULL -> 2025-01-10...
|
+- 2025-01-01 09:00:00 | INSERT | admin
    Audit #100
    Created with:
      id: "user-123"
      email: "original@example.com"
      ...

--------------------------------------------------
Summary:
  Total Changes: 3
  Time Span: 14 days, 1 hours
  Actions: INSERT (1), UPDATE (2)
  Top Users: admin (2), system (1)
```

## restore {#restore}

Restaura uma entidade para um estado anterior a partir do log de auditoria.

```bash
kysera audit restore <audit-id> [options]
```

### Argumentos {#arguments-1}

| Argumento  | Descrição                                       |
| ---------- | ----------------------------------------------- |
| `audit-id` | ID do log de auditoria a partir do qual restaurar |

### Opções {#options-3}

| Opção                 | Descrição                                  |
| --------------------- | ------------------------------------------ |
| `--dry-run`           | Pré-visualiza a restauração sem executar   |
| `--force`             | Pula o prompt de confirmação               |
| `--json`              | Saída em JSON                              |
| `-c, --config <path>` | Caminho para o arquivo de configuração     |

### Exemplos {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### Saída {#output-2}

```
Restoring from Audit Log #123

Table: users
Entity ID: user-123
Restore Point: 2025-01-15 10:00:00

Changes to apply:
  email: "current@example.com" -> "old@example.com"
  name: "Current Name" -> "Old Name"

? Proceed with restore? (y/N)
```

## stats {#stats}

Exibe estatísticas e insights dos logs de auditoria.

```bash
kysera audit stats [options]
```

### Opções {#options-4}

| Opção                     | Descrição                                                 |
| ------------------------- | --------------------------------------------------------- |
| `-t, --table <name>`      | Filtra estatísticas por nome da tabela                    |
| `-u, --user <id>`         | Filtra estatísticas por ID do usuário                     |
| `-p, --period <duration>` | Período de tempo: 1h, 1d, 1w, 1m (padrão: 1d)             |
| `-f, --format <type>`     | Formato de saída: table, json, chart (padrão: table)      |
| `-c, --config <path>`     | Caminho para o arquivo de configuração                    |

### Exemplos {#examples-3}

```bash
# Overall statistics for last day
kysera audit stats

# Statistics for last week
kysera audit stats --period 1w

# Statistics for specific table
kysera audit stats --table users

# Statistics for specific user
kysera audit stats --user "admin-123"

# Output as JSON
kysera audit stats --format json

# Statistics for last month as chart
kysera audit stats --period 1m --format chart
```

### Saída {#output-3}

```
Audit Log Statistics
──────────────────────────────────────────────────

Time Range: 2025-01-01 to 2025-01-15

Total Entries: 15,432

By Action:
  INSERT: 5,234 (33.9%)
  UPDATE: 8,456 (54.8%)
  DELETE: 1,742 (11.3%)

By Table:
  orders:    8,234 (53.4%)
  users:     4,567 (29.6%)
  products:  2,631 (17.0%)

By User:
  system:    9,000 (58.3%)
  admin:     4,432 (28.7%)
  api-user:  2,000 (13.0%)

Peak Activity:
  Day: Monday (3,456 entries)
  Hour: 14:00-15:00 (1,234 entries)

Storage:
  Total Size: 45.2 MB
  Avg Entry Size: 2.9 KB
```

## cleanup {#cleanup}

Limpa logs de auditoria antigos para gerenciar armazenamento.

```bash
kysera audit cleanup [options]
```

### Opções {#options-5}

| Opção                     | Descrição                                                       |
| ------------------------- | --------------------------------------------------------------- |
| `--older-than <duration>` | Exclui logs mais antigos que a duração especificada (30d, 3m, 1y) |
| `-t, --table <name>`      | Limpa apenas uma tabela específica                              |
| `--dry-run`               | Pré-visualiza a limpeza sem excluir                             |
| `--force`                 | Pula o prompt de confirmação                                    |
| `--batch-size <n>`        | Exclui em lotes (padrão: 1000)                                  |
| `-c, --config <path>`     | Caminho para o arquivo de configuração                          |

### Exemplos {#examples-4}

```bash
# Preview cleanup of logs older than 90 days
kysera audit cleanup --older-than 90d --dry-run

# Clean logs older than 3 months
kysera audit cleanup --older-than 3m

# Clean specific table
kysera audit cleanup --table users --older-than 30d

# Force cleanup without confirmation
kysera audit cleanup --older-than 90d --force

# Cleanup in smaller batches
kysera audit cleanup --older-than 1y --batch-size 500
```

### Saída {#output-4}

```
Audit Log Cleanup Preview
──────────────────────────────────────────────────

Criteria: Logs older than 90 days (before 2024-10-15)

Entries to delete:
  users:    2,345 entries
  orders:   5,678 entries
  products: 1,234 entries

  Total: 9,257 entries
  Storage freed: ~26.8 MB

? Proceed with cleanup? (y/N)
```

## compare {#compare}

Compara duas versões de uma entidade.

```bash
kysera audit compare <id1> <id2> [options]
```

### Argumentos {#arguments-2}

| Argumento | Descrição                      |
| --------- | ------------------------------ |
| `id1`     | Primeiro ID de log de auditoria |
| `id2`     | Segundo ID de log de auditoria  |

### Opções {#options-6}

| Opção                 | Descrição                              |
| --------------------- | -------------------------------------- |
| `--json`              | Saída em JSON                          |
| `--show-values`       | Exibe os valores completos dos campos  |
| `-c, --config <path>` | Caminho para o arquivo de configuração |

### Exemplos {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

Exibe as diferenças entre versões de uma entidade.

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### Argumentos {#arguments-3}

| Argumento | Descrição                                                              |
| --------- | ---------------------------------------------------------------------- |
| `table`   | Nome da tabela                                                         |
| `id`      | ID da entidade                                                         |
| `from`    | ID do log de auditoria ou timestamp de origem (opcional)               |
| `to`      | ID do log de auditoria ou timestamp de destino (opcional, padrão: atual) |

### Opções {#options-7}

| Opção                 | Descrição                              |
| --------------------- | -------------------------------------- |
| `--json`              | Saída em JSON                          |
| `-u, --unified`       | Exibe no formato diff unificado        |
| `--no-color`          | Desativa saída colorida                |
| `-c, --config <path>` | Caminho para o arquivo de configuração |

### Exemplos {#examples-6}

```bash
# Diff from specific audit to current
kysera audit diff users user-123 100

# Diff between two versions
kysera audit diff users user-123 100 123

# Unified diff format
kysera audit diff users user-123 100 --unified

# Output as JSON
kysera audit diff users user-123 100 123 --json
```

## Requisitos {#requirements}

Os comandos de consulta (`logs`, `history`, `restore`, `stats`, `cleanup`, `compare`, `diff`) funcionam na tabela que o `@kysera/audit` grava — colunas `operation`, `changed_by` e `changed_at`, com payloads JSON armazenados como texto — no **PostgreSQL, MySQL e SQLite** (a existência é verificada via introspecção do banco de dados, não por `information_schema`). O nome da tabela segue `plugins.audit.auditTable` da sua configuração (padrão `audit_logs`). Se a tabela estiver ausente, você verá uma breve dica de configuração em vez de um erro.

Para configurar a tabela, gere e execute a migração:

```bash
kysera audit init
kysera migrate up
```

:::note{title="Tabelas de auditoria de versões do Kysera anteriores à 0.9"}
Tabelas de auditoria muito antigas usavam as colunas `action`, `user_id` e `created_at`. Os comandos de consulta agora utilizam o esquema atual do plugin (`operation` / `changed_by` / `changed_at`); em uma tabela legada anterior à versão 0.9, eles falharão com erros de coluna desconhecida. Migre essas tabelas renomeando as colunas (por exemplo, `ALTER TABLE audit_logs RENAME COLUMN action TO operation`, e da mesma forma `user_id` → `changed_by`, `created_at` → `changed_at`).
:::

## Veja Também {#see-also}

- [@kysera/audit](/pt-br/docs/plugins/audit) - Configuração do plugin de auditoria
- [Comandos de Histórico](/pt-br/docs/cli/query) - Consulta por timestamp
- [Comandos de Depuração](/pt-br/docs/cli/debug) - Análise de erros
