---
title: "에러 처리"
description: "Kysera의 에러 처리 및 타입화된 에러"
slug: "/ko/docs/core-concepts/error-handling"
locale: "ko"
canonicalId: "core-concepts/error-handling"
canonicalSha256: "eebb0b074e7adb6c"
---

# 에러 처리 {#error-handling}


Kysera는 다양한 데이터베이스 작업에 맞는 타입화된 에러를 포함하는 포괄적인 에러 처리 시스템을 제공합니다. 이 에러 처리 시스템에는 지원되는 모든 데이터베이스에 대해 개선된 에러 파싱 기능이 포함되어 있습니다.

## 에러 계층 구조 {#error-hierarchy}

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

## 에러 클래스 {#error-classes}

### DatabaseError {#databaseerror}

모든 데이터베이스 에러의 기본 에러 클래스입니다:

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

UNIQUE 제약 조건이 위반되었을 때 발생합니다:

```typescript
class UniqueConstraintError extends DatabaseError {
  constraint: string // e.g., 'users_email_unique'
  table: string // e.g., 'users'
  columns: string[] // e.g., ['email']
}
```

### ForeignKeyError {#foreignkeyerror}

FOREIGN KEY 제약 조건이 위반되었을 때 발생합니다:

```typescript
class ForeignKeyError extends DatabaseError {
  constraint: string // e.g., 'posts_user_id_fkey'
  table: string // e.g., 'posts'
  referencedTable: string // e.g., 'users'
}
```

### NotFoundError {#notfounderror}

엔티티를 찾을 수 없을 때 발생합니다:

```typescript
class NotFoundError extends DatabaseError {
  // Message includes entity name and optional filter details
  // Example: "User not found" with detail: {"id": 123}
}
```

**생성자:**

<!-- doc-snippet: skip -->
```typescript
new NotFoundError(entity: string, filters?: Record<string, unknown>)
```

### NotNullError {#notnullerror}

NOT NULL 제약 조건이 위반되었을 때 발생합니다:

<!-- doc-snippet: skip -->
```typescript
class NotNullError extends DatabaseError {
  readonly column: string
  readonly table?: string

  constructor(column: string, table?: string)
}
```

### CheckConstraintError {#checkconstrainterror}

CHECK 제약 조건이 위반되었을 때 발생합니다:

<!-- doc-snippet: skip -->
```typescript
class CheckConstraintError extends DatabaseError {
  readonly constraint: string
  readonly table?: string

  constructor(constraint: string, table?: string)
}
```

## 데이터베이스 에러 파싱 {#parsing-database-errors}

원시 데이터베이스 에러를 타입화된 에러로 변환하려면 `parseDatabaseError`를 사용하세요. 에러 파서는 데이터베이스별 에러 형식을 지능적으로 처리합니다:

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

**향상된 에러 파싱:**
- **개선된 Truncate 처리** - TRUNCATE 작업에 대한 더 나은 에러 감지
- **데이터베이스별 파싱** - PostgreSQL, MySQL, SQLite, MSSQL 에러 형식 처리
- **세부 정보 추출** - 에러 메시지에서 제약 조건 이름, 컬럼, 참조 테이블 추출

## 다중 데이터베이스 지원 {#multi-database-support}

에러 파서는 지원되는 모든 데이터베이스에서 동작합니다:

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

## 통합 에러 코드 {#unified-error-codes}

Kysera는 통합된 에러 코드 시스템을 제공합니다:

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

## 에러 처리 패턴 {#error-handling-patterns}

### 리포지토리에서 {#in-repositories}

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

### API 핸들러에서 {#in-api-handlers}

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

### 에러 로깅 {#error-logging}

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

## JSON 직렬화 {#json-serialization}

모든 에러는 API 응답을 위한 JSON 직렬화를 지원합니다:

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

## 모범 사례 {#best-practices}

### 1. 타입화된 에러 사용 {#1-use-typed-errors}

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

### 2. 에러를 삼키지 않기 {#2-dont-swallow-errors}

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

### 3. 에러 컨텍스트 유지 {#3-preserve-error-context}

```typescript
// Good: Wrap with context
try {
  await processOrder(orderId)
} catch (error) {
  throw new ApplicationError(`Failed to process order ${orderId}`, { cause: error })
}
```
