---
title: "migrate"
description: "Comandos de migración de bases de datos"
slug: "/es/docs/cli/migrate"
locale: "es"
canonicalId: "cli/migrate"
canonicalSha256: "9718f87195749046"
---

# kysera migrate {#kysera-migrate}

Gestión de migraciones de base de datos. Este es el grupo de comandos que usarás en el día a día: crear un archivo de migración, aplicarlo, comprobar en qué estado se encuentra la base de datos y —cuando algo sale mal— revertir, adoptar o verificar. Está construido directamente sobre el ejecutor [@kysera/migrations](/es/docs/api/migrations), por lo que una aplicación que usa la biblioteca y la CLI comparten el mismo comportamiento y la misma tabla de seguimiento.

## Referencia rápida {#quick-reference}

| Comando    | Descripción                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------------- |
| `create`   | Crear un nuevo archivo de migración                                                                 |
| `up`       | Ejecutar migraciones pendientes                                                                     |
| `down`     | Revertir migraciones (por defecto: la más reciente)                                                 |
| `status`   | Mostrar migraciones ejecutadas frente a pendientes                                                  |
| `list`     | Listar todas las migraciones                                                                        |
| `baseline` | Marcar migraciones como ejecutadas sin ejecutarlas                                                  |
| `verify`   | Verificar que las migraciones ejecutadas coincidan con los archivos en disco (desviación de checksum) |
| `reset`    | Revertir todas las migraciones (¡peligroso!)                                                        |
| `fresh`    | Eliminar todas las tablas y volver a ejecutar las migraciones (¡peligroso!)                         |

## Cómo se registran y bloquean las ejecuciones {#how-runs-are-tracked-and-locked}

- **Tabla de seguimiento** — las migraciones ejecutadas se registran en la tabla `migrations` (configurable mediante `migrations.tableName`): `name` como clave primaria, `executed_at`, además de una columna `checksum` que admite nulos y que la CLI mantiene para `verify`. La estructura es compatible con tablas creadas directamente por `@kysera/migrations` (la columna checksum se añade en el lugar) y con tablas de versiones anteriores de la CLI (sus columnas adicionales siguen rellenándose).
- **Bloqueos consultivos (advisory locks)** — en PostgreSQL y MySQL, las ejecuciones concurrentes se serializan mediante un bloqueo consultivo de base de datos (SQLite es de un solo escritor por naturaleza). Un segundo `kysera migrate up` espera hasta `migrations.lockTimeout` (10 s por defecto) y luego falla con el código de error `MIGRATION_LOCKED`; nunca se ejecutan intercaladas. Desactívalo con `migrations.lockTable: false` (inseguro).
- **Registro atómico** — cada migración se ejecuta dentro de una transacción *junto con* su escritura en la tabla de seguimiento, de modo que un fallo a mitad de ejecución no puede dejar una migración aplicada pero sin registrar.
- **Lecturas de solo lectura** — `status`, `list`, `verify` y todo `--dry-run` realizan cero escrituras; ni siquiera crean la tabla de seguimiento.

## Archivos de migración {#migration-files}

Los archivos residen en `migrations.directory` (`./migrations` por defecto) y se nombran `YYYYMMDDHHMMSS_name.ts` — los archivos se ejecutan en orden alfabético por nombre de archivo, y se detectan `.ts`, `.js` y `.mjs`. Cada migración debe exportar tanto `up` como `down`:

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

Las migraciones en TypeScript se importan directamente, sin paso de compilación. Esto se apoya en la eliminación de tipos de Node.js (la CLI requiere Node >= 22.18, donde está disponible; Bun también funciona), así que mantén las migraciones con sintaxis TypeScript borrable: las anotaciones de tipo están bien, pero los enums y namespaces no. Tener dos archivos con el mismo nombre base (por ejemplo, copias `.ts` y `.js`) produce un error.

## create {#create}

Crea un nuevo archivo de migración. El prefijo de marca de tiempo se genera automáticamente.

```bash
kysera migrate create add_users_table
```

**Opciones:**

