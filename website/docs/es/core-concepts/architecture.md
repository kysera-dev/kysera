---
title: "Arquitectura"
description: "Comprender el diseño y los patrones arquitectónicos de Kysera"
slug: "/es/docs/core-concepts/architecture"
locale: "es"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# Arquitectura {#architecture}


Kysera sigue una arquitectura modular por capas diseñada para ofrecer flexibilidad, seguridad de tipos y preparación para producción. La arquitectura se apoya en tres capas principales: **Utilidades del núcleo** → **Executor (base)** → **Patrones de acceso a datos (DAL/Repository)**.

## Principios de diseño {#design-principles}

### 1. Núcleo mínimo, todo lo demás opcional {#1-minimal-core-optional-everything}

El paquete del núcleo es intencionalmente mínimo (~8KB):

- Manejo de errores y códigos de error
- Ayudantes de paginación (basada en desplazamiento y en cursor)
- Definiciones de tipos (Executor, Timestamps, etc.)
- Interfaz de logger

Las utilidades de infraestructura (salud, reintentos, depuración, pruebas) son paquetes independientes opcionales:

- `@kysera/infra` - Comprobaciones de salud, reintentos, disyuntor (circuit breaker), apagado controlado
- `@kysera/debug` - Registro de consultas, perfilado, formateo de SQL
- `@kysera/testing` - Utilidades de prueba (reversión de transacciones, fábricas)

Todo lo demás (patrón Repository, plugins) es opcional y compatible con tree-shaking.

### 2. Dependencias externas mínimas {#2-minimal-external-dependencies}

Los paquetes del núcleo tienen dependencias en tiempo de ejecución mínimas:

- `@kysera/executor` no tiene dependencias en tiempo de ejecución (solo `kysely` como dependencia par)
- `@kysera/core` declara `@kysera/executor` como dependencia, pero solo importa tipos de él
- Todos los demás paquetes del núcleo dependen únicamente de paquetes internos de Kysera

```json
{
  "dependencies": {
    "@kysera/executor": "workspace:*"
  },
  "peerDependencies": {
    "kysely": ">=0.29.0"
  }
}
```

Esto garantiza:

- Superficie de seguridad mínima
- Sin carga innecesaria de dependencias transitivas
- Control total sobre la ejecución del código
- Exportaciones compatibles con tree-shaking

### 3. Arquitectura exclusivamente ESM {#3-esm-only-architecture}

Kysera es exclusivamente ESM para entornos modernos:

```json
{
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  }
}
```

Beneficios:

- Carga de módulos más rápida
- Mejor tree-shaking
- Compatible con Deno y Bun
- Sin sobrecarga de CommonJS

### 4. Modo estricto de TypeScript {#4-typescript-strict-mode}

Todos los paquetes utilizan la configuración más estricta de TypeScript:

```json
{
  "compilerOptions": {
    "strict": true,
    "strictNullChecks": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true
  }
}
```

## Arquitectura de 3 capas {#3-layer-architecture}

La arquitectura moderna tiene a **@kysera/executor** como capa base:

```mermaid
flowchart TB
    app(["User Application"])

    subgraph patterns["Layer 3 · Data access patterns — choose your style"]
        repo["@kysera/repository<br/>CRUD · validation · plugin extensions"]
        dal["@kysera/dal<br/>functional queries · type inference"]
    end

    subgraph plugins["Plugin layer"]
        direction LR
        sd["soft-delete"]
        au["audit"]
        ts["timestamps"]
        rlsp["rls"]
    end

    executor["Layer 2 · Foundation — @kysera/executor<br/>query interception · transaction propagation · plugin validation"]

    subgraph support["Layers 1 and 1.5 · Utility packages"]
        core["@kysera/core<br/>errors · pagination · types · logger"]
        infra["@kysera/infra<br/>health · retry"]
        dbg["@kysera/debug<br/>logging · profiling"]
        tst["@kysera/testing<br/>factories · isolation"]
    end

    kysely["Layer 0 · Kysely<br/>type-safe SQL query builder"]

    subgraph drivers["Database drivers"]
        direction LR
        pg["PostgreSQL"]
        my["MySQL"]
        sq["SQLite"]
        ms["MSSQL"]
    end

    app --> patterns
    patterns --> executor
    plugins -. "register · intercept every query" .-> executor
    patterns -. "uses" .-> core
    executor --> kysely
    kysely --> drivers
```

La ruta sólida es la ruta de consulta: tu aplicación llama a una consulta de repositorio o DAL, el executor aplica los plugins registrados al constructor de consultas y el SQL final se ejecuta mediante Kysely contra la base de datos. Detalles que resume el diagrama:

- Los **plugins** se registran con el executor una sola vez (`createExecutor(db, [...])`) y a partir de ese momento interceptan cada consulta, sin importar qué patrón de acceso a datos la haya emitido.
- **@kysera/executor** pesa ~8KB sin dependencias en tiempo de ejecución; su tipo `KyseraExecutor` extiende `Kysely<DB>`, por lo que encaja en cualquier lugar donde se espere una instancia de Kysely.
- Los **paquetes de utilidades** se sitúan junto a la pila, no dentro de la ruta de consulta: `@kysera/core` (~8KB) es una dependencia en tiempo de ejecución de los paquetes de patrones y plugins, mientras que `@kysera/infra`, `@kysera/debug` y `@kysera/testing` son opcionales y ningún otro paquete depende de ellos.

