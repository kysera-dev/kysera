---
title: "Auditoría"
description: "Plugin de registro de auditoría para Kysera"
slug: "/es/docs/plugins/audit"
locale: "es"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# Plugin de auditoría {#audit-plugin}

Registra automáticamente los cambios en la base de datos mediante un registro de auditoría completo. Este es un **plugin a nivel de repositorio**: funciona envolviendo los métodos de mutación del repositorio mediante `extendRepository()` y no tiene interceptor de consultas — solo se auditan las mutaciones realizadas a través de repositorios.

## Instalación {#installation}

```bash
npm install @kysera/audit
```

## Uso básico {#basic-usage}

### Con el patrón de repositorio {#with-repository-pattern}

```typescript standalone
import { createORM } from '@kysera/repository'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function auditChanges(db: Kysely<Database>, actor: () => string | null) {
  const orm = await createORM<Database>(db, [
    auditPlugin({ getUserId: actor, captureOldValues: true, captureNewValues: true })
  ])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  const users = base as typeof base & AuditRepositoryExtensions<Database['users']>
  const created = await users.create({ email: 'john@example.com', name: 'John' })
  await users.update(created.id, { name: 'John Smith' })
  await users.delete(created.id)
  return users.getAuditHistory(created.id)
}
```

### Las escrituras directas en el executor NO se auditan {#direct-executor-writes-are-not-audited}

El plugin no tiene un hook `interceptQuery` — la auditoría ocurre únicamente en los wrappers de métodos del repositorio. Una escritura emitida directamente sobre el executor (o desde una mutación DAL) se ejecuta con normalidad, pero **no genera ninguna entrada de auditoría**. Esto es silencioso: nada falla, simplemente la fila nunca aparece en el historial de auditoría.

```typescript
import { createExecutor } from '@kysera/executor'
import { auditPlugin } from '@kysera/audit'

const executor = await createExecutor(db, [
  auditPlugin({
    getUserId: () => currentUser?.id || null
  })
])

// Executes fine — but NO audit entry is written (silent audit-trail loss)
const user = await executor
  .insertInto('users')
  .values({ email: 'john@example.com', name: 'John' })
  .returningAll()
  .executeTakeFirst()
```

:::warning
Si necesitas un historial de auditoría completo, enruta **cada mutación** a través de un repositorio y reserva el uso directo del executor/DAL para lecturas.
:::

## Configuración {#configuration}

```typescript
interface AuditOptions {
  auditTable?: string // Default: 'audit_logs'
  primaryKeyColumn?: string // Default: 'id'
  captureOldValues?: boolean // Default: true
  captureNewValues?: boolean // Default: true
  skipSystemOperations?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getUserId?: () => string | null
  getTimestamp?: () => Date | string
  metadata?: () => Record<string, unknown> // Custom metadata
  logger?: KyseraLogger
}
```

### Ejemplos de configuración {#configuration-examples}

```typescript standalone
import { auditPlugin } from '@kysera/audit'

interface RequestInfo { userId: string; requestId: string; ip: string; userAgent: string }

function auditOptions(current: () => RequestInfo | undefined) {
  const getUserId = () => current()?.userId ?? null
  return {
    basic: auditPlugin({ getUserId }),
    detailed: auditPlugin({
      getUserId,
      captureOldValues: true,
      captureNewValues: true,
      metadata: () => ({
        ip: current()?.ip,
        userAgent: current()?.userAgent,
        requestId: current()?.requestId
      }),
      excludeTables: ['sessions', 'audit_logs']
    }),
    uuid: auditPlugin({ primaryKeyColumn: 'uuid', getUserId })
  }
}
```

