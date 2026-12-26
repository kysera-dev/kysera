---
title: "rls"
description: "Gere políticas nativas de Row-Level Security do PostgreSQL"
slug: "/pt-br/docs/cli/rls"
locale: "pt-br"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

Utilitários de Row-Level Security para políticas nativas do PostgreSQL. Quando você define políticas com `defineRLSSchema` de [@kysera/rls](/pt-br/docs/plugins/rls), o plugin pode aplicá-las na camada de ORM — mas o PostgreSQL também pode aplicá-las diretamente no banco de dados com `CREATE POLICY`. Esses comandos traduzem o seu módulo de schema RLS para esse SQL nativo: `rls generate` imprime (ou grava) as instruções brutas, enquanto `rls migration` as encapsula em uma migração Kysely pronta para execução.

Nenhum dos dois comandos se conecta ao banco de dados — eles apenas carregam a sua configuração (para confirmar que o dialeto é PostgreSQL) e o seu módulo de schema.

## Referência rápida {#quick-reference}

| Comando                        | Descrição                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------- |
| `rls generate <schema-module>` | Gera instruções RLS nativas do PostgreSQL a partir de um módulo de schema RLS   |
| `rls migration <schema-module>`| Gera um arquivo de migração do Kysely aplicando as políticas                    |

:::warning{title="Somente PostgreSQL"}
O RLS nativo tem como alvo os recursos de segurança em nível de linha do PostgreSQL. Com qualquer outro dialeto configurado, ambos os comandos falham imediatamente (`RLS_DIALECT_ERROR`). Para MySQL e SQLite, use o `rlsPlugin()` em nível de ORM de `@kysera/rls`.
:::

## O módulo de schema {#the-schema-module}

Ambos os comandos recebem um caminho para um módulo que exporta por padrão (`default`) o resultado de `defineRLSSchema(...)` (as exportações nomeadas `rlsSchema` ou `schema` são aceitas como alternativa). Apenas políticas que contêm SQL nativo em `using` e/ou `withCheck` se tornam instruções `CREATE POLICY` — políticas exclusivas de ORM (`filter`/`validate`, ou condições de função sem SQL) são ignoradas com um aviso.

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

:::tip{title="condition é obrigatório"}
`defineRLSSchema` valida cada política e exige um `condition` (a regra que o plugin de ORM avalia — uma função ou string). Para políticas que existem apenas como SQL nativo, passe `condition: ''` e coloque o SQL em `using`/`withCheck`.
:::

Regras de carregamento de módulos:

- Módulos `.js`/`.mjs`/`.cjs` compilados sempre carregam.
- Módulos `.ts`/`.mts` carregam quando o runtime consegue importar TypeScript — Node.js >= 22.18 (remoção de tipos de sintaxe apagável) ou Bun. Como a própria CLI requer Node >= 22.18, módulos com anotações de tipo simples funcionam imediatamente; módulos que usam sintaxe não apagável (enums, namespaces) precisam ser compilados primeiro.
- As próprias importações do módulo precisam ser resolvidas — `@kysera/rls` precisa estar instalado no seu projeto.

## rls generate {#rls-generate}

Imprime o SQL nativo no `stdout` ou o grava em um arquivo.

```bash
kysera rls generate ./rls/schema.ts
```

### Opções {#options}

| Opção                      | Descrição                                                                 |
| -------------------------- | ------------------------------------------------------------------------- |
| `-o, --output <file>`      | Grava o SQL em um arquivo em vez de imprimir no `stdout`                  |
| `--drop`                   | Gera instruções DROP/DISABLE em vez de CREATE/ENABLE                      |
| `--functions`              | Adiciona antes as funções auxiliares de contexto RLS (`rls_current_user_id`, ...) |
| `-s, --schema <name>`      | Nome do schema do PostgreSQL (padrão: `public`)                           |
| `--policy-prefix <prefix>` | Prefixo para os nomes das políticas geradas (padrão: `rls`)               |
| `--no-force`               | Omite `FORCE ROW LEVEL SECURITY` (donos de tabela ignoram o RLS)          |
| `--json`                   | Retorna `{ statements: [...] }` como JSON                                 |
| `-c, --config <path>`      | Caminho para o arquivo de configuração                                    |

