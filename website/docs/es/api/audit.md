---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "Referencia de la API del plugin de registro de auditoría"
slug: "/es/docs/api/audit"
locale: "es"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

Plugin de registro de auditoría para Kysera: rastrea automáticamente todos los cambios en la base de datos con un registro de auditoría completo.

## Instalación {#installation}

```bash
npm install @kysera/audit
```

## Descripción general {#overview}

| Métrica | Valor |
| --- | --- |
| **Tamaño del paquete** | ~8 KB (minificado) |
| **Dependencias** | @kysera/core |
| **Dependencias peer** | @kysera/executor, kysely >=0.29.0, @kysera/repository (opcional), zod (opcional) |

## Exportaciones {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { auditPlugin } from './index'

// Deprecated aliases — each simply calls auditPlugin(), which auto-detects the dialect
/** @deprecated Use auditPlugin() instead */
export { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite }

// Types
export type {
  AuditOptions,
  AuditLogEntry,
  AuditFilters,
  AuditRepositoryExtensions,
  ParsedAuditLogEntry,
  AuditPaginationOptions,
  AuditTimestamp
}

// Schema (optional, requires Zod)
export { AuditOptionsSchema, type AuditOptionsSchemaType } from './schema'
```

| Exportación | Propósito |
| --- | --- |
| `AuditTimestamp` | La marca de tiempo de auditoría puede ser un Date o un string |

## auditPlugin {#auditplugin}

Crea una instancia del plugin de registro de auditoría.

<!-- doc-snippet: skip -->
```typescript
function auditPlugin(options?: AuditOptions): Plugin
```

### AuditOptions {#auditoptions}

```typescript
interface AuditOptions {
  /**
   * Name of the audit log table
   * @default 'audit_logs'
   */
  auditTable?: string

  /**
   * Name of the primary key column in tracked tables
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Capture old values on UPDATE/DELETE
   * The pre-mutation fetch reads the row via the raw db (v0.10+) and goes
   * through @kysera/core's per-operation row cache, so it is shared with
   * other plugins guarding the same call (e.g. RLS's policy fetch) — one
   * SELECT per operation instead of one per plugin
   * @default true
   */
  captureOldValues?: boolean

  /**
   * Capture new values on INSERT/UPDATE
   * @default true
   */
  captureNewValues?: boolean

  /**
   * Skip audit for system operations (migrations, seeds)
   * @default false
   */
  skipSystemOperations?: boolean

  /**
   * List of tables to audit (whitelist)
   * If not specified, all tables except excludeTables will be audited
   */
  tables?: string[]

  /**
   * List of tables to exclude from auditing (blacklist)
   */
  excludeTables?: string[]

  /**
   * Function to get the current user ID
   */
  getUserId?: () => string | null

  /**
   * Function to get the timestamp for audit entries.
   * By default the plugin stores formatTimestampForDb(new Date(), dialect) —
   * ISO 8601 for PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL.
   * A returned Date is formatted the same way; a returned string is stored as-is.
   */
  getTimestamp?: () => Date | string