## Estructura del registro de auditoría {#audit-log-structure}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: 'INSERT' | 'UPDATE' | 'DELETE'
  old_values: string | null // JSON
  new_values: string | null // JSON
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON
}
```

## Métodos agregados {#added-methods}

| Método                                | Descripción                                                 | Devuelve                 |
| ------------------------------------- | ----------------------------------------------------------- | ------------------------ |
| `getAuditHistory(entityId, options?)` | Obtiene el historial de cambios de una entidad              | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | Alias de getAuditHistory                                    | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | Obtiene una entrada de registro de auditoría específica (sin procesar) | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | Consulta los registros de auditoría de toda la tabla con filtros | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | Cambios realizados por un usuario en la tabla de este repositorio | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | Restaura la entidad a un estado anterior                    | `T`                      |

:::info{title="Analizado vs. sin procesar"}
Los métodos de historial devuelven `ParsedAuditLogEntry[]`. Aceptan tanto texto JSON como objetos decodificados por el driver de la base de datos. `restoreFromAudit()` restaura fechas etiquetadas y enteros grandes en cualquiera de los dos formatos. `getAuditLog()` devuelve la fila sin procesar, con cadenas de texto para las columnas de texto predeterminadas o valores específicos del driver para columnas JSON nativas.
:::

## Consulta de registros de auditoría {#querying-audit-logs}

<!-- doc-snippet: skip -->
```typescript
// Get history for specific entity
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Get specific audit entry
const entry = await userRepo.getAuditLog(auditLogId)

// Values are already parsed from JSON -- no JSON.parse needed
console.log(history[0].old_values) // Record<string, unknown> | null
console.log(history[0].new_values) // Record<string, unknown> | null
```

### Consultas a nivel de tabla {#table-wide-queries}

```typescript
// Query audit logs across the entire table with filters
const logs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  startDate: new Date('2025-01-01'),
  endDate: new Date('2025-01-31'),
  limit: 100
})

// Filter by specific operations
const deletions = await userRepo.getTableAuditLogs({
  operation: 'DELETE',
  limit: 50
})
```

### Seguimiento de actividad de usuarios {#user-activity-tracking}

```typescript
// Get changes made by a specific user to THIS repository's table
// (scoped with WHERE table_name = 'users' — query each repo for cross-table activity)
const userActivity = await userRepo.getUserChanges('admin-123', {
  limit: 100,
  offset: 0
})

// Track what a user modified
for (const change of userActivity) {
  console.log(`${change.operation} on ${change.entity_id} at ${change.changed_at}`)
}
```

### Tipos de filtros {#filter-types}

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type */
  operation?: 'INSERT' | 'UPDATE' | 'DELETE'
  /** Filter by user ID (changed_by field) */
  userId?: string
  /** Filter by start date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter by end date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of records to return */
  limit?: number
  /** Number of records to skip */
  offset?: number
}
```

## Restauración desde la auditoría {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

Lo que ocurre depende de la operación registrada en la entrada de auditoría:

| Operación de la entrada | Comportamiento de restauración                                                   |
| ----------------------- | -------------------------------------------------------------------------------- |
| `UPDATE`                | Revierte la entidad a `old_values` mediante una actualización auditada. Funciona incluso si la fila sufrió un borrado lógico después del cambio auditado — la actualización se reenvía a través de un executor con ámbito `includeDeleted`. |
| `DELETE`                | Vuelve a crear la entidad a partir de `old_values` mediante una creación auditada. |
| `INSERT`                | Lanza `AuditRestoreError` — la entidad ya existe; no hay ningún estado previo al que revertir. |

La restauración se ejecuta a través de la ruta de creación/actualización auditada, por lo que genera una nueva entrada de auditoría y es atómica como cualquier otra mutación.

## Esquema de base de datos {#database-schema}

Durante `onInit`, el plugin comprueba `auditTable` (por defecto `audit_logs`). Deja sin cambios las tablas existentes. Si la tabla no existe, crea una clave primaria entera autogenerada (`GENERATED BY DEFAULT AS IDENTITY` en PostgreSQL, `AUTO_INCREMENT` en MySQL) y columnas `TEXT` para los campos de auditoría. No crea índices secundarios.

