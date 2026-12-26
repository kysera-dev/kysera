---
title: "Guía de migración v0.7 → v0.8"
description: "Actualización de Kysera v0.7 a v0.8"
slug: "/es/docs/guides/migration-v08"
locale: "es"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# Guía de migración: v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

Esta guía cubre la migración de Kysera v0.7 a v0.8, una **versión principal de limpieza** que elimina las APIs obsoletas y estandariza las convenciones de nombres en toda la base de código.

## Resumen {#overview}

La **versión 0.8** es una versión con cambios incompatibles centrada en:

- **RLS seguro por defecto** - `requireContext` ahora tiene como valor predeterminado `true` para mejorar la seguridad
- **Eliminación de APIs obsoletas** - Se han eliminado todas las opciones y alias de tipos obsoletos de la v0.7
- **Nomenclatura estandarizada** - Uso consistente del tipo `Dialect` en todos los paquetes
- **Superficie de API más limpia** - Importaciones simplificadas y menos exportaciones heredadas

:::warning{title="Cambios incompatibles"}
La v0.8 elimina todas las APIs obsoletas de la v0.7. Si aún no has migrado fuera de las APIs obsoletas, **revisa primero la guía de migración de la v0.7** y luego sigue esta guía para completar tu actualización a la v0.8.
:::

## Qué ha cambiado en la v0.8 {#whats-changed-in-v08}

### 1. La codificación de cursores ahora carga crypto de forma diferida {#1-cursor-encoding-now-lazy-loads-crypto}

La codificación de cursores dentro de `paginateCursor` y `paginateCursorSimple` ahora carga de forma diferida la maquinaria de seguridad de cursores, de modo que `node:crypto` solo se importa cuando realmente se utiliza el cifrado o la firma de cursores. Esto preserva la compatibilidad entre entornos de ejecución (Node.js, Bun, Deno) para quienes no necesitan cursores firmados.

No se requieren cambios en los puntos de llamada: ambas funciones de paginación ya eran asíncronas, y los cursores siguen siendo cadenas opacas que fluyen a través de `pagination.nextCursor` y la opción `cursor`. (`encodeCursor`/`decodeCursor` son helpers internos; nunca han sido exportaciones públicas de `@kysera/core`.)

### 2. Crypto de cursores disponible como exportación de subruta {#2-cursor-crypto-available-as-subpath-export}

Las funciones de firma y cifrado de cursores ahora están disponibles mediante una exportación de subruta dedicada para evitar importar `node:crypto` a quienes no lo necesiten:

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

El tipo `CursorSecurityOptions` sigue reexportándose desde el punto de entrada principal de `@kysera/core`.

### 3. Plugin RLS: `requireContext` ahora es `true` por defecto {#3-rls-plugin-requirecontext-now-defaults-to-true}

**Impacto:** Esta es una mejora de seguridad.

El plugin RLS ahora exige contexto por defecto para mejorar la seguridad. Anteriormente, las consultas sin contexto RLS se ejecutaban sin filtrar, lo que podía provocar fugas de datos accidentales en aplicaciones multi-tenant.

**Impacto:** Si tu aplicación tiene rutas de código que se ejecutan sin contexto RLS (p. ej., trabajos en segundo plano, operaciones del sistema), debes optar por una de estas opciones:
- Envolverlas en `rlsContext.asSystemAsync()` (recomendado)
- O establecer explícitamente `requireContext: false` en las opciones del plugin

### 4. Plugin RLS: opción `skipTables` eliminada {#4-rls-plugin-skiptables-option-removed}

La opción obsoleta `skipTables` del plugin RLS se ha eliminado por completo. Esta opción quedó obsoleta en la v0.7.x en favor de la opción más descriptiva `excludeTables`.

**Impacto:** Si todavía estás usando `skipTables`, tu código dejará de funcionar en la v0.8.

### 5. Alias de tipo `DatabaseDialect` eliminado {#5-databasedialect-type-alias-removed}

