---
title: "Безопасность на уровне строк"
description: "Плагин безопасности на уровне строк (RLS) для мультитенантных приложений"
slug: "/ru/docs/plugins/rls"
locale: "ru"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---
# Плагин безопасности на уровне строк (RLS) {#row-level-security-rls-plugin}

Реализуйте декларативные политики авторизации для мультитенантных приложений с автоматическим преобразованием запросов и передачей контекста через `AsyncLocalStorage`.

Плагин RLS использует единый интерфейс `Plugin` из `@kysera/executor` и работает как с паттерном **Repository**, так и с паттерном **DAL** за счёт перехвата запросов.

:::caution{title="Критическое изменение в v0.8.0"}
**БЕЗОПАСНОСТЬ: `requireContext` теперь по умолчанию имеет значение `true` (безопасность по умолчанию)**

Начиная с версии v0.8.0 плагин RLS по умолчанию требует наличия контекста RLS. Если вы обновляетесь с более ранней версии и ваше приложение допускает выполнение запросов без контекста RLS (например, в фоновых задачах или системных операциях), необходимо явно настроить плагин:

```typescript
// Option 1: Use system context for privileged operations (recommended)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // Runs with full access
})

// Option 2: Disable requireContext and allow unfiltered queries (use with caution)
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,      // Don't throw on missing context
  allowUnfilteredQueries: true // Allow unfiltered access (SECURITY RISK)
})
```

**Это изменение предотвращает случайные утечки данных, гарантируя наличие корректного контекста RLS для всех запросов.**

Подробнее см. в разделе [Миграция с v0.7](#migration-from-v07).
:::


## Установка {#installation}

```bash
npm install @kysera/rls
```

`kysely` и `@kysera/executor` являются **обязательными** peer-зависимостями. `@kysera/repository` — опциональная peer-зависимость: установите её, если используете паттерн Repository (`createORM`), что открывает доступ к проверкам политик на уровне значений и расширениям репозиториев, описанным ниже. `zod` является опциональным и требуется только для подпути валидации `@kysera/rls/schema`.

## Базовое использование {#basic-usage}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

interface Database {
  posts: { id: number; title: string; author_id: number; tenant_id: string; status: string }
}

const schema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      filter('read', ctx => ctx.auth.roles.includes('admin') ? {} : { status: 'published' }),
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId
      )
    ],
    defaultDeny: true
  }
})

async function createPosts(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(executor =>
    createSimpleRepository(executor, 'posts', row => row)
  )

  // Pass only verified user and tenant IDs.
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => posts.findAll())
}
```

## Конфигурация {#configuration}

### Параметры плагина {#plugin-options}

```typescript
interface RLSPluginOptions<DB = unknown> {
  schema: RLSSchema<DB> // RLS policy schema (required)

  // Table selection
  tables?: string[]        // Whitelist: only these tables get RLS (takes precedence over excludeTables)
  excludeTables?: string[] // Tables to exclude from RLS

  // Security settings
  requireContext?: boolean          // Require RLS context (default: true)
  allowUnfilteredQueries?: boolean  // Allow queries without context (default: false)

  // Bypass options
  bypassRoles?: string[]  // Roles that bypass RLS for all tables

  // Logging & debugging
  logger?: KyseraLogger                          // Logger instance
  auditDecisions?: boolean                       // Log policy decisions
  onViolation?: (violation: RLSPolicyViolation) => void // Custom violation handler

  // Configuration
  primaryKeyColumn?: string  // Primary key column name (default: 'id')
  maxBulkRowChecks?: number  // Per-row policy evaluation bound for bulk mutations (default: 1000)

  // Conditional policy activation (see "Conditional Policy Activation")
  activation?: {
    environment?: string // Environment for whenEnvironment gates (default: NODE_ENV)
    features?: Set<string> | string[] | Record<string, unknown> // Feature flags for whenFeature gates
    meta?: Record<string, unknown> // Static activation metadata; per-request ctx.meta overrides on conflict
  }
}
```

Для валидации этих параметров во время выполнения опциональный подпуть `@kysera/rls/schema` (требуется `zod`) экспортирует `RLSPluginOptionsSchema` вместе с типами `RLSPluginOptionsInput` / `RLSPluginOptionsOutput`.

### Настройка безопасности (v0.8.0+) {#security-configuration-v080}

Плагин RLS предоставляет несколько режимов безопасности для баланса между защитой и гибкостью:

#### Безопасный режим (по умолчанию — рекомендуется) {#secure-mode-default---recommended}

**Конфигурация:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**Поведение:**
- **Отсутствие контекста выбрасывает `RLSContextError`** — предотвращает нефильтрованный доступ к базе данных
- Гарантирует наличие корректного пользовательского контекста для всех запросов
- **Рекомендуется для production-приложений**

**Когда использовать:** мультитенантные SaaS-системы, пользовательские приложения, любые системы, где критична изоляция данных.

#### Режим системных операций {#system-operations-mode}

**Конфигурация:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**Поведение:**
- При отсутствии контекста разрешается нефильтрованный доступ
- Ошибки не выбрасываются
- **Используйте с осторожностью** — данные могут оказаться доступными за пределами границ тенантов

**Когда использовать:** фоновые задачи, задачи обслуживания системы, миграции данных, cron-задачи без пользовательского контекста.

**Более безопасная альтернатива:** используйте вместо этого системный контекст:
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### Защитный режим {#defensive-mode}

**Конфигурация:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**Поведение:**
- При отсутствии контекста выводится предупреждение и **возвращаются пустые результаты** — выборки возвращают пустой результат, а `UPDATE`/`DELETE` ограничиваются так, чтобы не затронуть ни одной строки
- Безопасен и не выбрасывает ошибок
- Полезен во время миграции на RLS

**Когда использовать:** перевод legacy-приложений на RLS, смешанные ветки кода при постепенном внедрении.

#### Матрица режимов безопасности {#security-matrix}

| requireContext | allowUnfilteredQueries | Поведение при отсутствии контекста                      | Сценарий использования                    |
|----------------|------------------------|-----------------------------------------------|-----------------------------|
| `true` (по умолчанию) | Н/П                  | **Выбрасывает `RLSContextError`** (безопасно)         | Production-приложения (по умолчанию)   |
| `false`        | `false` (по умолчанию)    | **Возвращает пустые результаты; UPDATE/DELETE не затрагивают ни одной строки** (безопасно) | Миграция на RLS, защитный режим    |
| `false`        | `true`               | **Разрешает нефильтрованный доступ** (⚠️ небезопасно)      | Фоновые задачи, миграции |

:::danger{title="Предупреждение безопасности"}
Используйте `allowUnfilteredQueries: true` только в том случае, если вы:
1. Понимаете последствия для безопасности
2. Обеспечили другие механизмы защиты (например, сетевую изоляцию)
3. Запускаете фоновые задачи или системные операции без пользовательского контекста
4. Не можете использовать `rlsContext.asSystemAsync()` для явного обхода ограничений

**Эта настройка может привести к раскрытию конфиденциальных данных между тенантами. По возможности всегда используйте системный контекст.**
:::

#### Примеры {#examples}

**Production SaaS-приложение:**
```typescript
// Secure by default
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema })
])

// All requests must have context
app.use(async (req, res, next) => {
  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId: user.tenantId,
        roles: user.roles
      },
      timestamp: new Date()
    },
    next
  )
})
```

**Фоновая задача (вариант 1 — рекомендуется):**
```typescript
// Use system context explicitly
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema }) // Keep secure defaults
])
const postRepo = orm.createRepository(createPostRepository)

// In your cron job
async function cleanupExpiredPosts() {
  await rlsContext.runAsync(
    {
      auth: {
        userId: 'system',
        roles: [],
        isSystem: true // Explicit bypass
      },
      timestamp: new Date()
    },
    async () => {
      // Full access with clear intent
      const expired = await postRepo.findAll()
      // ... cleanup logic
    }
  )
}
```

**Фоновая задача (вариант 2 — менее безопасный):**
```typescript
// Allow unfiltered queries (use with caution)
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,
    allowUnfilteredQueries: true
  })
])
const postRepo = orm.createRepository(createPostRepository)

