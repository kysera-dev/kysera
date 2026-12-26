---
title: "Руководство по миграции с v0.7 на v0.8"
description: "Обновление с Kysera v0.7 до v0.8"
slug: "/ru/docs/guides/migration-v08"
locale: "ru"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# Руководство по миграции: v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

В этом руководстве описан переход с Kysera v0.7 на v0.8 — **крупный релиз очистки кодовой базы**, в котором удалены устаревшие API и стандартизированы соглашения об именовании во всех пакетах.

## Обзор {#overview}

**Версия 0.8** — это релиз с критическими изменениями, сосредоточенный на следующем:

- **Безопасный по умолчанию RLS** — для повышения безопасности `requireContext` теперь по умолчанию имеет значение `true`
- **Удаление устаревших API** — все устаревшие опции и псевдонимы типов из v0.7 теперь удалены
- **Стандартизированное именование** — единообразное использование типа `Dialect` во всех пакетах
- **Более чистый публичный API** — упрощённые импорты и меньше устаревших экспортов

:::warning{title="Критические изменения"}
В v0.8 удалены все устаревшие API из v0.7. Если вы ещё не отказались от устаревших API, **сначала изучите руководство по миграции на v0.7**, а затем следуйте этому руководству, чтобы завершить обновление до v0.8.
:::

## Что изменилось в v0.8 {#whats-changed-in-v08}

### 1. Кодирование курсоров теперь лениво подгружает криптографию {#1-cursor-encoding-now-lazy-loads-crypto}

Кодирование курсоров внутри `paginateCursor` и `paginateCursorSimple` теперь лениво загружает механизмы безопасности курсора, поэтому `node:crypto` подключается только тогда, когда подпись или шифрование курсора действительно используются. Это сохраняет кросс-рантаймовую совместимость (Node.js, Bun, Deno) для проектов, которым не нужны подписанные курсоры.

Изменения в местах вызова не требуются: обе функции пагинации уже были асинхронными, а курсоры остаются непрозрачными строками, передаваемыми через `pagination.nextCursor` и опцию `cursor`. (`encodeCursor`/`decodeCursor` — внутренние вспомогательные функции, они никогда не были публичными экспортами `@kysera/core`.)

### 2. Криптография курсоров доступна через подпуть экспорта {#2-cursor-crypto-available-as-subpath-export}

Функции подписи и шифрования курсоров теперь доступны через отдельный подпуть экспорта, чтобы не подключать `node:crypto` для пользователей, которым это не нужно:

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

Тип `CursorSecurityOptions` по-прежнему реэкспортируется из основной точки входа `@kysera/core`.

### 3. Плагин RLS: `requireContext` теперь по умолчанию равен `true` {#3-rls-plugin-requirecontext-now-defaults-to-true}

**Влияние:** это улучшение безопасности.

Для повышения безопасности плагин RLS теперь требует наличие контекста по умолчанию. Ранее запросы без контекста RLS выполнялись без фильтрации, что могло привести к случайной утечке данных в мультитенантных приложениях.

**Влияние:** если в вашем приложении есть ветки кода, которые выполняются без контекста RLS (например, фоновые задачи, системные операции), вы должны сделать одно из двух:
- Обернуть их в `rlsContext.asSystemAsync()` (рекомендуется)
- Или явно указать `requireContext: false` в опциях плагина

### 4. Плагин RLS: удалена опция `skipTables` {#4-rls-plugin-skiptables-option-removed}

Устаревшая опция `skipTables` в плагине RLS полностью удалена. Эта опция была объявлена устаревшей в v0.7.x в пользу более понятной опции `excludeTables`.

**Влияние:** если вы всё ещё используете `skipTables`, ваш код перестанет работать в v0.8.

### 5. Удалён псевдоним типа `DatabaseDialect` {#5-databasedialect-type-alias-removed}

Псевдоним типа `DatabaseDialect` был удалён из нескольких пакетов:
- `@kysera/dialects`
- `@kysera/testing`
- Других пакетов, которые его реэкспортировали

**Влияние:** если вы импортируете `DatabaseDialect` вместо `Dialect`, TypeScript сообщит об ошибках.

### 6. Более чистые экспорты пакетов {#6-cleaner-package-exports}

В v0.8 удалены устаревшие реэкспорты и стандартизирован публичный API во всех пакетах.

**Влияние:** некоторые недокументированные или внутренние импорты могут больше не работать.

## Критические изменения {#breaking-changes}

:::danger{title="Требуется действие"}
Все устаревшие API из v0.7 были удалены. Необходимо обновить код перед переходом на v0.8.
:::

### 3. Плагин RLS: `requireContext` теперь по умолчанию равен `true` {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**Что изменилось:**
Опция `requireContext` теперь по умолчанию равна `true` вместо `false`. Это улучшение безопасности, предотвращающее случайные утечки данных.

**До (v0.7.x — разрешающее значение по умолчанию):**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**После (v0.8.0 — безопасное значение по умолчанию):**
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