| Opción                  | Descripción                                                        |
| ----------------------- | ------------------------------------------------------------------ |
| `-d, --dir <path>`      | Directorio de migraciones (por defecto: `./migrations`)            |
| `--directory <path>`    | Alias de `--dir`                                                   |
| `-t, --template <type>` | Plantilla de migración (por defecto: `default`)                    |
| `--ts` / `--no-ts`      | Generar TypeScript (por defecto) o JavaScript                      |
| `--table <name>`        | Nombre de tabla para plantillas basadas en tablas                  |
| `--columns <list>`      | Definiciones de columnas separadas por comas (`name:type:nullable:default`) |
| `--json`                | Mostrar `{ name, filename, path, template, timestamp }` como JSON  |

:::note
`migrate create` acepta `--dir` o `--directory`. Un `--dir` explícito prevalece cuando ambos están configurados. Este comando ignora la configuración `migrations.directory`. Todos los demás comandos de migración respetan la configuración.
:::

**Plantillas:** `default`, `create-table`, `alter-table`, `add-columns`, `drop-columns`, `create-index`, `drop-index`, `add-foreign-key`, `seed-data`. Las plantillas `alter-table`, `add-columns`, `drop-columns` y `add-foreign-key` requieren `--table`; `create-table` deriva el nombre de la tabla a partir del nombre de la migración (`add_posts` → `posts`) cuando se omite `--table`.

Para `seed-data`, especifica `--table` y completa las filas en `up`. El `down` generado lanza una excepción hasta que reemplaces su guarda por una reversión acotada exactamente a esas filas. Registra identificadores estables y prueba ambas direcciones en una base de datos aislada antes de aplicar la migración.

**Ejemplos:**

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

Ejecuta las migraciones pendientes, comenzando por la más antigua.

```bash
kysera migrate up
```

**Opciones:**

| Opción                 | Descripción                                              |
| ---------------------- | -------------------------------------------------------- |
| `-t, --to <migration>` | Migrar hasta una migración específica (inclusive)        |
| `--steps <number>`     | Número de migraciones a ejecutar                         |
| `--count <number>`     | Alias de `--steps`                                       |
| `--dry-run`            | Mostrar el plan de ejecución sin tocar la base de datos  |
| `-v, --verbose`        | Mostrar salida detallada                                 |
| `-c, --config <path>`  | Ruta al archivo de configuración                         |
| `--json`               | Mostrar resultados como JSON                             |
| `-s, --schema <name>`  | Nombre del esquema de PostgreSQL (por defecto: `public`) |

**Ejemplos:**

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

El progreso se envía a stderr, una línea por migración:

```
Running migrations
↑ 20260802140146_add_posts ✓ (85ms)
↑ 20260802140146_add_users ✓ (5ms)

[OK] 2 migrations completed successfully (90ms)
```

**Formatos JSON** — una ejecución real emite `{ executed, count, duration, dryRun: false }`; una ejecución de prueba emite el plan:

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

Si una migración falla, la ejecución se detiene ahí (las migraciones ya aplicadas permanecen aplicadas — cada una se ejecuta en su propia transacción) y el error enumera exactamente qué migraciones se aplicaron antes del fallo y cuáles quedan pendientes, además de la ruta del archivo que falló.

:::note{title="up --force ya no existe"}
Las versiones anteriores de la CLI tenían un flag `up --force`; el ejecutor reconstruido no tiene modo forzado para `up` — corrige la migración fallida y vuelve a ejecutarla.
:::

## down {#down}

Revierte migraciones, comenzando por la más reciente. **Por defecto solo se revierte la única migración más reciente.**

```bash
kysera migrate down
```

**Opciones:**

| Opción                 | Descripción                                               |
| ---------------------- | --------------------------------------------------------- |
| `--steps <number>`     | Número de migraciones a revertir                          |
| `--count <number>`     | Alias de `--steps`                                        |
| `-t, --to <migration>` | Revertir todo lo ejecutado *después* de la migración dada |
| `--all`                | Revertir todas las migraciones                            |
| `--dry-run`            | Mostrar el plan de reversión sin tocar la base de datos   |
| `-v, --verbose`        | Mostrar salida detallada                                  |
| `-c, --config <path>`  | Ruta al archivo de configuración                          |
| `--force`              | Omitir la confirmación interactiva (usado por `--all`)    |
| `--json`               | Mostrar resultados como JSON                              |
| `-s, --schema <name>`  | Nombre del esquema de PostgreSQL (por defecto: `public`)  |

**Ejemplos:**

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

**Formatos JSON** — `{ rolledBack, count, duration, dryRun: false }` para una ejecución real; una ejecución de prueba tiene el mismo formato `{ dryRun: true, count, plan, table, dialect }` que `up --dry-run --json`.

