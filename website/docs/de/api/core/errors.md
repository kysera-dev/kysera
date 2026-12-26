---
title: "Fehler"
description: "API-Referenz zur Fehlerbehandlung"
slug: "/de/docs/api/core/errors"
locale: "de"
canonicalId: "api/core/errors"
canonicalSha256: "ef4c5489820e0735"
---

# Fehlerbehandlung {#error-handling}

Datenbankübergreifende Fehleranalyse mit typisierten Fehlerklassen.

## Fehlerklassen {#error-classes}

### DatabaseError {#databaseerror}

Basisfehlerklasse für alle Datenbankfehler.

<!-- doc-snippet: skip -->
```typescript
class DatabaseError extends Error {
  readonly code: string
  readonly detail?: string

  constructor(message: string, code: string, detail?: string)

  toJSON(): Record<string, unknown>
}
```

### UniqueConstraintError {#uniqueconstrainterror}

Wird ausgelöst, wenn ein UNIQUE-Constraint verletzt wird.

<!-- doc-snippet: skip -->
```typescript
class UniqueConstraintError extends DatabaseError {
  constraint: string // Constraint name
  table: string // Table name
  columns: string[] // Affected columns

  constructor(constraint: string, table: string, columns: string[])
}
```

### ForeignKeyError {#foreignkeyerror}

Wird ausgelöst, wenn ein FOREIGN-KEY-Constraint verletzt wird.

<!-- doc-snippet: skip -->
```typescript
class ForeignKeyError extends DatabaseError {
  constraint: string
  table: string
  referencedTable: string

  constructor(constraint: string, table: string, referencedTable: string)
}
```

### NotFoundError {#notfounderror}

Wird ausgelöst, wenn eine Entität nicht gefunden wird.

<!-- doc-snippet: skip -->
```typescript
class NotFoundError extends DatabaseError {
  constructor(entity: string, filters?: Record<string, unknown>)
}
```

**Beispiel:**

```typescript
throw new NotFoundError('User', { id: 123 })
// message: 'User not found'
// detail: '{"id":123}'
// code: 'RESOURCE_NOT_FOUND'
```

### BadRequestError {#badrequesterror}

Wird bei ungültigen Anfragen ausgelöst.

<!-- doc-snippet: skip -->
```typescript
class BadRequestError extends DatabaseError {
  constructor(message: string)
}
```

### NotNullError {#notnullerror}

Wird ausgelöst, wenn ein NOT-NULL-Constraint verletzt wird.

<!-- doc-snippet: skip -->
```typescript
class NotNullError extends DatabaseError {
  readonly column: string
  readonly table?: string

  constructor(column: string, table?: string)
}
```

### CheckConstraintError {#checkconstrainterror}

Wird ausgelöst, wenn ein CHECK-Constraint verletzt wird.

<!-- doc-snippet: skip -->
```typescript
class CheckConstraintError extends DatabaseError {
  readonly constraint: string
  readonly table?: string

  constructor(constraint: string, table?: string)
}
```

### SoftDeleteError {#softdeleteerror}

Basisfehlerklasse für Fehler des Soft-Delete-Plugins.

<!-- doc-snippet: skip -->
```typescript
class SoftDeleteError extends DatabaseError {
  constructor(message: string, detail?: string, code?: string)
}
```

### RecordNotDeletedError {#recordnotdeletederror}

Wird ausgelöst, wenn versucht wird, einen Datensatz wiederherzustellen, der nicht per Soft-Delete gelöscht wurde.

<!-- doc-snippet: skip -->
```typescript
class RecordNotDeletedError extends SoftDeleteError {
  readonly recordId: string | number
  readonly tableName?: string

  constructor(recordId: string | number, tableName?: string)
}
```

### AuditError {#auditerror}

Basisfehlerklasse für Fehler des Audit-Plugins.

