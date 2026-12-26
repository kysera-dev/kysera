---
title: "Eklenti Geliştirme Rehberi"
description: "Kysera için özel eklentilerin nasıl oluşturulacağını öğrenin"
slug: "/tr/docs/plugins/authoring-guide"
locale: "tr"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# Eklenti Geliştirme Rehberi {#plugin-authoring-guide}

**@kysera/executor**'ın Birleşik Yürütme Katmanı'nı (Unified Execution Layer) kullanarak Kysera'nın işlevselliğini genişletmek için nasıl özel eklentiler oluşturacağınızı öğrenin.

## Eklenti Mimarisi {#plugin-architecture}

Kysera eklentileri, hem Repository hem de DAL desenleri için birleşik bir yürütme katmanı sağlayan **@kysera/executor** tarafından desteklenir. Mimari şunları bir araya getirir:

- **Sorgu Yakalama (Query Interception)**: Sorguları yürütmeden önce değiştirin (her iki desende de çalışır)
- **Metot Geçersiz Kılma (Method Override)**: Repository metotları ekleyin veya sarmalayın (yalnızca Repository)
- **Yaşam Döngüsü Kancaları (Lifecycle Hooks)**: Eklentileri `onInit` ile başlatın
- **Tip Güvenliği**: Baştan sona tam TypeScript desteği
- **Bağımlılık Yönetimi**: Otomatik doğrulama, sıralama ve çakışma tespiti

Eklentiler hem yakalama hem de metot geçersiz kılmayı birlikte kullanabilir; böylece öngörülebilirliği korurken esneklik sunar.

## Eklenti Arayüzü {#plugin-interface}

Yalnızca `name` ve `version` alanları zorunludur. Önce yüklenmesi gereken eklentiler için `dependencies` ve uyumsuz eklentiler için `conflictsWith` bildirin. `onInit` ham veritabanı örneğini alır. `extendRepository` repository metotlarını sarmalayabilir. Bu eklenti hem Repository hem de DAL içinde **oluşturucu (builder) yaratımını** sayar; dolayısıyla hiç yürütmediğiniz bir sorgu bile sayacı artırır.

```typescript standalone
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

function countQueries() {
  const counts = new Map<QueryBuilderContext['operation'], number>()
  const plugin = {
    name: 'query-counts',
    version: '1.0.0',
    priority: 10, // higher priorities run first
    onInit() {
      counts.clear()
    },
    interceptQuery<QB>(builder: QB, { operation }: QueryBuilderContext): QB {
      counts.set(operation, (counts.get(operation) ?? 0) + 1)
      return builder
    },
    onDestroy() {
      counts.clear()
    }
  } satisfies Plugin
  return { plugin, counts }
}
```

**Bağlam (Context) Özellikleri:**

- **`schema`**: Kullanıcı `executor.withSchema('schema_name')` çağırdığında ayarlanır. Çok kiracılı (multi-tenant) uygulamalarda kullanıcı tarafından belirtilen şemaya erişmek için bunu kullanın.
- **`alias` / `tableExpression`**: Sütun koşullarını `context.alias ?? context.table` ile niteleyin — bir tabloya takma ad (alias) verildiğinde SQL yalnızca bu takma adı korelasyon adı olarak açığa çıkarır.
- **`metadata`**: Eklentiler arası iletişim kanalıdır ve uygulama kodundan `withPluginMetadata(executor, {...})` aracılığıyla da beslenebilir. Eklentiler buradan gelen *davranışsal* kapsam dışı bırakmaları (satır görünürlüğü, ayrıntı düzeyi) dikkate alabilir; ancak güvenlik atlamalarına KESİNLİKLE izin vermemelidir — bu kanala executor'ı tutan her çağıran erişebilir.

### Yakalanan Metotlar {#intercepted-methods}

Executor, eklenti işleme için şu Kysely metotlarını yakalar:

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → operation: 'select'
  'insertInto',   // INSERT queries → operation: 'insert'
  'updateTable',  // UPDATE queries → operation: 'update'
  'deleteFrom',   // DELETE queries → operation: 'delete'
  'replaceInto',  // MySQL REPLACE → operation: 'replace'
  'mergeInto'     // SQL MERGE → operation: 'merge'
] as const
```

## Eklenti Oluşturma {#creating-a-plugin}

### Adım 1: Seçenekleri Tanımlama {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### Adım 2: Eklenti Fabrikası Oluşturma {#step-2-create-plugin-factory}

```typescript example standalone
// src/plugin.ts
import { isRepositoryLike, type Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}

