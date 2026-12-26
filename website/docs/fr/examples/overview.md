---
title: "Aperçu des exemples"
description: "Applications d'exemple prêtes pour la production"
slug: "/fr/docs/examples/overview"
locale: "fr"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# Exemples {#examples}

Applications d'exemple prêtes pour la production illustrant les modèles de conception de Kysera.

:::info{title="Documentation vs Code source"}
Cette documentation présente les **modèles recommandés pour la production** utilisant l'API complète de Kysera, y compris les plugins. Les applications d'exemple réelles dans `/examples/` sont des **démonstrations simplifiées** qui peuvent ne pas utiliser toutes les fonctionnalités présentées ici. Utilisez cette documentation comme guide pour concevoir des applications prêtes pour la production.
:::

## Exemples disponibles {#available-examples}

### [Application de blog](/fr/docs/examples/blog-app) {#blog-application}

Exemple fondamental présentant les fonctionnalités de base de Kysera.

**Fonctionnalités :**

- Modèle repository avec validation Zod
- Suppression logique (`soft delete`) avec restauration
- Pagination (par offset et par curseur)
- Intégration des contrôles de santé (`health checks`)
- Gestion des transactions

**Idéal pour :** Apprendre les bases, créer des applications CRUD simples.

### [Application e-commerce](/fr/docs/examples/e-commerce) {#e-commerce-application}

Modèles avancés pour les systèmes e-commerce en production.

**Fonctionnalités :**

- Transactions ACID complexes
- Gestion des stocks avec verrouillage
- Opérations sur le panier d'achat
- Cycle de vie des commandes (machine à états)
- Validation des stocks

**Idéal pour :** Comprendre les transactions et la logique métier complexe.

### [SaaS multi-tenant](/fr/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

Modèles d'architecture multi-tenant pour les systèmes d'entreprise.

**Fonctionnalités :**

- Isolation des locataires (colonne discriminante)
- Filtrage automatique par locataire
- Contexte limité à la requête
- Protection inter-locataires
- Journalisation d'audit par locataire

**Idéal pour :** Applications SaaS, systèmes d'entreprise.

## Parcours d'apprentissage {#learning-path}

1. **Commencez par l'application de blog** - Apprenez le modèle repository, la validation et les opérations CRUD de base
2. **Passez à l'e-commerce** - Comprenez les transactions, les machines à états et le verrouillage
3. **Explorez le multi-tenant** - Maîtrisez l'isolation des locataires, la RLS et la gestion du contexte

## Modèles courants {#common-patterns}

### Fabrique de repository {#repository-factory}

Tous les exemples utilisent le modèle de fabrique de repository écrit manuellement :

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

### Utilisation des transactions {#transaction-usage}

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

### Stratégie de validation {#validation-strategy}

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

## Exécution des exemples {#running-examples}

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