<!-- doc-snippet: skip -->
```typescript
class AuditError extends DatabaseError {
  constructor(message: string, detail?: string, code?: string)
}
```

### AuditRestoreError {#auditrestoreerror}

Wird ausgelöst, wenn eine Audit-Wiederherstellung fehlschlägt.

<!-- doc-snippet: skip -->
```typescript
class AuditRestoreError extends AuditError {
  readonly auditId: number
  readonly operation: string
  readonly reason: string

  constructor(auditId: number, operation: string, reason: string)
}
```

### AuditMissingValuesError {#auditmissingvalueserror}

Wird ausgelöst, wenn in einem Audit-Log-Eintrag erforderliche alte Werte fehlen.

<!-- doc-snippet: skip -->
```typescript
class AuditMissingValuesError extends AuditError {
  readonly auditId: number

  constructor(auditId: number)
}
```

### TimestampsError {#timestampserror}

Basisfehlerklasse für Fehler des Timestamps-Plugins.

<!-- doc-snippet: skip -->
```typescript
class TimestampsError extends DatabaseError {
  constructor(message: string, detail?: string, code?: string)
}
```

### TimestampColumnMissingError {#timestampcolumnmissingerror}

Wird ausgelöst, wenn eine erforderliche Zeitstempelspalte in der Tabelle fehlt.

<!-- doc-snippet: skip -->
```typescript
class TimestampColumnMissingError extends TimestampsError {
  readonly tableName: string
  readonly columnName: string

  constructor(tableName: string, columnName: string)
}
```

## Fehleranalyse {#error-parsing}

### parseDatabaseError {#parsedatabaseerror}

Analysiert rohe Datenbankfehler und wandelt sie in typisierte Fehler um.

<!-- doc-snippet: skip -->
```typescript
function parseDatabaseError(error: unknown, dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql'): DatabaseError
```

**Parameter:**

- `error` – Roher Fehler vom Datenbanktreiber
- `dialect` – Datenbankdialekt (Standard: `'postgres'`)

**Rückgabewert:** Typisierter `DatabaseError` oder eine Unterklasse

**Beispiel:**

```typescript
// PostgreSQL example
try {
  await db.insertInto('users').values({ email: 'test@test.com' }).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')

  if (dbError instanceof UniqueConstraintError) {
    console.log('Duplicate:', dbError.constraint)
    console.log('Columns:', dbError.columns)
  }
}

// MSSQL example
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'mssql')
  if (dbError instanceof UniqueConstraintError) {
    console.log('Duplicate entry:', dbError.constraint)
  }
}
```

## Fehlercodes {#error-codes}

### Einheitliches Fehlercode-System {#unified-error-code-system}

