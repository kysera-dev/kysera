---
title: "Rozwiązywanie problemów i FAQ"
description: "Typowe problemy, rozwiązania oraz najczęściej zadawane pytania dotyczące Kysera"
slug: "/pl/docs/guides/troubleshooting"
locale: "pl"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# Rozwiązywanie problemów i FAQ {#troubleshooting-faq}

Ten przewodnik opisuje typowe problemy, na które możesz natrafić podczas korzystania z Kysera, oraz przedstawia rozwiązania i obejścia.

## Rozwiązywanie problemów {#troubleshooting}

### Częste błędy {#common-errors}

#### "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**Przyczyna:** Microsoft SQL Server wymaga klauzuli `ORDER BY` przy używaniu paginacji offsetowej.

**Rozwiązanie:** Zawsze dodawaj `.orderBy()` przed wywołaniem metod paginacji:

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

Podczas korzystania z funkcji pomocniczych do paginacji:

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### Błędy "Invalid pagination cursor" {#invalid-pagination-cursor-errors}

**Przyczyna:** Kursor pochodzi z innego zapytania albo został uszkodzony lub zmodyfikowany.

**Rozwiązanie:** Upewnij się, że kursor odpowiada kolumnom określonym w `orderBy`:

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**Ważne:** Kursory są przypisane do konkretnego zapytania i nie można ich ponownie używać w różnych zapytaniach ani przy innej kolejności kolumn.

---

#### "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**Przyczyna:** Brakująca zależność. Pakiet executora jest wymagany do obsługi wtyczek.

**Rozwiązanie:** Zainstaluj pakiet executora:

```bash
pnpm add @kysera/executor
```

Upewnij się, że wszystkie pakiety są zaktualizowane:

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### Wtyczka nie przechwytuje zapytań {#plugin-not-intercepting-queries}

**Przyczyna:** Używanie surowej instancji Kysely zamiast executora.

**Rozwiązanie:** Utwórz executor ze swoimi wtyczkami i używaj go:

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

Dla wzorca Repository:

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

Dla wzorca DAL:

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### Błędy typów w kodzie specyficznym dla dialektu {#type-errors-with-dialect-specific-code}

**Przyczyna:** Obsługa wartości logicznych i typów danych różni się w zależności od bazy danych.

**Rozwiązanie:** Używaj wartości lub funkcji pomocniczych specyficznych dla dialektu:

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### Przekroczenie limitu czasu połączenia z MSSQL {#connection-timeout-with-mssql}

**Przyczyna:** Baza danych nie istnieje, ciąg połączenia jest nieprawidłowy lub występują problemy z siecią.

**Rozwiązanie:** Zweryfikuj konfigurację Tedious oraz sprawdź, czy baza danych istnieje:

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

Utwórz bazę danych, jeśli nie istnieje:

```sql
CREATE DATABASE kysera_test;
```

---

### Problemy z wydajnością {#performance-issues}

#### Powolna paginacja offsetowa dla dużych zbiorów danych {#slow-offset-pagination-on-large-datasets}

**Problem:** Paginacja offsetowa zwalnia wraz ze wzrostem offsetu, ponieważ baza danych musi przeskanować i pominąć wiersze.

**Rozwiązanie:** W przypadku dużych zbiorów danych używaj paginacji opartej na kursorze:

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**Benchmark:** Paginacja kursorowa utrzymuje czas zapytania na poziomie ~1–2 ms niezależnie od pozycji, podczas gdy paginacja offsetowa przy dużych offsetach może zdegradować się do ponad 100 ms.

---

#### Problemy z pamięcią przy dużych zestawach wyników {#memory-issues-with-large-result-sets}

**Problem:** Ładowanie tysięcy wierszy do pamięci powoduje błędy braku pamięci (out-of-memory).

**Rozwiązanie:** Użyj natywnego strumieniowania Kysely lub ogranicz rozmiar stron:

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**Uwaga:** Kysera nie udostępnia osobnego narzędzia `executeStream`. Do strumieniowania dużych zbiorów danych używaj bezpośrednio wbudowanej w Kysely metody `.stream()`.