// No context needed but less explicit
async function cleanupExpiredPosts() {
  // Runs without RLS filtering
  const expired = await postRepo.findAll()
  // ... cleanup logic
}
```

### Параметры схемы таблицы {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

Каждый элемент `policies` представляет собой `PolicyDefinition` — единый интерфейс, общий для всех типов политик (отдельных интерфейсов для каждого типа нет):

```typescript
interface PolicyDefinition {
  type: PolicyType // 'allow' | 'deny' | 'filter' | 'validate'
  operation: Operation | Operation[] // 'read' | 'create' | 'update' | 'delete' | 'all'
  condition: PolicyCondition // returns boolean for allow/deny/validate, a conditions object for filter
  name?: string // Used in error messages, audit logs, and overridePolicy()
  priority?: number // Higher runs first (default 0; deny defaults to 100)
  using?: string // Native RLS only: SQL for the USING clause
  withCheck?: string // Native RLS only: SQL for the WITH CHECK clause
  role?: string // Native RLS only: target database role
  hints?: PolicyHints // Performance optimization hints
}
```

Вручную их писать приходится редко — их возвращают [конструкторы политик](#policy-builders), описанные ниже.

### Сравнение параметров обхода ограничений {#bypass-options-comparison}

**Обход на уровне плагина** (`excludeTables`, `bypassRoles`):

- Применяется ко **всем таблицам** глобально
- Задаётся при инициализации плагина
- Полезен для исключения системных таблиц или ролей суперадминистратора

**Обход на уровне таблицы** (`skipFor`):

- Применяется только к **конкретной таблице**
- Задаётся в определении схемы таблицы
- Полезен для административного доступа к отдельной таблице

<!-- doc-snippet: skip -->
```typescript
// Example: Using both levels
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['migrations', 'system_config'],  // Global: Skip these tables entirely
    bypassRoles: ['superadmin'],                      // Global: Superadmins bypass all RLS
  })
])

const rlsSchema = defineRLSSchema<Database>({
  users: {
    policies: [...],
    skipFor: ['hr_admin'],  // Table-specific: HR admins bypass RLS on users table only
  },
  posts: {
    policies: [...],
    skipFor: ['content_admin'],  // Content admins bypass RLS on posts table only
  },
})
```

## Конструкторы политик {#policy-builders}

Все четыре конструктора принимают опциональный последний аргумент `options?: PolicyOptions` и возвращают `ConditionalPolicyDefinition` (`PolicyDefinition`, который дополнительно может содержать условие активации):

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Предоставляет разрешение на основе условия. Возвращает `true` для разрешения доступа или `false` для отказа.

```typescript standalone
import { allow } from '@kysera/rls'

// Authors can update their own posts
allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId)

// Admins can do anything
allow(['read', 'create', 'update', 'delete'], ctx => ctx.auth.roles.includes('admin'))

// Multiple operations with options
allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId, {
  name: 'ownership-policy',
  priority: 10
})
```

**Операции:** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'` или массив операций.

### deny {#deny}

Явно запрещает доступ. Имеет приоритет над политиками `allow`. Возвращает `true` для запрета доступа.

```typescript standalone
import { deny } from '@kysera/rls'

// Never allow deleting system users
deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'is_system' in row && row.is_system === true)

// Prevent banned users from any access
deny('all', ctx => ctx.auth.attributes?.banned === true, {
  name: 'block-banned-users',
  priority: 200 // High priority for deny policies
})

// Deny all access (no condition defaults to always deny)
deny('all')
```

**Приоритет:** политики `deny` по умолчанию имеют приоритет `100` (выше, чем у политик `allow`).

### filter {#filter}

Добавляет условия `WHERE` к запросам. Возвращает объект с парами «столбец–значение». Предикаты фильтрации применяются к запросам `SELECT`, **а также к области действия строк в инструкциях `UPDATE` и `DELETE`** — реестр политик игнорирует объявленную операцию при сборе фильтров, поэтому `filter('read', ...)` также ограничивает строки, которые могут быть затронуты в `UPDATE` или `DELETE`.

:::warning{title="Только синхронные функции"}
**Условия фильтрации должны быть синхронными функциями.** Асинхронные политики `filter` не поддерживаются, поскольку фильтры применяются непосредственно к построителям запросов на этапе формирования запроса. Если вам нужны асинхронные операции, используйте политики `allow()` или `validate()`.
:::

```typescript
// Tenant isolation
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))

// Status-based filtering
filter('read', ctx =>
  ctx.auth.roles?.includes('admin')
    ? {} // Admins see everything
    : { status: 'active', visibility: 'public' }
)

// Multiple conditions
filter('read', ctx => ({
  tenant_id: ctx.auth.tenantId ?? [],
  deleted_at: null,
  status: 'published'
}))

// Arrays become IN (...) clauses — there is no $in operator
filter('read', ctx => ({ organization_id: ctx.auth.organizationIds ?? [] }))
```

**Операции:** только `'read'` или `'all'` (которое преобразуется в `'read'`).

**Значения условий:** обычные значения компилируются в сравнения `=`, а `null` — в `IS NULL`. Передайте массив напрямую, чтобы получить SQL-выражение `IN` — пустой массив создаёт невыполнимое условие, из-за чего запрос не возвращает ни одной строки. Условие со значением `undefined` также не соответствует ни одной строке. Явно опускайте ключ, когда политика намеренно допускает более широкую область видимости. Возврат `{}` не добавляет никаких ограничений от данного фильтра.

### validate {#validate}

Проверяет входные данные перед операциями создания и обновления. Возвращает `true`, если данные валидны, и `false` в противном случае.

```typescript standalone
import { validate } from '@kysera/rls'

// Users can only create posts for themselves
validate('create', ({ data, auth }) =>
        typeof data === 'object' && data !== null && 'author_id' in data && data.author_id === auth.userId)

// Validate tenant_id matches user's tenant
validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId)

// Validate status transitions
validate('update', ctx => {
  if (typeof ctx.data !== 'object' || ctx.data === null) return false
  if (!('status' in ctx.data)) return true
  const validStatuses = ['draft', 'published', 'archived']
  return typeof ctx.data.status === 'string' && validStatuses.includes(ctx.data.status)
})
```

**Операции:** `'create'`, `'update'` или `'all'` (разворачивается в создание и обновление).

## Определение схемы {#schema-definition}

```typescript standalone
import { defineRLSSchema, filter, allow, mergeRLSSchemas } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number }
  posts: { id: number; tenant_id: number; author_id: number }
  audit_logs: { id: number; tenant_id: number }
  public_content: { id: number }
}

const rlsSchema = defineRLSSchema<Database>({
  // Table-specific policies
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId)
    ],
    defaultDeny: true // Deny operations not explicitly allowed
  },

  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(
        ['update', 'delete'],
        ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId ||
          auth.roles.includes('admin')
      )
    ]
  },

  // Admin table with role-based bypass
  audit_logs: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))],
    skipFor: ['admin', 'superuser'], // Admins can see all audit logs
    defaultDeny: true
  },

  // To leave a table without RLS, omit it from the schema entirely
  // (or list it in excludeTables). To keep it listed with full access:
  public_content: { policies: [], defaultDeny: false }
})

// Merge multiple schemas
const readAccess = defineRLSSchema<Database>({
  posts: { policies: [allow('read', ctx => ctx.auth.roles.includes('member'))] }
})
const fullSchema = mergeRLSSchemas<Database>(rlsSchema, readAccess)
```

`defineRLSSchema<DB>(schema: RLSSchema<DB>)` валидирует схему и возвращает её; ключи таблиц на уровне типов ограничены таблицами из `DB`. Каждая перечисленная таблица должна задавать `policies` в виде **массива** — любое другое значение (например, `public_content: {}`) выбрасывает `RLSSchemaError`. Пустой массив `policies: []` сам по себе также не даёт полного доступа: при значении по умолчанию `defaultDeny: true` мутации для этой таблицы будут запрещены, так как ни одна политика `allow` не сможет сработать. Полный нефильтрованный доступ выражается исключением таблицы из схемы (или через `excludeTables`), либо — если нужно явно оставить таблицу в списке — конструкцией `{ policies: [], defaultDeny: false }`, которая не применяет фильтры и разрешает все мутации.

## Управление контекстом {#context-management}

RLS использует `AsyncLocalStorage` в Node.js для автоматического распространения контекста по асинхронным операциям без ручной передачи параметров.

### Установка контекста {#setting-context}