El alias de tipo `DatabaseDialect` se ha eliminado de varios paquetes:
- `@kysera/dialects`
- `@kysera/testing`
- Otros paquetes que lo reexportaban

**Impacto:** Si estás importando `DatabaseDialect` en lugar de `Dialect`, TypeScript informará errores.

### 6. Exportaciones de paquetes más limpias {#6-cleaner-package-exports}

La v0.8 elimina reexportaciones heredadas y estandariza la superficie de la API pública en todos los paquetes.

**Impacto:** Algunas importaciones internas o no documentadas podrían dejar de funcionar.

## Cambios incompatibles {#breaking-changes}

:::danger{title="Acción requerida"}
Todas las APIs obsoletas de la v0.7 han sido eliminadas. Debes actualizar tu código antes de actualizar a la v0.8.
:::

### 3. Plugin RLS: `requireContext` ahora es `true` por defecto {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**Qué cambió:**
La opción `requireContext` ahora tiene como valor predeterminado `true` en lugar de `false`. Esta es una mejora de seguridad que previene fugas de datos accidentales.

**Antes (v0.7.x - valor predeterminado permisivo):**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**Después (v0.8.0 - valor predeterminado seguro):**
```typescript
const postRepo = orm.createRepository(createPostRepository)

// Option 1: Always run within RLS context (recommended)
await rlsContext.runAsync(userContext, async () => {
  await postRepo.findAll() // ✅ Properly filtered
})

// Option 2: Use system context for privileged operations
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // ✅ Explicit bypass
})

// Option 3: Opt out of secure defaults (not recommended)
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,       // Restore old behavior
    allowUnfilteredQueries: true // Allow unfiltered access
  })
])
```

**Pasos de migración:**
1. Identifica las rutas de código que no establecen un contexto RLS (trabajos en segundo plano, tareas cron, operaciones del sistema)
2. Envuélvelas en `rlsContext.asSystemAsync()` para un acceso privilegiado explícito
3. O establece `requireContext: false` si necesitas el comportamiento anterior (no recomendado)

### 4. Plugin RLS: `skipTables` eliminado {#4-rls-plugin-skiptables-removed}

**Qué cambió:**
La opción `skipTables` ya no está disponible en la configuración del plugin RLS.

**Antes (v0.7.x con advertencia de obsolescencia):**
<!-- doc-snippet: skip -->
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'audit_trail']  // ❌ Removed in v0.8
  })
])
```

**Después (v0.8.0):**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**Pasos de migración:**
1. Encuentra todas las apariciones de `skipTables` en tu base de código
2. Renómbrala a `excludeTables` (la funcionalidad es idéntica)
3. No se necesitan otros cambios: las opciones funcionan de la misma manera

**Patrón de búsqueda:**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. Alias de tipo `DatabaseDialect` eliminado {#5-databasedialect-type-alias-removed-1}

**Qué cambió:**
El alias de tipo `DatabaseDialect` se ha eliminado. Usa `Dialect` de `@kysera/core` en su lugar.

**Antes (v0.7.x con aviso de obsolescencia):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**Después (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { Dialect } from '@kysera/core'  // ✅ Use this instead

// Or use the re-exported version for convenience
import { Dialect } from '@kysera/dialects'  // ✅ Re-exported from @kysera/core
import { Dialect } from '@kysera/testing'   // ✅ Re-exported from @kysera/core

function query(dialect: Dialect) {
  // ...
}
```

**Pasos de migración:**
1. Encuentra todas las importaciones de `DatabaseDialect`
2. Reemplázalas con `Dialect` del mismo paquete (ahora reexportado desde `@kysera/core`)
3. O impórtalo directamente desde `@kysera/core` si lo prefieres

