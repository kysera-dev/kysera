---
title: "Руководство по миграции v0.8 → v0.9"
description: "Обновление с Kysera v0.8 до v0.9 (kysely 0.29)"
slug: "/ru/docs/guides/migration-v09"
locale: "ru"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# Руководство по миграции: v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

Версия v0.9 переводит набор инструментов на **kysely 0.29**, усиливает слой операторов запросов и закрывает несколько проблем с тихими сбоями, обнаруженных в ходе полного аудита кодовой базы. Большинство приложений обновляются без изменения кода — перечисленные ниже критические изменения исправляют поведение, которое уже было некорректным или небезопасным.

## Требования {#requirements}

| Требование | v0.8 | v0.9 |
| ----------- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

Ключевые изменения в Kysely 0.29, важные для пользователей Kysera: вспомогательные типы времени компиляции `$pickTables`/`$omitTables`, управляемые транзакции во всех контекстах, отмена запросов через `AbortSignal`, а также перенос экспортов миграций в `'kysely/migration'` (Kysera поставляет собственный исполнитель миграций, поэтому менять импорты для `@kysera/migrations` не требуется).

## Критические исправления поведения {#breaking-behavior-corrections}

### 1. Некорректные значения операторов теперь выбрасывают исключение (`InvalidOperatorValueError`) {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

Ранее допустимый оператор с некорректным значением молча **отбрасывал фильтр** и возвращал всю таблицу:

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

Если вы полагались на прежнее поведение, исправьте значение оператора — на самом деле он никогда не фильтровал данные так, как вы ожидали.

### 2. `$ne` / `$nin` теперь следуют семантике NULL в MongoDB {#2-ne--nin-now-follow-mongodb-null-semantics}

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

`$in: [x, null]` теперь также находит строки со значением NULL.

### 3. `$ilike` стал переносимым {#3-ilike-is-portable}

`$ilike` компилируется в `LOWER(col) LIKE LOWER(pattern)` и работает во всех диалектах (ранее генерировалось ключевое слово `ILIKE` из PostgreSQL, что приводило к сбою в MySQL/SQLite/MSSQL). Пользователям PostgreSQL, которым нужен нативный `ILIKE` (например, для триграммных индексов), следует использовать DAL или чистый kysely.

### 4. `orderBy` и динамические имена столбцов теперь валидируются {#4-orderby-and-dynamic-column-names-are-validated}

Вызов `paginate({ orderBy: 'name desc' })` раньше пропускался без проверки и в некоторых диалектах молча сортировал данные неправильно; теперь он выбрасывает ошибку. Передавайте столбец и направление отдельно: `paginate({ orderBy: 'name', orderDirection: 'desc' })`.

Проверка имён столбцов больше не зависит от `NODE_ENV`: проверка формата идентификатора выполняется всегда (она недорогая), а строгая проверка по белому списку выполняется, когда вы передаёте `allowedColumns`. Теперь окружения разработки и продакшена ведут себя одинаково.

### 5. Исправления `withTransaction` в DAL: isolationLevel и вложенность с учётом схемы {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

В `@kysera/dal` исправлены два тихих сбоя:

- `withTransaction(db, fn, { isolationLevel })` теперь действительно применяет указанный уровень изоляции. Построители Kysely неизменяемы — предыдущий код отбрасывал построитель, возвращаемый методом `setIsolationLevel()`, из-за чего каждая транзакция выполнялась с уровнем по умолчанию для диалекта, хотя выглядела настроенной.
- Контекст с привязкой к схеме, созданный внутри транзакции (`createContext(ctx.db.withSchema(...), ...)`), больше не теряет признак активной транзакции: вложенный `withTransaction` поверх него теперь корректно открывает **точку сохранения (savepoint)** вместо попытки запустить вторую транзакцию верхнего уровня (kysely 0.29 отклоняет такие попытки, а однопоточный SQLite зависал в взаимной блокировке).

### 6. `testWithIsolation` использует `setIsolationLevel` из kysely {#6-testwithisolation-uses-kyselys-setisolationlevel}

Функция `testWithIsolation` из `@kysera/testing` больше не отправляет сырой SQL-запрос `SET TRANSACTION ISOLATION LEVEL` (который завершался ошибкой внутри активных транзакций MySQL и вызывал синтаксическую ошибку в SQLite). Теперь она делегирует настройку построителю транзакций kysely, учитывающему особенности диалекта.

## Новые возможности {#new-capabilities}

### Исполнитель охватывает все API производных экземпляров (включая kysely 0.29) {#executor-covers-every-derived-instance-api-incl-kysely-029}

Плагины больше не теряются незаметно при вызове:

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)` (ранее был доступен только `execute`)
- управляемых транзакций `startTransaction()`, включая производные от точек сохранения
- обратных вызовов `connection()`
- прямой формы CTE `with(name, query)` (нововведение в kysely 0.29)

Нативные `#private`-геттеры (`db.schema`, интроспекция) теперь работают через прокси — ранее вызов `executor.schema.createTable(...)` выбрасывал ошибку `Cannot read private member`.

### Ссылки на таблицы с псевдонимами стали безопасными {#aliased-table-references-are-safe}

Запрос `selectFrom('users as u')` ранее вызывал сбой в soft-delete (некорректный SQL) или — что ещё хуже — молча пропускал фильтры плагинов, если был задан белый список `tables:`. Теперь плагины получают базовое имя таблицы вместе с `context.alias` / `context.tableExpression`, а встроенные плагины уточняют свои условия с помощью псевдонима. Массивная форма cross-join применяет плагины к каждой записи отдельно.

