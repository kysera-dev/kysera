---
title: "Посібник із міграції з v0.7 на v0.8"
description: "Оновлення Kysera з версії v0.7 до v0.8"
slug: "/uk/docs/guides/migration-v08"
locale: "uk"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# Посібник із міграції: v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

Цей посібник охоплює міграцію з Kysera v0.7 на v0.8 — **масштабний реліз із очищення кодової бази**, який видаляє застарілі API та стандартизує домовленості про іменування в усій екосистемі.

## Огляд {#overview}

**Версія 0.8** — це реліз із несумісними змінами, зосереджений на таких аспектах:

- **Безпечний за замовчуванням RLS** — `requireContext` тепер за замовчуванням має значення `true` для підвищення безпеки
- **Видалення застарілих API** — усі застарілі параметри та псевдоніми типів із v0.7 остаточно видалено
- **Стандартизоване іменування** — узгоджене використання типу `Dialect` в усіх пакетах
- **Чистіша поверхня API** — спрощені імпорти та менше застарілих експортів

:::warning{title="Несумісні зміни"}
v0.8 видаляє всі застарілі API з v0.7. Якщо ви ще не відмовилися від застарілих API, **спочатку ознайомтеся з посібником із міграції на v0.7**, а потім дотримуйтеся цього посібника, щоб завершити оновлення до v0.8.
:::

## Що змінилося у v0.8 {#whats-changed-in-v08}

### 1. Кодування курсорів тепер ліниво завантажує криптографію {#1-cursor-encoding-now-lazy-loads-crypto}

Кодування курсорів у `paginateCursor` та `paginateCursorSimple` тепер ліниво завантажує механізм безпеки курсорів, тому модуль `node:crypto` підтягується лише тоді, коли підписування або шифрування курсорів справді використовується. Це зберігає кросплатформну сумісність (Node.js, Bun, Deno) для користувачів, яким не потрібні підписані курсори.

Жодних змін у місцях виклику не потрібно: обидві функції пагінації вже були асинхронними, а курсори залишаються непрозорими рядками, що передаються через `pagination.nextCursor` та параметр `cursor`. (`encodeCursor`/`decodeCursor` є внутрішніми допоміжними функціями — вони ніколи не були публічними експортами `@kysera/core`.)

### 2. Криптографія курсорів доступна як підшляховий експорт {#2-cursor-crypto-available-as-subpath-export}

Функції підписування та шифрування курсорів тепер доступні через окремий підшляховий експорт, щоб не підтягувати `node:crypto` для користувачів, яким вони не потрібні:

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

Тип `CursorSecurityOptions` і надалі повторно експортується з основної точки входу `@kysera/core`.

### 3. Плагін RLS: `requireContext` тепер за замовчуванням має значення `true` {#3-rls-plugin-requirecontext-now-defaults-to-true}

**Вплив:** Це покращення безпеки.

Плагін RLS тепер за замовчуванням вимагає наявності контексту для підвищення безпеки. Раніше запити без контексту RLS виконувалися без фільтрації, що могло призводити до випадкових витоків даних у мультитенантних застосунках.

**Вплив:** Якщо у вашому застосунку є ділянки коду, які виконуються без контексту RLS (наприклад, фонові завдання, системні операції), ви маєте:
- обгорнути їх у `rlsContext.asSystemAsync()` (рекомендовано)
- або явно встановити `requireContext: false` у параметрах плагіна

### 4. Плагін RLS: параметр `skipTables` видалено {#4-rls-plugin-skiptables-option-removed}

Застарілий параметр `skipTables` у плагіні RLS повністю видалено. Цей параметр був визнаний застарілим у v0.7.x на користь більш описового параметра `excludeTables`.

**Вплив:** Якщо ви все ще використовуєте `skipTables`, ваш код зламається у v0.8.

### 5. Псевдонім типу `DatabaseDialect` видалено {#5-databasedialect-type-alias-removed}

Псевдонім типу `DatabaseDialect` видалено з кількох пакетів:
- `@kysera/dialects`
- `@kysera/testing`
- інших пакетів, які повторно його експортували

**Вплив:** Якщо ви імпортуєте `DatabaseDialect` замість `Dialect`, TypeScript повідомлятиме про помилки.

### 6. Чистіші експорти пакетів {#6-cleaner-package-exports}

v0.8 видаляє застарілі повторні експорти та стандартизує публічний API в усіх пакетах.

**Вплив:** Деякі недокументовані або внутрішні імпорти можуть більше не працювати.

## Несумісні зміни {#breaking-changes}

:::danger{title="Необхідна дія"}
Усі застарілі API з v0.7 видалено. Ви повинні оновити свій код перед переходом на v0.8.
:::