  /**
   * Function to get additional metadata for audit entries
   */
  metadata?: () => Record<string, unknown>

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### Ejemplos de configuración {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { auditPlugin } from '@kysera/audit'

// Basic setup
const plugin = auditPlugin({
  getUserId: () => currentUser?.id
})

// Full setup with metadata
const plugin = auditPlugin({
  getUserId: () => currentUser?.id,
  captureOldValues: true,
  captureNewValues: true,
  metadata: () => ({
    ip: request.ip,
    userAgent: request.headers['user-agent'],
    requestId: request.id,
    sessionId: session?.id
  }),
  excludeTables: ['sessions', 'audit_logs']
})

// UUID primary keys
const plugin = auditPlugin({
  primaryKeyColumn: 'uuid',
  getUserId: () => currentUser?.uuid
})

// Only specific tables
const plugin = auditPlugin({
  tables: ['users', 'orders', 'payments'],
  getUserId: () => currentUser?.id
})

// Custom audit table name
const plugin = auditPlugin({
  auditTable: 'change_history',
  getUserId: () => currentUser?.id
})
```

## Métodos del repositorio {#repository-methods}

Cuando un repositorio se extiende mediante el plugin de auditoría, se añaden los siguientes métodos:

### Interfaz AuditRepositoryExtensions {#auditrepositoryextensions-interface}

```typescript
interface AuditRepositoryExtensions<T> {
  /**
   * Get change history for an entity
   * Returns parsed entries with old_values/new_values as objects
   */
  getAuditHistory(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Alias for getAuditHistory
   */
  getAuditLogs(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Get a specific audit log entry by ID (raw, unparsed)
   */
  getAuditLog(auditId: number): Promise<AuditLogEntry | null>

  /**
   * Get all audit logs for this table with optional filters
   * Returns parsed entries with old_values/new_values as objects
   */
  getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>

  /**
   * Get all changes made by a specific user
   * Returns parsed entries with old_values/new_values as objects
   */
  getUserChanges(
    userId: string,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Restore entity to a previous state from an audit log
   */
  restoreFromAudit(auditId: number): Promise<T>
}
```

### getAuditHistory {#getaudithistory}

Obtiene el historial de cambios de una entidad específica.

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parámetros:**

- `entityId` - Clave primaria de la entidad
- `options.limit` - Número máximo de entradas
- `options.offset` - Número de entradas a omitir

**Devuelve:** Arreglo de entradas del registro de auditoría analizadas, con las más recientes primero. Los campos `old_values`, `new_values` y `metadata` aceptan texto JSON u objetos decodificados por el controlador.

**Ejemplo:**

<!-- doc-snippet: skip -->
```typescript
// Get full history
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Access changes - values are already parsed (no JSON.parse needed)
history.forEach(entry => {
  console.log(`${entry.operation} by ${entry.changed_by} at ${entry.changed_at}`)
  if (entry.old_values) {
    console.log('Before:', entry.old_values) // Already an object
  }
  if (entry.new_values) {
    console.log('After:', entry.new_values) // Already an object
  }
})
```

### getAuditLogs {#getauditlogs}

Alias de `getAuditHistory`.

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

Obtiene una entrada específica del registro de auditoría.

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**Parámetros:**

- `auditId` - ID de la entrada del registro de auditoría

**Devuelve:** La entrada del registro de auditoría o `null`

**Ejemplo:**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

Obtiene todos los registros de auditoría de la tabla con filtros opcionales.

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**Parámetros:**

- `filters` - Filtros opcionales para la consulta

**Devuelve:** Arreglo de entradas del registro de auditoría analizadas que coinciden con los filtros

**Ejemplo:**

```typescript
// Get all audit logs for the users table
const allLogs = await userRepo.getTableAuditLogs()

// Filter by operation type
const insertLogs = await userRepo.getTableAuditLogs({
  operation: 'INSERT'
})

// Filter by date range
const recentLogs = await userRepo.getTableAuditLogs({
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-01-31')
})

// Filter by user
const userLogs = await userRepo.getTableAuditLogs({
  userId: 'user-123'
})

// Combine multiple filters with pagination
const filteredLogs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  userId: 'admin',
  limit: 50,
  offset: 0
})
```

### getUserChanges {#getuserchanges}

Obtiene todos los cambios realizados por un usuario específico en esta tabla.

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parámetros:**

- `userId` - ID del usuario cuyos cambios se desean recuperar (string)
- `options.limit` - Número máximo de entradas
- `options.offset` - Número de entradas a omitir

**Devuelve:** Arreglo de entradas del registro de auditoría analizadas para el usuario

**Ejemplo:**

```typescript
// Get all changes made by a specific user
const userChanges = await userRepo.getUserChanges('admin-user-id')

// With pagination
const recentChanges = await userRepo.getUserChanges('admin-user-id', {
  limit: 20,
  offset: 0
})

// Review what a user changed
userChanges.forEach(entry => {
  console.log(`${entry.operation} on entity ${entry.entity_id}`)
  console.log(`At: ${entry.changed_at}`)
})
```

### restoreFromAudit {#restorefromaudit}

Restaura una entidad a un estado anterior a partir de una entrada del registro de auditoría.

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**Parámetros:**

- `auditId` - ID de la entrada del registro de auditoría desde la cual restaurar

**Devuelve:** La entidad restaurada

**Comportamiento según el tipo de operación:**

- Entradas `UPDATE` — la entidad se actualiza de vuelta a los `old_values` de la entrada, revirtiendo el cambio. Esto funciona incluso si la fila recibió un borrado lógico después de la actualización auditada. La restauración se ejecuta mediante el método auditado `update()`, por lo que se escribe una nueva entrada de auditoría para ella.
- Entradas `DELETE` — la entidad se vuelve a crear a partir de `old_values` mediante el método auditado `create()`, lo que registra una nueva entrada INSERT.
- Entradas `INSERT` — no se pueden restaurar (la entidad ya existe); lanza `AuditRestoreError`.

**Lanza:**

- `NotFoundError` — no existe ninguna entrada en el registro de auditoría con el ID proporcionado
- `AuditMissingValuesError` — la entrada no tiene `old_values` (o no se pueden analizar)
- `AuditRestoreError` — entradas INSERT, ausencia de clave primaria en `old_values` o un repositorio sin el método `create`/`update` necesario

Las tres clases de error se exportan desde `@kysera/core`.

**Ejemplo:**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

Estructura de las entradas del registro de auditoría.

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: string | null // JSON string
  new_values: string | null // JSON string
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON string
}
```

`operation` está tipado como un `string` simple (no existe un tipo `AuditOperation` exportado); el plugin escribe los valores convencionales `'INSERT'`, `'UPDATE'` y `'DELETE'`.

## AuditFilters {#auditfilters}

Filtros para consultar los registros de auditoría.

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type ('INSERT', 'UPDATE', 'DELETE') */
  operation?: string
  /** Filter by user who made the change */
  userId?: string
  /** Filter changes from this date - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter changes until this date - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of entries to return */
  limit?: number
  /** Number of entries to skip */
  offset?: number
}
```

### ParsedAuditLogEntry {#parsedauditlogentry}

Los métodos de consulta (`getAuditHistory`, `getAuditLogs`, `getTableAuditLogs`, `getUserChanges`) devuelven `ParsedAuditLogEntry[]`, donde `old_values`, `new_values` y `metadata` son objetos o `null`, independientemente de si el controlador devolvió texto JSON u objetos decodificados.

```typescript
interface ParsedAuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: Record<string, unknown> | null  // Parsed from JSON
  new_values: Record<string, unknown> | null  // Parsed from JSON
  changed_by: string | null
  changed_at: Date | string
  metadata: Record<string, unknown> | null    // Parsed from JSON
}
```

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'

async function compareValues(repo: AuditRepositoryExtensions, userId: number) {
  const history = await repo.getAuditHistory(userId)
  // Values are already parsed. Never log private row contents.
  return history.map(entry => ({ before: entry.old_values, after: entry.new_values }))
}
```

