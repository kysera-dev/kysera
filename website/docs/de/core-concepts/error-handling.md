---
title: "Fehlerbehandlung"
description: "Fehlerbehandlung und typisierte Fehler in Kysera"
slug: "/de/docs/core-concepts/error-handling"
locale: "de"
canonicalId: "core-concepts/error-handling"
canonicalSha256: "eebb0b074e7adb6c"
---

# Fehlerbehandlung {#error-handling}


Kysera bietet ein umfassendes Fehlerbehandlungssystem mit typisierten Fehlern für verschiedene Datenbankoperationen. Das Fehlerbehandlungssystem umfasst ein verbessertes Fehler-Parsing für alle unterstützten Datenbanken.

## Fehlerhierarchie {#error-hierarchy}

```mermaid
flowchart LR
    DatabaseError["DatabaseError — base class"]

    DatabaseError --> UniqueConstraintError
    DatabaseError --> ForeignKeyError
    DatabaseError --> NotFoundError
    DatabaseError --> BadRequestError
    DatabaseError --> NotNullError
    DatabaseError --> CheckConstraintError
    DatabaseError --> SoftDeleteError
    SoftDeleteError --> RecordNotDeletedError
    DatabaseError --> AuditError
    AuditError --> AuditRestoreError
    AuditError --> AuditMissingValuesError
    DatabaseError --> TimestampsError
    TimestampsError --> TimestampColumnMissingError
```

## Fehlerklassen {#error-classes}

### DatabaseError {#databaseerror}

Basisklasse für alle Datenbankfehler:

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

Wird ausgelöst, wenn eine UNIQUE-Einschränkung verletzt wird:

```typescript
class UniqueConstraintError extends DatabaseError {
  constraint: string // e.g., 'users_email_unique'
  table: string // e.g., 'users'
  columns: string[] // e.g., ['email']
}
```

### ForeignKeyError {#foreignkeyerror}

Wird ausgelöst, wenn eine FOREIGN-KEY-Einschränkung verletzt wird:

```typescript
class ForeignKeyError extends DatabaseError {
  constraint: string // e.g., 'posts_user_id_fkey'
  table: string // e.g., 'posts'
  referencedTable: string // e.g., 'users'
}
```

### NotFoundError {#notfounderror}

Wird ausgelöst, wenn eine Entität nicht gefunden wird:

```typescript
class NotFoundError extends DatabaseError {
  // Message includes entity name and optional filter details
  // Example: "User not found" with detail: {"id": 123}
}
```

**Konstruktor:**

<!-- doc-snippet: skip -->
```typescript
new NotFoundError(entity: string, filters?: Record<string, unknown>)
```

### NotNullError {#notnullerror}

Wird ausgelöst, wenn eine NOT-NULL-Einschränkung verletzt wird:

<!-- doc-snippet: skip -->
```typescript
class NotNullError extends DatabaseError {
  readonly column: string
  readonly table?: string

  constructor(column: string, table?: string)
}
```

### CheckConstraintError {#checkconstrainterror}

Wird ausgelöst, wenn eine CHECK-Einschränkung verletzt wird:

<!-- doc-snippet: skip -->
```typescript
class CheckConstraintError extends DatabaseError {
  readonly constraint: string
  readonly table?: string

  constructor(constraint: string, table?: string)
}
```

## Datenbankfehler parsen {#parsing-database-errors}

Verwenden Sie `parseDatabaseError`, um rohe Datenbankfehler in typisierte Fehler umzuwandeln. Der Fehler-Parser verarbeitet datenbankspezifische Fehlerformate intelligent:

