---
title: "debug"
description: "Herramientas de depuración y análisis de rendimiento"
slug: "/es/docs/cli/debug"
locale: "es"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

Herramientas de depuración y análisis de rendimiento para consultas SQL y operaciones de base de datos.

:::warning{title="Pasa las consultas con --query, no con -q"}
La opción corta `-q` la consume la bandera global de modo silencioso, por lo que `kysera debug profile -q "SELECT 1"` falla con "too many arguments". Usa siempre la forma larga `--query` (como en los ejemplos siguientes).
:::

## Comandos {#commands}

| Comando           | Descripción                                                 |
| ----------------- | ----------------------------------------------------------- |
| `sql`             | Monitoreo y depuración de consultas SQL en tiempo real      |
| `profile`         | Perfilado de consultas y análisis de rendimiento            |
| `errors`          | Análisis de errores y diagnósticos                          |
| `circuit-breaker` | Estado y gestión del circuit breaker                        |
| `analyzer`        | Analizador de patrones de consultas                         |

## sql {#sql}

Monitoreo y depuración de consultas SQL en tiempo real.

```bash
kysera debug sql [options]
```

### Opciones {#options}

| Opción                      | Descripción                                                       |
| --------------------------- | ----------------------------------------------------------------- |
| `-w, --watch`               | Modo observación: monitorea consultas en tiempo real              |
| `-f, --filter <pattern>`    | Filtra consultas por patrón (regex)                               |
| `-h, --highlight <keyword>` | Resalta palabras clave específicas                                |
| `--show-params`             | Muestra los parámetros de la consulta                             |
| `--show-duration`           | Muestra el tiempo de ejecución de la consulta                     |
| `-l, --limit <n>`           | Limita el número de consultas a mostrar (por defecto: 50)         |
| `-c, --config <path>`       | Ruta al archivo de configuración                                  |

### Ejemplos {#examples}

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

### Salida {#output}

En el modo observación, cada consulta se muestra con:

- Marca de tiempo
- ID de consulta y estado (✓ éxito / ✗ error)
- Duración (si se pasa `--show-duration`)
- Cantidad de filas
- SQL con resaltado de sintaxis
- Parámetros (si se pasa `--show-params`)

El comando también ofrece estadísticas resumidas:

- Patrones de consultas más frecuentes
- Consultas lentas (>1s)
- Consultas fallidas con errores
- Tasa de éxito, duración promedio y duración P95

## profile {#profile}

Perfilado de consultas y análisis de rendimiento con métricas estadísticas.

```bash
kysera debug profile [options]
```

### Opciones {#options-1}

| Opción                   | Descripción                                         |
| ------------------------ | --------------------------------------------------- |
| `-q, --query <sql>`      | Consulta SQL a perfilar                             |
| `-t, --table <name>`     | Perfila consultas en una tabla específica           |
| `-o, --operation <type>` | Tipo de operación: select, insert, update, delete   |
| `-i, --iterations <n>`   | Número de iteraciones (por defecto: 100)            |
| `-w, --warmup <n>`       | Número de ejecuciones de calentamiento (por defecto: 10) |
| `--show-plan`            | Muestra el plan de ejecución de la consulta         |
| `--compare <query>`      | Compara con otra consulta                           |
| `--json`                 | Salida en formato JSON                              |
| `-c, --config <path>`    | Ruta al archivo de configuración                    |

### Ejemplos {#examples-1}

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

### Salida {#output-1}

Los resultados del perfilado incluyen:

**Métricas de rendimiento:**

- Duración promedio
- Duración mínima/máxima
- Percentiles P50 (mediana), P95 y P99
- Desviación estándar

**Distribución de tiempos de respuesta:**

- Histograma que muestra la distribución de tiempos

**Plan de ejecución** (con `--show-plan`):

- PostgreSQL: salida de EXPLAIN ANALYZE
- MySQL: salida de EXPLAIN
- SQLite: salida de EXPLAIN QUERY PLAN

**Análisis:**

- Calificación de rendimiento (Excelente/Bueno/Moderado/Deficiente)
- Calificación de consistencia basada en la desviación estándar

## errors {#errors}

Análisis de errores y diagnósticos.

```bash
kysera debug errors [options]
```

### Opciones {#options-2}

| Opción                   | Descripción                                                      |
| ------------------------ | ---------------------------------------------------------------- |
| `-s, --since <datetime>` | Muestra errores desde la fecha y hora (ISO 8601)                 |
| `--until <datetime>`     | Muestra errores hasta la fecha y hora (ISO 8601)                 |
| `-l, --limit <n>`        | Limita el número de resultados (por defecto: 100)                |
| `-p, --pattern <regex>`  | Filtra errores por patrón                                        |
| `-g, --group-by <field>` | Agrupa por: error, table, operation, user (por defecto: error)   |
| `--show-queries`         | Muestra las consultas que fallaron                               |
| `--json`                 | Salida en formato JSON                                           |
| `-c, --config <path>`    | Ruta al archivo de configuración                                 |