**Nota** — `getAuditLog(auditId)` devuelve la fila sin procesar. El tipo `AuditLogEntry` describe las columnas de texto predeterminadas. Los controladores pueden devolver objetos para columnas JSON nativas. Usa los métodos de historial para obtener valores analizados de forma consistente.

### Serialización de BigInt y Date {#bigint-and-date-serialization}

`old_values` y `new_values` se almacenan como JSON. Los valores que JSON no puede representar de forma nativa se escriben en un formato etiquetado y `restoreFromAudit()` los reconstruye de forma transparente:

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

Al restaurar, las fechas etiquetadas vuelven como objetos `Date` y los bigints etiquetados como valores `bigint`, en lugar de degradarse a strings (`Date`) o lanzar un error durante la serialización (`BigInt`).

## Registro automático de auditoría {#automatic-audit-logging}

El plugin registra automáticamente los cambios para las operaciones INSERT, UPDATE y DELETE:

### En INSERT {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### En UPDATE {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### En DELETE {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## Cómo funciona {#how-it-works}

El plugin **no tiene interceptor de consultas**: funciona completamente a través del hook `extendRepository()`. Cuando se crea un repositorio, el plugin envuelve sus métodos de mutación (`create`, `update`, `delete`, sus variantes masivas y los métodos de borrado lógico cuando están presentes) para que cada llamada capture los valores anteriores/nuevos y escriba una entrada de auditoría:

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async update(id, input) {
      const oldValues = await repo.findById(id) // capture old values
      const result = await originalUpdate(id, input)
      await insertAuditEntry({
        operation: 'UPDATE',
        old_values: oldValues,
        new_values: result
      })
      return result
    }
    // create/delete/bulk methods are wrapped the same way
  }
}
```

Dado que el plugin envuelve métodos del repositorio en lugar de interceptar consultas, las mutaciones realizadas directamente a través del ejecutor o de la capa DAL (`executor.updateTable(...)`, consultas de Kysely sin procesar) **no** se auditan: solo se auditan los métodos del repositorio.

## Uso con el contenedor de plugins {#usage-with-plugin-container}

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

## Plugins específicos de base de datos (obsoletos) {#database-specific-plugins-deprecated}

:::warning{title="Obsoleto"}
Desde la v0.8.7, `auditPlugin()` detecta automáticamente el dialecto y formatea las marcas de tiempo correctamente. Usa `auditPlugin()` para todas las bases de datos. `auditPluginPostgreSQL`, `auditPluginMySQL` y `auditPluginSQLite` son alias simples que únicamente llaman a `auditPlugin()`; no contienen ningún comportamiento propio específico de dialecto.
:::

```typescript
// Recommended: works with all databases
import { auditPlugin } from '@kysera/audit'

