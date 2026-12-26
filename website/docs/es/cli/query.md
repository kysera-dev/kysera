---
title: "query"
description: "Utilidades y herramientas de consulta de base de datos"
slug: "/es/docs/cli/query"
locale: "es"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

Utilidades de consulta a bases de datos para consultas basadas en marcas de tiempo, registros con borrado lógico y análisis de consultas.

## Comandos {#commands}

| Comando        | Descripción                                        |
| -------------- | -------------------------------------------------- |
| `by-timestamp` | Consulta registros por rangos de marcas de tiempo  |
| `soft-deleted` | Gestiona registros con borrado lógico              |
| `analyze`      | Analiza el rendimiento de las consultas            |
| `explain`      | Muestra el plan de ejecución de la consulta        |

## by-timestamp {#by-timestamp}

Consulta registros por marca de tiempo con rangos de fechas flexibles.

```bash
kysera query by-timestamp [options]
```

### Opciones {#options}

| Opción                | Descripción                                                        |
| --------------------- | ------------------------------------------------------------------ |
| `-t, --table <name>`  | Nombre de la tabla a consultar (obligatorio)                       |
| `-c, --column <name>` | Nombre de la columna de marca de tiempo (por defecto: created_at)  |
| `--from <date>`       | Fecha de inicio (formato ISO)                                      |
| `--to <date>`         | Fecha de fin (formato ISO)                                         |
| `--last <duration>`   | Últimas N horas/días/semanas/meses (p. ej., 24h, 7d, 2w, 1m)       |
| `--order <dir>`       | Orden de clasificación: asc o desc (por defecto: desc)              |
| `-l, --limit <n>`     | Limita los resultados (por defecto: 100)                           |
| `--json`              | Emite la salida en formato JSON                                    |
| `--config <path>`     | Ruta al archivo de configuración                                   |

### Formato de duración {#duration-format}

La opción `--last` acepta estos formatos:

- `Nh` - Últimas N horas (p. ej., `24h`)
- `Nd` - Últimos N días (p. ej., `7d`)
- `Nw` - Últimas N semanas (p. ej., `2w`)
- `Nm` - Últimos N meses (p. ej., `1m`)

### Ejemplos {#examples}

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

### Salida {#output}

Los resultados se muestran en una tabla formateada con todas las columnas de la tabla consultada. Los valores NULL aparecen en gris y las fechas se formatean como cadenas ISO.

## soft-deleted {#soft-deleted}

Gestiona registros con borrado lógico en tablas que usan el plugin `@kysera/soft-delete`.

```bash
kysera query soft-deleted [options]
```

### Opciones {#options-1}

| Opción                | Descripción                                                       |
| --------------------- | ----------------------------------------------------------------- |
| `-t, --table <name>`  | Nombre de la tabla a consultar (obligatorio)                      |
| `-c, --column <name>` | Nombre de la columna de borrado lógico (por defecto: deleted_at)  |
| `-r, --restore <id>`  | Restaura un registro con borrado lógico por su ID                 |
| `--purge`             | Elimina permanentemente todos los registros con borrado lógico    |
| `--force`             | Omite la confirmación al purgar                                   |
| `-l, --limit <n>`     | Limita los resultados (por defecto: 100)                          |
| `--json`              | Emite la salida en formato JSON                                   |
| `--config <path>`     | Ruta al archivo de configuración                                  |
| `-s, --schema <name>` | Nombre del esquema de PostgreSQL (por defecto: public)            |

### Ejemplos {#examples-1}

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

Analiza el rendimiento de las consultas e identifica oportunidades de optimización.

```bash
kysera query analyze [options]
```

La consulta se pasa mediante `-q/--query` o se lee desde un archivo con `-f/--file` — no hay ningún argumento posicional.

### Opciones {#options-2}

| Opción                  | Descripción                                                         |
| ----------------------- | ------------------------------------------------------------------- |
| `-q, --query <sql>`     | Consulta SQL a analizar                                             |
| `-f, --file <path>`     | Lee la consulta desde un archivo                                    |
| `--format <type>`       | Formato de salida: simple, detailed, json (por defecto: simple)     |
| `-i, --show-indexes`    | Muestra información sobre el uso de índices                         |
| `-s, --show-statistics` | Muestra estadísticas de las tablas                                  |
| `--suggestions`         | Muestra sugerencias de optimización (por defecto: true)             |
| `-b, --benchmark <n>`   | Ejecuta una prueba de rendimiento de la consulta N veces (def: 1)   |
| `--json`                | Emite resultados en JSON (equivalente a `--format json`)            |
| `-c, --config <path>`   | Ruta al archivo de configuración                                    |

### Ejemplos {#examples-2}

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

### Salida {#output-1}

El análisis incluye:

- Detección del tipo de consulta
- Referencias a tablas
- Recomendaciones de uso de índices
- Posibles problemas de rendimiento
- Sugerencias de optimización

## explain {#explain}

Muestra el plan de ejecución de la consulta obtenido de la base de datos.

```bash
kysera query explain [options]
```

Al igual que `analyze`, la consulta proviene de `-q/--query` o `-f/--file` — no hay ningún argumento posicional.

### Opciones {#options-3}

| Opción                | Descripción                                                        |
| --------------------- | ------------------------------------------------------------------ |
| `-q, --query <sql>`   | Consulta SQL a explicar                                            |
| `-f, --file <path>`   | Lee la consulta desde un archivo                                   |
| `-a, --analyze`       | Ejecuta la consulta y muestra tiempos reales (EXPLAIN ANALYZE)     |
| `-v, --verbose`       | Muestra salida detallada                                           |
| `--format <type>`     | Formato de salida: text, json, tree, yaml (por defecto: text)      |
| `--buffers`           | Muestra el uso de búferes (PostgreSQL)                             |
| `--costs`             | Muestra estimaciones de coste (por defecto: true)                  |
| `--timing`            | Muestra información de tiempos (por defecto: true)                 |
| `--summary`           | Muestra un resumen al final (por defecto: true)                    |
| `--json`              | Emite resultados en JSON (equivalente a `--format json`)           |
| `-c, --config <path>` | Ruta al archivo de configuración                                   |
| `-s, --schema <name>` | Nombre del esquema de PostgreSQL (por defecto: public)             |

### Ejemplos {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### Planes específicos por base de datos {#database-specific-plans}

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

### Auditoría de actividad reciente {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### Gestión de borrados lógicos {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### Diagnóstico de rendimiento {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## Configuración {#configuration}

Los comandos de consulta utilizan la configuración de base de datos de `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Véase también {#see-also}

- [Comandos de depuración](/es/docs/cli/debug) - Depuración y perfilado de consultas
- [@kysera/soft-delete](/es/docs/plugins/soft-delete) - Plugin de borrado lógico
- [Guía de paginación](/es/docs/guides/pagination) - Paginación por cursor y por desplazamiento