```typescript
import { rlsContext, createRLSContext } from '@kysera/rls'

// Express middleware
app.use(async (req, res, next) => {
  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId: user.tenantId,
        roles: user.roles,
        isSystem: false,
        permissions: user.permissions
      },
      timestamp: new Date()
    },
    async () => {
      next()
    }
  )
})

// Or use the convenience function
import { withRLSContextAsync } from '@kysera/rls'

await withRLSContextAsync(
  { auth: { userId: 1, roles: ['user'], tenantId: 'acme' }, timestamp: new Date() },
  async () => {
    // Your code here
  }
)
```

### Структура контекста RLS {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### Структура контекста аутентификации {#auth-context-structure}

```typescript
interface RLSAuthContext<TUser = unknown> {
  userId: string | number // Required: Unique user identifier
  roles: string[] // Required: User roles array
  tenantId?: string | number // Optional: Tenant ID for multi-tenancy
  organizationIds?: (string | number)[] // Optional: For multi-org scenarios
  permissions?: string[] // Optional: Granular permissions
  attributes?: Record<string, unknown> // Optional: Custom attributes
  user?: TUser // Optional: Full user object
  isSystem?: boolean // Optional: Bypass all policies (default: false)
}
```

### Вспомогательные методы контекста {#context-helper-methods}

<!-- doc-snippet: skip -->
```typescript
// Get current context (throws if not set)
const ctx = rlsContext.getContext()

// Get current context or null (safe)
const ctx = rlsContext.getContextOrNull()

// Check if context exists
if (rlsContext.hasContext()) {
  // Context is available
}

// Get auth context
const auth = rlsContext.getAuth() // Throws if no context

// Get specific auth properties
const userId = rlsContext.getUserId() // Throws if no context
const tenantId = rlsContext.getTenantId() // Returns undefined if no tenant

// Check roles and permissions
if (rlsContext.hasRole('admin')) {
  // User has admin role
}

if (rlsContext.hasPermission('posts:delete')) {
  // User has specific permission
}

// Check if system context
if (rlsContext.isSystem()) {
  // Running in system/bypass mode
}
```

### Системный контекст (обход RLS) {#system-context-bypass-rls}

```typescript
// Create system context from existing context
await rlsContext.asSystemAsync(async () => {
  // All policies bypassed - full data access
  const allPosts = await postRepo.findAll()
})

// Synchronous version
const result = rlsContext.asSystem(() => {
  // System operations
  return someValue
})

// Or set isSystem: true directly
await rlsContext.runAsync(
  { auth: { userId: 'system', roles: [], isSystem: true }, timestamp: new Date() },
  async () => {
    // Full access to all data
    const allPosts = await postRepo.findAll()
  }
)
```

**Примечание:** `asSystem()` и `asSystemAsync()` требуют наличия существующего контекста RLS и выбрасывают `RLSContextError`, если он отсутствует.

## Вычисление политик {#policy-evaluation}

### Контекст, доступный в политиках {#context-available-in-policies}

```typescript
interface PolicyEvaluationContext {
  auth: RLSAuthContext // Authentication context
  row?: Record<string, unknown> // Current row (for update/delete)
  data?: Record<string, unknown> // Input data (for create/update)
  request?: RLSRequestContext // Request context (optional)
  db?: Kysely<DB> // Database instance for complex policies
  meta?: Record<string, unknown> // Custom metadata
  table?: string // Table name
  operation?: string // Operation being performed
}
```

### Порядок вычисления политик {#policy-evaluation-flow}

При инициализации плагин компилирует схему в `PolicyRegistry` (также экспортируется для расширенного использования), который группирует политики каждой таблицы на `allow`, `deny`, `filter` и `validate`. Далее политики вычисляются по-разному в зависимости от типа операции:

**Для инструкций SELECT, UPDATE и DELETE (`interceptQuery`):**

```mermaid
flowchart TD
    Q["Query enters interceptQuery"] --> EX{"Table excluded?"}
    EX -->|Yes| PASS["Query unchanged"]
    EX -->|No| CTX{"RLS context present?"}
    CTX -->|No| MISS["Blocked: RLSContextError or zero-row predicate"]
    CTX -->|Yes| BYP{"System user or bypass role?"}
    BYP -->|Yes| PASS
    BYP -->|No| OP{"Operation"}
    OP -->|INSERT| INS["Unchanged (value checks run in repository guard)"]
    OP -->|SELECT / UPDATE / DELETE| ACT["Resolve activation gates"]
    ACT --> FIL{"Active filter policies?"}
    FIL -->|None| PASS
    FIL -->|Some| COND["Evaluate each filter's getConditions"]
    COND --> WHERE["AND conditions into WHERE clause"]
    WHERE --> OUT["Transformed query"]
```

Путь обработки запросов применяет только политики **filter**. Фильтры берутся из `registry.getFilters(table)` с уже разрешёнными условиями активации — условный фильтр, неактивный для текущего контекста, считается отсутствующим. Результат `getConditions(ctx)` каждого активного фильтра (например, `{ tenant_id: 1, status: 'active' }`) объединяется через `AND` в секции `WHERE` инструкции: для `SELECT` это ограничивает чтение, а для `UPDATE`/`DELETE` (v0.9+) те же предикаты делают строки вне области видимости вызывающего недоступными через любой путь, включая DAL. У `INSERT` нет секции `WHERE` для сужения выборки — его проверки на уровне значений выполняются в защитном механизме репозитория ниже. При отсутствии контекста плагин выбрасывает `RLSContextError` (при значении по умолчанию `requireContext: true`) либо, при `requireContext: false` и без `allowUnfilteredQueries`, добавляет невыполнимый предикат, чтобы инструкция не затронула ни одной строки. Роли из `skipFor` на уровне таблицы обходят преобразователь так же, как роли `bypassRoles` на уровне плагина.

**Для мутаций (create/update/delete через `extendRepository`):**

```mermaid
flowchart TD
    M["Repository create / update / delete"] --> CTX{"RLS context present?"}
    CTX -->|No| DENIED["RLSPolicyViolation"]
    CTX -->|Yes| BYP{"System user or bypass / skipFor role?"}
    BYP -->|Yes| OK["Mutation allowed"]
    BYP -->|No| ACT["Resolve activation gates"]
    ACT --> DENY{"Any deny policy true?"}
    DENY -->|Yes| DENIED
    DENY -->|No| VAL{"All validate policies pass? (create / update)"}
    VAL -->|No| DENIED
    VAL -->|Yes| HAS{"Any allow policies active?"}
    HAS -->|No| DD{"defaultDeny?"}
    DD -->|Yes| DENIED
    DD -->|No| OK
    HAS -->|Yes| ANY{"At least one allow true?"}
    ANY -->|No| DENIED
    ANY -->|Yes| OK
```

Политики `deny` вычисляются первыми и перекрывают все остальные — единственное `true` выбрасывает `RLSPolicyViolation`. Все политики `validate` (только для `create` и `update`) должны пройти успешно. Далее среди политик `allow` должно сработать хотя бы одно совпадение, а `defaultDeny: true` отклоняет любую мутацию в таблице, если у неё нет ни одной активной политики `allow`. Условия активации разрешаются один раз за проверку, и неактивная политика `allow` считается отсутствующей — что при `defaultDeny` также приводит к отказу.

### Сводка по типам политик {#policy-type-summary}

| Тип          | Операции       | Вычисление              | Поведение              |
| ------------ | -------------- | ----------------------- | --------------------- |
| **filter**   | SELECT + область строк UPDATE/DELETE | `interceptQuery`        | Добавляет условия WHERE |
| **deny**     | Все мутации    | Первыми в проверке мутаций | Если true → исключение |
| **validate** | create, update | После deny              | Все должны вернуть true |
| **allow**    | Все мутации    | Последними              | Хотя бы 1 должна вернуть true |
## Расширения репозитория {#repository-extensions}

При использовании RLS с паттерном Repository плагин автоматически расширяет репозитории методами с поддержкой RLS.

### withoutRLS {#withoutrls}

Выполнение операций в обход RLS (требует существующего контекста):

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**Эквивалентно:** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

Проверка, может ли текущий пользователь выполнить операцию над строкой:

```typescript
const post = await postRepo.findById(1)

// Check permissions before attempting operation
const canUpdate = await postRepo.canAccess('update', post)
if (canUpdate) {
  await postRepo.update(1, { title: 'New title' })
} else {
  throw new Error('Permission denied')
}

// Check multiple operations
const canDelete = await postRepo.canAccess('delete', post)
const canRead = await postRepo.canAccess('read', post)
```

