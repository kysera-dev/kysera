---
title: "doctor"
description: "Diagnostica el entorno, la configuración, el driver y el estado de la base de datos"
slug: "/es/docs/cli/doctor"
locale: "es"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

Comprobación rápida del estado del entorno en una sola ejecución. Recurre a `kysera doctor` cuando algo no encaje —la CLI no encuentra tu configuración, un driver no carga o las migraciones se comportan de forma inesperada— o como primer paso en un pipeline de CI para fallar rápido antes de ejecutar migraciones. Analiza el runtime, el descubrimiento y la validación de la configuración, el driver de base de datos, la conectividad con la base de datos, el estado de las migraciones y las versiones instaladas de los paquetes `@kysera/*`, y luego imprime un informe con resultados de éxito, advertencia o fallo (`pass`/`warn`/`fail`).

```bash
kysera doctor
```

## Opciones {#options}

| Opción                | Descripción                              |
| --------------------- | ---------------------------------------- |
| `--json`              | Muestra la salida en formato JSON        |
| `-c, --config <path>` | Ruta al archivo de configuración         |

## Qué se comprueba {#what-gets-checked}

Las comprobaciones usan el espacio de nombres `<section>.<name>` y se agrupan en cinco secciones:

| Sección    | Comprobaciones                                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`  | Versión de Node frente a la restricción `engines` de la CLI (`>=22.18.0`); plataforma y arquitectura (informa Bun cuando se ejecuta bajo Bun)                    |
| `config`   | Qué archivo de configuración ganó el descubrimiento (`--config` > `KYSERA_CONFIG` > búsqueda ascendente); variables visibles (`DATABASE_URL`, `.env`); validación  |
| `drivers`  | Si el driver para el dialecto configurado (`pg`, `mysql2` o `better-sqlite3`) se puede importar y qué versión resuelve                                           |
| `database` | Conectividad con latencia (`SELECT 1`); estado de migraciones (presencia de la tabla de seguimiento, conteo de ejecutadas frente a pendientes)                      |
| `versions` | La propia versión de la CLI más cada paquete `@kysera/*` encontrado en `node_modules`, con una advertencia cuando las versiones difieren de la CLI                |

Cada sonda informa sus comprobaciones en lugar de abortar: un entorno roto es la entrada esperada aquí, por lo que una sonda fallida se convierte en una comprobación `fail` y las secciones restantes se siguen ejecutando. Las comprobaciones que dependen de un requisito previo ausente (sin base de datos configurada o base de datos inaccesible) se informan como advertencias omitidas en lugar de fallos.

## Código de salida {#exit-code}

`kysera doctor` termina con código `0` cuando ninguna comprobación falla —se permiten advertencias— y con `1` en caso contrario. Eso permite usarlo directamente como puerta de verificación en CI.

## Ejemplo {#example}

```bash
$ kysera doctor

Kysera Doctor

Runtime
  [OK] node: v24.13.0 (satisfies >=22.18.0)
  [OK] platform: darwin arm64 (node v24.13.0)

Configuration
  [OK] discovery: /work/my-app/kysera.config.ts
  [OK] env: DATABASE_URL not set; .env present; --config not given
  [OK] validation: valid (dialect: postgres)

Drivers
  [OK] pg: v8.23.1 (dialect: postgres)

Database
  [OK] connect: connected in 4ms (dialect: postgres)
  [WARN] migrations: 12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'

Versions
  [OK] cli: @kysera/cli v0.10.7
  [OK] packages: 4 package(s) at v0.10.7: core@0.10.7, dal@0.10.7, executor@0.10.7, repository@0.10.7

Summary: 9 pass, 1 warn, 0 fail
```

## Salida JSON {#json-output}

Con `--json` el informe es un único objeto: `checks` es un array de `{ id, status, detail }` y `summary` agrega los conteos, siendo `summary.status` el peor estado individual:

```bash
kysera doctor --json
```

```json
{
  "checks": [
    { "id": "runtime.node", "status": "pass", "detail": "v24.13.0 (satisfies >=22.18.0)" },
    { "id": "config.validation", "status": "pass", "detail": "valid (dialect: postgres)" },
    { "id": "database.connect", "status": "pass", "detail": "connected in 4ms (dialect: postgres)" },
    { "id": "database.migrations", "status": "warn", "detail": "12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'" }
  ],
  "summary": { "pass": 9, "warn": 1, "fail": 0, "status": "warn" }
}
```

## Recetas de CI {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="Las advertencias son informativas"}
Las migraciones pendientes, un archivo de configuración ausente (se usan los valores predeterminados) o la divergencia de versiones entre `@kysera/*` aparecen como `warn`, no como `fail`: el código de salida sigue siendo `0`. Usa la forma más estricta `jq -e '.summary.status == "pass"'` cuando quieras que las advertencias también detengan el build.
:::

## Véase también {#see-also}

- [health](/es/docs/cli/health) — comprobaciones de salud periódicas y métricas una vez que el entorno es correcto
- [migrate](/es/docs/cli/migrate) — actúa sobre la advertencia de migraciones pendientes
- [Configuración](/es/docs/cli/configuration) — cómo funcionan el descubrimiento y la precedencia de la configuración
