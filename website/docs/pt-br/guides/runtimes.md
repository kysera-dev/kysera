---
title: "Node.js, Bun e Deno"
description: "Executando o Kysera em diferentes runtimes JavaScript — o que é garantido, o que é testado e a configuração por runtime"
slug: "/pt-br/docs/guides/runtimes"
locale: "pt-br"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js, Bun e Deno {#node-js-bun-and-deno}

O Kysera tem como alvo todos os três runtimes JavaScript server-side. Este guia explica o que "multi-runtime" significa concretamente para esses pacotes, quais partes são específicas de cada runtime (drivers, principalmente) e como inicializar cada runtime.

## O que Multi-Runtime Significa Aqui {#what-cross-runtime-means-here}

- **Somente ESM.** Todos os pacotes distribuem `"type": "module"` exclusivamente com exportações ESM — sem builds CommonJS.
- **Builds independentes de plataforma.** Os pacotes são empacotados como ESM moderno puro, sem shims específicos de Node ou interoperabilidade CJS embutidos; qualquer coisa específica de runtime (built-ins do Node, drivers de banco de dados) permanece externa ao bundle.
- **Kysely é uma peer dependency das 13 bibliotecas.** Instale-o junto com o driver do seu banco de dados. A CLI declara o Kysely e seus drivers suportados diretamente.
- **Built-ins do Node são usados com moderação e com o prefixo `node:`**, que Node, Bun e Deno conseguem resolver:
  - `node:crypto` oferece suporte à paginação por cursor assinado em `@kysera/core/cursor-crypto` e à validação de chave pública na CLI e em `@kysera/testing`.
  - `node:async_hooks` — `AsyncLocalStorage` em `@kysera/rls` para propagação de contexto. Suportado por todos os três runtimes.
- **Detecção de runtime em vez de suposições de runtime** onde o ambiente realmente difere: `getEnv` (abaixo) para variáveis de ambiente e os helpers de encerramento de `@kysera/infra`, que verificam o suporte a sinais de processo e recorrem a um aviso mais encerramento manual (`createShutdownController`) quando ausente.

As bibliotecas declaram **Node.js >= 22** e **Bun >= 1.0**. A CLI e os projetos que ela gera exigem **Node.js >= 22.18.0**. O Deno não possui equivalente para `engines`; assumem-se versões recentes do Deno com suporte ao especificador `npm:`.

### Testado vs. Esperado que Funcione {#tested-vs-expected-to-work}

Sendo preciso sobre as garantias:

- A suíte de testes completa (unitários + integração multi-banco de dados contra PostgreSQL, MySQL e SQLite) é executada no **Node.js**; o CI usa Node 22.x e 24.x.
- **Bun** e **Deno** são verificados pelo mesmo smoke test (`test/runtime-compatibility.mjs`). Ele importa todos os 13 pacotes em cada runtime e exercita os recursos sensíveis ao runtime (assinatura de cursor com `node:crypto`, contexto RLS com `node:async_hooks`):

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- Os **drivers** de banco de dados são exercitados pela suíte automatizada apenas no Node. No Bun e no Deno, espera-se que os drivers listados abaixo funcionem de acordo com o suporte de cada runtime, mas não fazem parte da matriz automatizada deste repositório.

## Variáveis de Ambiente: `getEnv` {#environment-variables-getenv}

`getEnv` de `@kysera/core` lê variáveis de ambiente em qualquer runtime — `process.env` no Node.js e Bun, `Deno.env.get()` no Deno — e retorna `undefined` (em vez de lançar erro) em navegadores ou quando o Deno é executado sem `--allow-env`:

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## Drivers São a Parte Específica do Runtime {#drivers-are-the-runtime-specific-part}

O Kysera em si é agnóstico de dialeto; as restrições de runtime vêm dos dialetos do Kysely e de seus drivers subjacentes. O Kysely 0.29 inclui `PostgresDialect` (`pg`), `MysqlDialect` (`mysql2`), `SqliteDialect` (handles compatíveis com `better-sqlite3`) e `MssqlDialect` (`tedious` + `tarn`).

| Dialeto / driver                  | Node.js ≥ 22           | Bun ≥ 1.0                         | Deno                                    |
| --------------------------------- | ---------------------- | --------------------------------- | --------------------------------------- |
| `PostgresDialect` + `pg`          | Testado neste repo     | Esperado que funcione             | Esperado que funcione via `npm:pg`      |
| `SqliteDialect` + `better-sqlite3`| Testado neste repo     | Esperado que funcione (Node-API)  | Não recomendado (addon nativo)          |
| `MysqlDialect` + `mysql2`         | Testado neste repo     | Esperado que funcione             | Não coberto aqui                        |
| `MssqlDialect` + `tedious`        | Suportado              | Não coberto aqui                  | Não coberto aqui                        |

:::tip

No Bun, prefira `better-sqlite3` para SQLite — é o driver usado pelas próprias suítes de teste deste repositório, e o Bun o carrega como um módulo Node-API comum. O `bun:sqlite` integrado do Bun requer um dialeto do Kysely de terceiros que este projeto não usa nem testa; caso adote um, valide-o você mesmo com sua carga de trabalho.

:::

No Deno, evite addons nativos: escolha um banco de dados em rede (PostgreSQL via `npm:pg` é o caminho direto) em vez de SQLite.

## Inicialização por Runtime {#per-runtime-bootstrap}

O mesmo código Kysera roda em qualquer lugar; apenas a importação do driver e a configuração da conexão diferem.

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

### Bun (SQLite via better-sqlite3) {#bun-sqlite-via-better-sqlite3}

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

Execute com `bun run app.ts` — nenhuma etapa de build é necessária; o Bun executa TypeScript diretamente.

### Deno (PostgreSQL via especificadores npm:) {#deno-postgresql-via-npm-specifiers}

Aponte o `.npmrc` do seu projeto para o [registro Omnitron](/pt-br/docs/getting-started#prerequisites) antes de resolver as importações `npm:`. Faça commit do lockfile gerado pelo Deno.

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

Para projetos maiores, mova os especificadores `npm:` para o mapa `imports` do `deno.json` para que os arquivos-fonte usem importações simples de `kysely` / `@kysera/*` e permaneçam portáveis entre runtimes.

Duas observações sobre o Deno:

- `getEnv` precisa de `--allow-env`; sem isso, retorna `undefined` em vez de lançar erro.
- O Deno exige o prefixo `node:` nas importações built-in. Os builds publicados do Kysera já garantem isso — uma etapa pós-build restaura os prefixos que o bundler remove — para que `@kysera/core/cursor-crypto` e `@kysera/rls` carreguem perfeitamente no Deno.

## Relacionados {#related}

- [Primeiros Passos](/pt-br/docs/getting-started)
- [Configuração Multi-Banco de Dados](/pt-br/docs/guides/multi-database) — configuração detalhada de conexão por dialeto
- [Operações em Produção](/pt-br/docs/guides/production) — verificações de saúde, resiliência, encerramento
- [Solução de Problemas](/pt-br/docs/guides/troubleshooting)