**Операции:** `'read'`, `'create'`, `'update'`, `'delete'`

**Возвращает:** `true`, если доступ разрешён, и `false` в противном случае. Никогда не выбрасывает исключений.

### Массовые мутации {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete` применяют те же политики на основе значений,
что и N одиночных вызовов — массовая мутация никогда не обходит политики:

- **bulkCreate** вычисляет `validate('create')` / `allow('create')` для каждого входного элемента
  (выборка строк не выполняется, поэтому ограничений на количество нет).
- **bulkUpdate / bulkDelete** выбирают затронутые строки ОДНИМ пакетным SELECT-запросом
  (через общий кэш строк на уровне операции, поэтому строки, уже выбранные
  плагином аудита для сохранения старых значений, переиспользуются) и вычисляют
  `allow`/`deny`/`validate` для каждой строки. Идентификаторы, не соответствующие ни одной строке,
  передаются обработке «не найдено» базового метода — точно так же, как при одиночных вызовах.
- Таблицы, чьи политики для данной операции основаны **только на фильтрах** (и не используют
  запрет по умолчанию), полностью пропускают выборку — политики `filter()` уже
  применяются в SQL для инструкций `SELECT`, `UPDATE` и `DELETE`.

Построчная проверка ограничена параметром `maxBulkRowChecks` (по умолчанию `1000`). При
превышении размера пакета выбрасывается `RLSPolicyEvaluationError` вместо тихой деградации:

```typescript standalone
import type { Repository } from '@kysera/repository'

interface User { id: number; active: boolean }
interface Database { users: User }

function deactivate(repo: Repository<User, Database>, ids: number[]) {
  // Use the configured row-check budget and keep the whole operation atomic.
  const batchSize = 1000
  return repo.transaction(async trx => {
    const current = repo.withTransaction(trx)
    for (let offset = 0; offset < ids.length; offset += batchSize) {
      const batch = ids.slice(offset, offset + batchSize)
      await current.bulkUpdate(batch.map(id => ({ id, data: { active: false } })))
    }
  })
}
```

:::caution{title="Массовые методы мягкого удаления"}
Собственные методы плагина мягкого удаления (`softDelete`, `restore`,
`softDeleteMany`, `restoreMany`, `hardDelete`, `hardDeleteMany`) ограничиваются
политиками `filter()` на уровне SQL, но политики `allow`/`deny` на основе значений
для них НЕ выполняются (плагин мягкого удаления расширяет репозитории
после RLS, поэтому RLS не может обернуть ещё не существующие методы). Выражайте
правила доступа для мягкого удаления через политики `filter()` либо защищайте эти вызовы с помощью
`canAccess()`.
:::

Как и обёртки для одиночных строк, массовые проверки работают по принципу «сначала проверка, затем действие» (check-then-act):
выполняйте их внутри транзакции, если параллельные операции записи могут изменить владельца строки между
проверкой и мутацией (TOCTOU).

## Мультитенантные паттерны {#multi-tenant-patterns}

### Колонка-дискриминатор {#discriminator-column}

```typescript standalone
import { defineRLSSchema, filter, allow, validate } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number }
  posts: { id: number; tenant_id: number }
}

const tenantSchema = defineRLSSchema<Database>({
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow('create', ctx => ctx.auth.roles.includes('admin')),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId)
    ]
  },
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

### Извлечение поддомена {#subdomain-extraction}

```typescript
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## Обработка ошибок {#error-handling}

```typescript
import {
  RLSError,
  RLSPolicyViolation,
  RLSPolicyEvaluationError,
  RLSContextError
} from '@kysera/rls'

try {
  await postRepo.delete(postId)
} catch (error) {
  if (error instanceof RLSPolicyViolation) {
    // User doesn't have permission (legitimate access denial)
    res.status(403).json({ error: 'Permission denied' })
  }
  if (error instanceof RLSPolicyEvaluationError) {
    // Bug in policy code - should be investigated
    logger.error('Policy evaluation error:', {
      operation: error.operation,
      table: error.table,
      policyName: error.policyName,
      originalError: error.originalError
    })
    res.status(500).json({ error: 'Internal server error' })
  }
  if (error instanceof RLSContextError) {
    // No RLS context set
    res.status(401).json({ error: 'Not authenticated' })
  }
}
```

### Типы ошибок {#error-types}

Все ошибки RLS наследуются от `RLSError`, который, в свою очередь, наследуется от `DatabaseError` из `@kysera/core` — поэтому существующая обработка `instanceof DatabaseError` перехватывает их наряду с другими ошибками базы данных Kysera.

**`RLSPolicyViolation`**

- Выбрасывается, когда доступ правомерно запрещён политикой
- У пользователя нет прав на выполнение операции
- Содержит `operation`, `table`, `reason` и опционально `policyName` (без данных пользователя)
- Должна приводить к ответу 403

**`RLSPolicyEvaluationError`**

- Выбрасывается, когда условие политики выбрасывает ошибку во время вычисления
- Указывает на ошибку в коде самой политики
- Сохраняет исходный стек вызовов для отладки
- Должна приводить к ответу 500 и расследованию инцидента

**Пример:**

```typescript standalone
import { allow } from '@kysera/rls'

// A broken policy. Do not register it in production.
const broken = allow('update', () => {
  throw new TypeError('Cannot evaluate owner')
}, { name: 'owner-check' })

// During a repository update, the plugin wraps the thrown error in
// RLSPolicyEvaluationError with operation, table, policyName and originalError.
```

**`RLSContextError`**

- Выбрасывается при отсутствии контекста RLS
- Операция требует аутентификации, но контекст не был установлен
- Сообщение по умолчанию: `"No RLS context found. Ensure code runs within withRLSContext()"` (можно передать собственное сообщение)
- Должна приводить к ответу 401

## Поддержка паттерна DAL {#dal-pattern-support}

Фильтрация RLS автоматически работает с паттерном DAL благодаря перехвату запросов в `@kysera/executor`.

### Использование с DAL {#usage-with-dal}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

// Define schema
const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// Define DAL queries
const getAllPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

const getPostById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('id', '=', id).executeTakeFirst()
)

// Use within RLS context
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    // RLS filter automatically applied
    const posts = await getAllPosts(createContext(executor))

    // Works in transactions too
    await withTransaction(executor, async txCtx => {
      const post = await getPostById(txCtx, 1)
      // RLS filtering still active in transaction
    })
  }
)
```

### Что работает с DAL {#what-works-with-dal}

| Возможность                           | Работает в DAL? | Примечания                                |
| ------------------------------------- | --------------- | ----------------------------------------- |
| `rlsContext.runAsync()`               | ✅ Да           | Управление контекстом                     |
| `rlsContext.getContextOrNull()`       | ✅ Да           | Доступ к контексту                        |
| `rlsContext.asSystemAsync()`          | ✅ Да           | Системный обход                           |
| **Автоматическая фильтрация SELECT**  | ✅ **Да**       | Через `interceptQuery`                    |
| **Фильтрация области строк UPDATE/DELETE** | ✅ **Да**  | Предикаты фильтра добавляются к WHERE     |
| Валидация мутаций на уровне значений  | ❌ Нет          | Только Repository (`extendRepository`)    |
| Проверки политик INSERT               | ❌ Нет          | Нет WHERE для сужения — используйте Repository |
| `repo.withoutRLS()`                   | ❌ Нет          | Только метод Repository                   |
| `repo.canAccess()`                    | ❌ Нет          | Только метод Repository                   |

:::warning{title="INSERT через DAL не проверяется политиками"}
В инструкции INSERT нет предложения WHERE, которое RLS мог бы сузить, а перехват на уровне конструктора запросов
не видит значений, передаваемых позже в `.values()`. Направляйте операции вставки
через репозитории (где выполняются политики `allow`/`validate`/`deny`) либо добавьте
нативный RLS базы данных в качестве дополнительной защиты.
:::

### Политики фильтрации и политики валидации {#filter-vs-validation-policies}

- **Политики фильтрации** (`filter()`) работают **как в Repository, так и в DAL** — применяются через `interceptQuery()`
  к SELECT **и, начиная с v0.9, к области строк UPDATE/DELETE**
- **Политики валидации** (`allow()`, `deny()`, `validate()`) работают **только в Repository** — применяются через `extendRepository()`

Подробное сравнение см. в [Руководстве Repository vs DAL](/ru/docs/guides/dal-vs-repository).

## Как работает RLS {#how-rls-works}

Плагин RLS реализует безопасность на уровне строк на **прикладном уровне**, используя `@kysera/executor` для преобразования запросов:

### Архитектура {#architecture}

1. **createORM** или **createExecutor** создаёт исполнитель (executor) с поддержкой плагинов
2. Исполнитель оборачивает Kysely в Proxy, который перехватывает методы запросов
3. Хук `interceptQuery` плагина RLS вызывается для каждой операции запроса
4. Для SELECT-запросов политики фильтрации добавляют условия WHERE
5. Для инструкций UPDATE/DELETE предикаты фильтров добавляются к предложению WHERE в `interceptQuery` (v0.9), поэтому мутации могут затрагивать только те строки, которые контекст имеет право видеть
6. Политики мутаций на уровне значений (`allow`/`deny`/`validate`) остаются доступными только в Repository и применяются в `extendRepository`
7. **Работает с обоими паттернами Repository и DAL** через единый интерфейс Plugin

### Перехват запросов {#query-interception}

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
interceptQuery(qb, context) {
  const rlsCtx = rlsContext.getContextOrNull()

  if (!rlsCtx && requireContext) {
    throw new RLSContextError()
  }

  // Check bypass rules
  if (rlsCtx?.auth.isSystem) {
    return qb  // No filtering
  }

  // Apply filter policies
  for (const policy of filterPolicies) {
    if (policy.operations.includes(context.operation)) {
      const filter = policy.getFilter({ auth: rlsCtx.auth, ...context })
      qb = qb.where(filter)
    }
  }

  return qb
}
```