**Patrón de migración de TypeScript:**
```typescript
// Use TypeScript's rename feature in VS Code:
// 1. Place cursor on "DatabaseDialect"
// 2. Press F2 (Rename Symbol)
// 3. Type "Dialect"
// 4. Press Enter

// Or use find-and-replace:
// Find:    import { DatabaseDialect } from
// Replace: import { Dialect } from
```

**Patrón de búsqueda:**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## Pasos de migración {#migration-steps}

### Paso 1: Revisa las APIs obsoletas de la v0.7 {#step-1-review-v07-deprecations}

Antes de actualizar a la v0.8, asegúrate de haber migrado fuera de todas las APIs obsoletas de la v0.7:

**Comprueba si hay APIs obsoletas:**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

Si encuentras alguna aparición, sigue los pasos de migración en la sección **Cambios incompatibles** anterior.

### Paso 2: Actualiza las dependencias {#step-2-update-dependencies}

Actualiza todos los paquetes de Kysera a la v0.8.x:

```bash
# Update all packages
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5
```

**Dependencias pares:**
Asegúrate de que las dependencias pares estén actualizadas:

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### Paso 3: Actualiza la configuración del plugin RLS {#step-3-update-rls-plugin-configuration}

Reemplaza todas las opciones `skipTables` con `excludeTables`:

**Antes (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'migrations', 'audit_trail']  // ❌ Old option
  })
])
```

**Después (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'migrations', 'audit_trail']  // ✅ New option
  })
])
```

**Migración automatizada:**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### Paso 4: Actualiza las importaciones de tipos {#step-4-update-type-imports}

Reemplaza `DatabaseDialect` con `Dialect`:

**Antes (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'
import type { DatabaseDialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: DatabaseDialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**Después (v0.8.0):**
```typescript
import { Dialect } from '@kysera/dialects'
import type { Dialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**O importa desde @kysera/core directamente:**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**Migración automatizada:**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### Paso 5: Ejecuta la verificación de tipos {#step-5-run-type-checking}

Después de actualizar las importaciones y opciones, verifica que no haya errores de tipos:

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**Errores de tipos comunes:**

1. **Falta excludeTables:**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **Solución:** Reemplaza `skipTables` con `excludeTables`

2. **Tipo desconocido DatabaseDialect:**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **Solución:** Importa `Dialect` en su lugar

### Paso 6: Actualiza las pruebas {#step-6-update-tests}

Si tus pruebas hacen referencia a APIs obsoletas, actualízalas:

**Antes (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { DatabaseDialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: DatabaseDialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        skipTables: ['system_logs']  // ❌ Old option
      })
    ])

    // Test code...
  })
})
```

**Después (v0.8.0):**
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { Dialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: Dialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        excludeTables: ['system_logs']  // ✅ New option
      })
    ])

    // Test code...
  })
})
```

### Paso 7: Ejecuta toda la suite de pruebas {#step-7-run-full-test-suite}

Verifica que todas las pruebas pasen con la v0.8:

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### Paso 8: Actualiza la documentación (si aplica) {#step-8-update-documentation-if-applicable}

Si mantienes documentación interna o ejemplos de código:

1. Actualiza todas las referencias de `skipTables` → `excludeTables`
2. Actualiza todas las referencias de `DatabaseDialect` → `Dialect`
3. Actualiza los números de versión en los ejemplos a v0.8.x

## Ejemplo completo de migración {#complete-migration-example}

Aquí tienes un ejemplo completo que muestra todos los cambios juntos:

**Antes (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { DatabaseDialect } from '@kysera/dialects'  // ❌ Old type
import type { RLSSchema } from '@kysera/rls'

const dialect: DatabaseDialect = 'postgres'  // ❌ Old type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      skipTables: ['migrations', 'system_logs']  // ❌ Old option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

**Después (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Dialect } from '@kysera/dialects'  // ✅ New type
import type { RLSSchema } from '@kysera/rls'

const dialect: Dialect = 'postgres'  // ✅ New type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      excludeTables: ['migrations', 'system_logs']  // ✅ New option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

## Resumen de cambios incompatibles {#breaking-changes-summary}

Esta es la lista completa de cambios incompatibles en la v0.8.0:

### @kysera/core {#kyseracore}

| Cambio                             | Comportamiento anterior      | Comportamiento nuevo                                |
| ---------------------------------- | ---------------------------- | --------------------------------------------------- |
| Codificación interna de cursores   | Carga inmediata de crypto    | Carga diferida de crypto (sin cambios en API pública)|
| Subruta de crypto de cursores      | No disponible                | Disponible mediante `@kysera/core/cursor-crypto`    |

### @kysera/rls {#kyserarls}

| Cambio                           | Comportamiento anterior   | Comportamiento nuevo                              |
| -------------------------------- | ------------------------- | ------------------------------------------------- |
| Valor por defecto `requireContext` | `false` (permisivo)     | `true` (seguro por defecto)                       |
| Opción `skipTables`              | Obsoleta pero disponible  | **Eliminada** - usa `excludeTables`               |

### Alias de tipos {#type-aliases}

| Tipo eliminado      | Reemplazo   | Paquete              |
| ------------------- | ----------- | -------------------- |
| `DatabaseDialect`   | `Dialect`   | `@kysera/dialects`   |
| `DatabaseDialect`   | `Dialect`   | `@kysera/testing`    |

**Nota:** `Dialect` se exporta desde `@kysera/core` y es reexportado por `@kysera/dialects` y `@kysera/testing` por comodidad.

## Solución de problemas {#troubleshooting}

### Problema: "RLSContextError: RLS context required" {#issue-rlscontexterror-rls-context-required}

**Error completo:**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**Causa:** Ejecutar consultas sin contexto RLS después de actualizar a la v0.8.0 (que usa `requireContext: true` por defecto).

**Soluciones:**

```typescript
const postRepo = orm.createRepository(createPostRepository)

