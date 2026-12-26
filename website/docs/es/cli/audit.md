---
title: "audit"
description: "Registro de auditoría y seguimiento del historial"
slug: "/es/docs/cli/audit"
locale: "es"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

Comandos de registro de auditoría y seguimiento del historial para consultar, gestionar y analizar los registros de auditoría.

## Comandos {#commands}

| Comando   | Descripción                                                      |
| --------- | ---------------------------------------------------------------- |
| `init`    | Genera una migración que crea la tabla de auditoría              |
| `logs`    | Consulta los registros de auditoría con filtros                  |
| `history` | Muestra la línea temporal del historial de una entidad           |
| `restore` | Restaura una entidad a partir del registro de auditoría          |
| `stats`   | Estadísticas del registro de auditoría                           |
| `cleanup` | Limpia registros de auditoría antiguos                           |
| `compare` | Compara versiones de una entidad                                 |
| `diff`    | Muestra las diferencias entre versiones                          |

## init {#init}

Genera una migración que crea la tabla de registro de auditoría: la alternativa gestionada por esquema frente a dejar que [@kysera/audit](/es/docs/plugins/audit) cree la tabla automáticamente en el primer uso.

```bash
kysera audit init
```

### Opciones {#options}

| Opción                | Descripción                                                                   |
| --------------------- | ----------------------------------------------------------------------------- |
| `--table <name>`      | Nombre de la tabla de auditoría (por defecto: de la configuración o `audit_logs`) |
| `--dialect-ddl`       | Emite un DDL adaptado al dialecto en lugar del esquema portátil del plugin    |
| `-d, --dir <path>`    | Directorio de migraciones (por defecto: de la configuración)                  |
| `-c, --config <path>` | Ruta al archivo de configuración                                              |

### DDL portátil frente a DDL adaptado al dialecto {#portable-vs-dialect-tuned-ddl}

De forma predeterminada, la migración coincide con el esquema **portátil** que el plugin crea automáticamente: columnas `TEXT` en todas partes, cargas JSON almacenadas como texto serializado y `changed_at` como una cadena ISO-8601. Eso funciona de manera idéntica en PostgreSQL, MySQL y SQLite.

`--dialect-ddl` intercambia portabilidad por capacidad de consulta en el dialecto configurado:

| Dialecto   | Tipos adaptados                                         | Extras                                                        |
| ---------- | ------------------------------------------------------- | ------------------------------------------------------------- |
| PostgreSQL | Cargas `JSONB`, `TIMESTAMPTZ`, clave primaria `IDENTITY` | Índices en `(table_name, entity_id)` y `changed_at`          |
| MySQL      | Cargas `JSON`, `DATETIME(3)`, `AUTO_INCREMENT`          | Mismos índices                                                |
| SQLite     | Tipos portátiles (TEXT ya es nativo de todos modos)     | Mismos índices                                                |

El plugin escribe los mismos valores en ambos casos (las cadenas JSON y las marcas de tiempo ISO son convertidas por la base de datos), pero una migración adaptada al dialecto queda ligada a ese dialecto. `--dialect-ddl` requiere `database.dialect` en tu configuración.

### Ejemplo {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

El comando respeta la opción global `--dry-run` (informa sin escribir) y la opción global `--json` (emite `{ file, table, mode, dialect }`, donde `mode` es `"portable"` o `"dialect"`). Rechaza sobrescribir un archivo de migración existente con el mismo nombre.

## logs {#logs}

Consulta los registros de auditoría con opciones de filtrado flexibles.

```bash
kysera audit logs [options]
```

### Opciones {#options-1}

| Opción                   | Descripción                                       |
| ------------------------ | ------------------------------------------------- |
| `-t, --table <name>`     | Filtra por nombre de tabla                        |
| `-u, --user <id>`        | Filtra por ID de usuario                          |
| `-a, --action <type>`    | Filtra por acción: INSERT, UPDATE, DELETE         |
| `-l, --limit <n>`        | Limita el número de resultados (por defecto: 50)  |
| `--since <datetime>`     | Muestra registros desde fecha/hora (ISO 8601)     |
| `--until <datetime>`     | Muestra registros hasta fecha/hora (ISO 8601)     |
| `-e, --entity-id <id>`   | Filtra por ID de entidad                          |
| `--json`                 | Salida en formato JSON                            |
| `-v, --verbose`          | Muestra información detallada incluyendo cambios  |
| `-c, --config <path>`    | Ruta al archivo de configuración                  |
| `-s, --schema <name>`    | Nombre del esquema de PostgreSQL (por defecto: public) |

### Ejemplos {#examples}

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

### Salida {#output}

**Vista de tabla (por defecto):**

| ID  | Hora             | Tabla  | Acción | Entidad | Usuario | Cambios |
| --- | ---------------- | ------ | ------ | ------- | ------- | ------- |
| 123 | `2025-01-15 10:00` | users  | ~      | user-1  | admin   | 3       |
| 122 | `2025-01-15 09:45` | orders | +      | order-5 | system  | -       |

Símbolos de acción:

- `+` INSERT (verde)
- `~` UPDATE (amarillo)
- `-` DELETE (rojo)

**Vista detallada (con `--verbose`):**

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

Muestra la línea temporal completa del historial de una entidad específica.

```bash
kysera audit history <table> <id> [options]
```

### Argumentos {#arguments}

| Argumento | Descripción        |
| --------- | ------------------ |
| `table`   | Nombre de la tabla |
| `id`      | ID de la entidad   |

### Opciones {#options-2}

