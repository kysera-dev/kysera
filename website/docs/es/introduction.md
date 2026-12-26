---
title: "Introducción"
description: "Repositorios con seguridad de tipos, consultas funcionales y plugins para Kysely"
slug: "/es/docs/introduction"
locale: "es"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

Usa repositorios para escrituras validadas y consultas funcionales para lecturas, compartiendo un único ejecutor de Kysely.

## ¿Qué es Kysera? {#what-is-kysera}

Kysera se basa en [Kysely](https://kysely.dev). Defines los tipos de tabla y eliges qué repositorios, consultas y plugins utilizar. Kysera deja en manos de la aplicación el seguimiento de entidades, la carga diferida y los límites transaccionales.

- **Capa de ejecución unificada** (`@kysera/executor`) - Base para la interceptación de plugins en todos los patrones de consulta
- **Patrón Repository** con diseño independiente de la librería de validación (Zod, Valibot, TypeBox o nativa)
- **DAL funcional** para consultas con inferencia de tipos y transacciones basadas en contexto
- **Sistema de plugins** con interceptores de consulta compartidos y extensiones específicas de repositorio para borrado lógico, auditoría, marcas de tiempo y RLS
- **Utilidades de infraestructura** (comprobaciones de estado, reintentos, disyuntor) como paquetes opcionales
- **Cero dependencias externas** en los paquetes principales
- **TypeScript completo** con soporte para modo estricto
- **Compatibilidad multi-runtime** - Node.js >=22.0.0, Bun >=1.0.0, Deno (experimental)

## Filosofía {#philosophy}

> "Empieza con lo mínimo, crece según lo necesites, mantente transparente."

### Principios fundamentales {#core-principles}

1. **Núcleo mínimo, todo opcional**
   - El núcleo contiene solo utilidades esenciales (~8KB): errores, paginación, tipos, logger
   - La infraestructura (estado, reintentos, apagado) es un paquete opcional separado
   - El patrón Repository es opcional
   - Todas las funcionalidades son plugins opcionales
   - Arquitectura ESM compatible con tree-shaking

2. **Explícito sobre implícito**
   - Cada operación es trazable
   - Sin propagación oculta de contexto
   - Los límites transaccionales son claros
   - Sin comportamientos automáticos

3. **Diseño independiente de la validación**
   - Usa cualquier librería de validación: Zod, Valibot, TypeBox o ninguna
   - Interfaz adaptadora `ValidationSchema` para independencia de librería
   - Retrocompatible con esquemas existentes de Zod

4. **Enfoque de API dual**
   - **Patrón Repository**: Operaciones CRUD con validación para acceso estructurado
   - **DAL funcional**: Consultas con inferencia de tipos y paso de contexto para operaciones complejas

5. **Diseño orientado a producción**
   - Comprobaciones de estado mediante @kysera/infra (opcional)
   - Soporte para apagado ordenado (graceful shutdown)
   - Lógica de disyuntor (circuit breaker) y reintentos
   - Manejo exhaustivo de errores

## Resumen de paquetes {#package-overview}

### Paquetes principales {#core-packages}

| Paquete                                       | Descripción                                             | Tamaño |
| --------------------------------------------- | ------------------------------------------------------- | ------ |
| [@kysera/core](/es/docs/api/core)             | Manejo de errores, paginación, tipos, logger            | ~8KB   |
| [@kysera/executor](/es/docs/api/executor)     | Capa de ejecución unificada (base de plugins)           | ~9KB   |
| [@kysera/repository](/es/docs/api/repository) | Patrón Repository con adaptadores de validación         | ~22KB  |
| [@kysera/dal](/es/docs/api/dal)               | Capa de acceso a datos funcional (Functional DAL)       | ~4KB   |

### Paquetes de infraestructura (opcionales) {#infrastructure-packages-opt-in}

| Paquete                                       | Descripción                                                | Tamaño |
| --------------------------------------------- | ---------------------------------------------------------- | ------ |
| [@kysera/dialects](/es/docs/api/dialects)     | Adaptadores de base de datos e introspección de esquemas   | ~22KB  |
| [@kysera/infra](/es/docs/api/infra)           | Comprobaciones de estado, reintentos, disyuntor, apagado   | ~12KB  |
| [@kysera/debug](/es/docs/api/debug)           | Registro de consultas, perfilado, formateo SQL             | ~5KB   |
| [@kysera/testing](/es/docs/api/testing)       | Utilidades de prueba (reversión de transacciones, factorías) | ~6KB   |
| [@kysera/migrations](/es/docs/api/migrations) | Sistema de migraciones con soporte de ejecución en seco    | ~14KB  |

### Plugins {#plugins}

| Paquete                                             | Descripción                          | Tamaño |
| --------------------------------------------------- | ------------------------------------ | ------ |
| [@kysera/soft-delete](/es/docs/plugins/soft-delete) | Plugin de borrado lógico             | ~4KB   |
| [@kysera/audit](/es/docs/plugins/audit)             | Plugin de registro de auditoría      | ~11KB  |
| [@kysera/timestamps](/es/docs/plugins/timestamps)   | Plugin de marcas de tiempo automáticas | ~4KB   |
| [@kysera/rls](/es/docs/plugins/rls)                 | Plugin de seguridad a nivel de fila (RLS) | ~53KB  |

## Arquitectura {#architecture}

```
Layer 5: Plugins (@kysera/soft-delete, @kysera/audit, @kysera/timestamps, @kysera/rls)
         ↓
Layer 4: Data Access (@kysera/repository OR @kysera/dal - choose your style)
         ↓
Layer 3: Unified Execution (@kysera/executor - plugin interception foundation)
         ↓
Layer 2: Infrastructure (@kysera/infra, @kysera/debug, @kysera/testing - opt-in)
         ↓
Layer 1: Core Utilities (@kysera/core - minimal)
         ↓
Layer 0: Kysely Foundation (Direct usage, no wrapper)
```

## Ejemplo rápido {#quick-example}

### Patrón Repository con plugins {#repository-pattern-with-plugins}

```typescript
import { Kysely, PostgresDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

// Define schema
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}

// Create connection
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) })
})

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin(),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Keep the timestamp fields injected by the plugin during validation.
const userSchema = z.object({
  email: z.email(),
  name: z.string(),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>

// Use repository - plugins apply automatically
const user = await userRepo.create({ email: 'john@example.com', name: 'John' })
// created_at, updated_at set automatically by timestampsPlugin

await userRepo.softDelete(user.id)  // Sets deleted_at instead of hard delete
const activeUsers = await userRepo.findAll()  // Automatically excludes soft-deleted
```

### DAL funcional con plugins {#functional-dal-with-plugins}

```typescript
import { createQuery, createContext, withTransaction, type DbContext } from '@kysera/dal'

// Define queries
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Create context with executor (plugins apply automatically)
const ctx = createContext(executor)

// Queries automatically filtered by soft-delete plugin
const visibleUser = await getUser(ctx, 1)  // undefined if missing or soft-deleted
const users = await listActiveUsers(ctx)  // Excludes soft-deleted records

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  const user = await getUser(txCtx, 1)
  // All queries in transaction have plugin filters
})
```

## Requisitos {#requirements}

- **Runtime**: Node.js >=22.0.0, Bun >=1.0.0 o Deno (experimental)
- **TypeScript**: ^6.0.3 (recomendado para la mejor inferencia de tipos)
- **Kysely**: >=0.29.0 (dependencia par / peer dependency)
- **La validación en repositorios** es opcional. Usa Zod ^4.3.6, Valibot, TypeBox o un adaptador personalizado. `@kysera/migrations` requiere Zod ^4.3.6.
- **Sistema de módulos**: Solo ESM (sin CommonJS)

## Bases de datos compatibles {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## Próximos pasos {#next-steps}

- [Primeros pasos](/es/docs/getting-started) - Guía rápida de configuración en 5 minutos
- [Conceptos fundamentales](/es/docs/core-concepts/overview) - Comprende la arquitectura
- [Referencia de la API](/es/docs/api/overview) - Explora todos los paquetes
- [CLI](/es/docs/cli/overview) - Inicializa un proyecto y ejecuta migraciones
