---
title: "Guía de migración v0.8 → v0.9"
description: "Actualización de Kysera v0.8 a v0.9 (kysely 0.29)"
slug: "/es/docs/guides/migration-v09"
locale: "es"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# Guía de migración: v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

La versión v0.9 actualiza el conjunto de herramientas a **kysely 0.29**, refuerza la capa de operadores de consulta y cierra varios fallos silenciosos detectados durante una auditoría completa del código base. La mayoría de las aplicaciones se actualizan sin cambios en el código; los cambios incompatibles siguientes son correcciones de comportamientos que ya eran incorrectos o peligrosos.

## Requisitos {#requirements}

| Requisito | v0.8 | v0.9 |
| --------- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

Aspectos destacados de Kysely 0.29 relevantes para los usuarios de Kysera: los helpers en tiempo de compilación `$pickTables`/`$omitTables`, transacciones controladas en todas partes, cancelación de consultas mediante `AbortSignal` y las exportaciones de migración movidas a `'kysely/migration'` (Kysera incluye su propio ejecutor, por lo que no se necesitan cambios de importación para `@kysera/migrations`).

## Correcciones de comportamiento incompatibles {#breaking-behavior-corrections}

### 1. Los valores de operador mal formados ahora lanzan una excepción (`InvalidOperatorValueError`) {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

Anteriormente, un operador válido con un valor mal formado **descartaba silenciosamente el filtro** y devolvía toda la tabla:

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

Si dependías del comportamiento anterior, corrige el valor del operador: nunca estuvo filtrando lo que creías.

### 2. `$ne` / `$nin` ahora siguen la semántica NULL de MongoDB {#2-ne--nin-now-follow-mongodb-null-semantics}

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

`$in: [x, null]` ahora también coincide con las filas NULL.

### 3. `$ilike` es portable {#3-ilike-is-portable}

`$ilike` se compila a `LOWER(col) LIKE LOWER(pattern)` y funciona en todos los dialectos (antes emitía la palabra clave `ILIKE` de PostgreSQL, lo que fallaba en MySQL/SQLite/MSSQL). Los usuarios de PostgreSQL que necesiten `ILIKE` nativo (índices de trigramas) deben usar la DAL o kysely sin procesar.

### 4. `orderBy` y los nombres de columnas dinámicos se validan {#4-orderby-and-dynamic-column-names-are-validated}

`paginate({ orderBy: 'name desc' })` antes se dejaba pasar y ordenaba mal en silencio en algunos dialectos; ahora lanza una excepción. Pasa la columna y la dirección por separado: `paginate({ orderBy: 'name', orderDirection: 'desc' })`.

La validación de nombres de columnas ya no depende de `NODE_ENV`: las comprobaciones de forma del identificador se ejecutan siempre (son económicas) y las comprobaciones estrictas de lista blanca se ejecutan cuando proporcionas `allowedColumns`. Desarrollo y producción ahora se comportan de forma idéntica.

### 5. Correcciones en `withTransaction` de la DAL: isolationLevel y anidamiento con ámbito de esquema {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

Se corrigen dos fallos silenciosos en `@kysera/dal`:

- `withTransaction(db, fn, { isolationLevel })` ahora sí aplica el nivel. Los constructores de Kysely son inmutables: el código anterior descartaba el constructor devuelto por `setIsolationLevel()`, de modo que cada transacción se ejecutaba con el valor predeterminado del dialecto aunque pareciera configurada.
- Un contexto con ámbito de esquema creado dentro de una transacción (`createContext(ctx.db.withSchema(...), ...)`) ya no pierde la detección de transacciones: una llamada anidada a `withTransaction` sobre él ahora abre correctamente un **savepoint** en lugar de intentar una segunda transacción de nivel superior (kysely 0.29 lo rechaza; SQLite de conexión única entraba en interbloqueo).

### 6. `testWithIsolation` usa `setIsolationLevel` de kysely {#6-testwithisolation-uses-kyselys-setisolationlevel}

`testWithIsolation` de `@kysera/testing` ya no emite un `SET TRANSACTION ISOLATION LEVEL` sin procesar (que fallaba dentro de transacciones activas de MySQL y era un error de sintaxis en SQLite). Ahora delega en el constructor de transacciones consciente del dialecto de kysely.

## Nuevas capacidades {#new-capabilities}

### El ejecutor cubre todas las API de instancias derivadas (incluido kysely 0.29) {#executor-covers-every-derived-instance-api-incl-kysely-029}

Los plugins ya no se pierden silenciosamente en:

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)` (antes solo se exponía `execute`)
- Transacciones controladas `startTransaction()`, incluidas las derivadas de savepoints
- Callbacks de `connection()`
- La forma de CTE de expresión directa `with(name, query)` (novedad en kysely 0.29)

Los getters `#private` nativos (`db.schema`, introspección) ahora funcionan a través del proxy; antes `executor.schema.createTable(...)` lanzaba `Cannot read private member`.

### Las referencias a tablas con alias son seguras {#aliased-table-references-are-safe}

`selectFrom('users as u')` antes hacía fallar soft-delete (SQL no válido) o, peor aún, omitía silenciosamente los filtros de plugins cuando había una lista blanca `tables:` configurada. Los plugins ahora reciben el nombre base de la tabla junto con `context.alias` / `context.tableExpression`, y los plugins integrados califican sus condiciones con el alias. La forma de array de cross-join aplica los plugins por cada entrada.

