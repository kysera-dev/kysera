---
title: "Timestamps"
description: "Плагин автоматического управления временными метками для Kysera"
slug: "/ru/docs/plugins/timestamps"
locale: "ru"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Плагин Timestamps {#timestamps-plugin}

Автоматически управляйте временными метками `created_at` и `updated_at` в ваших сущностях. Это **плагин уровня репозитория**: он работает путём обёртывания методов записи репозитория через `extendRepository()` и не имеет перехватчика запросов — записи, выполненные напрямую через исполнитель (executor) или через запросы DAL, **не** получают временные метки.

## Установка {#installation}

```bash
npm install @kysera/timestamps
```

## Базовое использование {#basic-usage}

### С паттерном Repository {#with-repository-pattern}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

interface Database {
  posts: { id: number; title: string; content: string; created_at: Date; updated_at: Date | null }
}

const input = z.object({ title: z.string().min(1), content: z.string() })

async function publish(db: Kysely<Database>, data: unknown) {
  const orm = await createORM(db, [timestampsPlugin()])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  // Parse client fields before the plugin adds its own timestamp columns.
  const post = await posts.create(input.parse(data))
  const updated = await posts.update(post.id, { title: 'Updated title' })
  return { createdAt: post.created_at, updatedAt: updated.updated_at }
}
```

### Записи через исполнитель и DAL НЕ получают временные метки {#executor-and-dal-writes-are-not-timestamped}

У плагина нет хука `interceptQuery` — он расширяет только репозитории. Вставка, выполненная напрямую через исполнитель (или из запроса DAL), проходит без изменений:

```typescript
import { createExecutor } from '@kysera/executor'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [timestampsPlugin()])

// NOT timestamped — the plugin never sees this query
const post = await executor
  .insertInto('posts')
  .values({ title: 'Hello World', content: 'My first post' })
  .returningAll()
  .executeTakeFirst()
// post.created_at is NULL (or whatever your schema default provides)
```

Направляйте операции записи через репозиторий, чтобы получать автоматические временные метки:

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

При записи через исполнитель или DAL задавайте значения столбцов самостоятельно либо полагайтесь на значения по умолчанию в базе данных (`DEFAULT CURRENT_TIMESTAMP`).

## Конфигурация {#configuration}

```typescript
interface TimestampsOptions {
  createdAtColumn?: string // Default: 'created_at'
  updatedAtColumn?: string // Default: 'updated_at'
  setUpdatedAtOnInsert?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getTimestamp?: () => Date | string | number
  dateFormat?: 'iso' | 'unix' | 'date' // Default: 'iso'
  primaryKeyColumn?: string // Default: 'id' (touch, touchMany, updateMany, createMany fallback)
  logger?: KyseraLogger
}
```

### Поддержка столбца первичного ключа {#primary-key-column-support}

Все методы, использующие фильтрацию по ID, учитывают параметр конфигурации `primaryKeyColumn`:

| Метод             | Использует `primaryKeyColumn`? | Примечания                                                     |
| ----------------- | ------------------------------ | -------------------------------------------------------------- |
| `create()`        | Не применимо                   | Фильтрация по ID не используется                               |
| `update()`        | Не применимо                   | Фильтрация по ID не используется                               |
| `touch(id)`       | ✅ Да                          | Использует настроенный первичный ключ                          |
| `updateMany(ids)` | ✅ Да                          | Использует настроенный первичный ключ                          |
| `touchMany(ids)`  | ✅ Да                          | Использует настроенный первичный ключ                          |
| `createMany()`    | ✅ В MySQL/MSSQL               | Резервный механизм получает вставленные строки по первичному ключу |

:::tip{title="Первичные ключи UUID"}
Для таблиц с UUID или пользовательскими первичными ключами настройте `primaryKeyColumn`:

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### Примеры конфигурации {#configuration-examples}

```typescript
// Custom column names
timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps
timestampsPlugin({
  dateFormat: 'unix',
  getTimestamp: () => Date.now()
})

// Only specific tables
timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Custom timestamp source
timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Custom primary key (affects all ID-based operations)
timestampsPlugin({
  primaryKeyColumn: 'user_id' // touch(), updateMany(), touchMany() will all use user_id
})
```

## Добавляемые методы {#added-methods}

Помимо перечисленных ниже методов, плагин прозрачно оборачивает методы базового репозитория `create()`, `update()`, `bulkCreate()` и `bulkUpdate()` (когда они присутствуют), поэтому как одиночные, так и массовые операции записи получают одинаковое автоматическое заполнение временных меток — отдельный вызов не требуется.

### Запросы по диапазону дат {#date-range-queries}

| Метод                            | Описание                             |
| -------------------------------- | ------------------------------------ |
| `findCreatedAfter(date)`         | Записи, созданные после даты         |
| `findCreatedBefore(date)`        | Записи, созданные до даты            |
| `findCreatedBetween(start, end)` | Записи, созданные в диапазоне        |
| `findUpdatedAfter(date)`         | Записи, обновлённые после даты       |

### Недавние записи {#recent-records}

| Метод                         | Описание                                           |
| ----------------------------- | -------------------------------------------------- |
| `findRecentlyCreated(limit?)` | Самые недавно созданные (по умолчанию: 10)         |
| `findRecentlyUpdated(limit?)` | Самые недавно обновлённые (по умолчанию: 10)       |

### Пакетные операции {#batch-operations}

| Метод                    | Описание                                       | Возвращает |
| ------------------------ | ---------------------------------------------- | ---------- |
| `createMany(inputs)`     | Создание с автоматическими временными метками  | `T[]`      |
| `updateMany(ids, input)` | Обновление с автоматическими временными метками| `T[]`      |
| `touchMany(ids)`         | Обновление только временных меток              | `void`     |

### Утилиты {#utilities}

| Метод                               | Описание                       | Возвращает                                 |
| ----------------------------------- | ------------------------------ | ------------------------------------------ |
| `touch(id)`                         | Обновить только `updated_at`   | `void`                                     |
| `createWithoutTimestamps(input)`    | Создать в обход плагина        | `T`                                        |
| `updateWithoutTimestamp(id, input)` | Обновить в обход плагина       | `T`                                        |
| `getTimestampColumns()`             | Получить имена столбцов        | `{ createdAt: string; updatedAt: string }` |

## Примеры использования {#usage-examples}

### Недавние записи {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Запросы по диапазону дат {#date-range-queries-1}

```typescript
// Posts from last week
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)

