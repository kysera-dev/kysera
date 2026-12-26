---
title: "Eklenti Sistemine Genel Bakış"
description: "Kysera eklenti sistemine genel bakış"
slug: "/tr/docs/plugins/overview"
locale: "tr"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# Eklenti Sistemine Genel Bakış {#plugin-system}

Kysera'nın eklenti sistemi, çekirdek kodu değiştirmeden repository işlevselliğini genişletmenize olanak tanır. Tüm eklentiler **@kysera/executor**'ın Birleşik Yürütme Katmanı (Unified Execution Layer) üzerinden çalışır ve hem Repository hem de DAL desenlerinde tutarlı davranış sağlar.

## Mevcut Eklentiler {#available-plugins}

| Eklenti                                      | Paket                 | Açıklama                                        |
| -------------------------------------------- | --------------------- | ----------------------------------------------- |
| [Soft Delete](/tr/docs/plugins/soft-delete)  | `@kysera/soft-delete` | Kayıtları kaldırmadan silinmiş olarak işaretler |
| [Audit](/tr/docs/plugins/audit)              | `@kysera/audit`       | Tüm veritabanı değişikliklerini geçmişle izler  |
| [Timestamps](/tr/docs/plugins/timestamps)    | `@kysera/timestamps`  | Otomatik created_at/updated_at yönetimi         |
| [RLS](/tr/docs/plugins/rls)                  | `@kysera/rls`         | Çok kiracılı uygulamalar için satır düzeyi güvenlik |

## Eklentileri Kullanma {#using-plugins}

### Repository Deseni ile Temel Kurulum {#basic-setup-with-repository-pattern}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { timestampsPlugin, type TimestampMethods } from '@kysera/timestamps'
import type { Kysely } from 'kysely'

interface User {
  id: number
  email: string
  created_at: Date
  updated_at: Date | null
  deleted_at: Date | null
}
interface Database { users: User }

async function userTools(db: Kysely<Database>, getUserId: () => string | null) {
  const orm = await createORM(db, [softDeletePlugin(), auditPlugin({ getUserId }), timestampsPlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User> &
    AuditRepositoryExtensions<User> & TimestampMethods<User>
  return {
    archive: (id: number) => users.softDelete(id),
    history: (id: number) => users.getAuditHistory(id),
    recent: () => users.findRecentlyCreated()
  }
}
```

### DAL Deseni ile Temel Kurulum {#basic-setup-with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, createContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin()
])

// DAL queries automatically get plugin behavior
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

const ctx = createContext(executor)
const users = await getActiveUsers(ctx) // Soft-delete filter applied automatically!
```

## Eklenti Mimarisi {#plugin-architecture}

Kysera'nın eklenti sistemi, hem Repository hem de DAL desenleri için birleşik bir yürütme katmanı sağlayan **@kysera/executor** üzerine kuruludur. Eklentiler doğrulanır, bağımlılıklara ve önceliğe göre sıralanır ve işlevselliği birden fazla yolla genişletebilir:

### 1. Sorgu Yakalama {#1-query-interception}

Yürütmeden önce sorgu oluşturucuları (query builders) değiştirin. **Hem Repository hem de DAL desenlerinde** çalışır:

<!-- doc-snippet: skip -->
```typescript
interceptQuery(qb, context) {
  if (context.operation === 'select') {
    // Automatically filter soft-deleted records
    return qb.where('deleted_at', 'is', null)
  }
  return qb
}
```

**Yakalanan işlemler:**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE, Kysely 0.28+)

### 2. Repository Genişletme (Yalnızca Repository) {#2-repository-extension-repository-only}

Repository'lere yeni metotlar ekleyin:

<!-- doc-snippet: skip -->
```typescript
extendRepository(repo) {
  return {
    ...repo,
    async softDelete(id) { /* ... */ },
    async restore(id) { /* ... */ }
  }
}
```

### Eklenti Yaşam Döngüsü {#plugin-lifecycle}

Eklentiler, executor tarafından yönetilen eksiksiz bir yaşam döngüsünden geçer:

1. **Doğrulama**: Eklentiler bağımlılıklar, çakışmalar ve döngüsel referanslar açısından doğrulanır
2. **Sıralama**: Eklenti sırası, öncelik destekli topolojik sıralama ile belirlenir
3. **Başlatma**: Sırayla her eklenti için `onInit()` çağrılır
4. **Yürütme**: Sorgu yakalama ve repository genişletmeleri uygulanır
5. **Temizleme**: Executor yok edildiğinde `onDestroy()` çağrılır (uygulanmışsa)

### Nasıl Çalışır {#how-it-works}

1. **createORM** veya **createExecutor** eklentileri doğrular ve başlatır
2. **Executor**, sorgu oluşturma metotlarını yakalayan bir Proxy ile Kysely'yi sarmalar
3. **Sorgu yakalama** şunlara uygulanır: `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`, `mergeInto`
4. **Repository genişletmeleri**, `extendRepository()` aracılığıyla metotlar ekler
5. **Transaction sarmalaması**, transaction'lar içinde eklenti davranışını korur
6. **Temizleme**, executor yok edildiğinde `onDestroy()` üzerinden gerçekleşir

**Yakalanan Metotlar:**

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → 'select'
  'insertInto',   // INSERT queries → 'insert'
  'updateTable',  // UPDATE queries → 'update'
  'deleteFrom',   // DELETE queries → 'delete'
  'replaceInto',  // MySQL REPLACE  → 'replace'
  'mergeInto'     // SQL MERGE      → 'merge'
] as const
```

## Eklenti Arayüzü {#plugin-interface}

```typescript
interface Plugin {
  /** Unique plugin name (e.g., '@kysera/soft-delete') */
  readonly name: string