### Flujo de dependencias {#dependency-flow}

Las flechas apuntan desde un paquete hacia aquello de lo que depende:

```mermaid
flowchart TD
    repository["@kysera/repository"]
    dal["@kysera/dal"]
    plugins["Plugins<br/>soft-delete · audit · rls · timestamps"]
    core["@kysera/core"]
    executor["@kysera/executor<br/>0 runtime deps · kysely as peer"]

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    plugins --> core
    plugins -. "required peer" .-> executor
    core -. "type-only import" .-> executor
```

Dos aristas merecen mención: `@kysera/core` declara `@kysera/executor` como dependencia pero solo importa tipos de él, por lo que no entra código del executor en los paquetes compilados de core. Además, `@kysera/audit`, `@kysera/rls` y `@kysera/timestamps` declaran `@kysera/repository` como dependencia par para sus extensiones de repositorio — `@kysera/soft-delete` no lo necesita.

## Patrón de fábrica de repositorios {#repository-factory-pattern}

El patrón de fábrica permite una inyección de dependencias limpia:

```typescript standalone
import { createSimpleRepository, type Executor } from '@kysera/repository'
import type { Generated, Selectable } from 'kysely'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: Generated<number> }
  posts: { id: number; user_id: number; title: string }
}
type User = Selectable<Database['users']>

// Factory function - creates repository with injected executor
function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()
      return row ?? null
    },
    async create(input: CreateUserInput): Promise<User> {
      return executor.insertInto('users').values(input).returningAll().executeTakeFirstOrThrow()
    }
  }
}

// Factory of factories - creates all repositories
function createRepositories(executor: Executor<Database>) {
  return {
    users: createUserRepository(executor),
    posts: createSimpleRepository<Database, 'posts', Database['posts']>(executor, 'posts', row => row)
  } as const
}
```

## Arquitectura de plugins {#plugin-architecture}

Los plugins amplían la funcionalidad a través de la capa base `@kysera/executor`:

### Flujo de plugins a través del executor {#plugin-flow-through-executor}

```mermaid
flowchart TB
    subgraph setup["Setup — runs once"]
        create["createExecutor(db, [softDeletePlugin(), rlsPlugin()])"]
        validate["Plugin validation<br/>conflicts · dependencies · circular deps"]
        ready["KyseraExecutor created"]
        create --> validate --> ready
    end

    subgraph perquery["Every query"]
        runq["executor.selectFrom('users').execute()"]
        intercept["Query interception<br/>plugins modify the builder"]
        sql["Final query<br/>WHERE deleted_at IS NULL AND tenant_id = ?"]
        runq --> intercept --> sql
    end

    ready --> runq
    sql --> db[(Database)]
```

### 1. Interceptores de consultas (funcionan tanto con Repository como con DAL) {#1-query-interceptors-work-with-both-repository--dal}

Modifica consultas antes de su ejecución a través del executor:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      // Qualify with the alias when the table reference has one
      // ('users as u' exposes only 'u' as correlation name)
      return qb.where(`${context.alias ?? context.table}.deleted_at`, 'is', null)
    }
    return qb
  }
}

// Automatic application through executor
const executor = await createExecutor(db, [softDeletePlugin()])
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL
```

### 2. Extensiones de repositorio (funcionan solo con Repository) {#2-repository-extensions-work-with-repository-only}

Agrega nuevos métodos a los repositorios:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  extendRepository(repo) {
    return {
      ...repo,
      async softDelete(id: number) {
        return repo.executor
          .updateTable(repo.tableName)
          .set({ deleted_at: new Date() })
          .where('id', '=', id)
          .execute()
      },
      async restore(id: number) { /* ... */ }
    }
  }
}

// Usage
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Extension method
```

## Características de rendimiento {#performance-characteristics}

| Paquete            | Tamaño      | Sobrecarga                  | Dependencias        |
| ------------------ | ----------- | --------------------------- | ------------------- |
| @kysera/core       | ~8KB        | Mínima                      | executor            |
| @kysera/executor   | ~8KB        | &lt;0.1ms (sin interceptores)| 0                  |
|                    |             | &lt;0.2ms (con interceptores)| (par kysely)       |
| @kysera/repository | ~22KB       | &lt;0.3ms por consulta      | executor, dal, core |
| @kysera/dal        | ~4KB        | &lt;0.2ms por consulta      | executor, core      |
| @kysera/infra      | ~12KB       | &lt;0.2ms por consulta      | core                |
| @kysera/debug      | ~5KB        | &lt;0.1ms por consulta      | core                |
| @kysera/testing    | ~6KB        | Solo desarrollo             | core                |
| Plugins            | 4-12KB c/u  | &lt;0.1ms por consulta      | executor, core      |

### Pruebas de rendimiento (benchmarks) {#benchmarks}

- Paginación por cursor: 72K consultas/segundo
- Plugin de depuración: 18K consultas/segundo con gestión de memoria
- Codificación de cursor: 4-5M operaciones/segundo