// @deprecated — aliases of auditPlugin(), kept for backwards compatibility
import { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite } from '@kysera/audit'

const orm = await createORM(db, [
  auditPluginPostgreSQL({
    getUserId: () => currentUser?.id
  })
])
```

## Esquema de base de datos {#database-schema}

:::info{title="Creación automática de tablas"}
Durante `onInit`, el plugin comprueba `auditTable` (por defecto `audit_logs`). Deja las tablas existentes sin cambios. Si falta una tabla, crea una clave primaria entera autogenerada (`GENERATED BY DEFAULT AS IDENTITY` en PostgreSQL, `AUTO_INCREMENT` en MySQL) y columnas `TEXT` para los campos de auditoría. No crea índices secundarios.

En MySQL, inicializa el plugin en la base de datos **antes de abrir una transacción**, o crea la tabla en una migración. El DDL de MySQL confirma implícitamente las escrituras pendientes. La inicialización dentro de una transacción rechaza crear una tabla faltante y acepta una existente.
:::

Usa uno de estos esquemas de migración opcionales para columnas JSON nativas o índices. Elige un `auditTable` distinto si tu aplicación ya tiene un esquema `audit_logs` diferente.

```sql
-- PostgreSQL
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

-- MySQL
CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSON,
  new_values JSON,
  changed_by VARCHAR(255),
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSON
);

-- SQLite
CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  old_values TEXT,
  new_values TEXT,
  changed_by TEXT,
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata TEXT
);
```

## Soporte de transacciones {#transaction-support}

Los registros de auditoría reconocen las transacciones:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Entradas de auditoría atómicas (v0.9) {#atomic-audit-entries-v09}

Desde la v0.9, las mutaciones en el **ejecutor raíz** (fuera de cualquier transacción) se reenvían a través de una transacción implícita, de modo que la mutación y su entrada de auditoría se confirman o revierten juntas. Si el repositorio no puede vincularse de nuevo a una transacción (por ejemplo, formas de repositorio personalizadas sin `withTransaction`), el plugin recurre a escrituras secuenciales de mejor esfuerzo: la mutación se confirma primero y la entrada de auditoría se escribe después. Dentro de una transacción explícita, ambas escrituras simplemente se unen a ella y quien llama controla la atomicidad.

## Optimización de operaciones masivas {#bulk-operation-optimization}

El plugin de auditoría optimiza las operaciones masivas:

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])

// Execution:
// 1 query to fetch old values (SELECT ... WHERE id IN (1, 2, 3))
// 1 query to update
// 1 query to insert audit logs (bulk insert)
```

## Tipos de TypeScript {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