function myPlugin(options: MyPluginOptions = {}): Plugin {
  const { enabled = true, customField = 'queryCount', logger = silentLogger } = options
  const counts = new Map<string, number>()
  let interval: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() {
      if (!enabled || interval !== undefined) return
      interval = setInterval(() => {
        logger.debug('Builder counts', Object.fromEntries(counts))
        counts.clear()
      }, 60000)
    },
    interceptQuery(qb, context) {
      // A builder may never execute. Count constructions, not database requests.
      if (enabled) {
        const count = (counts.get(context.table) ?? 0) + 1
        counts.set(context.table, count)
        context.metadata[customField] = count
      }
      return qb
    },
    extendRepository(repo) {
      if (!enabled || !isRepositoryLike(repo)) return repo
      const table = repo.tableName
      return { ...repo, builderCount: () => counts.get(table) ?? 0 }
    },
    onDestroy() {
      if (interval !== undefined) clearInterval(interval)
      interval = undefined
      counts.clear()
    }
  }
}
```

### Adım 3: Eklentiyi Dışa Aktarma {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## Eklenti Desenleri {#plugin-patterns}

### 1. Sorgu Yakalama (Filtreleme için önerilir) {#1-query-interception-recommended-for-filtering}

Sorguları yürütmeden önce değiştirin. **Hem Repository hem de DAL desenlerinde** çalışır:

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Delegate alias handling and scoped opt-outs to the existing filter.
// Register this plugin once, in place of a separate softDeletePlugin instance.
function loggedFilter(): Plugin {
  const visibility = softDeletePlugin({ tables: ['users'] })
  const apply = visibility.interceptQuery
  if (!apply) throw new Error('Missing visibility filter')

  return {
    ...visibility,
    interceptQuery(qb, context) {
      if (context.operation === 'insert') console.debug('Insert into', context.table)
      // QB is generic. Only the filter needs to know which builders support where().
      return apply(qb, context)
    }
  }
}
```

**Yakalanan metotlar:**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Repository Genişletme (Yeni metotlar için önerilir) {#2-repository-extension-recommended-for-new-methods}

Repository metotları ekleyin veya değiştirin (yalnızca Repository deseni):

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

// Wrap findAll so that the original mapping and query filters still run.
const listMetrics: Plugin = {
  name: '@myorg/list-metrics',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo) || !repo.findAll) return repo
    const list = repo.findAll.bind(repo)
    let lastCount = 0
    return {
      ...repo,
      async findAll() {
        const rows = await list()
        lastCount = rows.length
        return rows
      },
      lastListSize: () => lastCount
    }
  }
}
```

### 3. withPluginMetadata ile Kapsamlı Devre Dışı Bırakmalar {#3-scoped-opt-outs-with-withpluginmetadata}

Genişletme metotlarının bazen kendi eklentisinin normalde gizlediği satırları görmesi gerekir — örneğin `findWithDeleted()` yumuşak silme (soft-delete) filtresini atlamalıdır. Bunun için executor'ı **kesinlikle** devre dışı bırakmayın. `withPluginMetadata` ile meta veri kapsamlı bir executor türetin ve yakalayıcınızın bu bayrağa uymasını sağlayın:

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
}

// Bind the supplied executor to both soft-delete and RLS at startup.
function userVisibility(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst(),
    findActive: (id: number) =>
      executor.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
  }
}
```

Meta veri kanalı kapsamlıdır: yalnızca bir anahtarı açıkça okuyan eklentiler buna tepki verir ve diğer tüm yakalayıcılar çalışmaya devam eder. Birinci taraf yumuşak silme ve denetim (audit) eklentileri `findWithDeleted()`, `restore()` ve eski değer yakalama özelliklerini bu şekilde uygular. Eklentiler *davranışsal* kapsam dışı bırakmalara (satır görünürlüğü, ayrıntı düzeyi) bu yolla uyabilir; ancak güvenlik atlamalarına asla izin vermemelidir — kanala executor'ı tutan herhangi bir çağıran erişebilir.

:::danger{title="getRawDb her eklentiyi atlar"}
`getRawDb(executor)`, güvenlik eklentileri de dahil olmak üzere **tüm** yakalamaların devre dışı bırakıldığı ham Kysely örneğini döndürür. `findWithDeleted()` metodunu `getRawDb` ile uygulamak, Kysera 0.9'da kaldırılan tam olarak o anti-desendir: RLS ile birleştiğinde diğer kiracıların satırlarını sızdırıyordu. `getRawDb`'yi yalnızca gerçekten eklentisiz olması gereken iç işlemler (ör. diyalekt tespiti) için ayırın; asla satır görünürlüğünü devre dışı bırakmak için kullanmayın.
:::

## Eklenti Araç Takımı (@kysera/core) {#plugin-toolkit-kyseracore}

