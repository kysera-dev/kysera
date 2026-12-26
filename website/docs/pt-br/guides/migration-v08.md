---
title: "Guia de migração v0.7 → v0.8"
description: "Atualizando do Kysera v0.7 para v0.8"
slug: "/pt-br/docs/guides/migration-v08"
locale: "pt-br"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# Guia de migração: v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

Este guia aborda a migração do Kysera v0.7 para a v0.8, que é uma **versão de grande limpeza** que remove APIs obsoletas e padroniza convenções de nomenclatura em toda a base de código.

## Visão geral {#overview}

A **versão 0.8** é um lançamento com mudanças incompatíveis focado em:

- **RLS seguro por padrão** - `requireContext` agora tem `true` como padrão para maior segurança
- **Remoção de APIs obsoletas** - Todas as opções e aliases de tipo obsoletos da v0.7 foram removidos
- **Nomenclatura padronizada** - Uso consistente do tipo `Dialect` em todos os pacotes
- **Superfície de API mais limpa** - Importações simplificadas e menos exportações legadas

:::warning{title="Mudanças incompatíveis"}
A v0.8 remove todas as APIs obsoletas da v0.7. Se você ainda não migrou para longe das APIs obsoletas, **revise primeiro o guia de migração da v0.7** e depois siga este guia para concluir sua atualização para a v0.8.
:::

## O que mudou na v0.8 {#whats-changed-in-v08}

### 1. A codificação de cursor agora carrega crypto sob demanda {#1-cursor-encoding-now-lazy-loads-crypto}

A codificação de cursor dentro de `paginateCursor` e `paginateCursorSimple` agora carrega sob demanda o mecanismo de segurança de cursor, de modo que `node:crypto` só é carregado quando a assinatura/criptografia de cursor é realmente utilizada. Isso preserva a compatibilidade entre runtimes (Node.js, Bun, Deno) para consumidores que não precisam de cursores assinados.

Nenhuma alteração nos pontos de chamada é necessária: ambas as funções de paginação já eram assíncronas, e os cursores permanecem strings opacas fluindo por `pagination.nextCursor` e pela opção `cursor`. (`encodeCursor`/`decodeCursor` são helpers internos — eles nunca foram exportações públicas de `@kysera/core`.)

### 2. Criptografia de cursor disponível como exportação de subcaminho {#2-cursor-crypto-available-as-subpath-export}

As funções de assinatura e criptografia de cursor agora estão disponíveis por meio de uma exportação de subcaminho dedicada para evitar carregar `node:crypto` para consumidores que não precisam disso:

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

O tipo `CursorSecurityOptions` continua sendo reexportado a partir do ponto de entrada principal `@kysera/core`.

### 3. Plugin RLS: `requireContext` agora tem `true` como padrão {#3-rls-plugin-requirecontext-now-defaults-to-true}

**Impacto:** Esta é uma melhoria de segurança.

O plugin RLS agora exige contexto por padrão para maior segurança. Anteriormente, consultas sem contexto RLS eram executadas sem filtro, o que podia levar a vazamentos acidentais de dados em aplicações multi-tenant.

**Impacto:** Se sua aplicação possui caminhos de código executados sem contexto RLS (por exemplo, jobs em segundo plano, operações do sistema), você deve:
- Envolvê-los em `rlsContext.asSystemAsync()` (recomendado)
- Ou definir explicitamente `requireContext: false` nas opções do plugin

### 4. Plugin RLS: opção `skipTables` removida {#4-rls-plugin-skiptables-option-removed}

A opção obsoleta `skipTables` no plugin RLS foi completamente removida. Essa opção foi marcada como obsoleta na v0.7.x em favor da opção mais descritiva `excludeTables`.

**Impacto:** Se você ainda estiver usando `skipTables`, seu código quebrará na v0.8.

### 5. Alias de tipo `DatabaseDialect` removido {#5-databasedialect-type-alias-removed}

O alias de tipo `DatabaseDialect` foi removido de vários pacotes:
- `@kysera/dialects`
- `@kysera/testing`
- Outros pacotes que o reexportavam

**Impacto:** Se você estiver importando `DatabaseDialect` em vez de `Dialect`, o TypeScript reportará erros.

### 6. Exportações de pacotes mais limpas {#6-cleaner-package-exports}

A v0.8 remove reexportações legadas e padroniza a superfície da API pública em todos os pacotes.

**Impacto:** Algumas importações não documentadas ou internas podem não funcionar mais.

## Mudanças incompatíveis {#breaking-changes}

:::danger{title="Ação obrigatória"}
Todas as APIs obsoletas da v0.7 foram removidas. Você deve atualizar seu código antes de atualizar para a v0.8.
:::

### 3. Plugin RLS: `requireContext` agora tem `true` como padrão {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**O que mudou:**
A opção `requireContext` agora tem `true` como padrão em vez de `false`. Essa é uma melhoria de segurança que evita vazamentos acidentais de dados.

