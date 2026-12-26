---
title: "Посібник з міграції v0.8 → v0.9"
description: "Оновлення Kysera з v0.8 до v0.9 (kysely 0.29)"
slug: "/uk/docs/guides/migration-v09"
locale: "uk"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# Посібник з міграції: v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

Версія v0.9 переводить інструментарій на **kysely 0.29**, посилює надійність шару операторів запитів
і закриває кілька прогалин із тихими збоями, виявлених під час повного аудиту кодової бази.
Більшість застосунків оновлюються без змін у коді — наведені нижче критичні зміни
є виправленням поведінки, яка вже була хибною або небезпечною.

## Вимоги {#requirements}

| Вимога | v0.8 | v0.9 |
| ----------- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

Ключові нововведення Kysely 0.29, важливі для користувачів Kysera: допоміжні засоби часу компіляції `$pickTables`/`$omitTables`,
керовані транзакції всюди, скасування запитів через `AbortSignal`, а також перенесення експортів міграцій до `'kysely/migration'`
(Kysera постачається з власним засобом виконання — для `@kysera/migrations` змінювати імпорти не потрібно).

## Критичні виправлення поведінки {#breaking-behavior-corrections}

### 1. Некоректні значення операторів тепер викидають помилку (`InvalidOperatorValueError`) {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

Раніше коректний оператор із некоректним значенням тихо **відкидав
фільтр** і повертав усю таблицю:

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

Якщо ви покладалися на стару поведінку, виправте значення оператора — воно ніколи не
фільтрувало те, що ви очікували.

### 2. `$ne` / `$nin` тепер дотримуються семантики NULL у MongoDB {#2-ne--nin-now-follow-mongodb-null-semantics}

```typescript
// Rows where age IS NULL now MATCH $ne / $nin (as in MongoDB):
await repo.find({ where: { age: { $ne: 30 } } })
// v0.8: WHERE age <> 30            (NULL rows silently dropped)
// v0.9: WHERE (age <> 30 OR age IS NULL)

// Exclude NULLs explicitly when you need SQL semantics:
await repo.find({ where: { age: { $ne: 30, $isNotNull: true } } })
// or include null in the exclusion list:
await repo.find({ where: { age: { $nin: [30, null] } } })
```

`$in: [x, null]` тепер також збігається з рядками, що містять NULL.

### 3. `$ilike` тепер переносимий {#3-ilike-is-portable}

`$ilike` компілюється у `LOWER(col) LIKE LOWER(pattern)` і працює на будь-якому
діалекті (раніше він генерував ключове слово `ILIKE` з PostgreSQL, що призводило до збою в
MySQL/SQLite/MSSQL). Користувачам PostgreSQL, яким потрібен нативний `ILIKE` (триграмні індекси),
слід використовувати DAL або сирий kysely.

### 4. `orderBy` та динамічні імена стовпців проходять валідацію {#4-orderby-and-dynamic-column-names-are-validated}

`paginate({ orderBy: 'name desc' })` раніше передавався без перевірки й тихо
неправильно сортував дані в деяких діалектах; тепер він викидає помилку. Передавайте стовпець і напрямок
окремо: `paginate({ orderBy: 'name', orderDirection: 'desc' })`.

Валідація імен стовпців більше не залежить від `NODE_ENV`: перевірки формату ідентифікаторів
виконуються завжди (вони дешеві), а сувора перевірка за білим списком виконується, коли ви надаєте
`allowedColumns`. Середовища розробки та продакшену тепер поводяться однаково.

### 5. Виправлення `withTransaction` у DAL: isolationLevel та вкладеність у межах схеми {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

Виправлено два тихих збої в `@kysera/dal`:

- `withTransaction(db, fn, { isolationLevel })` тепер справді застосовує вказаний рівень.
  Конструктори Kysely є незмінними — попередній код відкидав
  конструктор, який повертав `setIsolationLevel()`, тому кожна транзакція виконувалася з рівнем
  за замовчуванням для діалекту, хоча виглядала налаштованою.
- Контекст із прив’язкою до схеми, створений усередині транзакції
  (`createContext(ctx.db.withSchema(...), ...)`), більше не втрачає визначення транзакції:
  вкладений `withTransaction` над ним тепер коректно відкриває
  **savepoint** замість спроби запустити другу транзакцію верхнього рівня
  (kysely 0.29 відхиляє таку спробу, а одноз’єднаннєвий SQLite потрапляв у взаємне блокування).

### 6. `testWithIsolation` використовує `setIsolationLevel` із kysely {#6-testwithisolation-uses-kyselys-setisolationlevel}

`testWithIsolation` із `@kysera/testing` більше не виконує сирий запит
`SET TRANSACTION ISOLATION LEVEL` (який падав усередині активних транзакцій MySQL
і був синтаксичною помилкою в SQLite). Тепер він делегує це конструктору транзакцій
kysely з урахуванням діалекту.

## Нові можливості {#new-capabilities}

### Executor охоплює всі API похідних екземплярів (включно з kysely 0.29) {#executor-covers-every-derived-instance-api-incl-kysely-029}

Плагіни більше не губляться тихо при використанні:

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)` (раніше був доступний лише `execute`)
- керованих транзакцій `startTransaction()`, включно з похідними від savepoint
- колбеків `connection()`
- прямої форми CTE з виразом `with(name, query)` (нове в kysely 0.29)

Нативні `#private`-гетери (`db.schema`, інтроспекція) тепер працюють через
проксі — `executor.schema.createTable(...)` раніше викидав
`Cannot read private member`.

### Посилання на таблиці з псевдонімами тепер безпечні {#aliased-table-references-are-safe}