  /** Plugin version (semantic versioning) */
  readonly version: string

  /** Plugins this depends on (must be loaded first) */
  readonly dependencies?: readonly string[]

  /** Higher priority = runs first (default: 0) */
  readonly priority?: number

  /** Incompatible plugins */
  readonly conflictsWith?: readonly string[]

  /**
   * Lifecycle: Called once when plugin is initialized
   * Use for setup, validation, or checking database schema
   */
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void

  /**
   * Query interception: Modify query builder before execution
   * Works in both Repository and DAL patterns
   * Applied to: selectFrom, insertInto, updateTable, deleteFrom, replaceInto, mergeInto
   */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /**
   * Repository extensions: Add methods to repositories
   * Repository pattern only (not available in DAL)
   */
  extendRepository?<T extends object>(repo: T): T

  /**
   * Lifecycle: Called when plugin is destroyed/cleaned up
   * Use for cleanup tasks (close connections, clear intervals, etc.)
   */
  onDestroy?(): Promise<void> | void
}

interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'

  /**
   * Base table name without schema qualifier or alias.
   * For selectFrom('public.users as u') this is 'users'.
   */
  readonly table: string

  /** Table alias when the reference was aliased ('users as u' → 'u') */
  readonly alias?: string

  /** Original table expression as written (e.g. 'public.users as u') */
  readonly tableExpression?: string

  /**
   * Current schema context (from withSchema(), or an explicit qualifier
   * in the table expression, which takes precedence).
   * undefined means default schema is being used.
   */
  readonly schema?: string

  /** Metadata shared across plugin chain */
  readonly metadata: Record<string, unknown>
}
```

:::note{title="Takma adlı (aliased) tablolar"}
`interceptQuery` içinde sütun koşulları eklerken bunları `context.alias ?? context.table` ile niteleyin — bir tabloya takma ad verildiğinde, SQL yalnızca takma adı ilişkilendirme adı (correlation name) olarak sunar.
:::

## Eklenti Sıralaması {#plugin-order}

Eklenti sırası `resolvePluginOrder` algoritması tarafından belirlenir:

1. **Topolojik sıralama**: Bağımlılıkları olan eklentiler, bağımlılıklarından sonra çalışmak ZORUNDADIR
2. **Öncelik**: Aynı düzey içinde daha yüksek `priority` önce çalışır (varsayılan: 0)
3. **Eşitlik bozma**: Kararlılık için ada göre alfabetik sıralama

```typescript
// Plugins are automatically sorted by priority (higher = runs first)
const orm = await createORM(db, [
  auditPlugin(),        // priority: 50  (AUDIT)
  softDeletePlugin(),   // priority: 500 (FILTER)
  rlsPlugin({ schema }),// priority: 1000 (SECURITY - runs first!)
  timestampsPlugin()    // priority: 100 (TRANSFORM)
])