```typescript
import { parseDatabaseError, UniqueConstraintError, ForeignKeyError } from '@kysera/core'

// PostgreSQL example
try {
  await db.insertInto('users').values({ email: 'duplicate@test.com' }).execute()
} catch (error) {
  // parseDatabaseError handles all database-specific error formats
  const dbError = parseDatabaseError(error, 'postgres')

  if (dbError instanceof UniqueConstraintError) {
    console.log('Duplicate:', dbError.constraint, dbError.columns)
    // Handle duplicate entry
  } else if (dbError instanceof ForeignKeyError) {
    console.log('Invalid reference:', dbError.referencedTable)
    // Handle invalid foreign key
  } else {
    // Handle other database errors
    throw dbError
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

**Verbessertes Fehler-Parsing:**
- **Verbesserte Truncate-Behandlung** – Bessere Fehlererkennung für TRUNCATE-Operationen
- **Datenbankspezifisches Parsing** – Verarbeitet die Fehlerformate von PostgreSQL, MySQL, SQLite und MSSQL
- **Detail-Extraktion** – Extrahiert Constraint-Namen, Spalten und referenzierte Tabellen aus Fehlermeldungen

## Unterstützung mehrerer Datenbanken {#multi-database-support}

Der Fehler-Parser funktioniert mit allen unterstützten Datenbanken:

### PostgreSQL {#postgresql}

```typescript
const error = parseDatabaseError(pgError, 'postgres')
// Handles:
// - 23505 (unique constraint)
// - 23503 (foreign key violation)
// - 23502 (not null violation)
// - 23514 (check constraint)
// - Improved TRUNCATE error detection
```

### MySQL {#mysql}

```typescript
const error = parseDatabaseError(mysqlError, 'mysql')
// Handles:
// - ER_DUP_ENTRY (duplicate key)
// - ER_NO_REFERENCED_ROW (foreign key)
// - ER_BAD_NULL_ERROR (not null)
// - Enhanced constraint name extraction
```

### SQLite {#sqlite}

```typescript
const error = parseDatabaseError(sqliteError, 'sqlite')
// Handles:
// - UNIQUE constraint failed
// - FOREIGN KEY constraint failed
// - NOT NULL constraint failed
// - Better column name extraction from error messages
```

### MSSQL {#mssql}

```typescript
const error = parseDatabaseError(mssqlError, 'mssql')
// Handles:
// - 2627, 2601 (unique constraint violation)
// - 515 (not null violation)
// - 547 (foreign key violation)
// - Constraint name extraction from error messages
```

## Einheitliche Fehlercodes {#unified-error-codes}

Kysera bietet ein einheitliches System für Fehlercodes:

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

// Plugin errors
'SOFT_DELETE_ERROR'
'RECORD_NOT_DELETED'
'TIMESTAMPS_ERROR'
'TIMESTAMP_COLUMN_MISSING'

// Audit errors
'AUDIT_ERROR'
'AUDIT_RESTORE_ERROR'
'AUDIT_MISSING_VALUES'
```

## Muster für die Fehlerbehandlung {#error-handling-patterns}

### In Repositories {#in-repositories}

```typescript standalone
import { parseDatabaseError, UniqueConstraintError, type Dialect } from '@kysera/core'
import type { Generated, Kysely, Selectable } from 'kysely'

interface CreateUserInput { email: string; name: string }
interface Database { users: CreateUserInput & { id: Generated<number> } }
type User = Selectable<Database['users']>
class DuplicateUser extends Error {}

async function createUser(db: Kysely<Database>, dialect: Dialect, data: CreateUserInput): Promise<User> {
  try {
    return await db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
  } catch (error) {
    const failure = parseDatabaseError(error, dialect)
    if (failure instanceof UniqueConstraintError) throw new DuplicateUser('User already exists')
    throw failure
  }
}
```

### In API-Handlern {#in-api-handlers}

```typescript
app.post('/users', async (req, res) => {
  try {
    const user = await userRepo.create(req.body)
    res.status(201).json(user)
  } catch (error) {
    if (error instanceof BadRequestError) {
      return res.status(400).json({
        error: error.message
      })
    }

    if (error instanceof UniqueConstraintError) {
      return res.status(409).json({
        error: 'Resource already exists',
        field: error.columns[0]
      })
    }

    if (error instanceof NotFoundError) {
      return res.status(404).json({
        error: 'Resource not found'
      })
    }

    // Log unexpected errors
    logger.error('Unexpected error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})
```

### Fehlerprotokollierung {#error-logging}

```typescript
try {
  await userRepo.update(userId, data)
} catch (error) {
  logger.error('Failed to update user', {
    userId,
    data: { ...data, password: '[REDACTED]' }, // Don't log sensitive data
    error: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
    code: error instanceof DatabaseError ? error.code : undefined
  })
  throw error
}
```

## JSON-Serialisierung {#json-serialization}

Alle Fehler unterstützen die JSON-Serialisierung für API-Antworten:

```typescript
const error = new UniqueConstraintError('users_email_unique', 'users', ['email'])

console.log(error.toJSON())
// {
//   name: 'UniqueConstraintError',
//   message: 'UNIQUE constraint violation on users',
//   code: 'VALIDATION_UNIQUE_VIOLATION',
//   constraint: 'users_email_unique',
//   table: 'users',
//   columns: ['email']
// }
```

## Best Practices {#best-practices}

### 1. Typisierte Fehler verwenden {#1-use-typed-errors}

<!-- doc-snippet: skip -->
```typescript
// Good: Specific error handling
if (error instanceof UniqueConstraintError) {
  return { error: 'Email already exists' }
}

// Bad: Generic error handling
if (error.message.includes('duplicate')) {
  return { error: 'Something is duplicate' }
}
```

### 2. Fehler nicht verschlucken {#2-dont-swallow-errors}

```typescript
// Bad: Silent error swallowing
try {
  await userRepo.delete(userId)
} catch (error) {
  // Nothing here - dangerous!
}

// Good: Explicit handling
try {
  await userRepo.delete(userId)
} catch (error) {
  logger.warn('User deletion failed', { userId, error })
  if (error instanceof DatabaseError) {
    throw new ApplicationError('Failed to delete user')
  }
  throw error
}
```

### 3. Fehlerkontext bewahren {#3-preserve-error-context}

```typescript
// Good: Wrap with context
try {
  await processOrder(orderId)
} catch (error) {
  throw new ApplicationError(`Failed to process order ${orderId}`, { cause: error })
}
```
