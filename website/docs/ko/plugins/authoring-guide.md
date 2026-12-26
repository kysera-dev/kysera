---
title: "플러그인 작성 가이드"
description: "Kysera용 커스텀 플러그인을 만드는 방법"
slug: "/ko/docs/plugins/authoring-guide"
locale: "ko"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# 플러그인 작성 가이드 {#plugin-authoring-guide}

**@kysera/executor**의 통합 실행 계층(Unified Execution Layer)을 사용하여 Kysera의 기능을 확장하는 커스텀 플러그인을 만드는 방법을 알아봅니다.

## 플러그인 아키텍처 {#plugin-architecture}

Kysera 플러그인은 Repository 패턴과 DAL 패턴 모두에 통합 실행 계층을 제공하는 **@kysera/executor**를 기반으로 동작합니다. 이 아키텍처는 다음 요소들을 결합합니다:

- **쿼리 인터셉션(Query Interception)**: 실행 전에 쿼리를 수정합니다(두 패턴 모두에서 동작)
- **메서드 오버라이드(Method Override)**: 리포지토리 메서드를 추가하거나 래핑합니다(Repository 전용)
- **생명주기 훅(Lifecycle Hooks)**: `onInit`으로 플러그인을 초기화합니다
- **타입 안전성(Type Safety)**: 전반적인 완전한 TypeScript 지원
- **의존성 관리(Dependency Management)**: 자동 검증, 순서 정렬 및 충돌 감지

플러그인은 인터셉션과 메서드 오버라이드를 함께 사용할 수 있어, 예측 가능성을 유지하면서도 유연성을 제공합니다.

## 플러그인 인터페이스 {#plugin-interface}

`name`과 `version`만 필수입니다. 먼저 로드되어야 하는 플러그인은 `dependencies`에, 호환되지 않는 플러그인은 `conflictsWith`에 선언하세요. `onInit`은 raw 데이터베이스를 전달받습니다. `extendRepository`는 리포지토리 메서드를 래핑할 수 있습니다. 이 플러그인은 Repository와 DAL 모두에서 **빌더 생성** 횟수를 세므로, 실제로 실행하지 않은 쿼리라도 카운터가 증가합니다.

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

**컨텍스트 속성:**

- **`schema`**: 사용자가 `executor.withSchema('schema_name')`을 호출할 때 설정됩니다. 멀티 테넌트 애플리케이션에서 사용자가 지정한 스키마에 접근할 때 사용하세요.
- **`alias` / `tableExpression`**: 컬럼 조건을 `context.alias ?? context.table`로 한정하세요. 테이블에 별칭(alias)이 지정되면 SQL에서는 해당 별칭만 상관 이름(correlation name)으로 노출됩니다.
- **`metadata`**: 플러그인 간 통신 채널이며, 애플리케이션 코드에서 `withPluginMetadata(executor, {...})`를 통해 시드할 수도 있습니다. 플러그인은 이를 통해 *동작 관련* 옵트아웃(행 가시성, 로그 상세도 등)을 허용할 수 있지만, 보안 우회에는 절대 사용해서는 안 됩니다. 이 채널은 executor를 보유한 모든 호출자가 접근할 수 있기 때문입니다.

### 인터셉트되는 메서드 {#intercepted-methods}

executor는 플러그인 처리를 위해 다음 Kysely 메서드를 인터셉트합니다:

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

## 플러그인 만들기 {#creating-a-plugin}

### 1단계: 옵션 정의 {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### 2단계: 플러그인 팩토리 생성 {#step-2-create-plugin-factory}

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

### 3단계: 플러그인 내보내기 {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## 플러그인 패턴 {#plugin-patterns}

### 1. 쿼리 인터셉션 (필터링에 권장) {#1-query-interception-recommended-for-filtering}

실행 전에 쿼리를 수정합니다. **Repository와 DAL 패턴 모두에서** 동작합니다:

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