---

#### Powolne zapytania z wtyczkami {#slow-queries-with-plugins}

**Problem:** Wiele połączonych wtyczek spowalnia zapytania.

**Rozwiązanie:** Kolejność wykonywania wtyczek jest ustalana przez `priority` (wyższy priorytet działa pierwszy: RLS 1000 → soft-delete 500 → timestamps 100 → audit 50) — kolejność elementów w przekazywanej tablicy nie ma znaczenia. Zoptymalizuj działanie poprzez:

1. Zastosowanie indeksów bazodanowych na kolumnach filtrowanych przez wtyczki
2. Profilowanie za pomocą `withDebug` z pakietu `@kysera/debug`

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## FAQ {#faq}

### Pytania ogólne {#general-questions}

#### P: Czy mogę używać Kysera bez executora? {#q-can-i-use-kysera-without-the-executor}

**O:** Tak, ale wtyczki nie będą przechwytywać zapytań. Podstawowe narzędzia (paginacja, parsowanie błędów, logowanie) działają z surowym Kysely:

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

Aby korzystać z pełnej funkcjonalności wtyczek (soft-delete, RLS, audyt itp.), użyj `createExecutor()`.

---

#### P: Które bazy danych są obsługiwane? {#q-which-databases-are-supported}

**O:** Kysera obsługuje wszystkie bazy danych wspierane przez Kysely:

| Baza danych        | Przetestowano | Uwagi                                    |
| ------------------ | ------------- | ---------------------------------------- |
| PostgreSQL         | ✅            | Główny cel rozwojowy                     |
| MySQL              | ✅            | Pełne wsparcie                           |
| SQLite             | ✅            | Wartości logiczne używają 1/0            |
| MSSQL (SQL Server) | ✅            | Wymaga ORDER BY dla OFFSET               |
| PlanetScale        | ⚠️            | Zgodna z MySQL                           |
| CockroachDB        | ⚠️            | Zgodna z PostgreSQL                      |
| Oracle             | ❓            | Nieprzetestowana, powinna działać przez Kysely |

---

#### P: Jak obsługiwać różne typy logiczne (boolean) w różnych bazach danych? {#q-how-do-i-handle-different-boolean-types-across-databases}

**O:** Używaj wartości specyficznych dla dialektu lub utwórz funkcje abstrakcyjne:

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### P: Czy mogę używać wielu wtyczek jednocześnie? {#q-can-i-use-multiple-plugins-together}

**O:** Tak, przekaż tablicę do `createExecutor()`:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

Zwróć uwagę, że `timestampsPlugin` oraz `auditPlugin` działają wyłącznie przez `extendRepository` — nie robią nic przy bezpośrednich zapytaniach executora ani DAL. Aby uzyskać automatyczne znaczniki czasu i logowanie audytowe, użyj `createORM()` oraz repozytoriów utworzonych przez `orm.createRepository()`.

Kolejność w tablicy nie ma znaczenia: kolejność wykonywania jest wyznaczana na podstawie `priority` każdej wtyczki (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50).

---

#### P: Jak uruchamiać testy na wielu bazach danych? {#q-how-do-i-run-tests-against-multiple-databases}

Uruchom poniższe polecenia w katalogu głównym sklonowanego repozytorium Kysera, mając lokalny silnik Docker oraz Compose. Podgląd wyświetla kroki bez łączenia się z Dockerem.

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

