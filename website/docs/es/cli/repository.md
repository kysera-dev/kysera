---
title: "repository"
description: "Introspección y gestión de repositorios"
slug: "/es/docs/cli/repository"
locale: "es"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

Herramientas de introspección y gestión de repositorios para analizar y validar tus clases de repositorio.

## Comandos {#commands}

| Comando    | Descripción                                             |
| ---------- | ------------------------------------------------------- |
| `list`     | Lista todas las clases de repositorio del proyecto      |
| `inspect`  | Inspecciona un repositorio en detalle                   |
| `validate` | Valida los esquemas frente a la base de datos           |
| `methods`  | Muestra los métodos de repositorio disponibles          |

## list {#list}

Lista todas las clases de repositorio encontradas en el proyecto.

```bash
kysera repository list [options]
```

### Opciones {#options}

| Opción                   | Descripción                                                          |
| ------------------------ | -------------------------------------------------------------------- |
| `-d, --directory <path>` | Directorio a analizar (por defecto: src)                             |
| `-p, --pattern <glob>`   | Patrón de archivos a coincidir (por defecto: \**/*Repository.ts)     |
| `--show-methods`         | Muestra los métodos del repositorio                                  |
| `--show-schemas`         | Muestra los esquemas de entidad                                      |
| `--json`                 | Emite la salida en formato JSON                                      |
| `--config <path>`        | Ruta al archivo de configuración                                     |

### Ejemplos {#examples}

```bash
# List all repositories
kysera repository list

# List with method details
kysera repository list --show-methods

# List with schema information
kysera repository list --show-schemas

# Scan a different directory
kysera repository list --directory lib

# Custom file pattern
kysera repository list --pattern "**/*Repo.ts"

# Output as JSON for scripting
kysera repository list --json
```

### Salida {#output}

**Vista de tabla (por defecto):**

| Repositorio    | Tabla | Ruta                        | Métodos | Funciones |
| -------------- | ----- | --------------------------- | ------- | --------- |
| UserRepository | users | src/repos/UserRepository.ts | 12      | V P S     |

Indicadores de funciones:

- `V` - Tiene validación (Zod/Valibot)
- `P` - Tiene paginación
- `S` - Tiene borrado lógico (soft delete)

**Vista detallada (con `--show-methods` o `--show-schemas`):**

```
UserRepository
  Path: src/repos/UserRepository.ts
  Table: users
  Entity: UserEntity
  Stats:
    Lines: 150
    Methods: 12
    [OK] Has validation
    [OK] Has pagination
    [OK] Has soft delete

  Methods:
    * findById()
    * findByEmail()
    * create()
    * update()
    ...
```

### Resumen {#summary}

El comando ofrece un resumen que muestra:

- Total de repositorios encontrados
- Porcentaje con validación
- Porcentaje con paginación
- Porcentaje con borrado lógico

## inspect {#inspect}

Inspecciona un repositorio específico en detalle.

```bash
kysera repository inspect [options]
```

El repositorio se selecciona con `-f/--file` o `-c/--className` — no hay ningún argumento posicional.

### Opciones {#options-1}

| Opción                   | Descripción                                |
| ------------------------ | ------------------------------------------ |
| `-f, --file <path>`      | Archivo del repositorio a inspeccionar     |
| `-c, --className <name>` | Nombre de la clase del repositorio         |
| `--show-ast`             | Muestra el árbol de sintaxis abstracta     |
| `--show-dependencies`    | Muestra el grafo de dependencias           |
| `--show-complexity`      | Muestra métricas de complejidad            |
| `--show-database`        | Muestra información de la tabla en BD      |
| `--json`                 | Emite la salida en formato JSON            |
| `--config <path>`        | Ruta al archivo de configuración           |

### Ejemplos {#examples-1}

```bash
# Inspect by class name
kysera repository inspect -c UserRepository

# Inspect a specific file
kysera repository inspect -f src/repos/UserRepository.ts

# Include dependency graph and complexity metrics
kysera repository inspect -c UserRepository --show-dependencies --show-complexity

# Cross-check against the database table
kysera repository inspect -c UserRepository --show-database
```

### Salida {#output-1}

La inspección proporciona:

- Ruta y ubicación del archivo
- Nombre de la tabla
- Tipo de entidad
- Todos los métodos con sus firmas
- Dependencias
- Plugins utilizados
- Detalles del esquema de validación

## validate {#validate}

Valida los esquemas de repositorio frente al esquema real de la base de datos.

```bash
kysera repository validate [options]
```

### Opciones {#options-2}

| Opción                   | Descripción                                                          |
| ------------------------ | -------------------------------------------------------------------- |
| `-d, --directory <path>` | Directorio a analizar (por defecto: src)                             |
| `-p, --pattern <glob>`   | Patrón de archivos a coincidir (por defecto: \**/*Repository.ts)     |
| `--fix`                  | Intenta corregir los problemas                                       |
| `--force`                | Confirma las correcciones automáticas sin solicitar confirmación     |
| `--strict`               | Validación estricta (falla ante advertencias)                        |
| `--show-details`         | Muestra resultados de validación detallados                          |
| `--json`                 | Emite la salida en formato JSON                                      |
| `--config <path>`        | Ruta al archivo de configuración                                     |

### Ejemplos {#examples-2}

```bash
# Validate all repositories
kysera repository validate

# Strict validation with details
kysera repository validate --strict --show-details

# Validate a different directory
kysera repository validate -d lib

# Attempt automatic fixes
kysera repository validate --fix
```

### Comprobaciones de validación {#validation-checks}

El validador comprueba:

| Comprobación            | Descripción                                                        |
| ----------------------- | ------------------------------------------------------------------ |
| Existencia de columnas  | Las propiedades del esquema coinciden con las columnas de la BD    |
| Compatibilidad de tipos | Los tipos de TypeScript coinciden con los tipos SQL                |
| Campos anulables        | Las propiedades opcionales coinciden con las restricciones NULL    |
| Claves primarias        | Los campos de ID coinciden con la definición de clave primaria     |
| Claves foráneas         | Las referencias coinciden con las restricciones de clave foránea   |

### Salida {#output-2}

```
Validating repositories against database schema...

UserRepository → users
  [OK] All 8 columns match

OrderRepository → orders
  [WARN] Column 'shipping_address' is nullable in DB but required in schema
  [ERR] Column 'legacy_id' exists in DB but not in schema

ProductRepository → products
  [OK] All 12 columns match

Summary:
  Validated: 3 repositories
  Passed: 2
  Warnings: 1
  Errors: 1
```

## methods {#methods}

Muestra los métodos disponibles en todos los repositorios.

```bash
kysera repository methods [options]
```

### Opciones {#options-3}

| Opción                    | Descripción                                                             |
| ------------------------- | ----------------------------------------------------------------------- |
| `-r, --repository <name>` | Nombre de la clase del repositorio                                      |
| `-f, --file <path>`       | Ruta del archivo del repositorio                                        |
| `-g, --group-by <type>`   | Agrupa por: visibility, type, category (por defecto: visibility)        |
| `--filter <pattern>`      | Filtra métodos por patrón de nombre                                     |
| `--show-signatures`       | Muestra las firmas completas de los métodos                             |
| `--show-examples`         | Muestra ejemplos de uso                                                 |
| `--show-complexity`       | Muestra métricas de complejidad                                         |
| `--markdown`              | Emite la salida como documentación Markdown                             |
| `--json`                  | Emite la salida en formato JSON                                         |
| `--config <path>`         | Ruta al archivo de configuración                                        |

### Ejemplos {#examples-3}

```bash
# List all methods
kysera repository methods

# Show full signatures
kysera repository methods --show-signatures

# Filter by pattern
kysera repository methods --filter "find*"

# Group by method type
kysera repository methods --group-by type

# Methods of a single repository, as markdown docs
kysera repository methods -r UserRepository --markdown
```

### Salida {#output-3}

**Vista predeterminada:**

```
Repository Methods

UserRepository:
  • findById
  • findByEmail
  • findActive
  • create
  • update
  • delete
  • softDelete

OrderRepository:
  • findById
  • findByUser
  • findByStatus
  • create
  • updateStatus
  ...
```

**Con firmas:**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## Casos de uso {#use-cases}

### Revisión de código {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### Sincronización con la base de datos {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### Documentación {#documentation}

```bash
# Generate method inventory
kysera repository methods --file src/repositories/UserRepository.ts --json > repository-methods.json

# Export repository details
kysera repository list --json --show-methods > repositories.json
```

### Incorporación {#onboarding}

```bash
# Understand available queries
kysera repository methods --filter "find*"

# Inspect specific repository
kysera repository inspect -c UserRepository
```

## Configuración {#configuration}

Los comandos de repositorio analizan el directorio indicado por `-d/--directory` (por defecto: `src`) con el glob `-p/--pattern` (por defecto: `**/*Repository.ts`). Las ubicaciones de salida para el código generado provienen de la sección `generate` de `kysera.config.ts`:

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## Véase también {#see-also}

- [Comandos de generación](/es/docs/cli/generate) - Genera código de repositorio
- [@kysera/repository](/es/docs/api/repository) - API de repositorios
- [Patrón Repository](/es/docs/core-concepts/repository-pattern) - Conceptos sobre repositorios