**Перехватываемые операции:**

- `selectFrom` → Автоматическая фильтрация через `interceptQuery` (работает как в Repository, так и в DAL)
- `insertInto` → Контекст доступен; проверки политик на уровне значений выполняются в `extendRepository` (только Repository)
- `updateTable` → Предикаты фильтра добавляются к WHERE в `interceptQuery` (v0.9); политики `allow`/`validate` на уровне значений остаются доступными только в Repository
- `deleteFrom` → Предикаты фильтра добавляются к WHERE в `interceptQuery` (v0.9); политики `allow`/`validate` на уровне значений остаются доступными только в Repository

### getRawDb() для внутренних запросов {#getrawdb-for-internal-queries}

При реализации политик RLS, которым необходимо получить существующие строки (например, для валидации обновления или удаления), плагин использует `getRawDb()` из `@kysera/executor`, чтобы обойти фильтрацию RLS и предотвратить бесконечную рекурсию:

```typescript standalone
import { getRawDb, type KyseraExecutor } from '@kysera/executor'

interface Database {
  posts: { id: number; author_id: number; tenant_id: number }
}

// Private to the plugin. Never return an unfiltered row to a caller.
async function isAuthor(
  executor: KyseraExecutor<Database>,
  id: number,
  userId: number,
  tenantId: number
) {
  const row = await getRawDb<Database>(executor)
    .selectFrom('posts')
    .select('author_id')
    .where('id', '=', id)
    .where('tenant_id', '=', tenantId)
    .executeTakeFirst()
  return row?.author_id === userId
}
```

Это гарантирует, что внутренние запросы, используемые для вычисления политик, сами не запускают фильтрацию RLS.

:::tip{title="Нативный RLS в PostgreSQL"}
Для принудительного применения на уровне базы данных — глубокоэшелонированной защиты или покрытия путей кода, полностью обходящих исполнитель — сочетайте этот плагин с нативным RLS в PostgreSQL. Вам не нужно вручную писать SQL-инструкции `CREATE POLICY`: [подмодуль `@kysera/rls/native`](#database-native-rls-kyserarlsnative) генерирует эти инструкции из той же схемы и синхронизирует контекст RLS со значениями `current_setting()`.
:::

## Лучшие практики {#best-practices}

### 1. Всегда задавайте контекст с временной меткой {#1-always-set-context-with-timestamp}

```typescript
// Every request should have RLS context
app.use(async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  await rlsContext.runAsync(
    {
      auth: {
        userId: req.user.id,
        roles: req.user.roles,
        tenantId: req.user.tenantId,
        isSystem: false
      },
      timestamp: new Date() // Always include timestamp
    },
    next
  )
})
```

### 2. Используйте системный контекст экономно {#2-use-system-context-sparingly}

```typescript
// Only for background jobs, migrations, etc.
await rlsContext.runAsync(
  {
    auth: { userId: 'system', roles: [], isSystem: true },
    timestamp: new Date()
  },
  async () => {
    // Full access - use carefully!
    await runMigration()
  }
)
```

### 3. Валидируйте требования к контексту {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` принимает `{ auth, request?, meta? }`, валидирует контекст аутентификации и автоматически задаёт `timestamp`:

```typescript
// Use createRLSContext for validation
import { createRLSContext } from '@kysera/rls'

try {
  const ctx = createRLSContext({
    auth: {
      userId: user.id,
      roles: user.roles, // Required array
      tenantId: user.tenantId
    }
  })
  // Context is valid, timestamp added automatically
} catch (error) {
  // Will throw RLSContextValidationError if invalid
  console.error('Invalid RLS context:', error)
}
```

### 4. Тщательно тестируйте политики {#4-test-policies-thoroughly}

```typescript
describe('Post RLS Policies', () => {
  it('should filter by tenant', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const posts = await postRepo.findAll()
        expect(posts.every(p => p.tenant_id === 'acme')).toBe(true)
      }
    )
  })

  it('should enforce ownership policies', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 2, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const post = await postRepo.findById(1) // Owned by user 1
        const canUpdate = await postRepo.canAccess('update', post)
        expect(canUpdate).toBe(false)
      }
    )
  })

  it('should work with DAL queries', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const posts = await getAllPosts(createContext(executor))
        expect(posts.every(p => p.tenant_id === 'acme')).toBe(true)
      }
    )
  })
})
```

### 5. Используйте именованные политики для отладки {#5-use-named-policies-for-debugging}

```typescript standalone
import { defineRLSSchema, allow, deny, filter } from '@kysera/rls'

const rlsSchema = defineRLSSchema({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
        name: 'tenant-isolation',
        priority: 1000
      }),
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId, {
        name: 'author-ownership'
      }),
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published', {
        name: 'prevent-delete-published',
        priority: 200
      })
    ]
  }
})
```

Именованные политики обеспечивают более информативные сообщения об ошибках и журналы аудита.

## Полные примеры использования {#complete-usage-examples}

### Мультитенантное SaaS-приложение {#multi-tenant-saas-application}

Создайте сервис один раз. Аутентифицируйте вызывающую сторону на сервере перед формированием субъекта (principal) для каждого запроса. Передавайте в `rename` только провалидированные идентификатор публикации и заголовок, не включая автора и тенанта в полезную нагрузку запроса. Преобразуйте `RLSPolicyViolation` в ответ со статусом «доступ запрещён» на уровне HTTP.

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import {
  createTenantIsolationPolicy, defineRLSSchema, allow, deny, rlsPlugin, rlsContext, createRLSContext
} from '@kysera/rls'

interface Database {
  users: { id: number; email: string; tenant_id: number; role: string }
  resources: { id: number; name: string; owner_id: number; tenant_id: number; is_archived: boolean }
  posts: { id: number; title: string; user_id: number; tenant_id: number; status: string }
}

const tenant = createTenantIsolationPolicy()
const schema = defineRLSSchema<Database>({
  users: {
    policies: [
      ...tenant.policies,
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId),
      allow(['update', 'delete'], ({ auth }) => auth.roles.includes('admin')),
      deny('delete', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId)
    ],
    defaultDeny: true
  },
  resources: {
    policies: [
      ...tenant.policies,
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),
      allow(['update', 'delete'], ({ auth }) => auth.roles.includes('admin')),
      deny(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'is_archived' in row &&
        row.is_archived === true && !auth.roles.includes('admin'))
    ],
    defaultDeny: true
  },
  posts: {
    policies: [
      ...tenant.policies,
      allow('create', ({ auth, data }) =>
        typeof data === 'object' && data !== null && 'user_id' in data && data.user_id === auth.userId),
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'user_id' in row && row.user_id === auth.userId),
      allow('update', ({ auth }) => auth.roles.includes('editor')),
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
    ],
    defaultDeny: true
  }
})

interface Principal { userId: number; tenantId: number; roles: string[] }

