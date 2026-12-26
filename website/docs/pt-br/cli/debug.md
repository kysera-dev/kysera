---
title: "debug"
description: "Ferramentas de depuração e análise de desempenho"
slug: "/pt-br/docs/cli/debug"
locale: "pt-br"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

Ferramentas de depuração e análise de desempenho para queries SQL e operações de banco de dados.

:::warning{title="Passe queries com --query, não com -q"}
A forma curta `-q` é consumida pela flag global de modo silencioso (quiet), portanto `kysera debug profile -q "SELECT 1"` falha com "too many arguments". Sempre use a forma longa `--query` (como nos exemplos abaixo).
:::

## Comandos {#commands}

| Comando           | Descrição                                               |
| ----------------- | ------------------------------------------------------- |
| `sql`             | Monitoramento e depuração de queries SQL em tempo real  |
| `profile`         | Profiling de queries e análise de desempenho            |
| `errors`          | Análise de erros e diagnósticos                         |
| `circuit-breaker` | Status e gerenciamento do circuit breaker               |
| `analyzer`        | Analisador de padrões de queries                        |

## sql {#sql}

Monitoramento e depuração de queries SQL em tempo real.

```bash
kysera debug sql [options]
```

### Opções {#options}

| Opção                       | Descrição                                             |
| --------------------------- | ----------------------------------------------------- |
| `-w, --watch`               | Modo watch — monitora queries em tempo real           |
| `-f, --filter <pattern>`    | Filtra queries por padrão (regex)                     |
| `-h, --highlight <keyword>` | Destaca palavras-chave específicas                    |
| `--show-params`             | Exibe parâmetros da query                             |
| `--show-duration`           | Exibe o tempo de execução da query                    |
| `-l, --limit <n>`           | Limita o número de queries exibidas (padrão: 50)      |
| `-c, --config <path>`       | Caminho para o arquivo de configuração                |

### Exemplos {#examples}

```bash
# Watch queries in real-time
kysera debug sql --watch

# Watch with duration display
kysera debug sql --watch --show-duration

# Filter queries by pattern
kysera debug sql --watch --filter "SELECT.*users"

# Highlight specific keywords
kysera debug sql --watch --highlight "JOIN"

# Show query parameters
kysera debug sql --watch --show-params

# Analyze recent queries from logs
kysera debug sql --limit 100
```

### Saída {#output}

No modo watch, cada query é exibida com:

- Timestamp
- ID da query e status (✓ sucesso / ✗ erro)
- Duração (se `--show-duration`)
- Contagem de linhas
- SQL com destaque de sintaxe
- Parâmetros (se `--show-params`)

O comando também fornece estatísticas resumidas:

- Principais padrões de queries por frequência
- Queries lentas (>1s)
- Queries com falha e seus erros
- Taxa de sucesso, duração média, duração P95

## profile {#profile}

Profiling de queries e análise de desempenho com métricas estatísticas.

```bash
kysera debug profile [options]
```

### Opções {#options-1}

| Opção                    | Descrição                                          |
| ------------------------ | -------------------------------------------------- |
| `-q, --query <sql>`      | Query SQL para fazer profiling                     |
| `-t, --table <name>`     | Faz profiling de queries em uma tabela específica  |
| `-o, --operation <type>` | Tipo de operação: select, insert, update, delete   |
| `-i, --iterations <n>`   | Número de iterações (padrão: 100)                  |
| `-w, --warmup <n>`       | Número de execuções de aquecimento (padrão: 10)    |
| `--show-plan`            | Exibe o plano de execução da query                 |
| `--compare <query>`      | Compara com outra query                            |
| `--json`                 | Saída em JSON                                      |
| `-c, --config <path>`    | Caminho para o arquivo de configuração             |

### Exemplos {#examples-1}

