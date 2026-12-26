---
title: "rls"
description: "Genera políticas nativas de Row-Level Security para PostgreSQL"
slug: "/es/docs/cli/rls"
locale: "es"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

Utilidades de Row-Level Security para políticas nativas de PostgreSQL. Cuando defines políticas con `defineRLSSchema` de [@kysera/rls](/es/docs/plugins/rls), el plugin puede aplicarlas en la capa del ORM, pero PostgreSQL también puede aplicarlas en la propia base de datos mediante `CREATE POLICY`. Estos comandos traducen tu módulo de esquema RLS a ese SQL nativo: `rls generate` imprime (o escribe) las sentencias en bruto y `rls migration` las envuelve en una migración de Kysely lista para ejecutarse.

Ninguno de los dos comandos se conecta a la base de datos: solo cargan tu configuración (para confirmar que el dialecto es PostgreSQL) y tu módulo de esquema.

## Referencia rápida {#quick-reference}

| Comando                        | Descripción                                                                   |
| ------------------------------ | ----------------------------------------------------------------------------- |
| `rls generate <schema-module>` | Genera sentencias RLS nativas de PostgreSQL a partir de un módulo de esquema RLS |
| `rls migration <schema-module>`| Genera un archivo de migración de Kysely que aplica las políticas              |

:::warning{title="Solo PostgreSQL"}
El RLS nativo está dirigido a las funciones de seguridad por fila de PostgreSQL. Con cualquier otro dialecto configurado, ambos comandos fallan desde el inicio (`RLS_DIALECT_ERROR`). Para MySQL y SQLite, utiliza en su lugar `rlsPlugin()` a nivel de ORM de `@kysera/rls`.
:::

## El módulo de esquema {#the-schema-module}

Ambos comandos reciben la ruta a un módulo que exporta por defecto el resultado de `defineRLSSchema(...)` (también se aceptan las exportaciones con nombre `rlsSchema` o `schema` como alternativa). Solo las políticas que incluyen SQL nativo en `using` o `withCheck` se convierten en sentencias `CREATE POLICY`; las políticas exclusivas del ORM (`filter`/`validate`, o condiciones de función sin SQL) se omiten con un aviso.

```typescript title="rls/schema.ts" example standalone
import { defineRLSSchema } from '@kysera/rls'

export default defineRLSSchema({
  posts: {
    policies: [
      {
        type: 'allow',
        operation: 'read',
        role: 'app_user',
        condition: '', // ORM-side rule; empty string for native-only policies
        using: "tenant_id = current_setting('app.tenant_id')::uuid"
      },
      {
        type: 'allow',
        operation: 'create',
        role: 'app_user',
        condition: '',
        withCheck: "tenant_id = current_setting('app.tenant_id')::uuid"
      }
    ]
  }
})
```

:::tip{title="condition es obligatorio"}
`defineRLSSchema` valida cada política y exige una propiedad `condition` (la regla que evalúa el plugin del ORM: una función o una cadena). Para políticas que solo existen como SQL nativo, pasa `condition: ''` y coloca el SQL en `using`/`withCheck`.
:::

Reglas de carga de módulos:

- Los módulos compilados `.js`/`.mjs`/`.cjs` siempre se cargan.
- Los módulos `.ts`/`.mts` se cargan cuando el entorno de ejecución puede importar TypeScript: Node.js >= 22.18 (eliminación de tipos de sintaxis borrable) o Bun. Dado que la propia CLI requiere Node >= 22.18, los módulos simples con anotaciones de tipos funcionan directamente; los módulos que usan sintaxis no borrable (enums, namespaces) deben compilarse primero.
- Las importaciones propias del módulo deben resolverse correctamente: `@kysera/rls` debe estar instalado en tu proyecto.

## rls generate {#rls-generate}

Imprime el SQL nativo en stdout o escríbelo en un archivo.

```bash
kysera rls generate ./rls/schema.ts
```

### Opciones {#options}

| Opción                     | Descripción                                                               |
| -------------------------- | ------------------------------------------------------------------------- |
| `-o, --output <file>`      | Escribe el SQL en un archivo en lugar de stdout                           |
| `--drop`                   | Genera sentencias DROP/DISABLE en lugar de CREATE/ENABLE                  |
| `--functions`              | Anteponer las funciones auxiliares de contexto RLS (`rls_current_user_id`, ...) |
| `-s, --schema <name>`      | Nombre del esquema de PostgreSQL (predeterminado: `public`)               |
| `--policy-prefix <prefix>` | Prefijo para los nombres de políticas generadas (predeterminado: `rls`)   |
| `--no-force`               | Omite `FORCE ROW LEVEL SECURITY` (los propietarios de tabla omiten RLS)   |
| `--json`                   | Emite `{ statements: [...] }` como JSON                                   |
| `-c, --config <path>`      | Ruta al archivo de configuración                                          |