### Exemplo {#example}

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

Os nomes das políticas seguem `<prefix>_<table>_<type>_<index>`, a menos que uma política defina seu próprio `name`.

Para múltiplos comandos, a primeira política mantém seu nome base. Comandos posteriores adicionam um sufixo como `_update`. Todos os quatro comandos distintos produzem uma única política `FOR ALL`.

Use o mesmo schema e opções para rollback. O comando `--drop` tem como alvo apenas os nomes de políticas gerados a partir desse schema, incluindo nomes explícitos. A segurança em nível de linha permanece habilitada se qualquer outra política continuar na tabela.

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

`--functions` adiciona no início as funções SQL auxiliares `STABLE` nas quais as políticas podem se basear (`rls_current_user_id()`, `rls_current_tenant_id()`, `rls_current_roles()`, `rls_has_role()`, `rls_current_permissions()`, `rls_has_permission()`), cada uma lendo uma variável de sessão `app.*`. Essa opção não pode ser combinada com `--drop`.

Com `-o/--output`, o diretório de destino é criado conforme necessário e um resumo é enviado para o `stdout`; a flag global `--dry-run` informa o que seria gravado sem tocar no arquivo.

:::warning{title="FORCE vem ativado por padrão"}
O SQL gerado inclui `FORCE ROW LEVEL SECURITY`, portanto até mesmo o dono da tabela fica sujeito às políticas. Passe `--no-force` se a sua aplicação se conectar como a role proprietária e precisar ignorar o RLS — e compreenda o que isso implica para a aplicação das regras.
:::

## rls migration {#rls-migration}

Gera um arquivo de migração do Kysely em vez de SQL bruto — as mesmas instruções encapsuladas em `up()`/`down()`, gravadas no seu diretório de migrações junto com suas outras migrações.

```bash
kysera rls migration ./rls/schema.ts
```

### Opções {#options-1}

| Opção                      | Descrição                                                           |
| -------------------------- | ------------------------------------------------------------------- |
| `-d, --dir <path>`         | Diretório de migrações (padrão: definido na configuração)           |
| `-n, --name <name>`        | Nome da migração (padrão: `rls_policies`)                           |
| `-s, --schema <name>`      | Nome do schema do PostgreSQL (padrão: `public`)                     |
| `--policy-prefix <prefix>` | Prefixo para os nomes das políticas geradas (padrão: `rls`)         |
| `--no-force`               | Omite `FORCE ROW LEVEL SECURITY` (donos de tabela ignoram o RLS)    |
| `--no-functions`           | Omite as funções auxiliares de contexto RLS da migração             |
| `-c, --config <path>`      | Caminho para o arquivo de configuração                              |

### Exemplo {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

O arquivo recebe o nome `<timestamp>_<name>.ts`, correspondendo aos nomes de arquivo de `kysera migrate create`, para que [`kysera migrate up`](/pt-br/docs/cli/migrate) o identifique na ordem correta. Seu método `up()` cria as funções de contexto (a menos que `--no-functions` seja usado), habilita a segurança em nível de linha e cria as políticas; `down()` as remove novamente. Se um arquivo com o mesmo nome já existir, o comando falha em vez de sobrescrevê-lo; a flag global `--dry-run` exibe uma prévia sem gravar.

Observe que os padrões diferem propositalmente: `rls generate` omite as funções auxiliares, a menos que você passe `--functions`, enquanto `rls migration` as inclui, a menos que você passe `--no-functions` — uma migração deve ser autocontida.

## Fluxo de trabalho típico {#typical-workflow}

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

## Veja também {#see-also}

- [Plugin @kysera/rls](/pt-br/docs/plugins/rls) — aplicação na camada de ORM do mesmo schema e como o contexto da sessão é definido
- [migrate](/pt-br/docs/cli/migrate) — aplicação da migração gerada
- [schema](/pt-br/docs/cli/schema) — gerenciamento multi-tenant de schema por tenant, uma estratégia alternativa de isolamento