En MySQL, inicializa el plugin en la base de datos **antes de abrir una transacción**, o crea la tabla en una migración. El DDL de MySQL confirma implícitamente las escrituras pendientes. La inicialización dentro de una transacción rechaza crear una tabla faltante y acepta una existente.

Crear la tabla manualmente es opcional — hazlo cuando quieras tipos nativos de la base de datos (por ejemplo, `JSONB` en PostgreSQL) o cuando tu sistema de migraciones deba ser propietario del esquema:

```sql
CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSONB,
  new_values JSONB,
  changed_by VARCHAR(255),
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSONB
);

-- Indexes for common queries
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at);
```

## Soporte de transacciones {#transaction-support}

Los registros de auditoría son conscientes de las transacciones:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Atomicidad fuera de transacciones explícitas {#atomicity-outside-explicit-transactions}

Cuando una mutación se ejecuta en el **executor raíz** (sin una transacción abierta), el plugin la reenvía dentro de una transacción implícita con toda la cadena de plugins reaplicada, de modo que la mutación y su entrada de auditoría se confirmen o reviertan **juntas**.

- **Dentro de una transacción explícita**: el llamador ya controla la atomicidad — la mutación y la entrada de auditoría se escriben en la misma transacción.
- **Transacción implícita no disponible** (por ejemplo, el repositorio no puede reconstruirse sobre una transacción): el plugin recurre al registro secuencial de mejor esfuerzo — primero la mutación, después la entrada de auditoría.

## Optimización de operaciones en lote {#bulk-operation-optimization}

:::tip{title="Optimizaciones de rendimiento (v0.7.3)"}
El plugin de auditoría incluye importantes optimizaciones de rendimiento para operaciones en lote, logrando una ejecución **~100 veces más rápida** en lotes grandes en comparación con implementaciones ingenuas.
:::

El plugin de auditoría optimiza las operaciones en lote usando un INSERT en lote para todas las entradas de auditoría:

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])
// 1 query to fetch old values
// 1 query to update
// 1 query to insert audit logs (batch INSERT)
```

### Comparación de rendimiento {#performance-comparison}

| Enfoque | 100 registros | Cantidad de consultas |
| ------- | ------------- | --------------------- |
| **Anterior (N+1)** | 100 consultas INSERT | ~102 consultas |
| **Nuevo (en lote)** | 1 INSERT en lote | ~3 consultas |
| **Mejora** | **~100x más rápido** | **~97% menos consultas** |

### Métodos optimizados {#optimized-methods}

El plugin de auditoría envuelve los métodos en lote del repositorio base con registro de auditoría en lote:

- `bulkCreate(inputs)` - Un único INSERT en lote para las entradas de auditoría
- `bulkUpdate(updates)` - Lectura en lote de valores anteriores, INSERT de auditoría en lote
- `bulkDelete(ids)` - Sondeo en lote previo al borrado (también captura valores anteriores), INSERT de auditoría en lote

:::warning{title="createMany / updateMany NO se auditan"}
`createMany()` y `updateMany()` los añade el **plugin de marcas de tiempo (timestamps)** y escriben directamente a través del executor — nunca pasan por los wrappers de auditoría, por lo que no generan entradas de auditoría. Para escrituras en lote auditadas, usa `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`.
:::

### Lectura compartida de filas con otros plugins (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

La obtención de valores anteriores para `update()`, `delete()` y `bulkUpdate()` pasa
por la **caché de filas por operación** en `@kysera/core` y lee la fila
mediante la base de datos sin procesar (omitiendo la interceptación de plugins). Al apilarse con `@kysera/rls`,
una mutación protegida ahora emite un único SELECT previo compartido — la captura de
valores anteriores de auditoría y la comprobación de políticas de valores de RLS reutilizan la misma fila — en lugar
de un SELECT por plugin. La caché tiene un ámbito limitado a exactamente una llamada de repositorio
y nunca se reutiliza entre llamadas.

Dado que las entradas de auditoría solo se escriben cuando la mutación tuvo éxito realmente
(una fila con éxito coincidió con cada restricción a nivel SQL — filtros RLS,
predicado de borrado lógico — en el momento de la mutación), cambiar la lectura a la base de datos sin procesar
no altera qué entradas se escriben. En ventanas de condición de carrera de comprobación-luego-acción (check-then-act), los
`old_values` capturados son ahora la imagen previa real de la fila en lugar de
`null` cuando se filtra.

### Cobertura de operaciones de borrado lógico {#soft-delete-operation-coverage}

Cuando el plugin de borrado lógico extiende el mismo repositorio (se ejecuta primero — mayor prioridad), el plugin de auditoría también envuelve sus métodos:

| Método                                   | Auditado como |
| ---------------------------------------- | ------------- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`      |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`      |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`      |