```bash
# Profile a specific query
kysera debug profile --query "SELECT * FROM users WHERE status = 'active'"

# Profile table operations
kysera debug profile --table users --operation select

# Profile with execution plan
kysera debug profile --query "SELECT * FROM orders" --show-plan

# Compare two queries
kysera debug profile \
  --query "SELECT * FROM users WHERE id = 1" \
  --compare "SELECT * FROM users WHERE email = 'test@example.com'"

# Custom iterations
kysera debug profile --query "SELECT 1" --iterations 1000 --warmup 50
```

### Saída {#output-1}

Os resultados do profiling incluem:

**Métricas de desempenho:**

- Duração média
- Duração mínima/máxima
- Percentis P50 (Mediana), P95, P99
- Desvio padrão

**Distribuição do tempo de resposta:**

- Histograma mostrando a distribuição dos tempos

**Plano de execução** (com `--show-plan`):

- PostgreSQL: saída de EXPLAIN ANALYZE
- MySQL: saída de EXPLAIN
- SQLite: saída de EXPLAIN QUERY PLAN

**Análise:**

- Classificação de desempenho (Excelente/Bom/Moderado/Ruim)
- Classificação de consistência baseada no desvio padrão

## errors {#errors}

Análise de erros e diagnósticos.

```bash
kysera debug errors [options]
```

### Opções {#options-2}

| Opção                    | Descrição                                                       |
| ------------------------ | --------------------------------------------------------------- |
| `-s, --since <datetime>` | Exibe erros desde a data/hora (ISO 8601)                        |
| `--until <datetime>`     | Exibe erros até a data/hora (ISO 8601)                          |
| `-l, --limit <n>`        | Limita o número de resultados (padrão: 100)                     |
| `-p, --pattern <regex>`  | Filtra erros por padrão                                         |
| `-g, --group-by <field>` | Agrupa por: error, table, operation, user (padrão: error)       |
| `--show-queries`         | Exibe as queries que falharam                                   |
| `--json`                 | Saída em JSON                                                   |
| `-c, --config <path>`    | Caminho para o arquivo de configuração                          |

### Exemplos {#examples-2}

```bash
# Show recent errors
kysera debug errors

# Show errors in a time window
kysera debug errors --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by pattern and show the failing queries
kysera debug errors --pattern "unique" --show-queries

# Group errors by table
kysera debug errors --group-by table
```

## circuit-breaker {#circuit-breaker}

Status e gerenciamento do circuit breaker.

```bash
kysera debug circuit-breaker [options]
```

### Opções {#options-3}

| Opção                  | Descrição                                             |
| ---------------------- | ----------------------------------------------------- |
| `-a, --action <type>`  | Ação: status, reset, open, close (padrão: status)     |
| `-s, --service <name>` | Nome do serviço: database, cache, api                 |
| `-w, --watch`          | Modo watch — monitora em tempo real                   |
| `--force`              | Confirma o reset sem solicitar confirmação            |
| `--json`               | Saída em JSON                                         |
| `-c, --config <path>`  | Caminho para o arquivo de configuração                |

### Exemplos {#examples-3}

```bash
# Check circuit breaker status
kysera debug circuit-breaker --action status

# Check specific service
kysera debug circuit-breaker --service database

# Reset circuit breaker
kysera debug circuit-breaker --action reset

# Manually open circuit breaker
kysera debug circuit-breaker --action open --service database

# Close circuit breaker
kysera debug circuit-breaker --action close --service database

# Watch mode - real-time monitoring
kysera debug circuit-breaker --watch

# Configure threshold and timeout
kysera debug circuit-breaker --threshold 10 --timeout 60000
```

### Estados do Circuit Breaker {#circuit-breaker-states}

| Estado      | Descrição                                          |
| ----------- | -------------------------------------------------- |
| `CLOSED`    | Operação normal, as requisições passam normalmente |
| `OPEN`      | Circuito aberto, as requisições falham rapidamente |
| `HALF_OPEN` | Testando se o serviço se recuperou                 |

