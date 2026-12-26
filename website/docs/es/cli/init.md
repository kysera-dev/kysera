---
title: "init"
description: "Inicializar un nuevo proyecto Kysera"
slug: "/es/docs/cli/init"
locale: "es"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

Genera un proyecto inicial con la [CLI de Kysera](/es/docs/cli/overview#installation) mediante indicaciones interactivas o opciones de línea de comandos. La CLI escribe la [URL del registro Omnitron](/es/docs/getting-started#prerequisites) en el archivo `.npmrc` del nuevo proyecto. También escribe `pnpm-workspace.yaml` para pnpm o `.yarnrc.yml` para Yarn. Los ajustes generados no contienen credenciales y dejan intacta tu configuración de usuario.

La plantilla inicial requiere Node.js 22.18.0 o posterior. Fija los paquetes de Kysera a la versión de la CLI y utiliza los rangos de dependencias de la CLI para Kysely y el controlador seleccionado. Las plantillas TypeScript de PostgreSQL y SQLite incluyen los tipos de su controlador.

La función generada `checkConnection()` ejecuta `SELECT 1`, lo que funciona antes de la primera migración. Una consulta fallida hace que la plantilla básica termine con un código de estado distinto de cero, la ruta de estado REST devuelva HTTP 503 y el resolver de estado GraphQL informe `unhealthy`.

## Uso {#usage}

```bash
kysera init [project-name]
```

Omite el nombre del proyecto para una configuración interactiva en una terminal. En un script, pasa explícitamente el nombre del proyecto y las opciones. `--json` no es compatible y falla antes de escribir archivos.

:::caution{title="Directorio actual"}
Un directorio con nombre debe ser nuevo o estar vacío. `kysera init .` puede coexistir con archivos no relacionados. Comprueba las rutas previstas antes de escribir y se niega a sobrescribir archivos existentes. Una configuración del gestor de paquetes, un archivo de bloqueo o `node_modules` puede provocar `REGISTRY_CONFLICT`. En ese caso, elige un directorio nuevo.

Con Git habilitado, un directorio `.git` existente o un destino de Git explícito en el entorno provoca `GIT_TARGET_CONFLICT`. La inicialización intenta confirmar solo los archivos generados. Usa `--no-git --no-install` para revisarlos antes de ejecutar cualquiera de los pasos. Si el instalador falla, corrige el problema indicado y ejecuta el comando de instalación del gestor de paquetes seleccionado en el proyecto generado.
:::

## Opciones {#options}

```
-t, --template <name>         Project template (default: basic)
                              Options: basic, api, graphql, monorepo
-d, --database <dialect>      Database dialect (default: postgres)
                              Options: postgres, mysql, sqlite
-p, --plugins <list>          Comma-separated plugin names
                              Default: timestamps,soft-delete
--package-manager <pm>        Package manager (npm/pnpm/yarn/bun)
--typescript                  Use TypeScript (default: true)
--no-typescript               Use JavaScript
--git                         Initialize git repository (default: true)
--no-git                      Skip git initialization
--install                     Install dependencies (default: true)
--no-install                  Skip dependency installation
```

## Plantillas {#templates}

Los árboles siguientes muestran las plantillas de TypeScript. Todas incluyen un módulo de base de datos y un archivo de entorno de ejemplo. Los proyectos de PostgreSQL y MySQL también incluyen `SECURITY.md`.

### basic {#basic}

Configuración mínima con los paquetes principales:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   └── repositories/
├── migrations/
├── tests/
├── package.json
├── tsconfig.json
├── kysera.config.ts
├── .env.example
├── .npmrc
├── .gitignore
├── README.md
└── SECURITY.md
```

### api {#api}

Configuración de API REST con Express.js:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   └── middleware/
├── migrations/
└── ...
```

### graphql {#graphql}

Servidor GraphQL con Apollo:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── schema/
│   ├── dataloaders/
│   ├── resolvers/
│   └── repositories/
└── ...
```

### monorepo {#monorepo}

Estructura de directorios de monorepo:

```text
my-app/
├── apps/
│   ├── api/
│   └── worker/
├── packages/
│   ├── database/
│   ├── repositories/
│   └── schemas/
└── ...
```

Para la plantilla `monorepo`, `--package-manager pnpm` añade `apps/*` y `packages/*` a `pnpm-workspace.yaml`. Las demás plantillas de pnpm usan `.`. Añade tu propia configuración de Turbo si quieres orquestación de tareas.

## Plugins disponibles {#available-plugins}

Los paquetes seleccionados se añaden como dependencias y se marcan como habilitados en la configuración de la CLI. El módulo `database` de la plantilla inicial crea una instancia de Kysely. Registra los plugins con [`createExecutor`](/es/docs/api/executor) o [`createORM`](/es/docs/api/repository) para habilitar su comportamiento en tiempo de ejecución.

- `timestamps` - Marcas de tiempo automáticas created_at/updated_at
- `soft-delete` - Funcionalidad de eliminación lógica
- `audit` - Registro de auditoría
- `rls` - Seguridad a nivel de fila

## Ejemplos {#examples}

### Modo interactivo {#interactive-mode}

```bash
kysera init
```

### No interactivo {#non-interactive}

```bash
# API with PostgreSQL
kysera init my-app -d postgres -t api

# GraphQL with MySQL
kysera init my-app -d mysql -t graphql

# With specific plugins
kysera init my-app -p timestamps,audit,rls

# Current directory (empty)
kysera init . -d postgres --no-git
```

### Proyectos JavaScript {#javascript-projects}

En Kysera 0.10.7, `--no-typescript` crea archivos fuente JavaScript ESM, `kysera.config.js` y `eslint.config.js`. Omite `tsconfig.json`, los scripts de compilación y comprobación de tipos de TypeScript, y las dependencias de desarrollo exclusivas de TypeScript. Las migraciones generadas usan el patrón `{timestamp}_{name}.js`.

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

El script `migrate:create` generado pasa `--no-ts`. Para una invocación directa de la CLI, usa `kysera migrate create create_users --no-ts`. La aplicación se ejecuta desde `src/index.js`, y `npm run dev` usa el modo de observación de Node.

## Archivos generados {#generated-files}

### kysera.config.ts {#kyseraconfigts}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'my-app',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || ''
  },
  migrations: {
    directory: './migrations'
  },
  plugins: {
    timestamps: { enabled: true },
    softDelete: { enabled: true }
  }
}
```

El estado de las migraciones se registra en la tabla predeterminada `migrations`; establece `migrations.tableName` solo si necesitas una distinta.

### .env.example {#envexample}

```
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=my-app
DB_USER=postgres
DB_PASSWORD=

# Application
NODE_ENV=development
PORT=3000
```

Copia el archivo a `.env` y establece las credenciales de una base de datos existente. La CLI lee `.env` en el directorio de trabajo y conserva las variables ya establecidas en el entorno. La plantilla inicial independiente lee `process.env`. Para una plantilla inicial compilada de TypeScript, carga el archivo explícitamente al ejecutar Node.

```bash
npm run build
node --env-file=.env dist/index.js
```