async function postService(db: Kysely<Database>) {
  const orm = await createORM(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  return (principal: Principal) => {
    const { userId, tenantId, roles } = principal
    const context = createRLSContext({ auth: { userId, tenantId, roles, isSystem: false } })
    return {
      list: () => rlsContext.runAsync(context, () => posts.findAll()),
      rename: (id: number, title: string) => rlsContext.runAsync(context, () =>
        posts.update(id, { title })
      )
    }
  }
}
```

### Управление доступом на основе ролей (RBAC) {#role-based-access-control-rbac}

```typescript standalone
import { defineRLSSchema, allow, deny, filter } from '@kysera/rls'

interface Database {
  documents: { id: number; author_id: number; status: string }
}

const rbacSchema = defineRLSSchema<Database>({
  documents: {
    policies: [
      // Admins see everything
      allow('all', ctx => ctx.auth.roles.includes('admin')),

      // Editors can read and update
      allow(['read', 'update'], ctx => ctx.auth.roles.includes('editor')),

      // Viewers can only read
      allow('read', ctx => ctx.auth.roles.includes('viewer')),

      // Authors may update or delete their documents
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId),

      // Hide draft documents from viewers
      filter('read', ctx => (ctx.auth.roles.includes('viewer') && !ctx.auth.roles.includes('admin') ? { status: 'published' } : {})),

      // Prevent deletion of published documents
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
    ],
    defaultDeny: true
  }
})
```

### Использование с паттерном DAL {#using-with-dal-pattern}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, rlsContext } from '@kysera/rls'

// Create executor with RLS
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// Define DAL queries
const getUserPosts = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', userId).selectAll().execute()
)

const getDashboardStats = createQuery(async (ctx: DbContext<Database>, userId: number) => {
  // All queries automatically get RLS filtering
  const posts = await ctx.db.selectFrom('posts').selectAll().execute()
  const resources = await ctx.db.selectFrom('resources').selectAll().execute()

  return {
    totalPosts: posts.length,
    totalResources: resources.length,
    userPosts: posts.filter(p => p.user_id === userId).length
  }
})

// Use within RLS context
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    const ctx = createContext(executor)

    // RLS filtering applied automatically
    const posts = await getUserPosts(ctx, 1)
    const stats = await getDashboardStats(ctx, 1)

    // Works in transactions too
    await withTransaction(executor, async txCtx => {
      const newPost = await txCtx.db
        .insertInto('posts')
        .values({ title: 'New Post', user_id: 1, tenant_id: 'acme' })
        .returningAll()
        .executeTakeFirst()

      // RLS filtering still active
      const allPosts = await getUserPosts(txCtx, 1)
    })
  }
)
```

### Паттерн CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, createContext } from '@kysera/dal'
import { rlsPlugin, rlsContext } from '@kysera/rls'

const orm = await createORM(db, [rlsPlugin({ schema: rlsSchema })])

// DAL for complex reads
const getPostAnalytics = createQuery(async (ctx: DbContext<Database>, postId: number) => {
  const post = await ctx.db
    .selectFrom('posts')
    .where('id', '=', postId)
    .selectAll()
    .executeTakeFirst()

  const comments = await ctx.db
    .selectFrom('comments')
    .where('post_id', '=', postId)
    .selectAll()
    .execute()

  return {
    post,
    commentCount: comments.length,
    authors: [...new Set(comments.map(c => c.author_id))]
  }
})

// Use both patterns in same transaction
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    await orm.transaction(async ctx => {
      // Keep the write in the same transaction as the DAL read.
      const postRepo = orm.createRepository(createPostRepository)
        .withTransaction(ctx.db as import('kysely').Transaction<Database>)
      const post = await postRepo.create({
        title: 'New Post',
        user_id: 1,
        tenant_id: 'acme',
        status: 'draft'
      })

      // DAL for complex reads (same transaction, same RLS context)
      const analytics = await getPostAnalytics(ctx, post.id)

      console.log(`Created post with ${analytics.commentCount} comments`)
    })
  }
)
```
## Миграция с v0.7 {#migration-from-v07}

### Критическое изменение: значение по умолчанию для `requireContext` {#breaking-change-requirecontext-default}

**Что изменилось:**
- v0.7.x: `requireContext` по умолчанию имеет значение `false` (разрешающий режим)
- v0.8.0+: `requireContext` по умолчанию имеет значение `true` (безопасность по умолчанию)

**Почему это изменилось:**
Прежнее значение по умолчанию допускало выполнение запросов без контекста RLS, что могло приводить к случайным утечкам данных в мультитенантных приложениях. Новое значение по умолчанию гарантирует наличие корректного контекста для всех запросов.

**Стратегии миграции:**

#### Стратегия 1: передавать контекст RLS везде (рекомендуется) {#strategy-1-add-rls-context-everywhere-recommended}

Обновите приложение так, чтобы контекст RLS передавался всегда:

```typescript
// Before v0.8.0 (worked without context)
const posts = await postRepo.findAll()

// After v0.8.0 (requires context)
await rlsContext.runAsync(
  {
    auth: {
      userId: user.id,
      tenantId: user.tenantId,
      roles: user.roles
    },
    timestamp: new Date()
  },
  async () => {
    const posts = await postRepo.findAll()
  }
)
```

**Плюсы:** максимальная безопасность, явный контекст, обнаружение отсутствующего контекста во время выполнения
**Минусы:** требует изменений кода по всему приложению

#### Стратегия 2: использовать системный контекст для фоновых задач {#strategy-2-use-system-context-for-background-jobs}

Сохраните безопасные настройки по умолчанию, но используйте системный контекст для привилегированных операций:

```typescript
// Plugin config (secure defaults)
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema })
])
const postRepo = orm.createRepository(createPostRepository)

// User requests (require context)
app.get('/api/posts', async (req, res) => {
  await rlsContext.runAsync(userContext, async () => {
    const posts = await postRepo.findAll()
    res.json(posts)
  })
})

// Background jobs (explicit system context)
async function cleanupJob() {
  await rlsContext.runAsync(
    {
      auth: { userId: 'system', roles: [], isSystem: true },
      timestamp: new Date()
    },
    async () => {
      const expired = await postRepo.findAll()
      // ... cleanup logic
    }
  )
}
```

**Плюсы:** безопасность по умолчанию, явное указание привилегированного доступа
**Минусы:** требует оборачивания фоновых задач в системный контекст

#### Стратегия 3: отключить безопасные настройки по умолчанию (не рекомендуется) {#strategy-3-opt-out-of-secure-defaults-not-recommended}

Восстановите прежнее поведение, явно задав `requireContext: false`:

```typescript
// ⚠️ Not recommended - only for temporary migration
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,      // Restore old behavior
    allowUnfilteredQueries: true // Allow queries without context
  })
])
```

**Плюсы:** не требует изменений в коде
**Минусы:** небезопасно, может привести к утечке данных, сводит на нет смысл RLS

**Используйте этот вариант только как временную меру во время миграции, а затем перейдите к стратегии 1 или 2.**

### Критическое изменение: удаление `skipTables` {#breaking-change-skiptables-removed}

**Что изменилось в v0.8.0:**
- Устаревшая опция `skipTables` была удалена
- Для исключения таблиц используйте вместо неё `excludeTables`

**Миграция:**

<!-- doc-snippet: skip -->
```typescript
// ❌ No longer supported (removed in v0.8.0)
rlsPlugin({
  schema: rlsSchema,
  skipTables: ['migrations', 'audit_logs', 'system_config']
})