**Шаги миграции:**
1. Найдите ветки кода, в которых не задан контекст RLS (фоновые задачи, cron-задания, системные операции)
2. Оберните их в `rlsContext.asSystemAsync()` для явного привилегированного доступа
3. Или задайте `requireContext: false`, если вам нужно прежнее поведение (не рекомендуется)

### 4. Плагин RLS: удалена опция `skipTables` {#4-rls-plugin-skiptables-removed}

**Что изменилось:**
Опция `skipTables` больше недоступна в конфигурации плагина RLS.

**До (v0.7.x с предупреждением об устаревании):**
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

**После (v0.8.0):**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**Шаги миграции:**
1. Найдите все вхождения `skipTables` в вашей кодовой базе
2. Переименуйте их в `excludeTables` (функциональность идентична)
3. Других изменений не требуется — опции работают одинаково

**Шаблон поиска:**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. Удалён псевдоним типа `DatabaseDialect` {#5-databasedialect-type-alias-removed-1}

**Что изменилось:**
Псевдоним типа `DatabaseDialect` был удалён. Вместо него используйте `Dialect` из `@kysera/core`.

**До (v0.7.x с уведомлением об устаревании):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**После (v0.8.0):**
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

**Шаги миграции:**
1. Найдите все импорты `DatabaseDialect`
2. Замените на `Dialect` из того же пакета (теперь он реэкспортируется из `@kysera/core`)
3. Или при желании импортируйте напрямую из `@kysera/core`

**Шаблон миграции TypeScript:**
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

**Шаблон поиска:**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## Шаги миграции {#migration-steps}

### Шаг 1: Проверьте устаревшие API из v0.7 {#step-1-review-v07-deprecations}

Перед обновлением до v0.8 убедитесь, что вы отказались от всех устаревших API из v0.7:

**Проверьте наличие устаревших API:**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

Если вы найдёте какие-либо вхождения, выполните шаги миграции из раздела **Критические изменения** выше.

### Шаг 2: Обновите зависимости {#step-2-update-dependencies}

Обновите все пакеты Kysera до v0.8.x:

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

**Peer-зависимости:**
Убедитесь, что peer-зависимости актуальны:

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### Шаг 3: Обновите конфигурацию плагина RLS {#step-3-update-rls-plugin-configuration}

Замените все опции `skipTables` на `excludeTables`:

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

**После (v0.8.0):**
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

**Автоматическая миграция:**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### Шаг 4: Обновите импорты типов {#step-4-update-type-imports}

Замените `DatabaseDialect` на `Dialect`:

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

**После (v0.8.0):**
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

**Или импортируйте напрямую из @kysera/core:**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**Автоматическая миграция:**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### Шаг 5: Запустите проверку типов {#step-5-run-type-checking}

После обновления импортов и опций убедитесь в отсутствии ошибок типов:

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**Частые ошибки типов:**

1. **Отсутствует excludeTables:**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **Исправление:** замените `skipTables` на `excludeTables`

2. **Неизвестный тип DatabaseDialect:**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **Исправление:** импортируйте `Dialect` вместо него

### Шаг 6: Обновите тесты {#step-6-update-tests}

Если ваши тесты ссылаются на устаревшие API, обновите их:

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

**После (v0.8.0):**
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

### Шаг 7: Запустите полный набор тестов {#step-7-run-full-test-suite}

Убедитесь, что все тесты проходят на v0.8:

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### Шаг 8: Обновите документацию (если применимо) {#step-8-update-documentation-if-applicable}

Если вы поддерживаете внутреннюю документацию или примеры кода:

1. Обновите все ссылки с `skipTables` на `excludeTables`
2. Обновите все ссылки с `DatabaseDialect` на `Dialect`
3. Обновите номера версий в примерах на v0.8.x

## Полный пример миграции {#complete-migration-example}

Ниже приведён полный пример, показывающий все изменения вместе:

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

**После (v0.8.0):**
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

## Сводка критических изменений {#breaking-changes-summary}

Полный список критических изменений в v0.8.0:

### @kysera/core {#kyseracore}

| Изменение                          | Предыдущее поведение          | Новое поведение                                      |
| ---------------------------------- | ----------------------------- | ---------------------------------------------------- |
| Внутреннее кодирование курсоров    | Криптография грузилась сразу  | Ленивая загрузка криптографии (публичный API не изменён) |
| Подпуть криптографии курсоров      | Недоступен                    | Доступен через `@kysera/core/cursor-crypto`          |

### @kysera/rls {#kyserarls}

| Изменение                        | Предыдущее поведение           | Новое поведение                                   |
| -------------------------------- | ------------------------------ | ------------------------------------------------- |
| Значение `requireContext`        | `false` (разрешающее)          | `true` (безопасное по умолчанию)                  |
| Опция `skipTables`               | Устарела, но была доступна     | **Удалена** — используйте `excludeTables`         |

### Псевдонимы типов {#type-aliases}

| Удалённый тип       | Замена      | Пакет                |
| ------------------- | ----------- | -------------------- |
| `DatabaseDialect`   | `Dialect`   | `@kysera/dialects`   |
| `DatabaseDialect`   | `Dialect`   | `@kysera/testing`    |

**Примечание:** `Dialect` экспортируется из `@kysera/core` и для удобства реэкспортируется пакетами `@kysera/dialects` и `@kysera/testing`.

## Устранение неполадок {#troubleshooting}

### Проблема: "RLSContextError: RLS context required" {#issue-rlscontexterror-rls-context-required}

**Полная ошибка:**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**Причина:** выполнение запросов без контекста RLS после обновления до v0.8.0 (где по умолчанию используется `requireContext: true`).

**Решения:**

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

**Полная ошибка:**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**Причина:** использование удалённой опции `skipTables`.

**Решение:** замените на `excludeTables`:

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### Проблема: "Cannot find name 'DatabaseDialect'" {#issue-cannot-find-name-databasedialect}

**Полная ошибка:**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**Причина:** импорт удалённого типа `DatabaseDialect`.

**Решение:** импортируйте `Dialect` вместо него:

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### Проблема: ошибка сборки после обновления {#issue-build-fails-after-upgrade}

**Причина:** устаревшие определения типов или кэшированные сборки.

**Решение:** очистите кэши и пересоберите проект:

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

### Проблема: тесты падают после миграции {#issue-tests-fail-after-migration}

**Причина:** тестовые утилиты или моки используют устаревшие API.

**Решение:** найдите устаревшие API в файлах тестов:

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

Затем обновите их согласно шагам миграции выше.

### Проблема: сторонние плагины не работают {#issue-third-party-plugins-dont-work}

**Причина:** сторонние плагины всё ещё могут использовать устаревшие API.

**Решение:**
1. Проверьте, есть ли у плагина версия, совместимая с v0.8
2. Свяжитесь с автором плагина, чтобы он обновил его под v0.8
3. Если плагин больше не поддерживается, рассмотрите возможность сделать форк и обновить его самостоятельно

**Временное решение:**
Оставайтесь на v0.7.x, пока плагины не будут обновлены, или перейдите на официальные плагины Kysera.
## Чек-лист миграции {#migration-checklist}

Используйте этот чек-лист, чтобы убедиться, что миграция выполнена полностью:

- [ ] **Обновите package.json** — все пакеты Kysera до версии ^0.8.0
- [ ] **Настройте контекст RLS** — убедитесь, что все запросы выполняются внутри `rlsContext.runAsync()`, или используйте `asSystemAsync()` для системных операций
- [ ] **Замените skipTables** — все вхождения заменены на `excludeTables`
- [ ] **Замените DatabaseDialect** — все вхождения заменены на `Dialect`
- [ ] **Обновите импорты** — импортируйте `Dialect` из правильного пакета
- [ ] **Запустите проверку типов** — ошибки TypeScript отсутствуют
- [ ] **Обновите тесты** — все тестовые файлы перенесены (проверьте наличие RLSContextError в тестах)
- [ ] **Запустите набор тестов** — все тесты проходят успешно
- [ ] **Обновите документацию** — внутренняя документация обновлена (если применимо)
- [ ] **Изучите список изменений** — проверьте изменения, специфичные для отдельных пакетов

## Скрипт автоматической миграции {#automated-migration-script}

Используйте этот bash-скрипт для автоматизации большей части миграции:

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

**Использование:**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**Примечание:** всегда проверяйте автоматические изменения перед коммитом!

## Следующие шаги {#next-steps}

После успешной миграции на v0.8:

1. **Изучите список изменений:** [Примечания к релизу v0.8.0](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **Обновите CI/CD:** убедитесь, что пайплайны развёртывания используют v0.8.x
3. **Отслеживайте проблемы:** следите за граничными случаями в продакшене
4. **Спланируйте следующее обновление:** уже доступна версия v0.9 — см. [Руководство по миграции v0.8 → v0.9](/ru/docs/guides/migration-v09)

## Получение помощи {#getting-help}

Если вы столкнулись с проблемами во время миграции:

- **Документация:** обратитесь к [Справочнику API](/ru/docs/api/overview)
- **GitHub Issues:** [Сообщите об ошибке или задайте вопрос](https://github.com/kysera-dev/kysera/issues)

## Смотрите также {#see-also}

- [Руководство по миграции v0.6 → v0.7](/ru/docs/guides/migration-v07) — предыдущее руководство по миграции
- [Плагин RLS](/ru/docs/plugins/rls) — документация по Row-Level Security
- [Dialects API](/ru/docs/api/dialects) — поддержка диалектов баз данных
- [Руководство по тестированию](/ru/docs/guides/testing) — лучшие практики тестирования
- [Лучшие практики](/ru/docs/guides/best-practices) — паттерны для продакшена
- [Список изменений](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) — полный список изменений