**인터셉트되는 메서드:**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. 리포지토리 확장 (새 메서드 추가에 권장) {#2-repository-extension-recommended-for-new-methods}

리포지토리 메서드를 추가하거나 교체합니다(Repository 패턴 전용):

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

### 3. withPluginMetadata를 사용한 범위 지정 옵트아웃 {#3-scoped-opt-outs-with-withpluginmetadata}

확장 메서드는 때때로 자신의 플러그인이 평소에는 숨기는 행을 조회해야 할 때가 있습니다. 예를 들어 `findWithDeleted()`는 소프트 삭제(soft-delete) 필터를 건너뛰어야 합니다. 이를 위해 executor를 우회하지 **마세요**. `withPluginMetadata`로 메타데이터 범위가 지정된 executor를 파생하고, 인터셉터가 해당 플래그를 따르도록 구현하세요:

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

메타데이터 채널은 범위가 제한되어 있어, 특정 키를 명시적으로 읽는 플러그인만 이에 반응하며 다른 모든 인터셉터는 그대로 실행됩니다. 퍼스트 파티 소프트 삭제 및 감사(audit) 플러그인도 이 방식으로 `findWithDeleted()`, `restore()`, 이전 값 캡처 등을 구현합니다. 플러그인은 이 방식으로 *동작 관련* 옵트아웃(행 가시성, 상세도 등)을 따를 수 있지만, 보안 우회는 절대 허용해서는 안 됩니다. executor를 가진 모든 호출자가 이 채널에 접근할 수 있기 때문입니다.

:::danger{title="getRawDb는 모든 플러그인을 우회합니다"}
`getRawDb(executor)`는 보안 플러그인을 포함한 **모든** 인터셉션이 비활성화된 raw Kysely 인스턴스를 반환합니다. `getRawDb`로 `findWithDeleted()`를 구현하는 것은 Kysera 0.9에서 제거된 대표적인 안티패턴으로, RLS와 함께 사용할 경우 다른 테넌트의 행이 유출되는 문제가 있었습니다. `getRawDb`는 다이얼렉트(dialect) 감지처럼 진정으로 플러그인과 무관한 내부 동작에만 사용하고, 행 가시성 옵트아웃에는 절대 사용하지 마세요.
:::

## 플러그인 툴킷 (@kysera/core) {#plugin-toolkit-kyseracore}

`@kysera/core`는 퍼스트 파티 플러그인들이 기반으로 삼는 작은 플러그인 기본 툴킷을 내보냅니다. 일관된 옵션, 기본값, 테이블 필터링을 구현할 때 사용하세요:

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

| 내보내기(Export) | 용도 |
| ------ | ------- |
| `BasePluginOptions` | 모든 플러그인이 수락해야 하는 표준 옵션: `logger`와 `TableFilterConfig` 필드(`tables`, `excludeTables`) |
| `BasePluginOptionsWithPrimaryKey` | `primaryKeyColumn` 추가 (기본값 `'id'`) |
| `createPluginConfig(name, options)` | 기본값이 적용된 설정 객체로 옵션을 해석 |
| `createPluginMetadata(name, version, options?)` | `name`/`version`/`priority`/`dependencies`/`conflictsWith` 블록 생성 |
| `PLUGIN_PRIORITIES` | 우선순위 단계: `CONTEXT` 1100, `SECURITY` 1000, `FILTER` 500, `TRANSFORM` 100, `AUDIT` 50, `DEFAULT` 0, `DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | 화이트리스트/블랙리스트 매칭 — `tables` 화이트리스트가 `excludeTables`보다 우선함 |

## 타입 안전성 {#type-safety}

### 확장된 리포지토리 타입 정의 {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### 옵션 스키마 내보내기 {#export-options-schema}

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

## 플러그인 테스트 {#testing-plugins}

### 단위 테스트 {#unit-tests}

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

### 통합 테스트 {#integration-tests}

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

## 모범 사례 {#best-practices}

### 1. 유의적 버전 관리(Semantic Versioning) 사용 {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. 제한 사항 문서화 {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. 우아한 오류 처리 {#3-handle-errors-gracefully}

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

### 4. 설정 지원 {#4-support-configuration}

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

### 5. 로깅 사용 {#5-use-logging}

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

### 6. 의존성 및 우선순위 선언 {#6-declare-dependencies-and-priority}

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

**플러그인 순서 결정 방식:**

1. 의존성 기준 위상 정렬(Topological sort)
2. 우선순위 기준 정렬 (높은 순)
3. 이름 기준 알파벳순 정렬 (일관성 유지용)

**검증 규칙:**

- 중복된 이름 → `PluginValidationError`
- 누락된 의존성 → `PluginValidationError`
- 순환 의존성 → `PluginValidationError`
- 충돌 → `PluginValidationError`

## 전체 예제: 생명주기를 갖춘 캐시 플러그인 {#complete-example-cache-plugin-with-lifecycle}

이 플러그인은 명시적 키를 사용해 공개 문자열 값을 캐싱합니다. 반환된 객체를 `createExecutor`에 등록한 뒤, 읽기와 쓰기 전후로 `get`, `set`, `invalidate` 메서드를 사용하세요. 비공개 쿼리 결과는 이 공유 캐시에 저장하지 마세요. `destroyExecutor`는 정리 타이머를 중지하고 항목을 비웁니다.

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

### 생명주기 모범 사례 {#lifecycle-best-practices}

1. **onInit**: 리소스 설정 (연결, 인터벌, 캐시)
2. **interceptQuery/extendRepository**: 플러그인 기능 구현
3. **onDestroy**: 메모리 누수를 방지하기 위해 리소스 정리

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