// ✅ Use excludeTables instead
rlsPlugin({
  schema: rlsSchema,
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

**Чек-лист миграции:**

1. Найдите все упоминания `skipTables` в вашей кодовой базе
2. Замените все вхождения на `excludeTables`
3. Убедитесь в тестах, что исключённые таблицы по-прежнему обходят RLS

### Тестирование миграции {#testing-your-migration}

После обновления до v0.8.0 протестируйте следующие сценарии:

**1. Пользовательские запросы требуют контекста**
```typescript
// Should throw RLSContextError (if requireContext: true)
try {
  await postRepo.findAll() // ❌ No context
} catch (error) {
  if (error instanceof RLSContextError) {
    console.log('✅ Correctly requires context')
  }
}
```

**2. Системный контекст обходит RLS**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. Исключённые таблицы обходят RLS**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. Пользовательский контекст корректно фильтрует данные**
```typescript
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    const posts = await postRepo.findAll()
    // Should only return posts for tenant 'acme'
    console.log('✅ RLS filtering works', posts.every(p => p.tenant_id === 'acme'))
  }
)
```
## Расширенные возможности {#advanced-features}

Плагин RLS включает возможности корпоративного уровня для сложных сценариев авторизации. В разделах ниже описана основная функциональность; полный набор вспомогательных типов и утилит смотрите в индексном экспорте пакета.

### Резолверы контекста {#context-resolvers}

Предварительно загружайте и кешируйте асинхронные данные (например, членство в организациях) до вычисления политик. Это позволяет сохранять политики синхронными и быстрыми.

```typescript
import {
  createResolverManager,
  createResolver,
  type EnhancedRLSContext
} from '@kysera/rls'

const orgResolver = createResolver({
  name: 'org-memberships',
  resolve: async (ctx) => {
    const memberships = await db
      .selectFrom('organization_members')
      .where('user_id', '=', ctx.auth.userId)
      .select(['organization_id', 'role'])
      .execute()
    return {
      resolvedAt: new Date(),
      organizationIds: memberships.map(m => m.organization_id)
    }
  },
  cacheKey: (ctx) => `rls:org:${ctx.auth.userId}`,
  cacheTtl: 300
})

const manager = createResolverManager({ parallelResolution: true })
manager.register(orgResolver)

// Resolve context before using RLS
const enhancedCtx = await manager.resolve(baseCtx)

await rlsContext.runAsync(enhancedCtx, async () => {
  // Policies can access ctx.auth.resolved.organizationIds synchronously
  const posts = await postRepo.findAll()
})
```

`cacheKey` может возвращать `undefined`, чтобы отключить кеширование для конкретного контекста; `cacheTtl` задаётся в секундах (по умолчанию 300).

### Контроль доступа на уровне полей {#field-level-access-control}

Управляйте доступом к отдельным столбцам с поддержкой маскирования.

:::caution{title="Автономный API"}
Контроль доступа на уровне полей **не встроен в `rlsPlugin()`** — запросы не
маскируют столбцы автоматически. Создайте реестр и обработчик самостоятельно и вызывайте
`maskRows()` для результатов запроса вручную.
:::

```typescript standalone
import {
  createFieldAccessRegistry,
  createFieldAccessProcessor,
  ownerOnly,
  rolesOnly,
  maskedField,
  rlsContext
} from '@kysera/rls'

const fieldSchema = {
  users: {
    fields: {
      email: ownerOnly('id'),
      salary: rolesOnly(['hr', 'admin']),
      // maskedField takes a masking FUNCTION and a read condition
      ssn: maskedField(
        () => '***-**-****',
        ({ row, auth }) => typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId
      )
    }
  }
}

const registry = createFieldAccessRegistry(fieldSchema)
// Optional second argument: defaultMaskValue used for inaccessible fields (default: null)
const processor = createFieldAccessProcessor(registry)

// Reads the active RLS context — call inside rlsContext.runAsync(...)
const rows = [{ id: 42, email: 'person@example.org', salary: 50000, ssn: 'private' }]
const masked = await rlsContext.runAsync(
  { auth: { userId: 42, roles: ['user'] } },
  () => processor.maskRows('users', rows, { includeMetadata: true })
)
// Each entry is a MaskedRow wrapper:
// { data: { ...row with masking applied }, maskedFields: ['ssn'], omittedFields: [] }
const safeRows = masked.map(m => m.data)
```

Конфигурация на уровне поля имеет вид `{ read?, write?, maskedValue?, omitWhenHidden? }` (условия могут быть асинхронными); конфигурация на уровне таблицы поддерживает `default: 'allow' | 'deny'` для ненастроенных полей и роли обхода в `skipFor`.

**Методы обработчика** (контекст всегда берётся из AsyncLocalStorage и никогда не передаётся параметром):

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>` (или их массив)
- `validateWrite(table, data, existingRow?)` — выбрасывает `RLSPolicyViolation`, если какое-либо поле в `data` недоступно для записи
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — удаляет недоступные для записи поля вместо выбрасывания исключения
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

Реестр предоставляет методы `canReadField(table, field, ctx)` и `canWriteField(table, field, ctx)` — оба асинхронные, принимают `PolicyEvaluationContext` и возвращают `Promise<boolean>` — а также `getFieldConfig`, `getTableConfig`, `getConfiguredFields` и `clear()`.

**Предопределённые паттерны:**

- `ownerOnly(ownerField = 'id')` — читать и изменять запись может только её владелец
- `ownerOrRoles(roles, ownerField = 'id')` — владелец или перечисленные роли
- `rolesOnly(roles)` — только указанные роли
- `readOnly(readCondition?)` — доступно для чтения (опционально с условием), никогда для записи
- `neverAccessible()` — никогда не доступно ни для чтения, ни для записи (поле исключается из результатов)
- `maskedField(maskFn, readCondition)` — применяет `maskFn(value)`, если условие чтения не выполнено
- `publicReadRestrictedWrite(writeCondition)` — читать могут все, условие ограничивает запись

### Контроль доступа на основе связей (ReBAC) {#relationship-based-access-control-rebac}

Определяйте доступ на основе связей с помощью подзапросов EXISTS.

:::caution{title="Автономный API"}
ReBAC **не встроен в `rlsPlugin()`** — политики связей не применяются
к перехватываемым запросам. Создайте реестр и трансформер самостоятельно
и пропускайте запросы через `transform()` вручную.
:::

```typescript
import {
  createReBAcRegistry,
  createReBAcTransformer,
  shopOrgMembershipPath,
  allowRelation
} from '@kysera/rls'

const rebacSchema = {
  products: {
    relationships: [
      shopOrgMembershipPath('products', 'shop_id')
    ],
    policies: [
      allowRelation('read', 'products_shop_org_membership', ctx => ({
        user_id: ctx.auth.userId,
        status: 'active'
      }))
    ]
  }
}

const registry = createReBAcRegistry(rebacSchema)
const transformer = createReBAcTransformer(registry) // options?: { dialect?, qualifyColumns?, mainTableAlias? }

// Adds an EXISTS subquery for the relationship check
// (reads the RLS context from AsyncLocalStorage)
const products = await transformer
  .transform(db.selectFrom('products').selectAll(), 'products', 'read')
  .execute()
```

`transform(qb, table, operation = 'read')` применяет все подходящие политики связей к конструктору запросов. Для отладки или ручного построения SQL `generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` возвращает сырой объект `{ sql, params }` для условия EXISTS одной политики.

`allowRelation(operation, relationshipPath, endCondition, options?)` и `denyRelation(...)` принимают конечное условие либо как обычный объект, либо как функцию `(ctx) => Record<string, unknown>` — отдельного типа для конечного условия нет — а также необязательный объект `{ name?, priority? }`. Запрещающие политики по умолчанию имеют приоритет 100 и генерируют `NOT EXISTS`.

### Композиция политик {#policy-composition}

Создавайте переиспользуемые шаблоны политик.

```typescript
import {
  createTenantIsolationPolicy,
  createOwnershipPolicy,
  createSoftDeletePolicy,
  composePolicies
} from '@kysera/rls'

const tenantPolicy = createTenantIsolationPolicy({ tenantColumn: 'tenant_id' })
const ownerPolicy = createOwnershipPolicy({ ownerColumn: 'user_id' })
const softDeletePolicy = createSoftDeletePolicy({ deletedColumn: 'deleted_at' })

const combinedPolicy = composePolicies('post-access', [tenantPolicy, ownerPolicy, softDeletePolicy])

const schema = defineRLSSchema({
  posts: {
    policies: combinedPolicy.policies,
    defaultDeny: true
  }
})
```

**Готовые шаблоны** (каждый возвращает `ReusablePolicy`, чей массив `policies` подключается к схеме):

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — фильтрует чтение по `tenantColumn` (по умолчанию `'tenant_id'`); при `validateOnMutation: true` (по умолчанию) также проверяет, что при создании устанавливается тенант вызывающей стороны, а при обновлении он не изменяется
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — разрешает `ownerOperations` (по умолчанию `['read', 'update', 'delete']`), когда `ownerColumn` строки (по умолчанию `'owner_id'`) совпадает с вызывающей стороной; `canDelete: false` (по умолчанию `true`) добавляет явный запрет на удаление
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — при `filterOnRead: true` (по умолчанию) фильтрует чтение до строк, где `deletedColumn` (по умолчанию `'deleted_at'`) равен null; `preventHardDelete: true` (по умолчанию) запрещает удаление
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — разрешает публичное чтение для `publicStatuses` и запрещает обновление/удаление вне `editableStatuses`/`deletableStatuses` по столбцу `statusColumn` (по умолчанию `'status'`)
- `createAdminPolicy(roles: string[])` — разрешает все операции для указанных ролей

**Создание собственных шаблонов:**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — оборачивает сырые определения политик в именованный `ReusablePolicy`
- `defineFilterPolicy(name, filterFn, options?)`, `defineAllowPolicy(name, operation, condition, options?)`, `defineDenyPolicy(name, operation, condition?, options?)`, `defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — несколько типов политик в одном вызове; `allow`/`deny` принимают словари условий с ключами операций, а `validate` принимает `{ create?, update? }`

**Композиция и адаптация:**

- `composePolicies(name: string, policies: ReusablePolicy[])` — объединяет политики нескольких шаблонов под новым именем
- `extendPolicy(base, additional: PolicyDefinition[])` — добавляет политики в шаблон
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — заменяет политики шаблона по их `name`

### Журнал аудита {#audit-trail}

Журналируйте все решения по политикам с поддержкой буферизации и семплирования.

```typescript standalone
import {
  createAuditLogger,
  ConsoleAuditAdapter
} from '@kysera/rls'

const auditLogger = createAuditLogger({
  adapter: new ConsoleAuditAdapter({ format: 'json' }),
  bufferSize: 100,
  flushInterval: 5000,
  defaults: {
    logAllowed: false,
    logDenied: true
  },
  tables: {
    sensitive_data: { logAllowed: true }
  }
})

await auditLogger.logAllow('read', 'posts', 'ownership-allow')
await auditLogger.logDeny('delete', 'posts', 'status-check', {
  reason: 'Cannot delete published posts'
})
```

### Тестирование политик {#policy-testing}

Пишите модульные тесты для политик без подключения к базе данных.

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  createTestRow,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

it('should allow owner to update', async () => {
  const result = await tester.evaluate('posts', 'update', {
    auth: createTestAuthContext({ userId: 'user-1', roles: ['user'] }),
    row: createTestRow({ author_id: 'user-1' })
  })

  policyAssertions.assertAllowed(result)
})

it('should apply tenant filter', () => {
  const filters = tester.getFilters('posts', 'read', {
    auth: createTestAuthContext({ userId: 'user-1', tenantId: 'tenant-1' })
  })

  policyAssertions.assertFiltersInclude(filters, { tenant_id: 'tenant-1' })
})
```

### Условная активация политик {#conditional-policy-activation}

Привязывайте условия активации к политикам для управления их поведением в зависимости от окружения, фича-флагов или времени.

```typescript standalone
import {
  allow, deny, filter, defineRLSSchema,
  whenEnvironment,
  whenFeature,
  whenTimeRange,
  whenCondition
} from '@kysera/rls'

const schema = defineRLSSchema({
  posts: {
    policies: [
      // Only in these environments (takes an ARRAY of environment names)
      whenEnvironment(['production'], () =>
        filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
      ),

      // Feature flag controlled (features can be a Set, array, or object map)
      whenFeature('strict-rls', () =>
        deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
      ),

      // Time window: start hour inclusive, end hour exclusive;
      // supports overnight ranges (e.g. 22 → 6)
      whenTimeRange(9, 18, () =>
        allow('create', ctx => ctx.auth.roles.includes('user'))
      ),

      // Arbitrary activation condition
      whenCondition(ctx => ctx.meta?.['betaUser'] === true, () =>
        allow('read', () => true)
      )
    ]
  }
})
```

Каждый хелпер оборачивает политику, возвращённую `policyFn`, и задаёт её поле `activationCondition` — то же самое поле, которое конструкторы принимают напрямую через `options.condition`:

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

Условия активации получают `PolicyActivationContext` — самостоятельный тип (он **не** расширяет `PolicyEvaluationContext`):

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` вычисляет условия активации во время применения политик, при каждом вызове, в котором разрешаются политики. Политика, чьё условие вернуло `false`, считается **отсутствующей** для этого вызова: отсутствующая `allow` при `defaultDeny` по-прежнему запрещает доступ, тогда как отсутствующая `deny`/`filter`/`validate` просто не накладывает ограничений.

Контекст активации собирается для каждого вызова из следующих источников:

- `environment` — опция плагина `activation.environment` с откатом к переменной окружения `NODE_ENV`
- `features` — опция плагина `activation.features` (для фича-флагов отката к переменным окружения нет)
- `timestamp` — текущее время на момент выполнения запроса или мутации (поэтому ограничения `whenTimeRange` отслеживают реальные часы, а не время создания контекста)
- `auth` / `meta` — активный контекст RLS; `meta` объединяет статическое свойство плагина `activation.meta` с `meta` конкретного запроса (при конфликте приоритет у контекста запроса)

```typescript
const orm = await createORM(db, [
  rlsPlugin({
    schema,
    activation: {
      environment: config.env,          // default: NODE_ENV
      features: { 'strict-rls': true }, // Set, array, or object map
      meta: { region: 'eu' }
    }
  })
])
```

:::info{title="Только синхронные условия, активация при ошибке"}
Условия активации должны быть **синхронными** — они выполняются во время преобразования запроса. Асинхронные условия отклоняются с ошибкой `RLSSchemaError` при инициализации плагина (или при первом использовании, если не-`async` функция возвращает Promise). Если условие **выбрасывает исключение**, срабатывает механизм fail-closed: политика считается **активной** — это наиболее строгая трактовка, гарантирующая, что сломанное условие никогда не расширит доступ незаметно — а ошибка записывается через логгер плагина. Разрешайте асинхронные входные данные (сервисы флагов, хранилища конфигураций) до определения политики и захватывайте результат в замыкании.
:::

### Нативный RLS базы данных (`@kysera/rls/native`) {#database-native-rls-kyserarlsnative}

Подпуть `@kysera/rls/native` генерирует нативный RLS для PostgreSQL из той же схемы, благодаря чему база данных обеспечивает изоляцию даже для подключений, идущих в обход исполнителя:

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` формирует `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` и инструкции `CREATE POLICY`; `generateDropStatements(schema, options?)` создаёт инструкции для отката. Транслируются только политики `allow`/`deny`, содержащие SQL-выражения `using` / `withCheck` (`deny` преобразуется в `AS RESTRICTIVE`, `role` — в предложение `TO`); политики `filter`/`validate` остаются на стороне приложения. Опции: `{ force?, schemaName?, policyPrefix? }`.
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` оборачивает генератор в готовый скрипт миграции up/down.
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — устанавливает `app.user_id`, `app.tenant_id`, `app.roles`, `app.permissions` и `app.is_system` через `set_config(..., true)` (на уровне транзакции), чтобы нативные политики могли читать их с помощью `current_setting()`.
- `clearPostgresContext(db)` — сбрасывает эти настройки.

```typescript standalone
import type { Kysely } from 'kysely'
import { defineRLSSchema } from '@kysera/rls'
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  posts: { id: number; tenant_id: string; title: string }
}

// The built-in tenant helper expects a UUID. Set role to your application role.
const nativeSchema = defineRLSSchema<Database>({
  posts: {
    policies: [{
      type: 'allow',
      operation: 'read',
      condition: '',
      role: 'app_reader',
      using: 'tenant_id = rls_current_tenant_id()'
    }]
  }
})
const generator = new PostgresRLSGenerator()
const statements = [
  generator.generateContextFunctions(),
  ...generator.generateStatements(nativeSchema, { schemaName: 'public' })
]

// After installing the policies, set context on the transaction that reads the rows.
function readPosts(db: Kysely<Database>, userId: number, tenantId: string) {
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, { userId, tenantId })
    return trx.selectFrom('posts').selectAll().execute()
  })
}
```

## Смотрите также {#see-also}

- [Обзор плагинов](/ru/docs/plugins/overview)
- [Руководство по созданию плагинов](/ru/docs/plugins/authoring-guide)
- [Справочник API @kysera/rls](/ru/docs/api/rls)
- [Справочник API @kysera/executor](/ru/docs/api/executor)
- [Справочник API @kysera/dal](/ru/docs/api/dal)
- [Сравнение Repository и DAL](/ru/docs/guides/dal-vs-repository)
