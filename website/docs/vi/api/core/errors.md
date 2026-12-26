---
title: "Lỗi (Errors)"
description: "Tài liệu tham chiếu API xử lý lỗi"
slug: "/vi/docs/api/core/errors"
locale: "vi"
canonicalId: "api/core/errors"
canonicalSha256: "ef4c5489820e0735"
---

# Xử lý lỗi {#error-handling}

Phân tích lỗi đa cơ sở dữ liệu với các lớp lỗi có kiểu dữ liệu chặt chẽ.

## Các lớp lỗi {#error-classes}

### DatabaseError {#databaseerror}

Lớp lỗi cơ sở cho tất cả các lỗi cơ sở dữ liệu.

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

Được ném ra khi ràng buộc UNIQUE bị vi phạm.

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

Được ném ra khi ràng buộc FOREIGN KEY bị vi phạm.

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

Được ném ra khi không tìm thấy thực thể.

<!-- doc-snippet: skip -->
```typescript
class NotFoundError extends DatabaseError {
  constructor(entity: string, filters?: Record<string, unknown>)
}
```

**Ví dụ:**

```typescript
throw new NotFoundError('User', { id: 123 })
// message: 'User not found'
// detail: '{"id":123}'
// code: 'RESOURCE_NOT_FOUND'
```

### BadRequestError {#badrequesterror}

Được ném ra cho các yêu cầu không hợp lệ.

<!-- doc-snippet: skip -->
```typescript
class BadRequestError extends DatabaseError {
  constructor(message: string)
}
```

### NotNullError {#notnullerror}

Được ném ra khi ràng buộc NOT NULL bị vi phạm.

<!-- doc-snippet: skip -->
```typescript
class NotNullError extends DatabaseError {
  readonly column: string
  readonly table?: string

  constructor(column: string, table?: string)
}
```

### CheckConstraintError {#checkconstrainterror}

Được ném ra khi ràng buộc CHECK bị vi phạm.

<!-- doc-snippet: skip -->
```typescript
class CheckConstraintError extends DatabaseError {
  readonly constraint: string
  readonly table?: string

  constructor(constraint: string, table?: string)
}
```

### SoftDeleteError {#softdeleteerror}

Lớp lỗi cơ sở cho các lỗi của plugin soft-delete.

<!-- doc-snippet: skip -->
```typescript
class SoftDeleteError extends DatabaseError {
  constructor(message: string, detail?: string, code?: string)
}
```

### RecordNotDeletedError {#recordnotdeletederror}

Được ném ra khi cố gắng khôi phục một bản ghi chưa bị xóa mềm (soft-delete).

<!-- doc-snippet: skip -->
```typescript
class RecordNotDeletedError extends SoftDeleteError {
  readonly recordId: string | number
  readonly tableName?: string

  constructor(recordId: string | number, tableName?: string)
}
```

### AuditError {#auditerror}

Lớp lỗi cơ sở cho các lỗi của plugin audit.

<!-- doc-snippet: skip -->
```typescript
class AuditError extends DatabaseError {
  constructor(message: string, detail?: string, code?: string)
}
```

### AuditRestoreError {#auditrestoreerror}

Được ném ra khi thao tác khôi phục audit thất bại.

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

Được ném ra khi một bản ghi nhật ký audit thiếu các giá trị cũ bắt buộc.

<!-- doc-snippet: skip -->
```typescript
class AuditMissingValuesError extends AuditError {
  readonly auditId: number

  constructor(auditId: number)
}
```

### TimestampsError {#timestampserror}

Lớp lỗi cơ sở cho các lỗi của plugin timestamps.

<!-- doc-snippet: skip -->
```typescript
class TimestampsError extends DatabaseError {
  constructor(message: string, detail?: string, code?: string)
}
```

### TimestampColumnMissingError {#timestampcolumnmissingerror}

Được ném ra khi thiếu cột timestamp bắt buộc trong bảng.

<!-- doc-snippet: skip -->
```typescript
class TimestampColumnMissingError extends TimestampsError {
  readonly tableName: string
  readonly columnName: string

  constructor(tableName: string, columnName: string)
}
```

## Phân tích lỗi {#error-parsing}

### parseDatabaseError {#parsedatabaseerror}

Phân tích các lỗi cơ sở dữ liệu thô thành các lỗi có kiểu dữ liệu xác định.

<!-- doc-snippet: skip -->
```typescript
function parseDatabaseError(error: unknown, dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql'): DatabaseError
```

**Tham số:**

- `error` - Lỗi thô từ driver cơ sở dữ liệu
- `dialect` - Dialect của cơ sở dữ liệu (mặc định: `'postgres'`)

**Giá trị trả về:** Đối tượng `DatabaseError` hoặc lớp con có kiểu cụ thể

**Ví dụ:**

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

## Mã lỗi {#error-codes}

### Hệ thống mã lỗi thống nhất {#unified-error-code-system}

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

## Mã lỗi đặc thù theo cơ sở dữ liệu {#database-specific-codes}

### PostgreSQL {#postgresql}

| Mã lỗi | Loại lỗi              |
| ------ | --------------------- |
| 23505  | UniqueConstraintError |
| 23503  | ForeignKeyError       |
| 23502  | NotNullError          |
| 23514  | CheckConstraintError  |

### MySQL {#mysql}

| Mã lỗi                  | Loại lỗi              |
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

| Thông báo chứa         | Loại lỗi              |
| ---------------------- | --------------------- |
| UNIQUE constraint      | UniqueConstraintError |
| FOREIGN KEY constraint | ForeignKeyError       |
| NOT NULL constraint    | NotNullError          |
| CHECK constraint       | CheckConstraintError  |

### MSSQL {#mssql}

| Mã lỗi     | Loại lỗi              | Mô tả                            |
| ---------- | --------------------- | -------------------------------- |
| 2627, 2601 | UniqueConstraintError | Vi phạm ràng buộc UNIQUE         |
| 515        | NotNullError          | Vi phạm ràng buộc NOT NULL       |
| 547        | ForeignKeyError       | Vi phạm ràng buộc FOREIGN KEY    |

## Tuần tự hóa JSON {#json-serialization}

Tất cả các lỗi đều hỗ trợ tuần tự hóa sang JSON:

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