Los valores anteriores de estas entradas se capturan a través de un executor con ámbito `includeDeleted`, por lo que las filas ocultas por el filtro de borrado lógico (un objetivo de restauración o borrado definitivo) aún pueden leerse para la entrada de auditoría — todos los demás plugins (RLS, ...) permanecen activos. Para `softDelete(id)` y `restore(id)`, esta lectura también pasa por la caché de filas por operación: el propio sondeo de existencia de `restore()` del borrado lógico tiene visibilidad idéntica y la reutiliza (un SELECT compartido en lugar de dos).

## Plugins específicos de base de datos {#database-specific-plugins}

Para una compatibilidad óptima, usa el plugin de auditoría específico de base de datos:

:::info{title="Detección automática de dialecto"}
Desde la v0.8.7, `auditPlugin()` detecta automáticamente el dialecto de la base de datos mediante `detectDialect()` de `@kysera/core` y formatea las marcas de tiempo adecuadamente para cada base de datos. Las variantes específicas de dialecto están obsoletas.
:::

| Base de datos | Plugin                        | Notas                                               |
| ------------- | ----------------------------- | --------------------------------------------------- |
| Todas         | `auditPlugin()`               | Detecta el dialecto automáticamente y formatea correctamente las marcas de tiempo |
| PostgreSQL    | ~~`auditPluginPostgreSQL()`~~ | **Obsoleto** — usa `auditPlugin()`                  |
| MySQL         | ~~`auditPluginMySQL()`~~      | **Obsoleto** — usa `auditPlugin()`                  |
| SQLite        | ~~`auditPluginSQLite()`~~     | **Obsoleto** — usa `auditPlugin()`                  |

### Uso recomendado (todas las bases de datos) {#recommended-usage-all-databases}

```typescript
import { auditPlugin } from '@kysera/audit'

// Works with PostgreSQL, MySQL, SQLite — dialect auto-detected
const plugins = [
  auditPlugin({
    getUserId: () => getCurrentUserId()
  })
]

const executor = await createExecutor(db, plugins)
```

### Variantes obsoletas específicas de base de datos {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
Todos los plugins específicos de base de datos usan actualmente la misma implementación principal con el formato de marca de tiempo apropiado para la base de datos. El `auditPlugin()` genérico también funciona en todas las bases de datos. Las variantes específicas de base de datos se proporcionan para futuras optimizaciones y claridad explícita de tipos.
:::

## Mejores prácticas {#best-practices}

### 1. Excluir la tabla de auditoría de la auditoría {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Incluir el contexto de la solicitud {#2-include-request-context}

```typescript
auditPlugin({
  getUserId: () => currentUser?.id,
  metadata: () => ({
    ip: request.ip,
    sessionId: session.id,
    userAgent: request.headers['user-agent']
  })
})
```

### 3. Particionar tablas de auditoría grandes {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');
```

### 4. Archivar registros de auditoría antiguos {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

## Ver también {#see-also}

- [Referencia de la API de @kysera/audit](/es/docs/api/audit)
- [Guía del plugin Timestamps](/es/docs/plugins/timestamps)
