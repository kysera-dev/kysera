---
title: "Descripción general de la CLI"
description: "Descripción general e instalación de la herramienta CLI de Kysera"
slug: "/es/docs/cli/overview"
locale: "es"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# CLI de Kysera {#kysera-cli}

Interfaz de línea de comandos para Kysera: gestión de bases de datos, migraciones, generación de código y más.

## Instalación {#installation}

Usa Node.js 22.18 o posterior para la CLI. Configura el [registro de Omnitron](/es/docs/getting-started#prerequisites) en la raíz del proyecto. El registro también suministra `@xec-sh/kit` y actúa como proxy para dependencias de terceros. La lectura de paquetes no requiere inicio de sesión.

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## Inicio rápido {#quick-start}

Ejecuta estos comandos desde el proyecto configurado. La plantilla inicial crea su propia configuración de registro. Usa un directorio nuevo y una base de datos de desarrollo vacía. Para inspeccionar los archivos antes de instalar las dependencias, añade `--no-install` y ejecuta `npm install` después en el proyecto generado.

```bash
npm exec -- kysera init my-app --database postgres --package-manager npm --no-git
cd my-app
cp .env.example .env
# Set credentials and DB_NAME in .env for an existing PostgreSQL database.
npm exec -- kysera doctor

npm exec -- kysera migrate create add_users_table
# Implement up and down in the generated migration to create and drop users.
npm exec -- kysera migrate up

# Generate database types, then CRUD operations for the users table.
npm exec -- kysera generate database
npm exec -- kysera generate crud users
npm exec -- kysera health check
```

## Opciones globales {#global-options}

```
--version              Show CLI version
--verbose              Detailed output
--quiet                Minimal output
--dry-run              Preview when the selected command supports it
--config <path>        Custom configuration file
--json                 Output as JSON
--no-color             Disable colors
--env <environment>    Set environment (default: development)
-h, --help             Display help
```

Las banderas globales se reconocen **tanto antes como después** del subcomando — `kysera --json migrate status` y `kysera migrate status --json` se comportan de forma idéntica. Cuando un subcomando define la misma bandera, prevalece el valor indicado en el subcomando.

El comando raíz registra deliberadamente `--version` y `--quiet` solo como banderas largas, de modo que las abreviaturas de una sola letra como `-v` y `-q` siempre pertenezcan al subcomando que invoques: `kysera migrate status -v` habilita la salida detallada y `kysera query analyze -q "SELECT 1"` pasa la consulta.

## Contratos de la CLI {#cli-contracts}

Estos contratos se cumplen en cada comando — crea scripts sobre ellos con confianza:

- **stdout es para datos, stderr es para diagnósticos.** Los resultados (JSON, tablas, SQL generado) van a stdout; las notas de progreso, advertencias y errores van a stderr. `kysera migrate list --json > list.json` nunca captura ruido del indicador de progreso.
- **JSON es un formato de salida, no un consentimiento.** Los comandos con resultados JSON los emiten en stdout; los errores usan un documento JSON (`{ "error": { name, message, code, suggestions } }`) en stderr. La edición interactiva no puede ejecutarse en modo JSON; `init --json` falla antes de escribir porque la creación inicial de proyectos no tiene un contrato de resultado JSON.
- **Códigos de salida.** `0` en caso de éxito, `1` ante cualquier fallo. `--help` y `--version` salen con `0`. `kysera doctor` sale con `0` cuando ninguna comprobación falla (se permiten advertencias).
- **La confirmación es explícita.** La creación/clonación protegida de esquemas, purgas, restauración de auditoría, cambios masivos de plugins, restablecimientos de configuración y correcciones automáticas requieren una confirmación positiva. Sin ambos flujos TTY, o en modo JSON, fallan con `CONFIRMATION_REQUIRED` a menos que se pase `--force`. El rechazo o la cancelación del aviso nunca se convierten en consentimiento.
- **El soporte de ejecución en seco es declarado.** El comando seleccionado debe incluir `--dry-run` en su ayuda; de lo contrario, `DRY_RUN_UNSUPPORTED` detiene la ejecución antes de su acción. Las migraciones y los generadores de auditoría/RLS implementan vistas previas sin escrituras.
- **Inicio.** El árbol de comandos se registra de forma anticipada y las dependencias pesadas se cargan de forma diferida.
- **Versión desde el paquete.** `kysera --version` informa la versión del paquete `@kysera/cli`.

## Grupos de comandos {#command-groups}

### [init](/es/docs/cli/init) {#init}

Omite el nombre para iniciar la configuración interactiva, o pasa un nombre y opciones para una ejecución automatizada.

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/es/docs/cli/doctor) {#doctor}

Diagnostica el entorno, la configuración, el controlador y el estado de la base de datos.

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/es/docs/cli/migrate) {#migrate}

Gestión de migraciones de base de datos, construida sobre `@kysera/migrations` (con bloqueo consultivo y verificación por suma de comprobación).

```bash
kysera migrate create <name>
kysera migrate up
kysera migrate down              # rolls back the most recent migration
kysera migrate status --json
kysera migrate list
kysera migrate baseline --all    # adopt an existing schema
kysera migrate verify            # detect drift in executed migrations
kysera migrate reset             # rollback everything (dangerous)
kysera migrate fresh             # drop all tables and re-run (dangerous)
```

### [generate](/es/docs/cli/generate) {#generate}

Generación de código a partir del esquema de la base de datos (alias: `kysera g`).

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/es/docs/cli/db) {#db}

Utilidades de base de datos.

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/es/docs/cli/schema) {#schema}

Gestión de esquemas de PostgreSQL para arquitecturas multiinquilino.

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/es/docs/cli/health) {#health}

Supervisión del estado.

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/es/docs/cli/test) {#test}

Gestión del entorno de pruebas.

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/es/docs/cli/audit) {#audit}

Registro de auditoría y seguimiento del historial.

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/es/docs/cli/rls) {#rls}

Row-Level Security nativo de PostgreSQL a partir de un módulo `defineRLSSchema`.

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/es/docs/cli/debug) {#debug}

Herramientas de depuración y análisis de rendimiento.

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/es/docs/cli/query) {#query}

Utilidades de consulta de base de datos.

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/es/docs/cli/repository) {#repository}

Introspección y gestión de repositorios.

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/es/docs/cli/plugin) {#plugin}

Gestión y configuración de plugins.

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## Configuración {#configuration}

Crea `kysera.config.ts` en la raíz de tu proyecto. Exporta un objeto plano o usa [`defineConfig`](/es/docs/cli/configuration#configuration-file) para comprobación de tipos.

```typescript example
export default {
  database: {
    dialect: 'postgres',
    // Connection string or object; ${VAR} is interpolated from the environment
    connection: '${DATABASE_URL}'
    // Alternatively for postgres/mysql: host, port, database, user, password, ssl
  },
  migrations: {
    directory: './migrations'
  },
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

Los ajustes se resuelven con la precedencia **banderas > entorno > `.env` > archivo de configuración > valores por defecto**: un archivo `.env` en el directorio de trabajo se carga automáticamente (nunca sobrescribe variables ya definidas en el entorno), `DATABASE_URL` sobrescribe la conexión configurada y `KYSERA_CONFIG` indica un archivo de configuración cuando no se proporciona `--config`. Consulta [Configuración](/es/docs/cli/configuration) para la referencia completa.

## Autocompletado de shell {#shell-completions}

Los scripts de autocompletado con tabulador para bash, zsh y fish se generan a partir del árbol real de comandos (los 15 comandos de nivel superior y los 61 subcomandos, incluidas las opciones por subcomando y los valores enumerados). Se encuentran en el repositorio de Kysera bajo [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) — descarga el archivo correspondiente a tu shell:

```bash
# Bash — add to ~/.bashrc or ~/.bash_profile
source /path/to/kysera.bash

# Zsh
mkdir -p ~/.zsh/completions
cp kysera.zsh ~/.zsh/completions/_kysera
echo 'fpath=(~/.zsh/completions $fpath)' >> ~/.zshrc
echo 'autoload -U compinit && compinit' >> ~/.zshrc

# Fish
cp kysera.fish ~/.config/fish/completions/
```

El autocompletado también cubre valores de opciones enumerados; por ejemplo, `kysera init --database <TAB>` ofrece `postgres mysql sqlite`.

## Entornos soportados {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **Bases de datos**: PostgreSQL, MySQL, SQLite