**Antes (v0.7.x - padrão permissivo):**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**Depois (v0.8.0 - padrão seguro):**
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

**Etapas de migração:**
1. Identifique os caminhos de código que não definem contexto RLS (jobs em segundo plano, tarefas cron, operações do sistema)
2. Envolva-os em `rlsContext.asSystemAsync()` para acesso privilegiado explícito
3. Ou defina `requireContext: false` se precisar do comportamento antigo (não recomendado)

### 4. Plugin RLS: `skipTables` removido {#4-rls-plugin-skiptables-removed}

**O que mudou:**
A opção `skipTables` não está mais disponível na configuração do plugin RLS.

**Antes (v0.7.x com aviso de depreciação):**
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

**Depois (v0.8.0):**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**Etapas de migração:**
1. Encontre todas as ocorrências de `skipTables` na sua base de código
2. Renomeie para `excludeTables` (a funcionalidade é idêntica)
3. Nenhuma outra alteração é necessária - as opções funcionam da mesma maneira

**Padrão de busca:**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. Alias de tipo `DatabaseDialect` removido {#5-databasedialect-type-alias-removed-1}

**O que mudou:**
O alias de tipo `DatabaseDialect` foi removido. Em vez disso, use `Dialect` de `@kysera/core`.

**Antes (v0.7.x com aviso de depreciação):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**Depois (v0.8.0):**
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

**Etapas de migração:**
1. Encontre todas as importações de `DatabaseDialect`
2. Substitua por `Dialect` do mesmo pacote (agora reexportado de `@kysera/core`)
3. Ou importe diretamente de `@kysera/core`, se preferir

**Padrão de migração TypeScript:**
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

**Padrão de busca:**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## Etapas de migração {#migration-steps}

### Etapa 1: Revisar depreciações da v0.7 {#step-1-review-v07-deprecations}

Antes de atualizar para a v0.8, certifique-se de ter migrado todas as depreciações da v0.7:

**Verifique se há APIs obsoletas:**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

Se encontrar alguma ocorrência, siga as etapas de migração na seção **Mudanças incompatíveis** acima.

### Etapa 2: Atualizar dependências {#step-2-update-dependencies}

Atualize todos os pacotes do Kysera para a v0.8.x:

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

**Dependências de pares (peer dependencies):**
Certifique-se de que as peer dependencies estejam atualizadas:

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### Etapa 3: Atualizar a configuração do plugin RLS {#step-3-update-rls-plugin-configuration}

Substitua todas as opções `skipTables` por `excludeTables`:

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

**Depois (v0.8.0):**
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

**Migração automatizada:**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### Etapa 4: Atualizar importações de tipos {#step-4-update-type-imports}

Substitua `DatabaseDialect` por `Dialect`:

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

**Depois (v0.8.0):**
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

**Ou importe diretamente de @kysera/core:**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**Migração automatizada:**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### Etapa 5: Executar verificação de tipos {#step-5-run-type-checking}

Após atualizar importações e opções, verifique se não há erros de tipo:

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**Erros de tipo comuns:**

1. **`excludeTables` ausente:**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **Correção:** Substitua `skipTables` por `excludeTables`

2. **Tipo `DatabaseDialect` desconhecido:**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **Correção:** Importe `Dialect` no lugar

### Etapa 6: Atualizar os testes {#step-6-update-tests}

Se os seus testes fazem referência a APIs obsoletas, atualize-os:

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

**Depois (v0.8.0):**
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

### Etapa 7: Executar a suíte completa de testes {#step-7-run-full-test-suite}

Verifique se todos os testes passam na v0.8:

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### Etapa 8: Atualizar a documentação (se aplicável) {#step-8-update-documentation-if-applicable}

Se você mantém documentação interna ou exemplos de código:

1. Atualize todas as referências de `skipTables` → `excludeTables`
2. Atualize todas as referências de `DatabaseDialect` → `Dialect`
3. Atualize os números de versão nos exemplos para v0.8.x

## Exemplo completo de migração {#complete-migration-example}

Aqui está um exemplo completo mostrando todas as alterações juntas:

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

**Depois (v0.8.0):**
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

## Resumo das mudanças incompatíveis {#breaking-changes-summary}

Esta é a lista completa de mudanças incompatíveis na v0.8.0:

### @kysera/core {#kyseracore}

| Mudança                             | Comportamento anterior       | Novo comportamento                                  |
| ----------------------------------- | ---------------------------- | --------------------------------------------------- |
| Codificação interna de cursor       | Crypto carregado antecipadamente | Carrega crypto sob demanda (sem mudança na API pública) |
| Subcaminho de criptografia de cursor | Não disponível               | Disponível via `@kysera/core/cursor-crypto`        |

### @kysera/rls {#kyserarls}

| Mudança                          | Comportamento anterior    | Novo comportamento                                |
| -------------------------------- | ------------------------- | ------------------------------------------------- |
| Padrão de `requireContext`       | `false` (permissivo)      | `true` (seguro por padrão)                        |
| Opção `skipTables`               | Obsoleta, mas disponível  | **Removida** - use `excludeTables`                |

### Aliases de tipo {#type-aliases}

| Tipo removido       | Substituto  | Pacote               |
| ------------------- | ----------- | -------------------- |
| `DatabaseDialect`   | `Dialect`   | `@kysera/dialects`   |
| `DatabaseDialect`   | `Dialect`   | `@kysera/testing`    |

**Observação:** `Dialect` é exportado por `@kysera/core` e reexportado por `@kysera/dialects` e `@kysera/testing` por conveniência.

## Solução de problemas {#troubleshooting}

### Problema: "RLSContextError: RLS context required" {#issue-rlscontexterror-rls-context-required}

**Erro completo:**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**Causa:** Execução de consultas sem contexto RLS após atualizar para a v0.8.0 (cujo padrão é `requireContext: true`).

**Soluções:**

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

**Erro completo:**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**Causa:** Uso da opção removida `skipTables`.

**Solução:** Substitua por `excludeTables`:

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### Problema: "Cannot find name 'DatabaseDialect'" {#issue-cannot-find-name-databasedialect}

**Erro completo:**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**Causa:** Importação do tipo removido `DatabaseDialect`.

**Solução:** Importe `Dialect` no lugar:

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### Problema: O build falha após a atualização {#issue-build-fails-after-upgrade}

**Causa:** Definições de tipo desatualizadas ou builds em cache.

**Solução:** Limpe os caches e reconstrua:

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

### Problema: Os testes falham após a migração {#issue-tests-fail-after-migration}

**Causa:** Utilitários de teste ou mocks usando APIs obsoletas.

**Solução:** Procure APIs obsoletas nos arquivos de teste:

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

Em seguida, atualize de acordo com as etapas de migração acima.

### Problema: Plugins de terceiros não funcionam {#issue-third-party-plugins-dont-work}

**Causa:** Plugins de terceiros podem ainda usar APIs obsoletas.

**Solução:**
1. Verifique se o plugin possui uma versão compatível com a v0.8
2. Entre em contato com o autor do plugin para atualizá-lo para a v0.8
3. Se o plugin não tiver mais manutenção, considere fazer um fork e atualizá-lo

**Solução alternativa temporária:**
Permaneça na v0.7.x até que os plugins sejam atualizados ou migre para os plugins oficiais do Kysera.
## Checklist de Migração {#migration-checklist}

Use este checklist para garantir uma migração completa:

- [ ] **Atualizar o package.json** - Todos os pacotes Kysera para ^0.8.0
- [ ] **Tratar o contexto de RLS** - Garantir que todas as consultas executem dentro de `rlsContext.runAsync()` ou usar `asSystemAsync()` para operações de sistema
- [ ] **Substituir skipTables** - Todas as ocorrências substituídas por `excludeTables`
- [ ] **Substituir DatabaseDialect** - Todas as ocorrências substituídas por `Dialect`
- [ ] **Atualizar importações** - Importar `Dialect` do pacote correto
- [ ] **Executar o typecheck** - Sem erros de TypeScript
- [ ] **Atualizar testes** - Todos os arquivos de teste migrados (verificar ocorrência de RLSContextError nos testes)
- [ ] **Executar a suíte de testes** - Todos os testes passam
- [ ] **Atualizar a documentação** - Documentação interna atualizada (se aplicável)
- [ ] **Revisar o changelog** - Verificar alterações específicas de cada pacote

## Script de Migração Automatizada {#automated-migration-script}

Use este script bash para automatizar a maior parte da migração:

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

**Nota:** Sempre revise as alterações automatizadas antes de fazer commit!

## Próximos Passos {#next-steps}

Após migrar com sucesso para a v0.8:

1. **Revise o Changelog:** [Notas de Lançamento da v0.8.0](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **Atualize o CI/CD:** Garanta que os pipelines de deploy usem a v0.8.x
3. **Monitore problemas:** Fique atento a casos de borda em produção
4. **Planeje a próxima atualização:** A v0.9 está disponível — consulte o [Guia de Migração v0.8 → v0.9](/pt-br/docs/guides/migration-v09)

## Obtendo Ajuda {#getting-help}

Se você encontrar problemas durante a migração:

- **Documentação:** Consulte a [Referência da API](/pt-br/docs/api/overview)
- **GitHub Issues:** [Reporte um bug ou faça uma pergunta](https://github.com/kysera-dev/kysera/issues)

## Veja Também {#see-also}

- [Guia de Migração v0.6 → v0.7](/pt-br/docs/guides/migration-v07) - Guia de migração anterior
- [Plugin RLS](/pt-br/docs/plugins/rls) - Documentação de Row-Level Security
- [API de Dialects](/pt-br/docs/api/dialects) - Suporte a dialetos de banco de dados
- [Guia de Testes](/pt-br/docs/guides/testing) - Boas práticas de testes
- [Boas Práticas](/pt-br/docs/guides/best-practices) - Padrões para produção
- [Changelog](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) - Changelog completo