`@kysera/core`, birinci taraf eklentilerin üzerine inşa edildiği küçük bir eklenti taban araç takımı dışa aktarır. Tutarlı seçenekler, varsayılanlar ve tablo filtrelemesi elde etmek için bunu kullanın:

```typescript example
import {
  createPluginConfig,
  createPluginMetadata,
  shouldApplyToTable,
  PLUGIN_PRIORITIES,
  type BasePluginOptionsWithPrimaryKey
} from '@kysera/core'
import type { Plugin } from '@kysera/executor'

// Extend the base options: logger + tables/excludeTables (+ primaryKeyColumn)
export interface MyPluginOptions extends BasePluginOptionsWithPrimaryKey {
  myColumn?: string
}

export const myPlugin = (options: MyPluginOptions = {}): Plugin => {
  // Resolve defaults once: logger → silentLogger, primaryKeyColumn → 'id', ...
  const config = createPluginConfig('my-plugin', options)

  return {
    ...createPluginMetadata('@myorg/my-plugin', '1.0.0', {
      priority: PLUGIN_PRIORITIES.FILTER // 500
    }),

    interceptQuery(qb, context) {
      // Consistent whitelist/blacklist filtering across the ecosystem
      if (!shouldApplyToTable(context.table, config)) {
        return qb
      }
      // ... plugin logic
      return qb
    }
  }
}
```

| Dışa Aktarım | Amaç |
| ------ | ------- |
| `BasePluginOptions` | Her eklentinin kabul etmesi gereken standart seçenekler: `logger` artı `TableFilterConfig` alanları (`tables`, `excludeTables`) |
| `BasePluginOptionsWithPrimaryKey` | `primaryKeyColumn` (varsayılan `'id'`) alanını ekler |
| `createPluginConfig(name, options)` | Varsayılanlar uygulanmış şekilde seçenekleri bir yapılandırmaya çözümler |
| `createPluginMetadata(name, version, options?)` | `name`/`version`/`priority`/`dependencies`/`conflictsWith` bloğunu oluşturur |
| `PLUGIN_PRIORITIES` | Öncelik katmanları: `CONTEXT` 1100, `SECURITY` 1000, `FILTER` 500, `TRANSFORM` 100, `AUDIT` 50, `DEFAULT` 0, `DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | Beyaz liste/kara liste eşleştirme — `tables` beyaz listesi `excludeTables` üzerinde önceliğe sahiptir |

## Tip Güvenliği {#type-safety}

### Genişletilmiş Repository Tipini Tanımlama {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### Seçenekler Şemasını Dışa Aktarma {#export-options-schema}

```typescript example standalone
import { z } from 'zod'

export const SoftDeleteOptionsSchema = z.object({
  deletedAtColumn: z.string().default('deleted_at'),
  includeDeleted: z.boolean().default(false),
  tables: z.array(z.string()).optional(),
  primaryKeyColumn: z.string().default('id')
})

export type SoftDeleteOptions = z.infer<typeof SoftDeleteOptionsSchema>
```

## Eklentileri Test Etme {#testing-plugins}

### Birim Testleri {#unit-tests}

```typescript
import { describe, it, expect } from 'vitest'
import { myPlugin } from '../src'

describe('MyPlugin', () => {
  it('should create plugin with default options', () => {
    const plugin = myPlugin()

    expect(plugin.name).toBe('@myorg/my-plugin')
    expect(plugin.version).toBe('1.0.0')
  })

  it('should extend repository', () => {
    const plugin = myPlugin()

    const repo = {
      tableName: 'users',
      executor: {} as any,
      findAll: async () => []
    }

    const extended = plugin.extendRepository!(repo)

    expect(extended).toHaveProperty('myCustomMethod')
  })
})
```

### Entegrasyon Testleri {#integration-tests}

```typescript
import { createORM } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { myPlugin } from '../src'

describe('MyPlugin Integration', () => {
  it('should work with createORM', async () => {
    const orm = await createORM(db, [myPlugin()])

    const repo = orm.createRepository(createUserRepository)

    const result = await repo.myCustomMethod()
    expect(result).toBe('result')
  })

  it('should work with executor directly', async () => {
    const executor = await createExecutor(db, [myPlugin()])

    // Query interception works with executor
    const users = await executor.selectFrom('users').selectAll().execute()

    // Plugin filtering applied automatically
    expect(users.every(u => u.is_active === true)).toBe(true)
  })
})
```

## En İyi Uygulamalar {#best-practices}

### 1. Anlamsal Sürümleme (SemVer) Kullanın {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. Kısıtlamaları Belgeleyin {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. Hataları Zarifçe Yönetin {#3-handle-errors-gracefully}

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

const descriptions: Plugin = {
  name: '@myorg/descriptions',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo)) return repo
    return { ...repo, describeTable: () => repo.tableName }
  }
}
```