:::warning{title="Semántica de reversión"}
- `down` sin opciones revierte exactamente **una** migración — y lo hace sin pedir confirmación. Usa `--dry-run` primero si no estás seguro de qué hay en la cima.
- `--to <name>` revierte todo lo ejecutado *después* de `<name>`, dejando aplicado el propio `<name>`.
- `--all` está protegido: pide confirmación en una TTY y **falla** en CI/pipes/modo JSON a menos que se pase `--force` — las operaciones destructivas nunca continúan automáticamente.
- Si el archivo de una migración registrada ha sido eliminado, `down` se niega (`FILE_NOT_FOUND`) en lugar de omitirlo silenciosamente y dejar el esquema y el registro desincronizados. Restaura el archivo o adopta el estado actual con `baseline`.
:::

## status {#status}

Muestra las migraciones ejecutadas frente a las pendientes. Solo lectura.

```bash
kysera migrate status
```

**Opciones:**

| Opción                | Descripción                                           |
| --------------------- | ----------------------------------------------------- |
| `--json`              | Mostrar como JSON                                     |
| `-v, --verbose`       | Mostrar detalles de dialecto/esquema/directorio/tabla |
| `-c, --config <path>` | Ruta al archivo de configuración                      |
| `-s, --schema <name>` | Nombre del esquema de PostgreSQL (por defecto: `public`) |

La salida de texto enumera las migraciones ejecutadas (con marcas de tiempo, señalando cualquiera cuyo archivo haya desaparecido) y las pendientes. El formato JSON es estable para consumidores de CI:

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

Con `--verbose --json` se añade un objeto `database` (dialecto, esquema, conexión) — la cadena de conexión siempre lleva las credenciales censuradas.

## list {#list}

Lista las migraciones, opcionalmente filtradas. Solo lectura; funciona sin una base de datos accesible cuando el directorio de migraciones aún no existe (emite `[]`).

```bash
kysera migrate list
```

**Opciones:**

| Opción                | Descripción                                              |
| --------------------- | -------------------------------------------------------- |
| `--pending`           | Mostrar solo migraciones pendientes                      |
| `--executed`          | Mostrar solo migraciones ejecutadas                      |
| `--json`              | Mostrar como JSON                                        |
| `-c, --config <path>` | Ruta al archivo de configuración                         |
| `-s, --schema <name>` | Nombre del esquema de PostgreSQL (por defecto: `public`) |

`list --json` es un **array** plano — una entrada por migración:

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

Marca migraciones como ejecutadas **sin ejecutarlas** — para adoptar un esquema que ya existe (creado manualmente, por otra herramienta o mediante la restauración de una base de datos).

```bash
kysera migrate baseline <names...>
kysera migrate baseline --all
```

**Opciones:**

| Opción                | Descripción                                              |
| --------------------- | -------------------------------------------------------- |
| `--all`               | Marcar como baseline todas las migraciones pendientes    |
| `-v, --verbose`       | Mostrar salida detallada                                 |
| `-c, --config <path>` | Ruta al archivo de configuración                         |
| `--json`              | Mostrar resultados como JSON                             |
| `-s, --schema <name>` | Nombre del esquema de PostgreSQL (por defecto: `public`) |

Los nombres ya ejecutados se omiten (se informan, no es un error); los nombres desconocidos fallan mostrando la lista de migraciones disponibles. Formato JSON: `{ marked, skipped, count, table, dialect }`.

**Flujo típico — adoptar una base de datos existente:**

```bash
# The schema already matches migrations 1..N; record that fact:
kysera migrate baseline --all

# From here on, only new migrations actually run:
kysera migrate up
```
## verify {#verify}

Compara las migraciones ejecutadas con los archivos en disco utilizando las sumas de comprobación SHA-256 registradas en el momento de la ejecución. Esta es tu protección contra reescrituras del historial: una migración editada *después* de haberse ejecutado significa que el archivo ya no describe lo que ocurrió en la base de datos.

```bash
kysera migrate verify
```

**Opciones:**

| Opción                | Descripción                                                                                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `--update`            | Almacena las sumas de comprobación actuales de los archivos para los registros ejecutados que no tienen ninguna   |
| `-v, --verbose`       | Muestra una salida detallada                                                                                      |
| `-c, --config <path>` | Ruta al archivo de configuración                                                                                  |
| `--json`              | Muestra los resultados en formato JSON                                                                            |
| `-s, --schema <name>` | Nombre del esquema de PostgreSQL (predeterminado: `public`)                                                       |