// Solution 1: Wrap in RLS context (for user operations)
await rlsContext.runAsync(
  { auth: { userId: user.id, tenantId: user.tenantId, roles: user.roles }, timestamp: new Date() },
  async () => {
    await postRepo.findAll()
  }
)

// Solution 2: Use system context (for background jobs)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll()
})

// Solution 3: Opt out of secure defaults (not recommended)
rlsPlugin({
  schema: rlsSchema,
  requireContext: false,
  allowUnfilteredQueries: true
})
```

### Problema: "Property 'skipTables' does not exist" {#issue-property-skiptables-does-not-exist}

**Error completo:**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**Causa:** Uso de la opción eliminada `skipTables`.

**Solución:** Reemplázala con `excludeTables`:

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### Problema: "Cannot find name 'DatabaseDialect'" {#issue-cannot-find-name-databasedialect}

**Error completo:**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**Causa:** Importación del tipo eliminado `DatabaseDialect`.

**Solución:** Importa `Dialect` en su lugar:

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### Problema: La compilación falla tras la actualización {#issue-build-fails-after-upgrade}

**Causa:** Definiciones de tipos desactualizadas o compilaciones en caché.

**Solución:** Limpia las cachés y vuelve a compilar:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```

### Problema: Las pruebas fallan tras la migración {#issue-tests-fail-after-migration}

**Causa:** Utilidades de prueba o mocks que usan APIs obsoletas.

**Solución:** Busca APIs obsoletas en los archivos de prueba:

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

Luego actualiza según los pasos de migración anteriores.

### Problema: Los plugins de terceros no funcionan {#issue-third-party-plugins-dont-work}

**Causa:** Es posible que los plugins de terceros aún utilicen APIs obsoletas.

**Solución:**
1. Comprueba si el plugin tiene una versión compatible con la v0.8
2. Ponte en contacto con el autor del plugin para que lo actualice a la v0.8
3. Si el plugin no tiene mantenimiento, considera hacer un fork y actualizarlo