Autores de plugins personalizados: calificad las condiciones de columna con `context.alias ?? context.table`.

### Bloqueo de asesoramiento en el ejecutor de migraciones {#migration-runner-advisory-lock}

Los despliegues concurrentes ya no ejecutan las migraciones por duplicado: el ejecutor toma un `pg_try_advisory_lock` de PostgreSQL / `GET_LOCK` de MySQL alrededor de cada ejecución (`advisoryLock: true` por defecto, `lockTimeoutMs: 60000`). Consulta la [guía de migraciones](/es/docs/guides/migrations#concurrent-deployments-advisory-lock).

### `detectDialect` identifica instancias reales de SQLite/MSSQL {#detectdialect-identifies-real-sqlitemssql-instances}

La detección ahora se basa en el estilo de marcador de posición de parámetros (`$1` / `?` / `@1`), que es inequívoco en todos los compiladores de kysely. Las instancias reales de SQLite antes se notificaban como `postgres` (ambos usan comillas dobles para los identificadores), lo que enviaba formatos de marca de tiempo incorrectos a los plugins en SQLite.

### Correcciones en el adaptador de MySQL (`@kysera/dialects`) {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns` gestionan las claves de resultado en mayúsculas de `information_schema` de MySQL 8 (antes devolvían entradas `undefined`)
- `getDatabaseSize` convierte en números las cadenas DECIMAL/BIGINT que devuelven los controladores (también en el adaptador de PostgreSQL)

## Endurecimiento de seguridad (capa de plugins) {#security-hardening-plugin-layer}

### RLS ahora aplica políticas de filtrado en mutaciones de la ruta DAL {#rls-now-enforces-filter-policies-on-dal-path-mutations}

Anteriormente `executor.updateTable(...)` / `executor.deleteFrom(...)` (la ruta DAL) no recibían **ninguna comprobación de RLS**: un contexto del inquilino 1 podía sobrescribir o eliminar filas del inquilino 2. Las sentencias UPDATE y DELETE ahora reciben los mismos predicados de filtro que SELECT añadidos a nivel de SQL; si falta el contexto (y `allowUnfilteredQueries: false`), no coinciden con ninguna fila.

**Limitación de INSERT:** un INSERT no tiene cláusula WHERE que acotar. Las comprobaciones de políticas a nivel de valor (`allow`/`validate`) se ejecutan en los envoltorios de repositorio: canaliza las inserciones a través de repositorios o usa el RLS nativo de la base de datos como respaldo.

### soft-delete: los métodos «with deleted» ya no omiten otros plugins {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` / `hardDelete()` usaban la instancia sin procesar de Kysely, omitiendo silenciosamente **todos** los plugins; combinado con RLS, esto filtraba filas de otros inquilinos. Ahora usan una exclusión con ámbito (`withPluginMetadata(executor, { includeDeleted: true })` de `@kysera/executor`): solo se omite el predicado de soft-delete, mientras que RLS y el resto siguen aplicándose.

### soft-delete acota UPDATE/DELETE {#soft-delete-narrows-updatedelete}

Las actualizaciones y eliminaciones genéricas a través del ejecutor ahora llevan `deleted_at IS NULL`: las filas eliminadas lógicamente ya no pueden modificarse ni eliminarse de forma permanente en silencio mediante la ruta genérica. `softDelete`/`restore`/`hardDelete` se excluyen internamente (`softDelete` sigue siendo idempotente).

### Los nombres de CTE se excluyen de la interceptación de plugins {#cte-names-are-excluded-from-plugin-interception}

`executor.with('t', qb => ...)` antes trataba `t` como una tabla real: soft-delete emitía `t.deleted_at` (SQL no válido). Los cuerpos de los CTE siguen interceptándose; los nombres de CTE registrados se omiten. La forma de constructor de nombres mediante callback (`with(cte => cte('name')...)`) no tiene un nombre conocido estáticamente y no se rastrea.

### Los repositorios ORM conservan los plugins dentro de las transacciones {#orm-repositories-keep-plugins-inside-transactions}

`repo.withTransaction(trx)` en un repositorio creado mediante `createORM` solía devolver un repositorio **sin plugins**: sin métodos de soft-delete, sin marcas de tiempo, sin filas de auditoría y sin comprobaciones de RLS, de forma silenciosa. Ahora vuelve a ejecutar toda la cadena de extensión de plugins sobre una transacción envuelta por plugins.

## Recordatorio del patrón recomendado {#recommended-pattern-reminder}

`repo.transaction(fn)` entrega al callback una `Transaction` sin procesar de kysely. Las llamadas sobre el repositorio **externo** dentro del callback siguen vinculadas al ejecutor base: escapan de la transacción y, debido al mutex estricto de conexión única de kysely 0.29, producen un interbloqueo en SQLite. Vuelve a vincular siempre:

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## Cambios de empaquetado {#packaging-changes}

- `@kysera/executor` es ahora una dependencia peer **obligatoria** de soft-delete / timestamps / audit / rls (los cuatro importan valores en tiempo de ejecución desde él; las instalaciones sin él fallaban al importar).
- `RLSPluginOptionsSchema` se ha movido de la entrada principal de `@kysera/rls` a `@kysera/rls/schema`: la entrada principal ya no importa directamente `zod` (que es una dependencia peer opcional), en línea con el resto de plugins.