| Opción                | Descripción                                              |
| --------------------- | -------------------------------------------------------- |
| `-l, --limit <n>`     | Limita el número de resultados (por defecto: 20)         |
| `--show-values`       | Muestra los valores modificados                          |
| `--json`              | Salida en formato JSON                                   |
| `--reverse`           | Muestra primero los más antiguos (por defecto: los más recientes) |
| `-c, --config <path>` | Ruta al archivo de configuración                         |
| `-s, --schema <name>` | Nombre del esquema de PostgreSQL (por defecto: public)   |

### Ejemplos {#examples-1}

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

### Salida {#output-1}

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

Restaura una entidad a un estado anterior desde el registro de auditoría.

```bash
kysera audit restore <audit-id> [options]
```

### Argumentos {#arguments-1}

| Argumento  | Descripción                                  |
| ---------- | -------------------------------------------- |
| `audit-id` | ID del registro de auditoría desde el cual restaurar |

### Opciones {#options-3}

| Opción                | Descripción                                   |
| --------------------- | --------------------------------------------- |
| `--dry-run`           | Previsualiza la restauración sin ejecutarla   |
| `--force`             | Omite la solicitud de confirmación            |
| `--json`              | Salida en formato JSON                        |
| `-c, --config <path>` | Ruta al archivo de configuración              |

### Ejemplos {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### Salida {#output-2}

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

Muestra estadísticas e información resumida del registro de auditoría.

```bash
kysera audit stats [options]
```

### Opciones {#options-4}

| Opción                    | Descripción                                                 |
| ------------------------- | ----------------------------------------------------------- |
| `-t, --table <name>`      | Filtra estadísticas por nombre de tabla                     |
| `-u, --user <id>`         | Filtra estadísticas por ID de usuario                       |
| `-p, --period <duration>` | Período de tiempo: 1h, 1d, 1w, 1m (por defecto: 1d)         |
| `-f, --format <type>`     | Formato de salida: table, json, chart (por defecto: table)  |
| `-c, --config <path>`     | Ruta al archivo de configuración                            |

### Ejemplos {#examples-3}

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

### Salida {#output-3}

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

Limpia registros de auditoría antiguos para gestionar el almacenamiento.

```bash
kysera audit cleanup [options]
```

### Opciones {#options-5}

| Opción                    | Descripción                                                  |
| ------------------------- | ------------------------------------------------------------ |
| `--older-than <duration>` | Elimina registros anteriores a la duración (30d, 3m, 1y)     |
| `-t, --table <name>`      | Limpia únicamente una tabla específica                       |
| `--dry-run`               | Previsualiza la limpieza sin eliminar                        |
| `--force`                 | Omite la solicitud de confirmación                           |
| `--batch-size <n>`        | Elimina en lotes (por defecto: 1000)                         |
| `-c, --config <path>`     | Ruta al archivo de configuración                             |

### Ejemplos {#examples-4}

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

### Salida {#output-4}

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

Compara dos versiones de una entidad.

```bash
kysera audit compare <id1> <id2> [options]
```

### Argumentos {#arguments-2}

| Argumento | Descripción                     |
| --------- | ------------------------------- |
| `id1`     | Primer ID del registro de auditoría  |
| `id2`     | Segundo ID del registro de auditoría |

### Opciones {#options-6}

| Opción                | Descripción                         |
| --------------------- | ----------------------------------- |
| `--json`              | Salida en formato JSON              |
| `--show-values`       | Muestra los valores completos de los campos |
| `-c, --config <path>` | Ruta al archivo de configuración    |

### Ejemplos {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

Muestra las diferencias entre versiones de una entidad.

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### Argumentos {#arguments-3}

| Argumento | Descripción                                                         |
| --------- | ------------------------------------------------------------------- |
| `table`   | Nombre de la tabla                                                  |
| `id`      | ID de la entidad                                                    |
| `from`    | ID del registro de auditoría o marca de tiempo de origen (opcional) |
| `to`      | ID del registro de auditoría o marca de tiempo de destino (opcional, por defecto: actual) |

### Opciones {#options-7}

| Opción                | Descripción                           |
| --------------------- | ------------------------------------- |
| `--json`              | Salida en formato JSON                |
| `-u, --unified`       | Muestra formato diff unificado        |
| `--no-color`          | Desactiva la salida con colores       |
| `-c, --config <path>` | Ruta al archivo de configuración      |

### Ejemplos {#examples-6}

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

Los comandos de consulta (`logs`, `history`, `restore`, `stats`, `cleanup`, `compare`, `diff`) funcionan sobre la tabla en la que escribe `@kysera/audit` —columnas `operation`, `changed_by` y `changed_at`, con cargas JSON almacenadas como texto— en **PostgreSQL, MySQL y SQLite** (la existencia se verifica mediante introspección de la base de datos, no con `information_schema`). El nombre de la tabla sigue `plugins.audit.auditTable` de tu configuración (por defecto `audit_logs`). Si falta la tabla, verás una breve sugerencia de configuración en lugar de un error.

Para configurar la tabla, genera y ejecuta la migración:

```bash
kysera audit init
kysera migrate up
```

:::note{title="Tablas de auditoría de versiones de Kysera anteriores a la 0.9"}
Las tablas de auditoría muy antiguas usaban las columnas `action`, `user_id` y `created_at`. Los comandos de consulta ahora usan el esquema actual del plugin (`operation` / `changed_by` / `changed_at`); contra una tabla heredada anterior a la versión 0.9 fallarán con errores de columna desconocida. Migra esas tablas renombrando las columnas (p. ej., `ALTER TABLE audit_logs RENAME COLUMN action TO operation`, y de igual modo `user_id` → `changed_by`, `created_at` → `changed_at`).
:::

## Véase también {#see-also}

- [@kysera/audit](/es/docs/plugins/audit) - Configuración del plugin de auditoría
- [Comandos de historial](/es/docs/cli/query) - Consulta por marca de tiempo
- [Comandos de depuración](/es/docs/cli/debug) - Análisis de errores
