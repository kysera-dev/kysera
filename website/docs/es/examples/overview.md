---
title: "Resumen de ejemplos"
description: "Aplicaciones de ejemplo listas para producción"
slug: "/es/docs/examples/overview"
locale: "es"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# Ejemplos {#examples}

Aplicaciones de ejemplo listas para producción que demuestran los patrones de Kysera.

:::info{title="Documentación frente al código fuente"}
Esta documentación muestra **patrones recomendados para producción** utilizando la API completa de Kysera, incluidos los plugins. Las aplicaciones de ejemplo reales en `/examples/` son **demostraciones simplificadas** que pueden no usar todas las características que se muestran aquí. Usa esta documentación como guía para construir aplicaciones en producción.
:::

## Ejemplos disponibles {#available-examples}

### [Aplicación de blog](/es/docs/examples/blog-app) {#blog-application}

Ejemplo fundamental que demuestra las características principales de Kysera.

**Características:**

- Patrón de repositorio con validación mediante Zod
- Borrado lógico con restauración
- Paginación (por desplazamiento y por cursor)
- Integración de comprobaciones de estado
- Gestión de transacciones

**Ideal para:** Aprender lo básico, aplicaciones CRUD simples.

### [Aplicación de comercio electrónico](/es/docs/examples/e-commerce) {#e-commerce-application}

Patrones avanzados para sistemas de comercio electrónico en producción.

**Características:**

- Transacciones ACID complejas
- Gestión de inventario con bloqueos
- Operaciones del carrito de compras
- Ciclo de vida de pedidos (máquina de estados)
- Validación de existencias

**Ideal para:** Comprender transacciones, lógica de negocio compleja.

### [SaaS multi-inquilino](/es/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

Patrones de arquitectura multi-inquilino empresarial.

**Características:**

- Aislamiento de inquilinos (columna discriminadora)
- Filtrado automático de inquilinos
- Contexto con alcance por solicitud
- Protección entre inquilinos
- Registro de auditoría por inquilino

**Ideal para:** Aplicaciones SaaS, sistemas empresariales.

## Ruta de aprendizaje {#learning-path}

1. **Comienza con la aplicación de blog** - Aprende el patrón de repositorio, validación y CRUD básico
2. **Pasa al comercio electrónico** - Comprende transacciones, máquinas de estados y bloqueos
3. **Explora Multi-Tenant** - Domina el aislamiento de inquilinos, RLS y la gestión de contexto

## Patrones comunes {#common-patterns}

### Fábrica de repositorios {#repository-factory}

Todos los ejemplos utilizan el patrón manual de fábrica de repositorios:

```typescript example
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'
import { z } from 'zod'

// Validation schemas
export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Repository factory function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number) {
      // ... implementation
    },
    async create(input: unknown) {
      const validated = CreateUserSchema.parse(input)
      // ... implementation
    }
    // ... other methods
  }
}
```

### Uso de transacciones {#transaction-usage}

```typescript
await db.transaction().execute(async trx => {
  // Create repositories with transaction executor
  const userRepo = createUserRepository(trx)
  const postRepo = createPostRepository(trx)

  const user = await userRepo.create({
    email: 'user@example.com',
    name: 'John Doe'
  })

  await postRepo.create({
    user_id: user.id,
    title: 'My First Post',
    content: 'Hello World'
  })

  // Both succeed or both fail
})
```

### Estrategia de validación {#validation-strategy}

```typescript standalone
import { z } from 'zod'
import type { Generated, Selectable } from 'kysely'

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
type Input = z.infer<typeof CreateUserSchema>
type UsersTable = Input & { id: Generated<number>; created_at: Generated<Date> }
type User = Input & { id: number; createdAt: Date }

// Row mapper for domain types
const mapUserRow = (row: Selectable<UsersTable>): User => ({
  id: row.id,
  email: row.email,
  name: row.name,
  createdAt: row.created_at
})
```

## Ejecución de los ejemplos {#running-examples}

```bash
# Clone repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera

# Install dependencies
pnpm install

# Navigate to example
cd examples/blog-app

# Set up database
createdb blog_example
cp .env.example .env

# Run migrations
pnpm migrate

# Start example
pnpm dev
```