Skrypt `test:docker` wywołuje `xec test-docker`. Uruchamia on tymczasowy projekt PostgreSQL i MySQL, czeka na ich gotowość, wykonuje zserializowany zestaw testów, a następnie sprząta zasoby. Opcja `--mssql` dodaje eksperymentalny SQL Server.
Szczegóły znajdziesz w sekcji [Konfiguracja Dockera](/pl/docs/guides/multi-database#docker-setup).

W przypadku istniejących dedykowanych usług testowych najpierw ustaw ich hosty i porty.
Użyj `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db`,
aby wybrać PostgreSQL i wyłączyć wykrywanie pozostałych usług sieciowych.
Nieustawiona flaga może wyzwolić lokalne skanowanie portów.

W osobnym zestawie testów aplikacji używaj jawnych flag opt-in dla każdej usługi.

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### P: Jaki jest maksymalny rozmiar strony? {#q-whats-the-maximum-page-size}

**O:** Maksimum to **10 000 elementów na stronę**. Wyższe limity są wewnętrznie przycinane — limit jest prywatny dla modułu, więc nie można go zaimportować ani skonfigurować:

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**Dlaczego istnieje ten limit?**

- Zapobiega przypadkowym problemom z pamięcią
- Chroni bazę danych przed kosztownymi zapytaniami
- Zachęca do stosowania paginacji kursorowej dla dużych zbiorów danych

**Aby go obejść (niezalecane):**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Pytania dotyczące Repository i DAL {#repository--dal-questions}

#### P: Czy powinienem używać Repository czy DAL? {#q-should-i-use-repository-or-dal}

**O:** Używaj obu razem (wzorzec CQRS-lite):

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**Używaj Repository, gdy:**
- Wykonujesz operacje CRUD
- Potrzebna jest walidacja Zod
- Potrzebujesz bezpiecznych typowo mutacji
- Pracujesz z pojedynczymi encjami

**Używaj DAL, gdy:**
- Tworzysz złożone złączenia (joins)
- Wykonujesz agregacje
- Piszesz niestandardowe zapytania
- Wykonujesz operacje tylko do odczytu

---

#### P: Jak współdzielić wtyczki między Repository i DAL? {#q-how-do-i-share-plugins-between-repository-and-dal}

**O:** Executor umożliwia współdzielenie wtyczek:

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### P: Czy mogę wyłączyć wtyczki dla konkretnych zapytań? {#q-can-i-disable-plugins-for-specific-queries}

**O:** Tak — omiń wszystkie wtyczki, używając surowej instancji Kysely, albo wyłącz zachowanie pojedynczej wtyczki za pomocą metadanych na poziomie zapytania:

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

Alternatywnie użyj metadanych wtyczki dla konkretnego zapytania — soft-delete pomija swój filtr, gdy ustawione jest `includeDeleted`:

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### Pytania dotyczące wtyczek {#plugin-questions}

#### P: Jak tworzyć własne wtyczki? {#q-how-do-i-create-custom-plugins}

**O:** Zaimplementuj interfejs `Plugin` z pakietu `@kysera/executor`:

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

Wtyczki Kysera przechwytują **konstruktory zapytań** (`interceptQuery`), a nie drzewa AST zapytań. Hook `transformQuery` należy do własnego API `KyselyPlugin` w Kysely — jeśli potrzebujesz transformacji na poziomie AST, napisz wtyczkę Kysely i podłącz ją przez `db.withPlugin()`.

Zobacz przykłady w istniejących wtyczkach:
- `@kysera/soft-delete` - Proste wstrzykiwanie klauzuli WHERE
- `@kysera/rls` - Filtrowanie oparte na najemcy (tenant-based)
- `@kysera/audit` - Metody rozszerzające repozytorium (logowanie audytowe + przywracanie)

---

#### P: Czy wtyczki działają z transakcjami? {#q-do-plugins-work-with-transactions}

**O:** Tak, wtyczki są zachowywane w transakcjach:

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

Dla Repository:

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## Dodatkowe zasoby {#additional-resources}

- [Podstawowe koncepcje](/pl/docs/core-concepts/overview)
- [Przewodnik po paginacji](/pl/docs/guides/pagination)
- [Przewodnik po obsłudze błędów](/pl/docs/core-concepts/error-handling)
- [Tworzenie wtyczek](/pl/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**Nadal masz problemy?** [Zgłoś problem na GitHubie](https://github.com/kysera-dev/kysera/issues/new), podając:
- Wersję Kysera (`@kysera/core`, `@kysera/executor` itp.)
- Typ i wersję bazy danych
- Minimalny kod reprodukujący problem
- Komunikaty błędów i ślady stosu (stack traces)
