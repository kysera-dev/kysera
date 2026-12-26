---
title: "Мітки часу"
description: "Плагін автоматичного керування мітками часу для Kysera"
slug: "/uk/docs/plugins/timestamps"
locale: "uk"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Плагін міток часу {#timestamps-plugin}

Автоматично керуйте мітками часу `created_at` та `updated_at` у ваших сутностях. Це **плагін рівня репозиторію**: він працює шляхом обгортання методів запису репозиторію через `extendRepository()` і не має перехоплювача запитів — записи, виконані безпосередньо через виконавець або через DAL-запити, **не** отримують мітки часу.

## Встановлення {#installation}

```bash
npm install @kysera/timestamps
```

## Базове використання {#basic-usage}

### Із патерном Repository {#with-repository-pattern}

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

### Записи через виконавець і DAL НЕ отримують мітки часу {#executor-and-dal-writes-are-not-timestamped}

Плагін не має хука `interceptQuery` — він лише розширює репозиторії. Вставка, виконана безпосередньо через виконавець (або з DAL-запиту), проходить без змін:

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

Спрямовуйте записи через репозиторій, щоб отримувати автоматичні мітки часу:

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

Для записів через виконавець/DAL встановлюйте стовпці самостійно або покладайтеся на значення за замовчуванням у базі даних (`DEFAULT CURRENT_TIMESTAMP`).

## Конфігурація {#configuration}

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

### Підтримка стовпця первинного ключа {#primary-key-column-support}

Усі методи, які використовують фільтрацію за ID, враховують параметр конфігурації `primaryKeyColumn`:

| Метод             | Використовує `primaryKeyColumn`? | Примітки                                           |
| ----------------- | -------------------------------- | -------------------------------------------------- |
| `create()`        | Н/Д                              | Немає фільтрації за ID                             |
| `update()`        | Н/Д                              | Немає фільтрації за ID                             |
| `touch(id)`       | ✅ Так                           | Використовує налаштований первинний ключ           |
| `updateMany(ids)` | ✅ Так                           | Використовує налаштований первинний ключ           |
| `touchMany(ids)`  | ✅ Так                           | Використовує налаштований первинний ключ           |
| `createMany()`    | ✅ У MySQL/MSSQL                 | Резервний механізм отримує вставлені рядки за первинним ключем |

:::tip{title="Первинні ключі UUID"}
Для таблиць із первинними ключами UUID або користувацькими первинними ключами налаштуйте `primaryKeyColumn`:

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### Приклади конфігурації {#configuration-examples}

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

## Додані методи {#added-methods}

Окрім наведених нижче методів, плагін прозоро обгортає методи базового репозиторію `create()`, `update()`, `bulkCreate()` та `bulkUpdate()` (коли вони наявні), тому як поодинокі, так і масові записи отримують однакове додавання міток часу — окремий виклик не потрібен.

### Запити за діапазоном дат {#date-range-queries}

| Метод                            | Опис                                   |
| -------------------------------- | -------------------------------------- |
| `findCreatedAfter(date)`         | Записи, створені після вказаної дати   |
| `findCreatedBefore(date)`        | Записи, створені до вказаної дати      |
| `findCreatedBetween(start, end)` | Записи, створені у вказаному діапазоні |
| `findUpdatedAfter(date)`         | Записи, оновлені після вказаної дати   |

### Останні записи {#recent-records}

| Метод                         | Опис                                         |
| ----------------------------- | -------------------------------------------- |
| `findRecentlyCreated(limit?)` | Найновіші створені (за замовчуванням: 10)    |
| `findRecentlyUpdated(limit?)` | Найновіші оновлені (за замовчуванням: 10)    |

### Пакетні операції {#batch-operations}

| Метод                    | Опис                                  | Повертає |
| ------------------------ | ------------------------------------- | -------- |
| `createMany(inputs)`     | Створення з автоматичними мітками часу | `T[]`   |
| `updateMany(ids, input)` | Оновлення з автоматичними мітками часу | `T[]`   |
| `touchMany(ids)`         | Оновлення лише міток часу             | `void`   |

### Утиліти {#utilities}

| Метод                               | Опис                         | Повертає                                   |
| ----------------------------------- | ---------------------------- | ------------------------------------------ |
| `touch(id)`                         | Оновити лише `updated_at`    | `void`                                     |
| `createWithoutTimestamps(input)`    | Створити в обхід плагіна     | `T`                                        |
| `updateWithoutTimestamp(id, input)` | Оновити в обхід плагіна      | `T`                                        |
| `getTimestampColumns()`             | Отримати назви стовпців      | `{ createdAt: string; updatedAt: string }` |

## Приклади використання {#usage-examples}

### Останні записи {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Запити за діапазоном дат {#date-range-queries-1}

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

### Touch (відстеження останньої активності) {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### Пакетні операції {#batch-operations-1}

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

### Обхід міток часу {#bypassing-timestamps}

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

## Сумісність із базами даних {#database-compatibility}

Плагін міток часу обробляє відмінності між базами даних у тому, як повертаються записи після операцій INSERT:

### Підтримка виразу RETURNING {#returning-clause-support}

| База даних | Підтримка RETURNING | Поведінка                                                                 |
| ---------- | ------------------- | ------------------------------------------------------------------------- |
| PostgreSQL | ✅ Повна підтримка  | Один запит `INSERT ... RETURNING *`                                       |
| SQLite     | ✅ 3.35+            | Один запит `INSERT ... RETURNING *`                                       |
| MySQL      | ❌ Не підтримується | Резервний механізм: почергова вставка рядків і подальше отримання         |
| MSSQL      | ❌ Не використовується | Резервний механізм: почергова вставка рядків і подальше отримання (плагін не використовує вираз OUTPUT) |

### Як працює резервний механізм {#how-the-fallback-works}

У діалектах без підтримки `RETURNING` (MySQL, MSSQL) метод `createMany()` переходить до вставки рядків **по одному** та отримання кожного вставленого рядка за первинним ключем:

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

**Вплив на продуктивність:**
- MySQL/MSSQL: `createMany()` виконує 2 запити на кожен рядок (вставка + отримання) — 2N мережевих звернень для N рядків
- PostgreSQL/SQLite: `createMany()` виконує один масовий INSERT із `RETURNING`
- Розгляньте використання значень за замовчуванням у базі даних для міток часу в сценаріях із високим навантаженням на MySQL/MSSQL

## Схема бази даних {#database-schema}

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

## Продуктивність {#performance}

Плагін міток часу додає мінімальні накладні витрати:

| Операція                       | Накладні витрати                                           |
| ------------------------------ | ---------------------------------------------------------- |
| create                         | +0.1 мс                                                    |
| update                         | +0.1 мс                                                    |
| findRecentlyCreated            | +0.2 мс                                                    |
| createMany (PostgreSQL/SQLite) | Один масовий INSERT із RETURNING                           |
| createMany (MySQL/MSSQL)       | 2 запити на рядок (вставка + отримання за первинним ключем) |

## Валідація схеми (необов'язково) {#schema-validation-optional}

Конфігурацію плагіна можна валідувати за допомогою Zod через підшлях `/schema`:

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
Основний пакет `@kysera/timestamps` працює без встановленого Zod. Імпортуйте з `/schema` лише тоді, коли вам потрібна валідація під час виконання.
:::

## Найкращі практики {#best-practices}

### 1. Індексуйте стовпці міток часу {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Використовуйте для відстеження активності {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Поєднуйте з іншими плагінами {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

## Дивіться також {#see-also}

- [Довідник API @kysera/timestamps](/uk/docs/api/timestamps)
- [Посібник із плагіна Audit](/uk/docs/plugins/audit)
