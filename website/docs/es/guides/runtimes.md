---
title: "Node.js, Bun y Deno"
description: "Ejecutar Kysera en distintos entornos de ejecución de JavaScript: qué está garantizado, qué se prueba y configuración por entorno"
slug: "/es/docs/guides/runtimes"
locale: "es"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js, Bun y Deno {#node-js-bun-and-deno}

Kysera apunta a los tres entornos de ejecución JavaScript del lado del servidor. Esta guía explica qué significa en concreto "multi-entorno" para estos paquetes, qué partes son específicas del entorno (principalmente los drivers) y cómo inicializar cada entorno de ejecución.

## Qué significa multi-entorno aquí {#what-cross-runtime-means-here}

- **Solo ESM.** Cada paquete publica `"type": "module"` con exportaciones exclusivamente ESM — sin compilaciones CommonJS.
- **Compilaciones neutrales respecto a la plataforma.** Los paquetes se empaquetan como ESM moderno plano, sin shims específicos de Node ni interoperabilidad CJS integrada; cualquier elemento específico del entorno (módulos integrados de Node, drivers de base de datos) permanece externo al paquete.
- **Kysely es una dependencia par de las 13 bibliotecas.** Instálala junto con el driver de tu base de datos. La CLI declara directamente Kysely y sus drivers compatibles.
- **Los módulos integrados de Node se usan con moderación y con el prefijo `node:`**, que Node, Bun y Deno resuelven por igual:
  - `node:crypto` da soporte a la paginación por cursor firmada en `@kysera/core/cursor-crypto` y a la validación de clave pública en la CLI y `@kysera/testing`.
  - `node:async_hooks` — `AsyncLocalStorage` en `@kysera/rls` para la propagación de contexto. Compatible con los tres entornos de ejecución.
- **Detección del entorno en lugar de suposiciones** donde el entorno difiere realmente: `getEnv` (abajo) para variables de entorno, y los helpers de apagado de `@kysera/infra`, que comprueban el soporte de señales del proceso y recurren a una advertencia más apagado manual (`createShutdownController`) cuando no está disponible.

Las bibliotecas declaran **Node.js >= 22** y **Bun >= 1.0**. La CLI y los proyectos que genera requieren **Node.js >= 22.18.0**. Deno no tiene un equivalente a `engines`; se asumen versiones recientes de Deno con soporte para especificadores `npm:`.

### Probado frente a esperado que funcione {#tested-vs-expected-to-work}

Siendo precisos sobre las garantías:

- La suite completa de pruebas (unitarias + integración multibase de datos contra PostgreSQL, MySQL y SQLite) se ejecuta bajo **Node.js**; CI utiliza Node 22.x y 24.x.
- **Bun** y **Deno** se verifican mediante la misma prueba de humo (`test/runtime-compatibility.mjs`). Importa los 13 paquetes bajo cada entorno y ejercita las características sensibles al entorno de ejecución (firma de cursores con `node:crypto`, contexto RLS con `node:async_hooks`):

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- Los **drivers** de base de datos se ejercitan en la suite automatizada únicamente en Node. En Bun y Deno, se espera que los drivers listados a continuación funcionen según su propio soporte de entorno, pero no forman parte de la matriz automatizada de este repositorio.

## Variables de entorno: `getEnv` {#environment-variables-getenv}

`getEnv` de `@kysera/core` lee variables de entorno en cualquier entorno — `process.env` en Node.js y Bun, `Deno.env.get()` en Deno — y devuelve `undefined` (en lugar de lanzar un error) en navegadores o cuando Deno se ejecuta sin `--allow-env`:

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## Los drivers son la parte específica del entorno {#drivers-are-the-runtime-specific-part}

Kysera en sí es agnóstico al dialecto; las restricciones del entorno de ejecución provienen de los dialectos de Kysely y sus drivers subyacentes. Kysely 0.29 incluye `PostgresDialect` (`pg`), `MysqlDialect` (`mysql2`), `SqliteDialect` (handles compatibles con `better-sqlite3`) y `MssqlDialect` (`tedious` + `tarn`).

| Dialecto / driver | Node.js ≥ 22 | Bun ≥ 1.0 | Deno |
| ----------------- | ------------ | --------- | ---- |
| `PostgresDialect` + `pg` | Probado en este repo | Se espera que funcione | Se espera que funcione vía `npm:pg` |
| `SqliteDialect` + `better-sqlite3` | Probado en este repo | Se espera que funcione (Node-API) | No recomendado (addon nativo) |
| `MysqlDialect` + `mysql2` | Probado en este repo | Se espera que funcione | No cubierto aquí |
| `MssqlDialect` + `tedious` | Compatible | No cubierto aquí | No cubierto aquí |

:::tip

En Bun, prefiere `better-sqlite3` para SQLite — es el driver que usan las propias suites de pruebas de este repositorio, y Bun lo carga como un módulo Node-API normal. El módulo integrado `bun:sqlite` de Bun requiere un dialecto de Kysely de terceros que este proyecto no usa ni prueba; si adoptas uno, valídalo tú mismo frente a tu carga de trabajo.

:::

En Deno, evita los addons nativos: elige una base de datos de red (PostgreSQL vía `npm:pg` es el camino directo) en lugar de SQLite.

## Arranque por entorno {#per-runtime-bootstrap}

El mismo código de Kysera se ejecuta en todas partes; solo cambian la importación del driver y la configuración de la conexión.

### Node.js (PostgreSQL) {#nodejs-postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { getEnv } from '@kysera/core'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

### Bun (SQLite mediante better-sqlite3) {#bun-sqlite-via-better-sqlite3}

```typescript standalone
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'
import { createExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new SqliteDialect({ database: new SQLite('app.db') })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Ejecuta con `bun run app.ts` — no hace falta paso de compilación; Bun ejecuta TypeScript directamente.

### Deno (PostgreSQL mediante especificadores npm:) {#deno-postgresql-via-npm-specifiers}

Apunta el archivo `.npmrc` de tu proyecto al [registro de Omnitron](/es/docs/getting-started#prerequisites) antes de resolver las importaciones `npm:`. Haz commit del lockfile de Deno resultante.

```typescript
// app.ts — run with: deno run --allow-env --allow-net app.ts
import { Kysely, PostgresDialect } from 'npm:kysely@^0.29.10'
import pg from 'npm:pg@^8.23.1'
import { createExecutor } from 'npm:@kysera/executor@0.10.7'
import { getEnv } from 'npm:@kysera/core@0.10.7'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Para proyectos más grandes, mueve los especificadores `npm:` al mapa `imports` de `deno.json` para que los archivos fuente usen importaciones simples de `kysely` / `@kysera/*` y sigan siendo portables entre entornos.

Dos notas sobre Deno:

- `getEnv` necesita `--allow-env`; sin él, devuelve `undefined` en lugar de lanzar un error.
- Deno requiere el prefijo `node:` en las importaciones de módulos integrados. Las compilaciones publicadas de Kysera ya garantizan esto — un paso posterior a la compilación restaura los prefijos que el empaquetador elimina — por lo que `@kysera/core/cursor-crypto` y `@kysera/rls` se cargan sin problemas en Deno.

## Relacionado {#related}

- [Primeros pasos](/es/docs/getting-started)
- [Configuración multibase de datos](/es/docs/guides/multi-database) — configuración detallada de conexión por dialecto
- [Operaciones en producción](/es/docs/guides/production) — comprobaciones de estado, resiliencia, apagado
- [Solución de problemas](/es/docs/guides/troubleshooting)