// Actual execution order (highest priority first):
// 1. RLS        (1000) - Security: enforce access policies
// 2. Soft-delete (500) - Filter: exclude deleted records
// 3. Timestamps  (100) - Transform: inject timestamps
// 4. Audit        (50) - Audit: log final state of operations
```

:::tip{title="Öncelik Kuralları"}

- **1100**: Bağlam eklentileri (şema yönlendirme, istek kapsamı) - güvenlik eklentilerinin çözümlenen bağlamı okuyabilmesi için güvenlikten önce çalışır; `@kysera/executor` içindeki yerleşik `schemaPlugin` burada çalışır
- **1000**: Güvenlik eklentileri (RLS) - erişim politikalarını her şeyden önce uygulamalıdır
- **500**: Filtre eklentileri (soft-delete) - güvenlikten sonra kayıtları filtreler
- **100**: Dönüştürme eklentileri (timestamps) - verileri değiştirir
- **50**: Denetim (Audit) eklentileri - tüm dönüştürmelerden sonraki son durumu yakalar
- **0**: Varsayılan öncelik
- **-100**: Hata ayıklama (Debug) eklentileri - günlükleme, profilleme (en son çalışır)

Bu katmanlar `@kysera/core` içinden `PLUGIN_PRIORITIES` (`CONTEXT`, `SECURITY`, `FILTER`, `TRANSFORM`, `AUDIT`, `DEFAULT`, `DEBUG`) olarak dışa aktarılır.
:::

## Eklenti Doğrulama {#plugin-validation}

**@kysera/executor** paketi, doğruluğu sağlamak için başlatma sırasında eklentileri doğrular:

**Doğrulama kontrolleri:**

- ✅ Yinelenen eklenti adı olmaması
- ✅ Tüm bağımlılıkların mevcut olması
- ✅ Döngüsel bağımlılık olmaması (DFS ile tespit edilir)
- ✅ Çakışan eklenti olmaması

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([pluginA, pluginB])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'DUPLICATE_NAME' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'CONFLICT' | 'INITIALIZATION_FAILED'
    console.log(error.details) // { pluginName, missingDependency?, conflictingPlugin?, cycle? }
  }
}
```

**Doğrulama otomatik olarak gerçekleşir:**

- `createORM(db, plugins)` çağrıldığında (`createExecutor` üzerinden)
- Doğrudan `createExecutor(db, plugins)` çağrıldığında

Bir eklentinin `onInit()` metodu executor oluşturma sırasında hata fırlatırsa, hata `'INITIALIZATION_FAILED'` türünde bir `PluginValidationError` olarak yüzeye çıkar.

## Özel Eklentiler Oluşturma {#creating-custom-plugins}

Kendi eklentilerinizi oluşturmaya yönelik ayrıntılı talimatlar için [Eklenti Yazma Rehberi](/tr/docs/plugins/authoring-guide) sayfasına bakın.

```typescript
const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  extendRepository(repo) {
    return {
      ...repo,
      async myCustomMethod() {
        // Custom logic
      }
    }
  }
})
```