`selectFrom('users as u')` раніше ламав м’яке видалення (некоректний SQL) або —
що ще гірше — тихо пропускав фільтри плагінів, коли було задано білий список `tables:`.
Плагіни тепер отримують базове ім’я таблиці разом із `context.alias` /
`context.tableExpression`, а вбудовані плагіни кваліфікують свої умови
псевдонімом. Масивна форма cross-join застосовує плагіни до кожного елемента.

Авторам власних плагінів: кваліфікуйте умови стовпців за допомогою
`context.alias ?? context.table`.

### Рекомендаційне блокування у засобі виконання міграцій {#migration-runner-advisory-lock}

Паралельні розгортання більше не запускають міграції двічі: засіб виконання бере
`pg_try_advisory_lock` у PostgreSQL / `GET_LOCK` у MySQL на час кожного запуску
(`advisoryLock: true` за замовчуванням, `lockTimeoutMs: 60000`). Див.
[посібник із міграцій](/uk/docs/guides/migrations#concurrent-deployments-advisory-lock).

### `detectDialect` визначає реальні екземпляри SQLite/MSSQL {#detectdialect-identifies-real-sqlitemssql-instances}

Визначення тепер спирається на стиль заповнювачів параметрів (`$1` / `?` / `@1`), який
є однозначним у всіх компіляторах kysely. Реальні екземпляри SQLite
раніше визначалися як `postgres` (обидва використовують подвійні лапки для ідентифікаторів), через що
плагінам у SQLite передавалися неправильні формати часових міток.

### Виправлення адаптера MySQL (`@kysera/dialects`) {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns` обробляють ключі результатів `information_schema` у верхньому регістрі в MySQL 8
  (раніше повертали записи зі значенням `undefined`)
- `getDatabaseSize` перетворює рядки DECIMAL/BIGINT, які повертають драйвери, на
  числа (також в адаптері PostgreSQL)

## Посилення безпеки (рівень плагінів) {#security-hardening-plugin-layer}

### RLS тепер застосовує політики фільтрації до мутацій через DAL {#rls-now-enforces-filter-policies-on-dal-path-mutations}

Раніше `executor.updateTable(...)` / `executor.deleteFrom(...)` (шлях DAL)
**взагалі не отримували перевірки RLS** — контекст tenant-1 міг перезаписати або
видалити рядки tenant-2. Інструкції UPDATE та DELETE тепер отримують ті самі предикати
фільтрації, що й SELECT, додані на рівні SQL; за відсутнього контексту (та
`allowUnfilteredQueries: false`) вони не збігаються з жодним рядком.

**Обмеження INSERT:** у INSERT немає умови WHERE для звуження вибірки. Перевірки політик
на рівні значень (`allow`/`validate`) виконуються в обгортках репозиторіїв — спрямовуйте
вставки через репозиторії або використовуйте нативний RLS бази даних як страховку.

### soft-delete: методи «with deleted» більше не обходять інші плагіни {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` /
`hardDelete()` використовували сирий екземпляр Kysely, тихо обходячи **кожний**
плагін — у поєднанні з RLS це призводило до витоку рядків інших тенантів. Тепер вони використовують
локальне вимкнення (`withPluginMetadata(executor, { includeDeleted: true })` з
`@kysera/executor`): пропускається лише предикат м’якого видалення, а RLS та
інші плагіни залишаються в силі.

### soft-delete обмежує UPDATE/DELETE {#soft-delete-narrows-updatedelete}

Загальні оновлення/видалення через executor тепер містять
`deleted_at IS NULL` — м’яко видалені рядки більше не можна тихо змінити
або остаточно видалити через загальний шлях. `softDelete`/`restore`/`hardDelete`
вимикають це внутрішньо (`softDelete` залишається ідемпотентним).

### Імена CTE виключаються з перехоплення плагінами {#cte-names-are-excluded-from-plugin-interception}

`executor.with('t', qb => ...)` раніше трактував `t` як реальну таблицю —
soft-delete додавав `t.deleted_at` (некоректний SQL). Тіла CTE досі
перехоплюються, але зареєстровані імена CTE пропускаються. Форма з колбеком конструктора імені
(`with(cte => cte('name')...)`) не має статично відомого імені й не
відстежується.

### Репозиторії ORM зберігають плагіни всередині транзакцій {#orm-repositories-keep-plugins-inside-transactions}

`repo.withTransaction(trx)` на репозиторії, створеному через `createORM`, раніше
повертав репозиторій **без плагінів** — без методів м’якого видалення, без часових міток,
без записів аудиту та без перевірок RLS, причому тихо. Тепер він повторно запускає повний ланцюжок
розширення плагінів поверх транзакції, обгорнутої плагінами.

## Нагадування про рекомендований шаблон {#recommended-pattern-reminder}

`repo.transaction(fn)` передає в колбек сиру `Transaction` kysely. Виклики на
**зовнішньому** репозиторії всередині колбека залишаються прив’язаними до базового executor —
вони виходять за межі транзакції, а через суворий одноз’єднаннєвий м’ютекс у kysely 0.29
призводять до взаємного блокування в SQLite. Завжди виконуйте повторну прив’язку:

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## Зміни в пакуванні {#packaging-changes}

- `@kysera/executor` тепер є **обов’язковою** peer-залежністю для soft-delete / timestamps /
  audit / rls (усі чотири імпортують із нього значення часу виконання; встановлення без нього
  падало під час імпорту).
- `RLSPluginOptionsSchema` перенесено з головної точки входу `@kysera/rls` до
  `@kysera/rls/schema` — головна точка входу більше не імпортує `zod` напряму
  (який є необов’язковою peer-залежністю), що узгоджує її з іншими плагінами.