### Ejemplo {#example}

```bash
$ kysera rls generate ./rls/schema.ts
ALTER TABLE "public"."posts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."posts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "rls_posts_allow_0"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR SELECT
  USING (tenant_id = current_setting('app.tenant_id')::uuid);

CREATE POLICY "rls_posts_allow_1"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR INSERT
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

Los nombres de las políticas siguen el formato `<prefix>_<table>_<type>_<index>` a menos que una política defina su propio `name`.

Cuando hay múltiples comandos, la primera política conserva su nombre base. Los comandos posteriores añaden un sufijo como `_update`. Los cuatro comandos distintos producen una única política `FOR ALL`.

Usa el mismo esquema y las mismas opciones para revertir los cambios. El comando `--drop` apunta únicamente a los nombres de políticas generados a partir de ese esquema, incluidos los nombres explícitos. La seguridad por fila permanece habilitada si queda alguna otra política en la tabla.

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

`--functions` antepone las funciones auxiliares SQL `STABLE` sobre las que pueden construirse las políticas (`rls_current_user_id()`, `rls_current_tenant_id()`, `rls_current_roles()`, `rls_has_role()`, `rls_current_permissions()`, `rls_has_permission()`), cada una leyendo una variable de sesión `app.*`. No se puede combinar con `--drop`.

Con `-o/--output`, se crea el directorio de destino si es necesario y se imprime un resumen en stdout; la opción global `--dry-run` informa lo que se escribiría sin tocar el archivo.

:::warning{title="FORCE está activado de forma predeterminada"}
El SQL generado incluye `FORCE ROW LEVEL SECURITY`, por lo que incluso el propietario de la tabla queda sujeto a las políticas. Pasa `--no-force` si tu aplicación se conecta como el rol propietario y debe omitir RLS — y ten en cuenta lo que eso implica para la aplicación de las reglas.
:::

## rls migration {#rls-migration}

Genera un archivo de migración de Kysely en lugar de SQL en bruto: las mismas sentencias envueltas en `up()`/`down()`, escritas en tu directorio de migraciones junto al resto de tus migraciones.

```bash
kysera rls migration ./rls/schema.ts
```

### Opciones {#options-1}

| Opción                     | Descripción                                                             |
| -------------------------- | ----------------------------------------------------------------------- |
| `-d, --dir <path>`         | Directorio de migraciones (predeterminado: según la configuración)      |
| `-n, --name <name>`        | Nombre de la migración (predeterminado: `rls_policies`)                 |
| `-s, --schema <name>`      | Nombre del esquema de PostgreSQL (predeterminado: `public`)             |
| `--policy-prefix <prefix>` | Prefijo para los nombres de políticas generadas (predeterminado: `rls`) |
| `--no-force`               | Omite `FORCE ROW LEVEL SECURITY` (los propietarios de tabla omiten RLS) |
| `--no-functions`           | Omite las funciones auxiliares de contexto RLS de la migración          |
| `-c, --config <path>`      | Ruta al archivo de configuración                                        |

### Ejemplo {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

El archivo se nombra `<timestamp>_<name>.ts`, coincidiendo con los nombres de archivo de `kysera migrate create`, de modo que [`kysera migrate up`](/es/docs/cli/migrate) lo recoge en orden. Su función `up()` crea las funciones de contexto (salvo que se use `--no-functions`), habilita la seguridad por fila y crea las políticas; `down()` vuelve a eliminarlas. Si ya existe un archivo con el mismo nombre, el comando falla en lugar de sobrescribirlo; la opción global `--dry-run` muestra una vista previa sin escribir nada.

Ten en cuenta que los valores predeterminados difieren deliberadamente: `rls generate` omite las funciones auxiliares salvo que pases `--functions`, mientras que `rls migration` las incluye salvo que pases `--no-functions` — una migración debe ser autocontenida.

## Flujo de trabajo típico {#typical-workflow}

```bash
# 1. Define policies once, in code
#    (rls/schema.ts default-exporting defineRLSSchema({...}))

# 2. Emit a migration and apply it
kysera rls migration ./rls/schema.ts -n enable_rls
kysera migrate up

# 3. In the application, set the session variables the policies read
#    (app.tenant_id etc.) — the @kysera/rls plugin does this for you
#    when configured with the same schema.
```

## Véase también {#see-also}

- [plugin @kysera/rls](/es/docs/plugins/rls) — aplicación a nivel de ORM del mismo esquema y cómo se establece el contexto de sesión
- [migrate](/es/docs/cli/migrate) — cómo aplicar la migración generada
- [schema](/es/docs/cli/schema) — gestión multi-tenant de esquema por inquilino, una estrategia de aislamiento alternativa
