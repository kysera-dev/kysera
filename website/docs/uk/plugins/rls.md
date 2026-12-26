---
title: "Безпека на рівні рядків"
description: "Плагін безпеки на рівні рядків для мультитенантних застосунків"
slug: "/uk/docs/plugins/rls"
locale: "uk"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# Плагін безпеки на рівні рядків (RLS) {#row-level-security-rls-plugin}

Реалізуйте декларативні політики авторизації для мультитенантних застосунків з автоматичною трансформацією запитів за допомогою `AsyncLocalStorage` для передавання контексту.

Плагін RLS використовує уніфікований інтерфейс Plugin з `@kysera/executor` і працює з обома патернами — **Repository** та **DAL** — через перехоплення запитів.

:::caution{title="Критична зміна у v0.8.0"}
**БЕЗПЕКА: `requireContext` тепер за замовчуванням має значення `true` (безпека за замовчуванням)**

Починаючи з v0.8.0, плагін RLS за замовчуванням вимагає наявності контексту RLS. Якщо ви оновлюєтеся з ранішої версії й ваш застосунок допускає запити без контексту RLS (наприклад, фонові завдання, системні операції), вам потрібно явно налаштувати плагін:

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

**Ця зміна запобігає випадковому витоку даних, гарантуючи наявність належного контексту RLS для всіх запитів.**