A redefinição (reset) exige `--force` explícito em modo não interativo ou JSON. Leituras e
gravações usam o mesmo banco de dados de `--config`; apenas os serviços selecionados são alterados.
O sucesso é reportado após a conclusão da persistência. A ausência de estado é reportada como
uma observação vazia, e erros de conexão ou gravação fazem o comando falhar em vez
de fabricar padrões saudáveis.

`--watch` é uma visualização de status interativa. Ela relê o banco de dados selecionado um
segundo após cada atualização concluída, para que as queries nunca se sobreponham e uma leitura
lenta ou com falha não possa ser exibida como um snapshot saudável recente. Ctrl+C ou SIGTERM
encerra a visualização após a limpeza de qualquer leitura em andamento. A automação com JSON usa
snapshots `--json` individuais; combinar JSON ou uma mutação com `--watch` é
rejeitado antes de conectar. Limites de erro e intervalos de nova tentativa são observados
a partir do estado de runtime persistido; este comando não os configura.

## analyzer {#analyzer}

Analisador de queries para identificar oportunidades de otimização, uso de índices e insights de desempenho.

```bash
kysera debug analyzer [options]
```

### Opções {#options-4}

| Opção                 | Descrição                                              |
| --------------------- | ------------------------------------------------------ |
| `-q, --query <sql>`   | Query SQL para analisar                                |
| `-t, --table <name>`  | Analisa queries de uma tabela específica               |
| `-e, --explain`       | Exibe o plano de execução                              |
| `-s, --suggestions`   | Exibe sugestões de otimização (padrão: true)           |
| `-i, --indexes`       | Analisa o uso de índices                               |
| `--statistics`        | Exibe estatísticas da tabela                           |
| `--json`              | Saída em JSON                                          |
| `-c, --config <path>` | Caminho para o arquivo de configuração                 |

### Exemplos {#examples-4}

```bash
# Analyze a specific query
kysera debug analyzer --query "SELECT * FROM users WHERE email = 'test@example.com'"

# Analyze with execution plan
kysera debug analyzer --query "SELECT * FROM orders" --explain

# Analyze table indexes
kysera debug analyzer --table users --indexes

# Show table statistics
kysera debug analyzer --table orders --statistics

# Get optimization suggestions
kysera debug analyzer --query "SELECT * FROM users" --suggestions

# Full analysis with all features
kysera debug analyzer --table users --indexes --statistics --suggestions

# Output as JSON
kysera debug analyzer --table users --json
```

### Saída {#output-2}

**Análise da query:**

- Custo estimado e linhas
- Recomendações de índices
- Detecção de índices ausentes
- Pontuação de complexidade da query

**Análise de índices (com `--indexes`):**

- Estatísticas de uso de índices
- Índices não utilizados
- Índices duplicados
- Índices recomendados

**Estatísticas da tabela (com `--statistics`):**

- Contagem de linhas
- Tamanho da tabela
- Tamanho dos índices
- Tamanho médio da linha

## Configuração {#configuration}

Os comandos de depuração usam a configuração de banco de dados de `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Requisitos {#requirements}

Alguns recursos de depuração exigem configuração adicional:

### Tabela de log de queries {#query-logging-table}

Para `debug sql` sem modo watch:

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Plugin Kysera Debug {#kysera-debug-plugin}

Para registro automático de queries, envolva seu banco de dados com `withDebug` de `@kysera/debug`:

```typescript
import { withDebug } from '@kysera/debug'

const db = withDebug(baseDb, {
  logQuery: true, // Log every query (default: true)
  logParams: false, // Include bound parameters
  slowQueryThreshold: 1000, // ms; slower queries are flagged
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms): ${sql}`)
  },
  maxMetrics: 1000 // Metrics buffer size
})
```

Um `logger` personalizado também pode ser fornecido para direcionar a saída pelo seu próprio sistema de logs.

## Veja também {#see-also}

- [Comandos Health](/pt-br/docs/cli/health) - Monitoramento de saúde do banco de dados
- [@kysera/debug](/pt-br/docs/api/debug) - API do plugin de depuração
- [@kysera/infra](/pt-br/docs/api/infra) - Circuit breaker e resiliência