Авторам пользовательских плагинов: уточняйте условия на столбцы через `context.alias ?? context.table`.

### Рекомендательная блокировка в исполнителе миграций {#migration-runner-advisory-lock}

Параллельные развёртывания больше не запускают миграции дважды: перед каждым запуском исполнитель устанавливает блокировку `pg_try_advisory_lock` в PostgreSQL или `GET_LOCK` в MySQL (`advisoryLock: true` по умолчанию, `lockTimeoutMs: 60000`). Подробнее см. в [руководстве по миграциям](/ru/docs/guides/migrations#concurrent-deployments-advisory-lock).

### `detectDialect` корректно определяет реальные экземпляры SQLite и MSSQL {#detectdialect-identifies-real-sqlitemssql-instances}

Определение диалекта теперь опирается на стиль заполнителей параметров (`$1` / `?` / `@1`), который однозначно различается в компиляторах kysely. Ранее реальные экземпляры SQLite определялись как `postgres` (оба используют двойные кавычки для идентификаторов), из-за чего плагины в SQLite получали неверные форматы временных меток.

### Исправления адаптера MySQL (`@kysera/dialects`) {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns` теперь корректно обрабатывают ключи результата `information_schema` в верхнем регистре в MySQL 8 (ранее возвращались записи `undefined`)
- `getDatabaseSize` преобразует строки DECIMAL/BIGINT, возвращаемые драйверами, в числа (также исправлено в адаптере PostgreSQL)

## Усиление безопасности (слой плагинов) {#security-hardening-plugin-layer}

### RLS теперь применяет политики фильтрации к мутациям через DAL {#rls-now-enforces-filter-policies-on-dal-path-mutations}

Ранее вызовы `executor.updateTable(...)` / `executor.deleteFrom(...)` (путь DAL) **вообще не проходили проверку RLS** — контекст арендатора 1 мог перезаписать или удалить строки арендатора 2. Теперь к операторам UPDATE и DELETE на уровне SQL добавляются те же предикаты фильтрации, что и к SELECT; при отсутствии контекста (и `allowUnfilteredQueries: false`) они не затрагивают ни одной строки.

**Ограничение INSERT:** у оператора INSERT нет предложения WHERE для сужения выборки. Проверки политик на уровне значений (`allow`/`validate`) выполняются в обёртках репозиториев — направляйте вставки через репозитории или используйте встроенный RLS базы данных в качестве дополнительной защиты.

### soft-delete: методы «с удалёнными» больше не обходят другие плагины {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

Методы `findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` / `hardDelete()` использовали сырой экземпляр Kysely, молча обходя **все** плагины — в сочетании с RLS это приводило к утечке строк других арендаторов. Теперь они используют локальное отключение (`withPluginMetadata(executor, { includeDeleted: true })` из `@kysera/executor`): пропускается только предикат мягкого удаления, а RLS и остальные плагины продолжают действовать.

### soft-delete ограничивает UPDATE/DELETE {#soft-delete-narrows-updatedelete}

Обычные операции обновления и удаления через исполнитель теперь содержат условие `deleted_at IS NULL` — мягко удалённые строки больше нельзя незаметно изменить или физически удалить через общий путь. Методы `softDelete`/`restore`/`hardDelete` отключают это ограничение внутренне (`softDelete` остаётся идемпотентным).

### Имена CTE исключены из перехвата плагинами {#cte-names-are-excluded-from-plugin-interception}

Вызов `executor.with('t', qb => ...)` ранее рассматривал `t` как реальную таблицу — soft-delete добавлял `t.deleted_at` (некорректный SQL). Тела CTE по-прежнему перехватываются, а зарегистрированные имена CTE пропускаются. Форма с функцией-конструктором имени (`with(cte => cte('name')...)`) не имеет статически известного имени и не отслеживается.

### ORM-репозитории сохраняют плагины внутри транзакций {#orm-repositories-keep-plugins-inside-transactions}

Вызов `repo.withTransaction(trx)` у репозитория, созданного через `createORM`, раньше возвращал репозиторий **без плагинов** — без методов soft-delete, временных меток, записей аудита и проверок RLS, причём без каких-либо предупреждений. Теперь он повторно запускает всю цепочку расширений плагинов поверх транзакции, обёрнутой в плагины.

## Напоминание о рекомендуемом паттерне {#recommended-pattern-reminder}

`repo.transaction(fn)` передаёт в коллбэк сырой объект `Transaction` из kysely. Обращения к **внешнему** репозиторию внутри коллбэка остаются привязанными к базовому исполнителю — они выходят за пределы транзакции, а из-за строгого однопоточного мьютекса в kysely 0.29 в SQLite это приводит к взаимной блокировке. Всегда перепривязывайте репозиторий:

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## Изменения в пакетах {#packaging-changes}

- `@kysera/executor` теперь является **обязательной** peer-зависимостью для soft-delete / timestamps / audit / rls (все четыре пакета импортируют из него значения времени выполнения; установка без него завершалась ошибкой при импорте).
- `RLSPluginOptionsSchema` перенесена из основной точки входа `@kysera/rls` в `@kysera/rls/schema` — основная точка входа больше не выполняет жёсткий импорт `zod` (который является необязательной peer-зависимостью), как и в остальных плагинах.