Докладніше див. у розділі [Міграція з v0.7](#migration-from-v07).
:::


## Встановлення {#installation}

```bash
npm install @kysera/rls
```

`kysely` та `@kysera/executor` є **обов'язковими** peer-залежностями. `@kysera/repository` — необов'язкова peer-залежність: встановіть її, якщо використовуєте патерн Repository (`createORM`), який відкриває доступ до перевірок політик на рівні значень і розширень репозиторію, описаних нижче. `zod` є необов'язковим і потрібен лише для підшляху валідації `@kysera/rls/schema`.

## Базове використання {#basic-usage}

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

## Конфігурація {#configuration}

### Параметри плагіна {#plugin-options}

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

Для валідації цих параметрів під час виконання необов'язковий підшлях `@kysera/rls/schema` (потребує `zod`) експортує `RLSPluginOptionsSchema` разом із типами `RLSPluginOptionsInput` / `RLSPluginOptionsOutput`.

### Конфігурація безпеки (v0.8.0+) {#security-configuration-v080}

Плагін RLS надає кілька режимів безпеки для балансу між захистом і гнучкістю:

#### Безпечний режим (за замовчуванням — рекомендовано) {#secure-mode-default---recommended}

**Конфігурація:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**Поведінка:**
- **Відсутній контекст викидає `RLSContextError`** — запобігає невідфільтрованому доступу до бази даних
- Гарантує, що всі запити мають належний контекст користувача
- **Рекомендовано для продакшн-застосунків**

**Коли використовувати:** Мультитенантний SaaS, користувацькі застосунки, будь-які системи, де ізоляція даних є критично важливою.

#### Режим системних операцій {#system-operations-mode}

**Конфігурація:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**Поведінка:**
- Відсутній контекст дозволяє невідфільтрований доступ
- Помилки не викидаються
- **Використовуйте з обережністю** — може розкривати дані за межі тенанта

**Коли використовувати:** Фонові завдання, задачі обслуговування системи, міграції даних, cron-завдання без контексту користувача.

**Краща альтернатива:** Використовуйте натомість системний контекст:
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### Захисний режим {#defensive-mode}

**Конфігурація:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**Поведінка:**
- За відсутності контексту записує попередження в лог і **повертає порожні результати** — операції читання повертають порожній результат, а `UPDATE`/`DELETE` звужуються так, щоб не зачіпати жодного рядка
- Безпечний режим без викидання помилок
- Корисний під час міграції на RLS

**Коли використовувати:** Переведення застарілих застосунків на RLS, змішані шляхи виконання коду з поступовим впровадженням.

#### Матриця безпеки {#security-matrix}

| requireContext | allowUnfilteredQueries | Поведінка за відсутності контексту                      | Сценарій використання                    |
|----------------|------------------------|-----------------------------------------------|-----------------------------|
| `true` (за замовчуванням) | Н/З                  | **Викидає `RLSContextError`** (безпечно)         | Продакшн-застосунки (за замовчуванням)   |
| `false`        | `false` (за замовчуванням)    | **Повертає порожні результати; UPDATE/DELETE відповідають нулю рядків** (безпечно) | Міграція на RLS, захисний режим    |
| `false`        | `true`               | **Дозволяє невідфільтрований доступ** (⚠️ небезпечно)      | Фонові завдання, міграції |

:::danger{title="Попередження безпеки"}
Використовуйте `allowUnfilteredQueries: true` лише якщо ви:
1. Розумієте наслідки для безпеки
2. Маєте інші засоби контролю безпеки (наприклад, мережеву ізоляцію)
3. Запускаєте фонові завдання або системні операції без контексту користувача
4. Не можете використати `rlsContext.asSystemAsync()` для явного обходу

**Це налаштування може розкрити конфіденційні дані за межі тенанта. За можливості завжди використовуйте системний контекст.**
:::

#### Приклади {#examples}

**Продакшн SaaS-застосунок:**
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

**Фонове завдання (Варіант 1 — рекомендовано):**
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

**Фонове завдання (Варіант 2 — менш безпечний):**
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

### Параметри схеми таблиці {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

Кожен елемент `policies` є `PolicyDefinition` — єдиним інтерфейсом, спільним для всіх типів політик (окремих інтерфейсів для кожного типу немає):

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

Ви рідко писатимете їх вручну — наведені нижче [конструктори політик](#policy-builders) повертають їх автоматично.

### Порівняння параметрів обходу {#bypass-options-comparison}

**Обхід на рівні плагіна** (`excludeTables`, `bypassRoles`):

- Застосовується до **всіх таблиць** глобально
- Задається під час ініціалізації плагіна
- Корисний для виключення системних таблиць або ролей суперадміністратора

**Обхід на рівні таблиці** (`skipFor`):

- Застосовується лише до **конкретної таблиці**
- Задається у визначенні схеми таблиці
- Корисний для адміністративного доступу до окремої таблиці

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

## Конструктори політик {#policy-builders}

Усі чотири конструктори приймають необов'язковий останній аргумент `options?: PolicyOptions` і повертають `ConditionalPolicyDefinition` (`PolicyDefinition`, який додатково може містити умову активації):

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Надає дозвіл на основі умови. Повертає `true`, щоб дозволити доступ, і `false`, щоб заборонити.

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

**Операції:** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'` або масив операцій.

### deny {#deny}

Явно забороняє доступ. Має вищий пріоритет за політики `allow`. Повертає `true`, щоб заборонити доступ.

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

**Пріоритет:** Політики `deny` за замовчуванням мають пріоритет `100` (вищий, ніж у політик `allow`).

### filter {#filter}

Додає умови `WHERE` до запитів. Повертає об'єкт із парами «стовпець–значення». Предикати фільтрації застосовуються до запитів `SELECT`, **а також до області вибірки рядків в інструкціях `UPDATE` і `DELETE`** — реєстр політик ігнорує оголошену операцію під час збирання фільтрів, тому `filter('read', ...)` також обмежує рядки, яких можуть торкатися `UPDATE` або `DELETE`.

:::warning{title="Лише синхронні функції"}
**Умови фільтрів мають бути синхронними функціями.** Асинхронні політики фільтрації не підтримуються, оскільки фільтри застосовуються безпосередньо до конструкторів запитів під час побудови запиту. Використовуйте політики `allow()` або `validate()`, якщо вам потрібні асинхронні операції.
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

**Операції:** Лише `'read'` або `'all'` (яка перетворюється на `'read'`).

**Значення умов:** прості значення компілюються у порівняння `=`, а `null` — у `IS NULL`. Передайте масив безпосередньо, щоб отримати SQL-вираз `IN` — порожній масив створює неможливу умову, тож запит не поверне жодного рядка. Умова зі значенням `undefined` не відповідає жодному рядку. Явно пропускайте ключ, коли політика навмисно допускає ширшу область дії. Повернення `{}` не додає жодних обмежень від цього фільтра.

### validate {#validate}

Перевіряє вхідні дані перед операціями створення/оновлення. Повертає `true`, якщо дані валідні, і `false` в іншому разі.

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

**Операції:** `'create'`, `'update'` або `'all'` (розгортається на обидві операції — створення й оновлення).

## Визначення схеми {#schema-definition}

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

`defineRLSSchema<DB>(schema: RLSSchema<DB>)` валідує схему й повертає її; ключі таблиць обмежені типом до таблиць `DB`. Кожна зазначена таблиця повинна містити `policies` як **масив** — будь-що інше (наприклад, `public_content: {}`) викидає `RLSSchemaError`. Порожній масив `policies: []` сам по собі також не означає повний доступ: за замовчуванням (`defaultDeny: true`) мутації в цій таблиці заборонені, оскільки жодна політика `allow` ніколи не спрацює. Повний невідфільтрований доступ задається шляхом виключення таблиці зі схеми (або через `excludeTables`), або — щоб залишити таблицю в переліку явно — `{ policies: [], defaultDeny: false }`, що не застосовує жодних фільтрів і дозволяє всі мутації.

## Керування контекстом {#context-management}

RLS використовує `AsyncLocalStorage` у Node.js для автоматичного передавання контексту крізь асинхронні операції без ручного передавання параметрів.

### Встановлення контексту {#setting-context}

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

### Структура контексту RLS {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### Структура контексту автентифікації {#auth-context-structure}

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

### Допоміжні методи контексту {#context-helper-methods}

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

### Системний контекст (обхід RLS) {#system-context-bypass-rls}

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

**Примітка:** `asSystem()` і `asSystemAsync()` вимагають наявного контексту RLS і викидають `RLSContextError`, якщо його немає.

## Обчислення політик {#policy-evaluation}

### Контекст, доступний у політиках {#context-available-in-policies}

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

### Порядок обчислення політик {#policy-evaluation-flow}

Під час ініціалізації плагін компілює схему в `PolicyRegistry` (також експортується для розширеного використання), який групує політики кожної таблиці на `allow`, `deny`, `filter` і `validate`. Далі політики обчислюються по-різному залежно від типу операції:

**Для інструкцій SELECT, UPDATE та DELETE (`interceptQuery`):**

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

Шлях обробки запиту застосовує лише політики **filter**. Фільтри надходять із `registry.getFilters(table)` з уже розв'язаними умовами активації — умовний фільтр, неактивний для поточного контексту, вважається відсутнім. Результат `getConditions(ctx)` кожного активного фільтра (наприклад, `{ tenant_id: 1, status: 'active' }`) об'єднується через `AND` у вираз `WHERE` інструкції: для `SELECT` це обмежує читання, а для `UPDATE`/`DELETE` (v0.9+) ті самі предикати роблять рядки за межами області доступу викликача недосяжними через будь-який шлях, включно з DAL. `INSERT` не має виразу `WHERE` для звуження — його перевірки на рівні значень виконуються в наведеному нижче запобіжнику репозиторію. За відсутності контексту плагін викидає `RLSContextError` (за замовчуванням `requireContext: true`) або, за `requireContext: false` і без `allowUnfilteredQueries`, додає неможливий предикат, щоб інструкція не відповідала жодному рядку. Ролі в `skipFor` на рівні таблиці обходять трансформатор так само, як і `bypassRoles` на рівні плагіна.

**Для мутацій (create/update/delete через `extendRepository`):**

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

Політики `deny` обчислюються першими й перекривають усе інше — єдине значення `true` викидає `RLSPolicyViolation`. Політики `validate` (лише для create та update) мають усі пройти перевірку. Потім політики `allow` потребують щонайменше одного збігу, а `defaultDeny: true` відхиляє будь-яку мутацію в таблиці, де взагалі немає активної політики `allow`. Умови активації розв'язуються один раз на перевірку, і неактивна політика `allow` вважається відсутньою — що за `defaultDeny` усе одно призводить до заборони.

### Зведення типів політик {#policy-type-summary}

| Тип          | Операції       | Обчислення              | Поведінка             |
| ------------ | -------------- | ----------------------- | --------------------- |
| **filter**   | SELECT + область рядків UPDATE/DELETE | `interceptQuery`        | Додає умови WHERE |
| **deny**     | Усі мутації  | Першим у запобіжнику мутацій | Якщо true → виняток       |
| **validate** | create, update | Після deny              | Усі мають бути true      |
| **allow**    | Усі мутації  | Останнім                | ≥1 має бути true       |
## Розширення репозиторіїв {#repository-extensions}

Під час використання RLS із патерном Repository плагін автоматично розширює репозиторії методами, що враховують RLS.

### withoutRLS {#withoutrls}

Виконання операцій в обхід RLS (вимагає наявного контексту):

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**Еквівалентно:** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

Перевіряє, чи може поточний користувач виконати операцію над рядком:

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

**Операції:** `'read'`, `'create'`, `'update'`, `'delete'`

**Повертає:** `true`, якщо доступ дозволено, інакше `false`. Ніколи не викидає винятків.

### Масові мутації {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete` застосовують ті самі політики на основі значень, що й N викликів для окремих рядків — масова мутація ніколи не є обходом політик:

- **bulkCreate** обчислює `validate('create')` / `allow('create')` для кожного вхідного елемента (вибірка рядків не виконується, тому кількість не обмежена).
- **bulkUpdate / bulkDelete** вибирають зачеплені рядки в ОДНОМУ пакетному `SELECT` (через спільний кеш рядків у межах операції, тому рядки, які плагін аудиту вже отримав для фіксації старих значень, використовуються повторно) та обчислюють `allow`/`deny`/`validate` для кожного рядка. Ідентифікатори, яким не відповідає жоден рядок, передаються до обробки «не знайдено» базового методу — так само, як у викликах для окремого рядка.
- Таблиці, політики яких для цієї операції є **лише фільтрувальними** (і не забороняють доступ за замовчуванням), повністю пропускають вибірку — політики `filter()` уже застосовуються в SQL для інструкцій `SELECT`, `UPDATE` та `DELETE`.

Порядкова перевірка обмежена параметром `maxBulkRowChecks` (за замовчуванням `1000`). Більший пакет викидає `RLSPolicyEvaluationError` замість тихої деградації:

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

:::caution{title="Масові методи м'якого видалення"}
Власні методи плагіна м'якого видалення (`softDelete`, `restore`, `softDeleteMany`, `restoreMany`, `hardDelete`, `hardDeleteMany`) обмежуються політиками `filter()` на рівні SQL, але політики `allow`/`deny` на основі значень для них НЕ запускаються (плагін м'якого видалення розширює репозиторії після RLS, тому RLS не може обгорнути методи, яких ще не існує). Виражайте правила доступу для м'якого видалення через політики `filter()` або обмежуйте ці виклики за допомогою `canAccess()`.
:::

Як і обгортки для окремих рядків, масові перевірки працюють за принципом check-then-act: виконуйте їх у транзакції, коли конкурентні операції запису можуть змінити власника рядка між перевіркою та мутацією (TOCTOU).

## Мультитенантні патерни {#multi-tenant-patterns}

### Стовпець-дискримінатор {#discriminator-column}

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

### Визначення за піддоменом {#subdomain-extraction}

```typescript
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## Обробка помилок {#error-handling}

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

### Типи помилок {#error-types}

Усі помилки RLS успадковуються від `RLSError`, яка сама успадковується від `DatabaseError` із `@kysera/core` — тож наявна обробка `instanceof DatabaseError` перехоплює їх разом з іншими помилками бази даних Kysera.

**`RLSPolicyViolation`**

- Викидається, коли доступ правомірно заборонено політикою
- Користувач не має прав на виконання операції
- Містить `operation`, `table`, `reason` та опціонально `policyName` (без інформації про користувача)
- Має призводити до відповіді 403

**`RLSPolicyEvaluationError`**

- Викидається, коли умова політики викидає помилку під час обчислення
- Вказує на помилку в коді самої політики
- Зберігає оригінальний стек викликів для налагодження
- Має призводити до відповіді 500 та розслідування

**Приклад:**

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

- Викидається, коли відсутній контекст RLS
- Операція вимагає автентифікації, але контекст не встановлено
- Повідомлення за замовчуванням: `"No RLS context found. Ensure code runs within withRLSContext()"` (можна передати власне повідомлення)
- Має призводити до відповіді 401

## Підтримка патерну DAL {#dal-pattern-support}

Фільтрація RLS автоматично працює з патерном DAL завдяки перехопленню запитів у `@kysera/executor`.

### Використання з DAL {#usage-with-dal}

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

### Що працює з DAL {#what-works-with-dal}

| Можливість                               | Працює в DAL? | Примітки                                     |
| ---------------------------------------- | ------------- | -------------------------------------------- |
| `rlsContext.runAsync()`                  | ✅ Так        | Керування контекстом                         |
| `rlsContext.getContextOrNull()`          | ✅ Так        | Доступ до контексту                          |
| `rlsContext.asSystemAsync()`             | ✅ Так        | Системний обхід                              |
| **Автоматична фільтрація SELECT**        | ✅ **Так**    | Через `interceptQuery`                       |
| **Фільтрація області рядків UPDATE/DELETE** | ✅ **Так** | Предикати фільтрів додаються до WHERE        |
| Валідація мутацій на рівні значень       | ❌ Ні         | Лише Repository (`extendRepository`)         |
| Перевірки політик INSERT                 | ❌ Ні         | Немає WHERE для звуження — використовуйте Repository |
| `repo.withoutRLS()`                      | ❌ Ні         | Лише метод Repository                        |
| `repo.canAccess()`                       | ❌ Ні         | Лише метод Repository                        |

:::warning{title="INSERT через DAL не перевіряється політиками"}
Інструкція INSERT не має умови WHERE, яку RLS міг би звузити, а перехоплення на рівні конструктора запитів не бачить значень, що передаються пізніше в `.values()`. Спрямовуйте вставки через репозиторії (де виконуються політики `allow`/`validate`/`deny`) або додайте нативний RLS бази даних як додатковий рівень захисту.
:::

### Політики фільтрації та політики валідації {#filter-vs-validation-policies}

- **Політики фільтрації** (`filter()`) працюють **як у Repository, так і в DAL** — застосовуються через `interceptQuery()` до `SELECT` **та, починаючи з v0.9, до області рядків `UPDATE`/`DELETE`**
- **Політики валідації** (`allow()`, `deny()`, `validate()`) працюють **лише в Repository** — застосовуються через `extendRepository()`

Детальніше порівняння дивіться в [Посібнику з Repository проти DAL](/uk/docs/guides/dal-vs-repository).

## Як працює RLS {#how-rls-works}

Плагін RLS реалізує захист на рівні рядків на **рівні застосунку**, використовуючи `@kysera/executor` для перетворення запитів:

### Архітектура {#architecture}

1. **createORM** або **createExecutor** створює виконавець, обізнаний про плагіни
2. Виконавець обгортає Kysely за допомогою Proxy, який перехоплює методи запитів
3. Хук `interceptQuery` плагіна RLS викликається для кожної операції запиту
4. Для запитів SELECT політики фільтрації додають умови WHERE
5. Для інструкцій UPDATE/DELETE предикати фільтрів додаються до умови WHERE в `interceptQuery` (v0.9), тому мутації можуть зачіпати лише ті рядки, які дозволено бачити поточному контексту
6. Політики мутацій на рівні значень (`allow`/`deny`/`validate`) залишаються доступними лише в Repository, застосовуючись в `extendRepository`
7. **Працює як із патерном Repository, так і з DAL** через уніфікований інтерфейс Plugin

### Перехоплення запитів {#query-interception}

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

**Перехоплювані операції:**

- `selectFrom` → Автоматична фільтрація через `interceptQuery` (працює як у Repository, так і в DAL)
- `insertInto` → Контекст доступний; перевірки політик на рівні значень виконуються в `extendRepository` (лише Repository)
- `updateTable` → Предикати фільтрів додаються до WHERE в `interceptQuery` (v0.9); політики allow/validate на рівні значень залишаються лише для Repository
- `deleteFrom` → Предикати фільтрів додаються до WHERE в `interceptQuery` (v0.9); політики allow/validate на рівні значень залишаються лише для Repository

### getRawDb() для внутрішніх запитів {#getrawdb-for-internal-queries}

Під час реалізації політик RLS, яким потрібно отримати наявні рядки (наприклад, для валідації оновлення/видалення), плагін використовує `getRawDb()` з `@kysera/executor`, щоб обійти фільтрацію RLS і запобігти нескінченній рекурсії:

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

Це гарантує, що внутрішні запити, які використовуються для обчислення політик, самі не запускають фільтрацію RLS.

:::tip{title="Нативний RLS у PostgreSQL"}
Для забезпечення правил на рівні бази даних — як ешелонованого захисту або для покриття шляхів коду, що повністю обходять виконавець — поєднуйте цей плагін із нативним RLS у PostgreSQL. Вам не потрібно вручну писати SQL `CREATE POLICY`: [підмодуль `@kysera/rls/native`](#database-native-rls-kyserarlsnative) генерує інструкції з тієї самої схеми та синхронізує контекст RLS зі значеннями `current_setting()`.
:::

## Найкращі практики {#best-practices}

### 1. Завжди встановлюйте контекст із часовою міткою {#1-always-set-context-with-timestamp}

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

### 2. Використовуйте системний контекст ощадливо {#2-use-system-context-sparingly}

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

### 3. Перевіряйте вимоги до контексту {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` приймає `{ auth, request?, meta? }`, перевіряє контекст автентифікації та автоматично встановлює `timestamp`:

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

### 4. Ретельно тестуйте політики {#4-test-policies-thoroughly}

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

### 5. Використовуйте іменовані політики для налагодження {#5-use-named-policies-for-debugging}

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

Іменовані політики забезпечують зрозуміліші повідомлення про помилки та журнали аудиту.

## Повні приклади використання {#complete-usage-examples}

### Мультитенантний SaaS-застосунок {#multi-tenant-saas-application}

Створіть сервіс один раз. Автентифікуйте ініціатора запиту на сервері перед формуванням принципала для кожного запиту. Передавайте до `rename` лише перевірений ідентифікатор публікації та заголовок, не включаючи автора й тенанта до тіла запиту. Перетворюйте `RLSPolicyViolation` на відповідь «доступ заборонено» на рівні HTTP.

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

### Керування доступом на основі ролей (RBAC) {#role-based-access-control-rbac}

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

### Використання з патерном DAL {#using-with-dal-pattern}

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

### Патерн CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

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
## Міграція з v0.7 {#migration-from-v07}

### Критична зміна: значення за замовчуванням для `requireContext` {#breaking-change-requirecontext-default}

**Що змінилося:**
- v0.7.x: `requireContext` за замовчуванням має значення `false` (дозвільний режим)
- v0.8.0+: `requireContext` за замовчуванням має значення `true` (безпека за замовчуванням)

**Чому це змінилося:**
Попереднє значення за замовчуванням дозволяло виконувати запити без RLS-контексту, що могло призвести до випадкових витоків даних у мультитенантних застосунках. Нове значення гарантує, що всі запити мають належний контекст.

**Стратегії міграції:**

#### Стратегія 1: Додайте RLS-контекст усюди (рекомендовано) {#strategy-1-add-rls-context-everywhere-recommended}

Оновіть свій застосунок так, щоб завжди передавати RLS-контекст:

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

**Переваги:** максимальна безпека, явний контекст, виявлення відсутнього контексту під час виконання
**Недоліки:** потребує змін у коді по всьому застосунку

#### Стратегія 2: Використовуйте системний контекст для фонових завдань {#strategy-2-use-system-context-for-background-jobs}

Збережіть безпечні значення за замовчуванням, але використовуйте системний контекст для привілейованих операцій:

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

**Переваги:** безпека за замовчуванням, явний намір для привілейованого доступу
**Недоліки:** потребує обгортання фонових завдань у системний контекст

#### Стратегія 3: Відмовтеся від безпечних значень за замовчуванням (не рекомендовано) {#strategy-3-opt-out-of-secure-defaults-not-recommended}

Відновіть попередню поведінку, явно встановивши `requireContext: false`:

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

**Переваги:** не потребує змін у коді
**Недоліки:** небезпечно, може призвести до витоку даних, нівелює сенс RLS

**Використовуйте цей підхід лише як тимчасовий захід під час міграції, а потім перейдіть на Стратегію 1 або 2.**

### Критична зміна: видалено `skipTables` {#breaking-change-skiptables-removed}

**Що змінилося у v0.8.0:**
- Застарілу опцію `skipTables` видалено
- Використовуйте `excludeTables` натомість для виключення таблиць

**Міграція:**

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

**Чекліст міграції:**

1. Знайдіть усі входження `skipTables` у вашій кодовій базі
2. Замініть усі згадки на `excludeTables`
3. Перевірте, що виключені таблиці й надалі оминають RLS

### Тестування міграції {#testing-your-migration}

Після оновлення до v0.8.0 перевірте такі сценарії:

**1. Запити користувачів вимагають контексту**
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

**2. Системний контекст оминає RLS**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. Виключені таблиці оминають RLS**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. Контекст користувача фільтрує коректно**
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
## Розширені можливості {#advanced-features}

Плагін RLS містить функції корпоративного рівня для складних сценаріїв авторизації. У розділах нижче розглянуто основні можливості; повний перелік допоміжних типів та утиліт дивіться в індексному експорті пакета.

### Резолвери контексту {#context-resolvers}

Попередньо завантажуйте та кешуйте асинхронні дані (наприклад, членство в організаціях) перед обчисленням політик. Це дозволяє зберігати політики синхронними та швидкими.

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

`cacheKey` може повертати `undefined`, щоб вимкнути кешування для певного контексту; `cacheTtl` задається в секундах (за замовчуванням 300).

### Контроль доступу на рівні полів {#field-level-access-control}

Керуйте доступом до окремих колонок із підтримкою маскування.

:::caution{title="Автономний API"}
Контроль доступу на рівні полів **не вбудовано в `rlsPlugin()`** — запити не
маскують колонки автоматично. Створіть реєстр і процесор самостійно та
викликайте `maskRows()` для результатів запитів вручну.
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

Конфігурація окремого поля має вигляд `{ read?, write?, maskedValue?, omitWhenHidden? }` (умови можуть бути асинхронними); конфігурація таблиці підтримує `default: 'allow' | 'deny'` для ненастроєних полів і `skipFor` для ролей обходу.

**Методи процесора** (контекст завжди береться з AsyncLocalStorage, а не передається параметром):

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>` (або їхній масив)
- `validateWrite(table, data, existingRow?)` — викидає `RLSPolicyViolation`, якщо будь-яке поле в `data` недоступне для запису
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — видаляє недоступні для запису поля замість викидання помилки
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

Реєстр надає `canReadField(table, field, ctx)` та `canWriteField(table, field, ctx)` — обидва асинхронні, приймають `PolicyEvaluationContext` і повертають `Promise<boolean>` — а також `getFieldConfig`, `getTableConfig`, `getConfiguredFields` і `clear()`.

**Попередньо визначені шаблони:**

- `ownerOnly(ownerField = 'id')` — читати та записувати може лише власник рядка
- `ownerOrRoles(roles, ownerField = 'id')` — власник або перелічені ролі
- `rolesOnly(roles)` — лише зазначені ролі
- `readOnly(readCondition?)` — доступне для читання (опціонально з умовою), але ніколи для запису
- `neverAccessible()` — ніколи не доступне для читання чи запису (поле виключається з результатів)
- `maskedField(maskFn, readCondition)` — застосовує `maskFn(value)`, якщо умова читання не виконується
- `publicReadRestrictedWrite(writeCondition)` — читати може будь-хто, запис обмежується умовою

### Контроль доступу на основі зв'язків (ReBAC) {#relationship-based-access-control-rebac}

Визначайте доступ на основі зв'язків за допомогою підзапитів EXISTS.

:::caution{title="Автономний API"}
ReBAC **не вбудовано в `rlsPlugin()`** — політики зв'язків не
застосовуються до перехоплених запитів. Створіть реєстр і трансформер самостійно
та пропускайте запити через `transform()` вручну.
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

`transform(qb, table, operation = 'read')` застосовує кожну відповідну політику зв'язків до конструктора запитів. Для налагодження або ручного складання SQL метод `generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` повертає сирий об'єкт `{ sql, params }` для умови EXISTS однієї політики.

`allowRelation(operation, relationshipPath, endCondition, options?)` та `denyRelation(...)` приймають кінцеву умову як звичайний об'єкт або як функцію `(ctx) => Record<string, unknown>` (окремого типу для кінцевої умови немає), а також необов'язкові параметри `{ name?, priority? }`. За замовчуванням заборонні політики мають пріоритет 100 і генерують `NOT EXISTS`.

### Композиція політик {#policy-composition}

Створюйте багаторазові шаблони політик.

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

**Готові шаблони** (кожен повертає `ReusablePolicy`, масив `policies` якого підключається до схеми):

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — фільтрує читання за `tenantColumn` (за замовчуванням `'tenant_id'`); за `validateOnMutation: true` (за замовчуванням) також перевіряє, щоб під час створення встановлювався тенант викликача, а під час оновлення він не змінювався
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — дозволяє `ownerOperations` (за замовчуванням `['read', 'update', 'delete']`), коли `ownerColumn` рядка (за замовчуванням `'owner_id'`) збігається з викликачем; `canDelete: false` (за замовчуванням `true`) додає явну заборону видалення
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — за `filterOnRead: true` (за замовчуванням) фільтрує читання до рядків, де `deletedColumn` (за замовчуванням `'deleted_at'`) дорівнює null; `preventHardDelete: true` (за замовчуванням) забороняє видалення
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — дозволяє публічне читання для `publicStatuses` і забороняє оновлення/видалення поза `editableStatuses`/`deletableStatuses` у колонці `statusColumn` (за замовчуванням `'status'`)
- `createAdminPolicy(roles: string[])` — дозволяє всі операції для вказаних ролей

**Створення власних шаблонів:**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — обгортає сирі визначення політик в іменований `ReusablePolicy`
- `defineFilterPolicy(name, filterFn, options?)`, `defineAllowPolicy(name, operation, condition, options?)`, `defineDenyPolicy(name, operation, condition?, options?)`, `defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — кілька типів політик в одному виклику; `allow`/`deny` приймають мапи умов із ключами операцій, а `validate` приймає `{ create?, update? }`

**Компонування та адаптація:**

- `composePolicies(name: string, policies: ReusablePolicy[])` — об'єднує політики кількох шаблонів під новою назвою
- `extendPolicy(base, additional: PolicyDefinition[])` — додає політики до шаблону
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — замінює політики шаблону за їхнім `name`

### Журнал аудиту {#audit-trail}

Журналюйте всі рішення щодо політик із буферизацією та вибіркою.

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

### Тестування політик {#policy-testing}

Модульно тестуйте політики без бази даних.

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

### Умовна активація політик {#conditional-policy-activation}

Прив'язуйте умови активації до політик для поведінки, що залежить від середовища, прапорців функцій або часу.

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

Кожен хелпер обгортає політику, повернену `policyFn`, і встановлює її `activationCondition` — те саме поле, яке білдери приймають напряму через `options.condition`:

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

Умови активації отримують `PolicyActivationContext` — окремий тип (він **не** розширює `PolicyEvaluationContext`):

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` обчислює умови активації під час застосування політик, на кожному виклику, де визначаються політики. Політика, умова якої повертає `false`, вважається **відсутньою** для цього виклику: відсутня `allow` за `defaultDeny` все одно забороняє доступ, тоді як відсутня `deny`/`filter`/`validate` просто не накладає обмежень.

Контекст активації формується для кожного виклику з таких джерел:

- `environment` — опція `activation.environment` плагіна, яка за замовчуванням бере значення змінної середовища `NODE_ENV`
- `features` — опція `activation.features` плагіна (прапорці функцій не мають резервного зчитування зі змінних середовища)
- `timestamp` — поточний час у момент виконання запиту/мутації (тому обмеження `whenTimeRange` орієнтуються на годинник, а не на час створення контексту)
- `auth` / `meta` — активний контекст RLS; `meta` об'єднує статичну опцію плагіна `activation.meta` з по-запитним `meta` контексту (у разі конфлікту перемагає контекст)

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

:::info{title="Лише синхронно, активний стан у разі помилки"}
Умови активації мають бути **синхронними** — вони виконуються під час трансформації запиту. Асинхронні умови відхиляються з помилкою `RLSSchemaError` під час ініціалізації плагіна (або під час першого використання, якщо не-`async` функція повертає Promise). Умова, яка **викидає виняток**, спрацьовує за принципом безпечної відмови (fail-closed): політика вважається **активною** — це найсуворіша інтерпретація, завдяки якій зламана перевірка ніколи непомітно не розширює доступ, — а помилка записується через логер плагіна. Отримуйте асинхронні дані (сервіси прапорців, сховища конфігурації) до визначення політики та замикайте результат у замиканні.
:::

### Нативний RLS бази даних (`@kysera/rls/native`) {#database-native-rls-kyserarlsnative}

Підшлях `@kysera/rls/native` генерує нативний RLS для PostgreSQL із тієї ж схеми, щоб база даних забезпечувала ізоляцію навіть для з'єднань, які обходять виконавець:

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` генерує інструкції `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` разом із `CREATE POLICY`; `generateDropStatements(schema, options?)` створює інструкції для видалення. Транслюються лише політики `allow`/`deny`, які містять SQL `using` / `withCheck` (`deny` стає `AS RESTRICTIVE`, `role` перетворюється на умову `TO`) — політики `filter`/`validate` залишаються на боці застосунку. Опції: `{ force?, schemaName?, policyPrefix? }`.
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` обгортає генератор у повний скрипт міграції up/down.
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — встановлює `app.user_id`, `app.tenant_id`, `app.roles`, `app.permissions` та `app.is_system` через `set_config(..., true)` (у межах транзакції), щоб нативні політики могли зчитувати їх за допомогою `current_setting()`.
- `clearPostgresContext(db)` — скидає ці налаштування.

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

## Дивіться також {#see-also}

- [Огляд плагінів](/uk/docs/plugins/overview)
- [Посібник зі створення плагінів](/uk/docs/plugins/authoring-guide)
- [Довідник API @kysera/rls](/uk/docs/api/rls)
- [Довідник API @kysera/executor](/uk/docs/api/executor)
- [Довідник API @kysera/dal](/uk/docs/api/dal)
- [Порівняння Repository та DAL](/uk/docs/guides/dal-vs-repository)