### 4. Yapılandırmayı Destekleyin {#4-support-configuration}

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface MyPluginOptions { enabled?: boolean }

function myPlugin({ enabled = true }: MyPluginOptions = {}): Plugin {
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    interceptQuery(qb, context) {
      if (enabled) context.metadata['tracked'] = true
      return qb
    }
  }
}
```

### 5. Günlükleme (Logging) Kullanın {#5-use-logging}

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

function myPlugin(options: { logger?: KyseraLogger } = {}): Plugin {
  const logger = options.logger ?? silentLogger
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() { logger.debug('Plugin ready') },
    onDestroy() { logger.debug('Plugin stopped') }
  }
}
```

### 6. Bağımlılıkları ve Önceliği Bildirin {#6-declare-dependencies-and-priority}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  // Dependencies: Must load after these plugins
  dependencies: ['@kysera/soft-delete'],

  // Conflicts: Cannot be used with these plugins
  conflictsWith: ['@other/similar-plugin'],

  // Priority: Higher runs first (default: 0)
  // 1100: Schema/context plugins
  // 1000: Security plugins (RLS)
  //  500: Filter plugins (soft-delete)
  //  100: Transform plugins (timestamps)
  //   50: Audit plugins
  //    0: Standard plugins (default)
  priority: 100
})
```

**Eklenti sırası çözümleme:**

1. Bağımlılıklara göre topolojik sıralama
2. Önceliğe göre sıralama (yüksek olan önce)
3. Ada göre alfabetik sıralama (kararlılık için)

**Doğrulama:**

- Yinelenen adlar → `PluginValidationError`
- Eksik bağımlılıklar → `PluginValidationError`
- Döngüsel bağımlılıklar → `PluginValidationError`
- Çakışmalar → `PluginValidationError`

## Tam Örnek: Yaşam Döngüsüne Sahip Önbellek Eklentisi {#complete-example-cache-plugin-with-lifecycle}

Bu eklenti, açık bir anahtar kullanarak herkese açık string değerlerini önbelleğe alır. Döndürülen nesneyi `createExecutor` ile kaydedin, ardından okuma ve yazma işlemlerinin etrafında `get`, `set` ve `invalidate` metotlarını kullanın. Özel sorgu sonuçlarını bu paylaşılan önbellekten uzak tutun. `destroyExecutor` temizleme zamanlayıcısını durdurur ve girdileri temizler.

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { z } from 'zod'

export const CachePluginOptionsSchema = z.object({
  ttl: z.number().int().positive().default(60000),
  maxSize: z.number().int().positive().default(100),
  enabled: z.boolean().default(true)
})

type CachePluginOptions = z.input<typeof CachePluginOptionsSchema>

function cachePlugin(options: CachePluginOptions = {}) {
  const { ttl, maxSize, enabled } = CachePluginOptionsSchema.parse(options)
  const cache = new Map<string, { value: string; expires: number }>()
  let timer: ReturnType<typeof setInterval> | undefined

  function get(key: string): string | undefined {
    const entry = cache.get(key)
    if (!entry) return undefined
    if (entry.expires > Date.now()) return entry.value
    cache.delete(key)
    return undefined
  }

  const plugin = {
    name: '@kysera/cache',
    version: '1.0.0',
    onInit() {
      if (!enabled || timer !== undefined) return
      timer = setInterval(() => {
        for (const key of cache.keys()) get(key)
      }, 60000)
    },
    onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      cache.clear()
    }
  } satisfies Plugin

  return {
    ...plugin,
    get,
    set(key: string, value: string) {
      if (timer === undefined) return
      cache.delete(key)
      if (cache.size >= maxSize) {
        const oldest = cache.keys().next()
        if (!oldest.done) cache.delete(oldest.value)
      }
      cache.set(key, { value, expires: Date.now() + ttl })
    },
    invalidate(key: string) {
      cache.delete(key)
    }
  }
}
```

### Yaşam Döngüsü En İyi Uygulamaları {#lifecycle-best-practices}

1. **onInit**: Kaynakları hazırlayın (bağlantılar, zaman aralıkları, önbellekler)
2. **interceptQuery/extendRepository**: Eklenti işlevselliğini uygulayın
3. **onDestroy**: Bellek sızıntılarını önlemek için kaynakları temizleyin

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface Resource {
  cleanup(): void
  close(): Promise<void>
}

// Inject an application-owned factory and close only what the plugin opens.
function myPlugin(open: () => Promise<Resource>): Plugin {
  let resource: Resource | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    async onInit() {
      resource = await open()
      timer = setInterval(() => resource?.cleanup(), 60000)
    },
    async onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      await resource?.close()
      resource = undefined
    }
  }
}
```
