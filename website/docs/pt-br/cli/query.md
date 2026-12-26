---
title: "query"
description: "Utilitários e ferramentas de consulta ao banco de dados"
slug: "/pt-br/docs/cli/query"
locale: "pt-br"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

Utilitários de consulta ao banco de dados para consultas baseadas em timestamp, registros com soft delete e análise de consultas.

## Comandos {#commands}

| Comando        | Descrição                                      |
| -------------- | ---------------------------------------------- |
| `by-timestamp` | Consulta registros por intervalos de timestamp |
| `soft-deleted` | Gerencia registros com soft delete             |
| `analyze`      | Analisa o desempenho da consulta               |
| `explain`      | Exibe o plano de execução da consulta          |

## by-timestamp {#by-timestamp}

Consulta registros por timestamp com intervalos de datas flexíveis.

```bash
kysera query by-timestamp [options]
```

### Opções {#options}

| Opção                 | Descrição                                                  |
| --------------------- | ---------------------------------------------------------- |
| `-t, --table <name>`  | Nome da tabela a consultar (obrigatório)                   |
| `-c, --column <name>` | Nome da coluna de timestamp (padrão: created_at)           |
| `--from <date>`       | Data inicial (formato ISO)                                 |
| `--to <date>`         | Data final (formato ISO)                                   |
| `--last <duration>`   | Últimas N horas/dias/semanas/meses (ex.: 24h, 7d, 2w, 1m)  |
| `--order <dir>`       | Ordem de classificação: asc ou desc (padrão: desc)         |
| `-l, --limit <n>`     | Limite de resultados (padrão: 100)                         |
| `--json`              | Saída em JSON                                              |
| `--config <path>`     | Caminho para o arquivo de configuração                     |

### Formato de duração {#duration-format}

A opção `--last` aceita estes formatos:

- `Nh` - Últimas N horas (ex.: `24h`)
- `Nd` - Últimos N dias (ex.: `7d`)
- `Nw` - Últimas N semanas (ex.: `2w`)
- `Nm` - Últimos N meses (ex.: `1m`)

### Exemplos {#examples}

```bash
# Query users created in the last 24 hours
kysera query by-timestamp --table users --last 24h

# Query orders from last 7 days
kysera query by-timestamp --table orders --last 7d

# Query with specific date range
kysera query by-timestamp --table posts \
  --from "2025-01-01" \
  --to "2025-01-31"

# Query by updated_at column
kysera query by-timestamp --table products \
  --column updated_at \
  --last 1w

# Query oldest first
kysera query by-timestamp --table logs --last 24h --order asc

# Output as JSON
kysera query by-timestamp --table events --last 1h --json
```

### Saída {#output}

Os resultados são exibidos em uma tabela formatada mostrando todas as colunas da tabela consultada. Valores NULL são exibidos em cinza e as datas são formatadas como strings ISO.

## soft-deleted {#soft-deleted}

Gerencia registros com soft delete em tabelas que usam o plugin @kysera/soft-delete.

```bash
kysera query soft-deleted [options]
```

### Opções {#options-1}

| Opção                 | Descrição                                                |
| --------------------- | -------------------------------------------------------- |
| `-t, --table <name>`  | Nome da tabela a consultar (obrigatório)                 |
| `-c, --column <name>` | Nome da coluna de soft delete (padrão: deleted_at)       |
| `-r, --restore <id>`  | Restaura um registro com soft delete pelo ID             |
| `--purge`             | Exclui permanentemente todos os registros com soft delete |
| `--force`             | Ignora a confirmação para a limpeza permanente (`--purge`) |
| `-l, --limit <n>`     | Limite de resultados (padrão: 100)                       |
| `--json`              | Saída em JSON                                            |
| `--config <path>`     | Caminho para o arquivo de configuração                   |
| `-s, --schema <name>` | Nome do schema PostgreSQL (padrão: public)               |

### Exemplos {#examples-1}

```bash
# List soft-deleted users
kysera query soft-deleted -t users

# List soft-deleted records with custom column
kysera query soft-deleted -t users -c deleted_at

# Restore a specific record
kysera query soft-deleted -t users --restore 123

# Purge all soft-deleted records (with confirmation)
kysera query soft-deleted -t users --purge

# Purge without confirmation
kysera query soft-deleted -t users --purge --force
```

