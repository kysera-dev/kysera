---
title: "Hata Yönetimi"
description: "Kysera'da hata yönetimi ve tiplendirilmiş hatalar"
slug: "/tr/docs/core-concepts/error-handling"
locale: "tr"
canonicalId: "core-concepts/error-handling"
canonicalSha256: "eebb0b074e7adb6c"
---

# Hata Yönetimi {#error-handling}


Kysera, farklı veritabanı işlemleri için tiplendirilmiş hatalar sunan kapsamlı bir hata yönetimi sistemi sağlar. Hata yönetimi sistemi, desteklenen tüm veritabanları için geliştirilmiş hata ayrıştırmayı içerir.

## Hata Hiyerarşisi {#error-hierarchy}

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

## Hata Sınıfları {#error-classes}

### DatabaseError {#databaseerror}

Tüm veritabanı hataları için temel hata sınıfı:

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

Bir UNIQUE kısıtlaması ihlal edildiğinde fırlatılır:

```typescript
class UniqueConstraintError extends DatabaseError {
  constraint: string // e.g., 'users_email_unique'
  table: string // e.g., 'users'
  columns: string[] // e.g., ['email']
}
```

### ForeignKeyError {#foreignkeyerror}

Bir FOREIGN KEY kısıtlaması ihlal edildiğinde fırlatılır:

```typescript
class ForeignKeyError extends DatabaseError {
  constraint: string // e.g., 'posts_user_id_fkey'
  table: string // e.g., 'posts'
  referencedTable: string // e.g., 'users'
}
```

### NotFoundError {#notfounderror}

Bir varlık bulunamadığında fırlatılır:

```typescript
class NotFoundError extends DatabaseError {
  // Message includes entity name and optional filter details
  // Example: "User not found" with detail: {"id": 123}
}
```

**Yapıcı (Constructor):**

<!-- doc-snippet: skip -->
```typescript
new NotFoundError(entity: string, filters?: Record<string, unknown>)
```

### NotNullError {#notnullerror}

Bir NOT NULL kısıtlaması ihlal edildiğinde fırlatılır:

<!-- doc-snippet: skip -->
```typescript
class NotNullError extends DatabaseError {
  readonly column: string
  readonly table?: string

  constructor(column: string, table?: string)
}
```

### CheckConstraintError {#checkconstrainterror}

Bir CHECK kısıtlaması ihlal edildiğinde fırlatılır:

<!-- doc-snippet: skip -->
```typescript
class CheckConstraintError extends DatabaseError {
  readonly constraint: string
  readonly table?: string

  constructor(constraint: string, table?: string)
}
```

## Veritabanı Hatalarını Ayrıştırma {#parsing-database-errors}

Ham veritabanı hatalarını tiplendirilmiş hatalara dönüştürmek için `parseDatabaseError` kullanın. Hata ayrıştırıcı, veritabanına özgü hata biçimlerini akıllıca işler:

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

**Gelişmiş Hata Ayrıştırma:**
- **İyileştirilmiş Truncate İşleme** - TRUNCATE işlemleri için daha iyi hata algılama
- **Veritabanına Özgü Ayrıştırma** - PostgreSQL, MySQL, SQLite ve MSSQL hata biçimlerini işler
- **Ayrıntı Çıkarma** - Hata mesajlarından kısıtlama adlarını, sütunları ve başvurulan tabloları çıkarır

## Çoklu Veritabanı Desteği {#multi-database-support}

Hata ayrıştırıcı desteklenen tüm veritabanlarıyla çalışır:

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

## Birleşik Hata Kodları {#unified-error-codes}

Kysera birleşik bir hata kodu sistemi sunar:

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

## Hata Yönetimi Desenleri {#error-handling-patterns}

### Repository'lerde {#in-repositories}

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

### API İşleyicilerinde {#in-api-handlers}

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

### Hata Günlükleme {#error-logging}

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

## JSON Serileştirme {#json-serialization}

Tüm hatalar API yanıtları için JSON serileştirmeyi destekler:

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

## En İyi Uygulamalar {#best-practices}

### 1. Tiplendirilmiş Hatalar Kullanın {#1-use-typed-errors}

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

### 2. Hataları Yutmayın {#2-dont-swallow-errors}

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

### 3. Hata Bağlamını Koruyun {#3-preserve-error-context}

```typescript
// Good: Wrap with context
try {
  await processOrder(orderId)
} catch (error) {
  throw new ApplicationError(`Failed to process order ${orderId}`, { cause: error })
}
```