Tres tipos de hallazgos:

| Tipo               | Significado                                                                                         | Falla la comprobación |
| ------------------ | --------------------------------------------------------------------------------------------------- | --------------------- |
| `modified`         | El contenido del archivo difiere de la suma de comprobación registrada en la ejecución              | Sí                    |
| `missing_file`     | El archivo de una migración ejecutada ya no existe                                                  | Sí                    |
| `unknown_checksum` | El registro es anterior a las sumas de comprobación (CLI anterior o escrito por la biblioteca)      | No (solo advertencia) |

Si hay discrepancias, el comando finaliza con el código de salida `1` y el código de error `MIGRATION_DRIFT`. Los registros sin sumas de comprobación pueden adoptar los hashes actuales de los archivos mediante `--update` (las sumas de comprobación existentes que no coincidan nunca se sobrescriben).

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

Revierte **todas** las migraciones. Opcionalmente, vuelve a ejecutarlas y a aplicar los seeds después.

```bash
kysera migrate reset --force
```

**Opciones:**

| Opción                | Descripción                                                 |
| --------------------- | ----------------------------------------------------------- |
| `--force`             | Omite el aviso de confirmación                              |
| `--run`               | Vuelve a ejecutar las migraciones después de restablecer    |
| `--seed`              | Ejecuta los seeds después de restablecer                    |
| `-c, --config <path>` | Ruta al archivo de configuración                            |
| `-v, --verbose`       | Muestra una salida detallada                                |
| `--json`              | Muestra los resultados en formato JSON                      |
| `-s, --schema <name>` | Nombre del esquema de PostgreSQL (predeterminado: `public`) |

## fresh {#fresh}

Elimina **todas las tablas** del esquema (no solo las migradas) y luego ejecuta todas las migraciones desde cero.

```bash
kysera migrate fresh --force
```

**Opciones:**

| Opción                | Descripción                                                 |
| --------------------- | ----------------------------------------------------------- |
| `--seed`              | Ejecuta los seeds después de la migración                   |
| `--force`             | Omite el aviso de confirmación                              |
| `-c, --config <path>` | Ruta al archivo de configuración                            |
| `-v, --verbose`       | Muestra una salida detallada                                |
| `--json`              | Muestra los resultados en formato JSON                      |
| `-s, --schema <name>` | Nombre del esquema de PostgreSQL (predeterminado: `public`) |

:::danger{title="reset y fresh destruyen datos"}
`reset` ejecuta cada `down()` en orden inverso; `fresh` elimina todas las tablas del esquema de destino (CASCADE en PostgreSQL), incluyendo aquellas que no fueron creadas por ninguna migración. Ambos solicitan confirmación en una TTY y **fallan sin `--force`** cuando se ejecutan de forma desatendida. Haz una copia de seguridad primero (`kysera db dump -o backup.sql`).
:::

## Recetas de CI {#ci-recipes}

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

Los trabajos de despliegue concurrentes son seguros en PostgreSQL/MySQL: el bloqueo consultivo (advisory lock) hace que el segundo ejecutor espere y luego falle con `MIGRATION_LOCKED` (también presente como `error.code` en modo `--json` por stderr) si el primero sigue ejecutándose después de `migrations.lockTimeout`.

## Esquemas multiinquilino {#multi-tenant-schemas}

Cada subcomando acepta `-s, --schema <name>` para operar en un esquema de PostgreSQL distinto de `public`; cada esquema obtiene su propia tabla de seguimiento. Precedencia: indicador `--schema` > `migrations.schema` > `database.schema` > `public`. Consulta [schema](/es/docs/cli/schema) para aprovisionar esquemas de inquilinos.

```bash
kysera migrate up --schema tenant_acme
kysera migrate status --schema tenant_acme --json
```

## Véase también {#see-also}

- [@kysera/migrations](/es/docs/api/migrations) — el ejecutor de la biblioteca sobre el que está construida la CLI
- [db](/es/docs/cli/db) — volcado y restauración en torno a operaciones destructivas
- [doctor](/es/docs/cli/doctor) — incluye una comprobación del estado de las migraciones
- [Configuración](/es/docs/cli/configuration) — ajustes de `migrations.*`