## analyze {#analyze}

Analisa o desempenho da consulta e identifica oportunidades de otimização.

```bash
kysera query analyze [options]
```

A consulta é passada via `-q/--query` ou lida de um arquivo com `-f/--file` — não há argumento posicional.

### Opções {#options-2}

| Opção                   | Descrição                                                |
| ----------------------- | -------------------------------------------------------- |
| `-q, --query <sql>`     | Consulta SQL a analisar                                  |
| `-f, --file <path>`     | Lê a consulta de um arquivo                              |
| `--format <type>`       | Formato de saída: simple, detailed, json (padrão: simple) |
| `-i, --show-indexes`    | Exibe informações sobre uso de índices                   |
| `-s, --show-statistics` | Exibe estatísticas da tabela                             |
| `--suggestions`         | Exibe sugestões de otimização (padrão: true)             |
| `-b, --benchmark <n>`   | Executa benchmark da consulta N vezes (padrão: 1)        |
| `--json`                | Exibe resultados em JSON (o mesmo que `--format json`)   |
| `-c, --config <path>`   | Caminho para o arquivo de configuração                   |

### Exemplos {#examples-2}

```bash
# Analyze a SELECT query
kysera query analyze -q "SELECT * FROM users WHERE status = 'active'"

# Analyze a query stored in a file
kysera query analyze -f ./queries/dashboard.sql

# Detailed report with index usage and statistics
kysera query analyze -q "SELECT * FROM orders" --format detailed -i -s

# Benchmark the query 10 times
kysera query analyze -q "SELECT * FROM users" -b 10

# Machine-readable output
kysera query analyze -q "SELECT * FROM users" --format json
```

### Saída {#output-1}

A análise inclui:

- Detecção do tipo de consulta
- Referências a tabelas
- Recomendações de uso de índices
- Possíveis problemas de desempenho
- Sugestões de otimização

## explain {#explain}

Exibe o plano de execução da consulta a partir do banco de dados.

```bash
kysera query explain [options]
```

Assim como em `analyze`, a consulta vem de `-q/--query` ou `-f/--file` — não há argumento posicional.

### Opções {#options-3}

| Opção                 | Descrição                                                     |
| --------------------- | ------------------------------------------------------------- |
| `-q, --query <sql>`   | Consulta SQL a explicar                                       |
| `-f, --file <path>`   | Lê a consulta de um arquivo                                   |
| `-a, --analyze`       | Executa a consulta e exibe os tempos reais (EXPLAIN ANALYZE)  |
| `-v, --verbose`       | Exibe saída detalhada                                         |
| `--format <type>`     | Formato de saída: text, json, tree, yaml (padrão: text)       |
| `--buffers`           | Exibe uso de buffers (PostgreSQL)                             |
| `--costs`             | Exibe estimativas de custo (padrão: true)                     |
| `--timing`            | Exibe informações de tempo (padrão: true)                     |
| `--summary`           | Exibe resumo ao final (padrão: true)                          |
| `--json`              | Exibe resultados em JSON (o mesmo que `--format json`)        |
| `-c, --config <path>` | Caminho para o arquivo de configuração                        |
| `-s, --schema <name>` | Nome do schema PostgreSQL (padrão: public)                    |

### Exemplos {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### Planos específicos por banco de dados {#database-specific-plans}

**PostgreSQL:**

```
EXPLAIN [ANALYZE] <query>
```

**MySQL:**

```
EXPLAIN <query>
```

**SQLite:**

```
EXPLAIN QUERY PLAN <query>
```

## Casos de uso {#use-cases}

### Auditoria de atividades recentes {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### Gerenciamento de soft deletes {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### Diagnóstico de desempenho {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## Configuração {#configuration}

Os comandos de consulta utilizam a configuração de banco de dados definida em `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Veja também {#see-also}

- [Comandos de depuração](/pt-br/docs/cli/debug) - Depuração e profiling de consultas
- [@kysera/soft-delete](/pt-br/docs/plugins/soft-delete) - Plugin de soft delete
- [Guia de paginação](/pt-br/docs/guides/pagination) - Paginação por cursor e por offset