// Posts in date range
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')

// Recently modified posts
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Touch (отслеживание последней активности) {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### Пакетные операции {#batch-operations-1}

```typescript
// Create many with automatic timestamps
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])

// Update many - respects primaryKeyColumn configuration, returns updated records
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })

// Touch many - respects primaryKeyColumn configuration
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Обход временных меток {#bypassing-timestamps}

```typescript
// Create without automatic timestamps
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})

// Update without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

## Совместимость с базами данных {#database-compatibility}

Плагин временных меток учитывает различия между базами данных в том, как возвращаются записи после операций INSERT:

### Поддержка предложения RETURNING {#returning-clause-support}

| База данных | Поддержка RETURNING | Поведение                                                                        |
| ----------- | ------------------- | -------------------------------------------------------------------------------- |
| PostgreSQL  | ✅ Полная поддержка | Единый запрос `INSERT ... RETURNING *`                                           |
| SQLite      | ✅ 3.35+            | Единый запрос `INSERT ... RETURNING *`                                           |
| MySQL       | ❌ Не поддерживается| Построчный резервный механизм «вставка, затем выборка»                           |
| MSSQL       | ❌ Не используется  | Построчный резервный механизм «вставка, затем выборка» (плагин не использует OUTPUT) |

### Как работает резервный механизм {#how-the-fallback-works}

В диалектах без поддержки `RETURNING` (MySQL, MSSQL) метод `createMany()` переключается на вставку строк **по одной** и последующее получение каждой вставленной строки по первичному ключу:

```typescript
// PostgreSQL/SQLite: single bulk query with RETURNING
const rows = await db.insertInto('posts').values(allRows).returningAll().execute()

// MySQL/MSSQL fallback: two queries PER ROW (2N total)
for (const item of allRows) {
  const result = await db.insertInto('posts').values(item).executeTakeFirst()
  // Fetch by insertId (auto-increment PKs) or by the PK value from the input
  const row = await db
    .selectFrom('posts')
    .selectAll()
    .where('id', '=', Number(result.insertId))
    .executeTakeFirst()
}
```

**Влияние на производительность:**
- MySQL/MSSQL: `createMany()` выполняет 2 запроса на строку (вставка + выборка) — 2N сетевых обращений для N строк
- PostgreSQL/SQLite: `createMany()` выполняется как один массовый INSERT с `RETURNING`
- В высоконагруженных сценариях для MySQL/MSSQL рассмотрите использование значений по умолчанию на уровне базы данных

## Схема базы данных {#database-schema}

```sql
-- PostgreSQL
ALTER TABLE posts ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TIMESTAMP;
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);

-- MySQL
ALTER TABLE posts ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at DATETIME;

-- SQLite
ALTER TABLE posts ADD COLUMN created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TEXT;
```

## Производительность {#performance}

Плагин временных меток добавляет минимальные накладные расходы:

| Операция                       | Накладные расходы                                       |
| ------------------------------ | ------------------------------------------------------- |
| create                         | +0.1мс                                                  |
| update                         | +0.1мс                                                  |
| findRecentlyCreated            | +0.2мс                                                  |
| createMany (PostgreSQL/SQLite) | Единый массовый INSERT с RETURNING                      |
| createMany (MySQL/MSSQL)       | 2 запроса на строку (вставка + выборка по первичному ключу) |

## Валидация схемы (опционально) {#schema-validation-optional}

Конфигурацию плагина можно валидировать с помощью Zod через подпуть `/schema`:

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
Основной пакет `@kysera/timestamps` работает и без установленного Zod. Импортируйте из `/schema` только в том случае, если вам нужна валидация во время выполнения.
:::

## Лучшие практики {#best-practices}

### 1. Индексируйте столбцы временных меток {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Используйте для отслеживания активности {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Комбинируйте с другими плагинами {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

## См. также {#see-also}

- [Справочник API @kysera/timestamps](/ru/docs/api/timestamps)
- [Руководство по плагину Audit](/ru/docs/plugins/audit)