El paquete no exporta un tipo `AuditRepository`; en su lugar, compón la interfaz `AuditRepositoryExtensions<T>` con el tipo de tu repositorio:

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'
import type { Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

type User = Database['users']
type AuditedUserRepo = Repository<User, Database> & AuditRepositoryExtensions<User>

function getHistory(users: AuditedUserRepo, id: number) {
  return users.getAuditHistory(id)
}
```

### AuditLogEntry {#auditlogentry-1}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string // 'INSERT' | 'UPDATE' | 'DELETE' by convention
  old_values: string | null
  new_values: string | null
  changed_by: string | null
  changed_at: string
  metadata: string | null
}
```

## Mejores prácticas {#best-practices}

### 1. Excluir la tabla de auditoría del registro {#1-exclude-audit-table-from-auditing}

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
    userAgent: request.headers['user-agent'],
    requestId: request.id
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

CREATE TABLE audit_logs_2024_q2 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-04-01') TO ('2024-07-01');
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

### 5. Usar índices para consultas comunes {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## Consideraciones de rendimiento {#performance-considerations}

### Gestión de memoria {#memory-management}

- Los valores anteriores/nuevos se capturan por operación
- Usa `captureOldValues: false` si no es necesario
- Usa `captureNewValues: false` si no es necesario

### Optimización de consultas {#query-optimization}

- Las operaciones masivas usan consultas únicas para los valores anteriores
- Las entradas de auditoría se insertan de forma masiva
- Los índices en `(table_name, entity_id)` son esenciales

### Crecimiento del almacenamiento {#storage-growth}

- Los registros de auditoría crecen con cada cambio
- Planifica el archivado o particionamiento
- Considera políticas de TTL para entradas antiguas

## Combinación con otros plugins {#combining-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Auto timestamps
  softDeletePlugin(), // Soft delete (audited)
  auditPlugin({
    // Comprehensive audit
    getUserId: () => currentUser?.id,
    excludeTables: ['audit_logs']
  })
])

// All plugins work together:
// - Soft delete creates audit entry
// - Timestamps are included in audit values
```

### Cobertura de borrado lógico {#soft-delete-coverage}

Cuando el plugin de borrado lógico está instalado junto con el de auditoría, sus métodos también se auditan:

- `softDelete()` y `restore()` (además de `softDeleteMany()` / `restoreMany()`) se registran como entradas `UPDATE`, ya que son transiciones de estado en la columna `deleted_at`
- `hardDelete()` y `hardDeleteMany()` se registran como entradas `DELETE`
- Los valores anteriores se obtienen a través de un ejecutor con el alcance `includeDeleted`, por lo que las entradas están completas incluso cuando la fila objetivo ya tiene un borrado lógico (por ejemplo, un `restore()` o `hardDelete()` sobre una fila invisible)

## Validación de esquemas (opcional) {#schema-validation-optional}

El plugin de auditoría proporciona esquemas de Zod opcionales para la validación de la configuración. Esto es útil para herramientas CLI, análisis de archivos de configuración y validación en tiempo de ejecución.

:::info{title="Exportación separada"}
Los esquemas se exportan desde `@kysera/audit/schema` para mantener Zod como una dependencia opcional. La exportación principal `@kysera/audit` funciona sin Zod instalado.
:::

### AuditOptionsSchema {#auditoptionsschema}

Esquema de Zod para validar la configuración de `AuditOptions`.

```typescript standalone
import { AuditOptionsSchema } from '@kysera/audit/schema'

// Validate configuration
const result = AuditOptionsSchema.safeParse({
  auditTable: 'audit_logs',
  captureOldValues: true,
  captureNewValues: true,
  excludeTables: ['migrations', 'sessions']
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Campos del esquema {#schema-fields}

```typescript
const AuditOptionsSchema = z.object({
  auditTable: z.string().optional(),
  primaryKeyColumn: z.string().optional(),
  captureOldValues: z.boolean().optional(),
  captureNewValues: z.boolean().optional(),
  skipSystemOperations: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getUserId: z.function().optional(),
  getTimestamp: z.function().optional(),
  metadata: z.function().optional()
})
```

### Inferencia de tipos {#type-inference}

```typescript standalone
import { AuditOptionsSchema, type AuditOptionsSchemaType } from '@kysera/audit/schema'

// Type inferred from schema
type Options = AuditOptionsSchemaType

// Same as AuditOptions interface
const config: Options = {
  auditTable: 'change_history',
  captureOldValues: true
}
```

## Véase también {#see-also}

- [Guía del plugin de auditoría](/es/docs/plugins/audit)
- [@kysera/repository](/es/docs/api/repository)
- [@kysera/soft-delete](/es/docs/api/soft-delete)