```typescript
// Database errors
'DB_CONNECTION_FAILED'
'DB_QUERY_FAILED'
'DB_TRANSACTION_FAILED'
'DB_TIMEOUT'
'DB_POOL_EXHAUSTED'
'DB_UNKNOWN'

// Validation errors
'VALIDATION_UNIQUE_VIOLATION'
'VALIDATION_FOREIGN_KEY_VIOLATION'
'VALIDATION_NOT_NULL_VIOLATION'
'VALIDATION_CHECK_VIOLATION'
'VALIDATION_INVALID_INPUT'
'VALIDATION_REQUIRED_FIELD'
'VALIDATION_INVALID_TYPE'

// Resource errors
'RESOURCE_NOT_FOUND'
'RESOURCE_ALREADY_EXISTS'
'RESOURCE_CONFLICT'
'RESOURCE_BAD_REQUEST'

// Migration errors
'MIGRATION_UP_FAILED'
'MIGRATION_DOWN_FAILED'
'MIGRATION_VALIDATION_FAILED'
'MIGRATION_NOT_FOUND'
'MIGRATION_DUPLICATE_NAME'
'MIGRATION_LOCK_FAILED'
'MIGRATION_ALREADY_EXECUTED'

// Plugin errors
'PLUGIN_VALIDATION_FAILED'
'PLUGIN_INIT_FAILED'
'PLUGIN_CONFLICT'
'PLUGIN_DEPENDENCY_MISSING'
'PLUGIN_DUPLICATE'
'PLUGIN_NOT_FOUND'
'SOFT_DELETE_ERROR'
'RECORD_NOT_DELETED'
'TIMESTAMPS_ERROR'
'TIMESTAMP_COLUMN_MISSING'

// Audit errors
'AUDIT_LOG_NOT_FOUND'
'AUDIT_RESTORE_NOT_SUPPORTED'
'AUDIT_OLD_VALUES_MISSING'
'AUDIT_TABLE_CREATION_FAILED'
'AUDIT_ERROR'
'AUDIT_RESTORE_ERROR'
'AUDIT_MISSING_VALUES'

// Config errors
'CONFIG_NOT_FOUND'
'CONFIG_VALIDATION_FAILED'
'CONFIG_PARSE_ERROR'
'CONFIG_REQUIRED_MISSING'
'CONFIG_INVALID_VALUE'

// FileSystem errors
'FS_FILE_NOT_FOUND'
'FS_PERMISSION_DENIED'
'FS_DIRECTORY_NOT_FOUND'
'FS_FILE_EXISTS'
'FS_WRITE_FAILED'
'FS_READ_FAILED'

// Network errors
'NETWORK_CONNECTION_REFUSED'
'NETWORK_TIMEOUT'
'NETWORK_DNS_FAILED'
'NETWORK_SSL_ERROR'
```

## Datenbankspezifische Codes {#database-specific-codes}

### PostgreSQL {#postgresql}

| Code  | Fehlertyp             |
| ----- | --------------------- |
| 23505 | UniqueConstraintError |
| 23503 | ForeignKeyError       |
| 23502 | NotNullError          |
| 23514 | CheckConstraintError  |

### MySQL {#mysql}

| Code                    | Fehlertyp             |
| ----------------------- | --------------------- |
| ER_DUP_ENTRY            | UniqueConstraintError |
| ER_DUP_KEY              | UniqueConstraintError |
| ER_NO_REFERENCED_ROW    | ForeignKeyError       |
| ER_NO_REFERENCED_ROW_2  | ForeignKeyError       |
| ER_ROW_IS_REFERENCED    | ForeignKeyError       |
| ER_ROW_IS_REFERENCED_2  | ForeignKeyError       |
| ER_BAD_NULL_ERROR       | NotNullError          |
| ER_NO_DEFAULT_FOR_FIELD | NotNullError          |

### SQLite {#sqlite}

| Nachricht enthält      | Fehlertyp             |
| ---------------------- | --------------------- |
| UNIQUE constraint      | UniqueConstraintError |
| FOREIGN KEY constraint | ForeignKeyError       |
| NOT NULL constraint    | NotNullError          |
| CHECK constraint       | CheckConstraintError  |

### MSSQL {#mssql}

| Fehlercode | Fehlertyp             | Beschreibung                       |
| ---------- | --------------------- | ---------------------------------- |
| 2627, 2601 | UniqueConstraintError | Verletzung eines Unique-Constraint |
| 515        | NotNullError          | Verletzung eines NOT-NULL-Constraint |
| 547        | ForeignKeyError       | Verletzung eines Foreign-Key-Constraint |

## JSON-Serialisierung {#json-serialization}

Alle Fehler unterstützen die JSON-Serialisierung:

```typescript
const error = new UniqueConstraintError('users_email_key', 'users', ['email'])

console.log(JSON.stringify(error.toJSON()))
// {
//   "name": "UniqueConstraintError",
//   "message": "UNIQUE constraint violation on users",
//   "code": "VALIDATION_UNIQUE_VIOLATION",
//   "constraint": "users_email_key",
//   "table": "users",
//   "columns": ["email"]
// }
```