### 3. Плагін RLS: `requireContext` тепер за замовчуванням має значення `true` {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**Що змінилося:**
Параметр `requireContext` тепер за замовчуванням має значення `true` замість `false`. Це покращення безпеки, яке запобігає випадковим витокам даних.

**До (v0.7.x — дозвільне значення за замовчуванням):**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**Після (v0.8.0 — безпечне значення за замовчуванням):**
```typescript
const postRepo = orm.createRepository(createPostRepository)

// Option 1: Always run within RLS context (recommended)
await rlsContext.runAsync(userContext, async () => {
  await postRepo.findAll() // ✅ Properly filtered
})

// Option 2: Use system context for privileged operations
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // ✅ Explicit bypass
})

// Option 3: Opt out of secure defaults (not recommended)
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,       // Restore old behavior
    allowUnfilteredQueries: true // Allow unfiltered access
  })
])
```

**Кроки міграції:**
1. Визначте ділянки коду, які не встановлюють контекст RLS (фонові завдання, cron-задачі, системні операції)
2. Обгорніть їх у `rlsContext.asSystemAsync()` для явного привілейованого доступу
3. Або встановіть `requireContext: false`, якщо вам потрібна стара поведінка (не рекомендовано)

### 4. Плагін RLS: параметр `skipTables` видалено {#4-rls-plugin-skiptables-removed}

**Що змінилося:**
Параметр `skipTables` більше не доступний у конфігурації плагіна RLS.

**До (v0.7.x із попередженням про застарілість):**
<!-- doc-snippet: skip -->
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'audit_trail']  // ❌ Removed in v0.8
  })
])
```

**Після (v0.8.0):**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**Кроки міграції:**
1. Знайдіть усі входження `skipTables` у вашій кодовій базі
2. Перейменуйте на `excludeTables` (функціональність ідентична)
3. Інших змін не потрібно — параметри працюють однаково

**Шаблон пошуку:**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. Псевдонім типу `DatabaseDialect` видалено {#5-databasedialect-type-alias-removed-1}

**Що змінилося:**
Псевдонім типу `DatabaseDialect` видалено. Натомість використовуйте `Dialect` з `@kysera/core`.

**До (v0.7.x із повідомленням про застарілість):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**Після (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { Dialect } from '@kysera/core'  // ✅ Use this instead

// Or use the re-exported version for convenience
import { Dialect } from '@kysera/dialects'  // ✅ Re-exported from @kysera/core
import { Dialect } from '@kysera/testing'   // ✅ Re-exported from @kysera/core

function query(dialect: Dialect) {
  // ...
}
```

**Кроки міграції:**
1. Знайдіть усі імпорти `DatabaseDialect`
2. Замініть на `Dialect` із того самого пакета (тепер повторно експортується з `@kysera/core`)
3. Або імпортуйте напряму з `@kysera/core`, якщо так зручніше

**Шаблон міграції TypeScript:**
```typescript
// Use TypeScript's rename feature in VS Code:
// 1. Place cursor on "DatabaseDialect"
// 2. Press F2 (Rename Symbol)
// 3. Type "Dialect"
// 4. Press Enter

// Or use find-and-replace:
// Find:    import { DatabaseDialect } from
// Replace: import { Dialect } from
```

**Шаблон пошуку:**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## Кроки міграції {#migration-steps}

### Крок 1. Перевірте застарілі API з v0.7 {#step-1-review-v07-deprecations}

Перед оновленням до v0.8 переконайтеся, що ви вже відмовилися від усіх застарілих можливостей v0.7:

**Перевірка на застарілі API:**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

Якщо ви знайдете будь-які входження, виконайте кроки міграції з розділу **Несумісні зміни** вище.

### Крок 2. Оновіть залежності {#step-2-update-dependencies}

Оновіть усі пакети Kysera до v0.8.x:

```bash
# Update all packages
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5
```

**Peer-залежності:**
Переконайтеся, що peer-залежності актуальні:

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### Крок 3. Оновіть конфігурацію плагіна RLS {#step-3-update-rls-plugin-configuration}

Замініть усі параметри `skipTables` на `excludeTables`:

**До (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'migrations', 'audit_trail']  // ❌ Old option
  })
])
```

**Після (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'migrations', 'audit_trail']  // ✅ New option
  })
])
```

**Автоматизована міграція:**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### Крок 4. Оновіть імпорти типів {#step-4-update-type-imports}

Замініть `DatabaseDialect` на `Dialect`:

**До (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'
import type { DatabaseDialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: DatabaseDialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**Після (v0.8.0):**
```typescript
import { Dialect } from '@kysera/dialects'
import type { Dialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**Або імпортуйте напряму з @kysera/core:**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**Автоматизована міграція:**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### Крок 5. Запустіть перевірку типів {#step-5-run-type-checking}

Після оновлення імпортів і параметрів переконайтеся, що помилок типів немає:

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**Типові помилки типів:**

1. **Відсутній excludeTables:**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **Виправлення:** Замініть `skipTables` на `excludeTables`

2. **Невідомий тип DatabaseDialect:**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **Виправлення:** Натомість імпортуйте `Dialect`

### Крок 6. Оновіть тести {#step-6-update-tests}

Якщо ваші тести посилаються на застарілі API, оновіть їх:

**До (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { DatabaseDialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: DatabaseDialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        skipTables: ['system_logs']  // ❌ Old option
      })
    ])

    // Test code...
  })
})
```

**Після (v0.8.0):**
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { Dialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: Dialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        excludeTables: ['system_logs']  // ✅ New option
      })
    ])

    // Test code...
  })
})
```

### Крок 7. Запустіть повний набір тестів {#step-7-run-full-test-suite}

Переконайтеся, що всі тести проходять із v0.8:

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### Крок 8. Оновіть документацію (за потреби) {#step-8-update-documentation-if-applicable}

Якщо ви підтримуєте внутрішню документацію або приклади коду:

1. Оновіть усі згадки `skipTables` → `excludeTables`
2. Оновіть усі згадки `DatabaseDialect` → `Dialect`
3. Оновіть номери версій у прикладах до v0.8.x

## Повний приклад міграції {#complete-migration-example}

Ось повний приклад, що демонструє всі зміни разом:

**До (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { DatabaseDialect } from '@kysera/dialects'  // ❌ Old type
import type { RLSSchema } from '@kysera/rls'

const dialect: DatabaseDialect = 'postgres'  // ❌ Old type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      skipTables: ['migrations', 'system_logs']  // ❌ Old option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

**Після (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Dialect } from '@kysera/dialects'  // ✅ New type
import type { RLSSchema } from '@kysera/rls'

const dialect: Dialect = 'postgres'  // ✅ New type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      excludeTables: ['migrations', 'system_logs']  // ✅ New option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

## Підсумок несумісних змін {#breaking-changes-summary}

Нижче наведено повний перелік несумісних змін у v0.8.0:

### @kysera/core {#kyseracore}

| Зміна | Попередня поведінка | Нова поведінка |
| ---------------------------------- | ---------------------------- | --------------------------------------------------- |
| Внутрішнє кодування курсорів | Криптографія завантажувалася одразу | Ліниве завантаження криптографії (без змін публічного API) |
| Підшлях криптографії курсорів | Недоступний | Доступний через `@kysera/core/cursor-crypto` |

### @kysera/rls {#kyserarls}

| Зміна | Попередня поведінка | Нова поведінка |
| -------------------------------- | ------------------------- | ------------------------------------------------- |
| Значення за замовчуванням `requireContext` | `false` (дозвільне) | `true` (безпечне за замовчуванням) |
| Параметр `skipTables` | Застарілий, але доступний | **Видалено** — використовуйте `excludeTables` |

### Псевдоніми типів {#type-aliases}

| Видалений тип | Заміна | Пакет |
| ------------------- | ----------- | -------------------- |
| `DatabaseDialect` | `Dialect` | `@kysera/dialects` |
| `DatabaseDialect` | `Dialect` | `@kysera/testing` |

**Примітка:** `Dialect` експортується з `@kysera/core` і повторно експортується пакетами `@kysera/dialects` та `@kysera/testing` для зручності.

## Усунення несправностей {#troubleshooting}

### Проблема: "RLSContextError: RLS context required" {#issue-rlscontexterror-rls-context-required}

**Повна помилка:**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**Причина:** Виконання запитів без контексту RLS після оновлення до v0.8.0 (де за замовчуванням встановлено `requireContext: true`).

**Рішення:**

```typescript
const postRepo = orm.createRepository(createPostRepository)

// Solution 1: Wrap in RLS context (for user operations)
await rlsContext.runAsync(
  { auth: { userId: user.id, tenantId: user.tenantId, roles: user.roles }, timestamp: new Date() },
  async () => {
    await postRepo.findAll()
  }
)

// Solution 2: Use system context (for background jobs)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll()
})

// Solution 3: Opt out of secure defaults (not recommended)
rlsPlugin({
  schema: rlsSchema,
  requireContext: false,
  allowUnfilteredQueries: true
})
```

### Проблема: "Property 'skipTables' does not exist" {#issue-property-skiptables-does-not-exist}

**Повна помилка:**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**Причина:** Використання видаленого параметра `skipTables`.

**Рішення:** Замініть на `excludeTables`:

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### Проблема: "Cannot find name 'DatabaseDialect'" {#issue-cannot-find-name-databasedialect}

**Повна помилка:**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**Причина:** Імпорт видаленого типу `DatabaseDialect`.

**Рішення:** Натомість імпортуйте `Dialect`:

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### Проблема: Збірка не проходить після оновлення {#issue-build-fails-after-upgrade}

**Причина:** Застарілі визначення типів або кешовані збірки.

**Рішення:** Очистьте кеші та виконайте повторну збірку:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```