**Solución temporal:**
Permanece en la v0.7.x hasta que los plugins se actualicen, o migra a los plugins oficiales de Kysera.
## Lista de verificación de migración {#migration-checklist}

Usa esta lista de verificación para garantizar una migración completa:

- [ ] **Actualizar package.json** - Todos los paquetes de Kysera a ^0.8.0
- [ ] **Gestionar el contexto RLS** - Asegúrate de que todas las consultas se ejecuten dentro de `rlsContext.runAsync()` o usa `asSystemAsync()` para operaciones del sistema
- [ ] **Reemplazar skipTables** - Todas las ocurrencias reemplazadas por `excludeTables`
- [ ] **Reemplazar DatabaseDialect** - Todas las ocurrencias reemplazadas por `Dialect`
- [ ] **Actualizar las importaciones** - Importar `Dialect` desde el paquete correcto
- [ ] **Ejecutar verificación de tipos** - Sin errores de TypeScript
- [ ] **Actualizar las pruebas** - Todos los archivos de prueba migrados (verifica si hay RLSContextError en las pruebas)
- [ ] **Ejecutar la suite de pruebas** - Todas las pruebas pasan
- [ ] **Actualizar la documentación** - Documentación interna actualizada (si aplica)
- [ ] **Revisar el registro de cambios** - Verifica si hay cambios específicos de algún paquete

## Script de migración automatizada {#automated-migration-script}

Usa este script de bash para automatizar la mayor parte de la migración:

```bash
#!/bin/bash

# kysera-v08-migrate.sh - Automated migration to v0.8.0

echo "🔄 Migrating to Kysera v0.8.0..."

# 1. Replace skipTables with excludeTables
echo "📝 Replacing skipTables with excludeTables..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +

# 2. Replace DatabaseDialect with Dialect
echo "📝 Replacing DatabaseDialect with Dialect..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +

# 3. Update package.json
echo "📦 Updating dependencies..."
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5

# 4. Clear cache and rebuild
echo "🧹 Clearing cache..."
turbo daemon clean
rm -rf node_modules/.cache

# 5. Run type checking
echo "🔍 Running type check..."
pnpm typecheck

# 6. Run tests
echo "🧪 Running tests..."
pnpm test

echo "✅ Migration complete!"
echo ""
echo "⚠️  Please review the changes and verify all tests pass."
echo "📚 See migration guide: https://kysera.dev/docs/guides/migration-v08"
```

**Uso:**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**Nota:** Revisa siempre los cambios automatizados antes de hacer commit.

## Próximos pasos {#next-steps}

Después de migrar correctamente a la v0.8:

1. **Revisa el registro de cambios:** [Notas de la versión v0.8.0](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **Actualiza CI/CD:** Asegúrate de que los pipelines de despliegue usen la v0.8.x
3. **Monitorea posibles incidencias:** Vigila los casos límite en producción
4. **Planifica la siguiente actualización:** La v0.9 ya está disponible — consulta la [Guía de migración v0.8 → v0.9](/es/docs/guides/migration-v09)

## Obtener ayuda {#getting-help}

Si encuentras problemas durante la migración:

- **Documentación:** Consulta la [Referencia de la API](/es/docs/api/overview)
- **GitHub Issues:** [Reporta un error o haz una pregunta](https://github.com/kysera-dev/kysera/issues)

## Ver también {#see-also}

- [Guía de migración v0.6 → v0.7](/es/docs/guides/migration-v07) - Guía de migración anterior
- [Plugin RLS](/es/docs/plugins/rls) - Documentación de Row-Level Security
- [API de dialectos](/es/docs/api/dialects) - Soporte de dialectos de bases de datos
- [Guía de pruebas](/es/docs/guides/testing) - Mejores prácticas para pruebas
- [Mejores prácticas](/es/docs/guides/best-practices) - Patrones para producción
- [Registro de cambios](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) - Registro de cambios completo