### Ejemplos {#examples-2}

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

Estado y gestión del circuit breaker.

```bash
kysera debug circuit-breaker [options]
```

### Opciones {#options-3}

| Opción                 | Descripción                                               |
| ---------------------- | --------------------------------------------------------- |
| `-a, --action <type>`  | Acción: status, reset, open, close (por defecto: status)  |
| `-s, --service <name>` | Nombre del servicio: database, cache, api                 |
| `-w, --watch`          | Modo observación: monitorea en tiempo real                |
| `--force`              | Confirma el restablecimiento sin solicitar confirmación   |
| `--json`               | Salida en formato JSON                                    |
| `-c, --config <path>`  | Ruta al archivo de configuración                          |

### Ejemplos {#examples-3}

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

### Estados del circuit breaker {#circuit-breaker-states}

| Estado      | Descripción                                       |
| ----------- | ------------------------------------------------- |
| `CLOSED`    | Operación normal, las solicitudes pasan           |
| `OPEN`      | Circuito abierto, las solicitudes fallan rápido   |
| `HALF_OPEN` | Probando si el servicio se recuperó               |

El restablecimiento requiere `--force` de forma explícita en modo no interactivo o JSON. Las lecturas y
escrituras usan la misma base de datos de `--config`; solo se modifican los servicios seleccionados.
El éxito se informa una vez completada la persistencia. La falta de estado se informa como
una observación vacía, y los errores de conexión o escritura hacen fallar el comando en lugar
de fabricar valores predeterminados saludables.

`--watch` es una vista de estado interactiva. Vuelve a leer la base de datos seleccionada un
segundo después de cada actualización completada, por lo que las consultas nunca se solapan y una lectura
lenta o fallida no puede mostrarse como una instantánea saludable reciente. Ctrl+C o SIGTERM
detienen la vista después de limpiar cualquier lectura en curso. La automatización con JSON usa
instantáneas individuales con `--json`; combinar JSON o una mutación con `--watch` se
rechaza antes de conectar. Los umbrales de error e intervalos de reintento se observan
a partir del estado en tiempo de ejecución persistido; este comando no los configura.

## analyzer {#analyzer}

Analizador de consultas para identificar oportunidades de optimización, uso de índices e información de rendimiento.

```bash
kysera debug analyzer [options]
```

### Opciones {#options-4}

| Opción                | Descripción                                             |
| --------------------- | ------------------------------------------------------- |
| `-q, --query <sql>`   | Consulta SQL a analizar                                 |
| `-t, --table <name>`  | Analiza consultas de una tabla específica               |
| `-e, --explain`       | Muestra el plan de ejecución                            |
| `-s, --suggestions`   | Muestra sugerencias de optimización (por defecto: true) |
| `-i, --indexes`       | Analiza el uso de índices                               |
| `--statistics`        | Muestra estadísticas de la tabla                        |
| `--json`              | Salida en formato JSON                                  |
| `-c, --config <path>` | Ruta al archivo de configuración                        |

### Ejemplos {#examples-4}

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

### Salida {#output-2}

**Análisis de consultas:**

- Costo estimado y filas
- Recomendaciones de índices
- Detección de índices faltantes
- Puntuación de complejidad de la consulta

**Análisis de índices (con `--indexes`):**

- Estadísticas de uso de índices
- Índices no utilizados
- Índices duplicados
- Índices recomendados

**Estadísticas de tabla (con `--statistics`):**

- Cantidad de filas
- Tamaño de la tabla
- Tamaño de los índices
- Tamaño promedio de fila

## Configuración {#configuration}

Los comandos de depuración usan la configuración de base de datos de `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Requisitos {#requirements}

Algunas funciones de depuración requieren configuración adicional:

### Tabla de registro de consultas {#query-logging-table}

Para `debug sql` sin modo observación:

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Plugin de depuración de Kysera {#kysera-debug-plugin}

Para el registro automático de consultas, envuelve tu base de datos con `withDebug` de `@kysera/debug`:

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

También se puede proporcionar un `logger` personalizado para dirigir la salida a través de tu propio sistema de registro.

## Véase también {#see-also}

- [Comandos de salud](/es/docs/cli/health) - Monitoreo del estado de la base de datos
- [@kysera/debug](/es/docs/api/debug) - API del plugin de depuración
- [@kysera/infra](/es/docs/api/infra) - Circuit breaker y resiliencia