### Проблема: Тести не проходять після міграції {#issue-tests-fail-after-migration}

**Причина:** Тестові утиліти або моки використовують застарілі API.

**Рішення:** Знайдіть застарілі API у файлах тестів:

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

Потім оновіть їх згідно з наведеними вище кроками міграції.

### Проблема: Сторонні плагіни не працюють {#issue-third-party-plugins-dont-work}

**Причина:** Сторонні плагіни можуть усе ще використовувати застарілі API.

**Рішення:**
1. Перевірте, чи має плагін версію, сумісну з v0.8
2. Зверніться до автора плагіна з проханням оновити його для v0.8
3. Якщо плагін більше не підтримується, розгляньте можливість створення форку та самостійного оновлення

**Тимчасовий обхідний шлях:**
Залишайтеся на v0.7.x, доки плагіни не буде оновлено, або перейдіть на офіційні плагіни Kysera.
## Чекліст міграції {#migration-checklist}

Використовуйте цей чекліст, щоб переконатися, що міграцію виконано повністю:

- [ ] **Оновіть package.json** — усі пакети Kysera до ^0.8.0
- [ ] **Налаштуйте контекст RLS** — переконайтеся, що всі запити виконуються всередині `rlsContext.runAsync()` або використовують `asSystemAsync()` для системних операцій
- [ ] **Замініть skipTables** — усі входження замінено на `excludeTables`
- [ ] **Замініть DatabaseDialect** — усі входження замінено на `Dialect`
- [ ] **Оновіть імпорти** — імпортуйте `Dialect` із правильного пакета
- [ ] **Запустіть перевірку типів** — без помилок TypeScript
- [ ] **Оновіть тести** — усі тестові файли мігровано (перевірте наявність RLSContextError у тестах)
- [ ] **Запустіть набір тестів** — усі тести проходять успішно
- [ ] **Оновіть документацію** — внутрішню документацію оновлено (якщо застосовно)
- [ ] **Перегляньте журнал змін** — перевірте зміни для окремих пакетів

## Скрипт автоматизованої міграції {#automated-migration-script}

Використовуйте цей bash-скрипт, щоб автоматизувати більшу частину міграції:

```bash
#!/bin/bash

# kysera-v08-migrate.sh - Automated migration to v0.8.0

echo "🔄 Migrating to Kysera v0.8.0..."

# 1. Replace skipTables with excludeTables
echo "📝 Replacing skipTables with excludeTables..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +

# 2. Replace DatabaseDialect with Dialect
echo "📝 Replacing DatabaseDialect with Dialect..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +

# 3. Update package.json
echo "📦 Updating dependencies..."
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5

# 4. Clear cache and rebuild
echo "🧹 Clearing cache..."
turbo daemon clean
rm -rf node_modules/.cache

# 5. Run type checking
echo "🔍 Running type check..."
pnpm typecheck

# 6. Run tests
echo "🧪 Running tests..."
pnpm test

echo "✅ Migration complete!"
echo ""
echo "⚠️  Please review the changes and verify all tests pass."
echo "📚 See migration guide: https://kysera.dev/docs/guides/migration-v08"
```

**Використання:**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**Примітка:** Завжди перевіряйте автоматичні зміни перед комітом!

## Наступні кроки {#next-steps}

Після успішної міграції на v0.8:

1. **Ознайомтеся з журналом змін:** [Примітки до випуску v0.8.0](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **Оновіть CI/CD:** Переконайтеся, що пайплайни розгортання використовують v0.8.x
3. **Відстежуйте потенційні проблеми:** Слідкуйте за граничними випадками у продакшені
4. **Сплануйте наступне оновлення:** версія v0.9 уже доступна — див. [Посібник із міграції v0.8 → v0.9](/uk/docs/guides/migration-v09)

## Отримання допомоги {#getting-help}

Якщо під час міграції виникнуть проблеми:

- **Документація:** Перегляньте [Довідник API](/uk/docs/api/overview)
- **GitHub Issues:** [Повідомте про помилку або поставте запитання](https://github.com/kysera-dev/kysera/issues)

## Дивіться також {#see-also}

- [Посібник із міграції v0.6 → v0.7](/uk/docs/guides/migration-v07) — попередній посібник із міграції
- [Плагін RLS](/uk/docs/plugins/rls) — документація щодо Row-Level Security
- [Dialects API](/uk/docs/api/dialects) — підтримка діалектів баз даних
- [Посібник із тестування](/uk/docs/guides/testing) — найкращі практики тестування
- [Найкращі практики](/uk/docs/guides/best-practices) — патерни для продакшену
- [Журнал змін](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) — повний журнал змін
