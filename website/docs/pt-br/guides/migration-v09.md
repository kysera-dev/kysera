---
title: "Guia de Migração v0.8 → v0.9"
description: "Atualizando do Kysera v0.8 para v0.9 (kysely 0.29)"
slug: "/pt-br/docs/guides/migration-v09"
locale: "pt-br"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# Guia de Migração: v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

A v0.9 atualiza o conjunto de ferramentas para o **kysely 0.29**, fortalece a camada de operadores de consulta
e corrige diversas falhas silenciosas encontradas durante uma auditoria completa da base de código.
A maioria das aplicações é atualizada sem alterações de código — as mudanças incompatíveis abaixo
são correções de comportamentos que já eram incorretos ou perigosos.

## Requisitos {#requirements}

| Requisito | v0.8 | v0.9 |
| --------- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

Destaques do Kysely 0.29 relevantes para usuários do Kysera: auxiliares em tempo de compilação
`$pickTables`/`$omitTables`, transações controladas em toda parte, cancelamento de consultas
via `AbortSignal` e exportações de migração movidas para `'kysely/migration'`
(o Kysera fornece seu próprio executor — nenhuma alteração de importação é necessária para `@kysera/migrations`).

## Correções de Comportamento com Quebra de Compatibilidade {#breaking-behavior-corrections}

### 1. Valores de operador malformados agora lançam erro (`InvalidOperatorValueError`) {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

Anteriormente, um operador válido com um valor malformado **descartava silenciosamente o
filtro** e retornava a tabela inteira:

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

Se você dependia do comportamento antigo, corrija o valor do operador — ele nunca estava
filtrando o que você pensava.

### 2. `$ne` / `$nin` agora seguem a semântica de NULL do MongoDB {#2-ne--nin-now-follow-mongodb-null-semantics}

```typescript
// Rows where age IS NULL now MATCH $ne / $nin (as in MongoDB):
await repo.find({ where: { age: { $ne: 30 } } })
// v0.8: WHERE age <> 30            (NULL rows silently dropped)
// v0.9: WHERE (age <> 30 OR age IS NULL)

// Exclude NULLs explicitly when you need SQL semantics:
await repo.find({ where: { age: { $ne: 30, $isNotNull: true } } })
// or include null in the exclusion list:
await repo.find({ where: { age: { $nin: [30, null] } } })
```

`$in: [x, null]` agora também corresponde a linhas NULL.

### 3. `$ilike` é portável {#3-ilike-is-portable}

`$ilike` compila para `LOWER(col) LIKE LOWER(pattern)` e funciona em todos os
dialetos (anteriormente emitia a palavra-chave `ILIKE` do PostgreSQL, que falhava no
MySQL/SQLite/MSSQL). Usuários de PostgreSQL que precisam de `ILIKE` nativo (índices trigram)
devem usar o DAL ou o kysely puro.

### 4. `orderBy` e nomes de colunas dinâmicos são validados {#4-orderby-and-dynamic-column-names-are-validated}

`paginate({ orderBy: 'name desc' })` costumava ser repassado diretamente e ordenava
incorretamente de forma silenciosa em alguns dialetos; agora ele lança um erro. Passe a coluna e a direção
separadamente: `paginate({ orderBy: 'name', orderDirection: 'desc' })`.

A validação de nomes de colunas não depende mais de `NODE_ENV`: verificações de formato de identificador
sempre são executadas (custo baixo), e verificações estritas de lista de permissões são executadas quando você fornece
`allowedColumns`. Desenvolvimento e produção agora se comportam de forma idêntica.

### 5. Correções em `withTransaction` do DAL: isolationLevel, aninhamento com escopo de schema {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

Duas falhas silenciosas em `@kysera/dal` foram corrigidas:

- `withTransaction(db, fn, { isolationLevel })` agora realmente aplica o nível.
  Builders do Kysely são imutáveis — o código anterior descartava o
  builder retornado por `setIsolationLevel()`, de modo que toda transação era executada no
  padrão do dialeto embora parecesse configurada.
- Um contexto com escopo de schema criado dentro de uma transação
  (`createContext(ctx.db.withSchema(...), ...)`) não perde mais a detecção de
  transação: `withTransaction` aninhado sobre ele agora abre corretamente um
  **savepoint** em vez de tentar uma segunda transação de nível superior
  (o kysely 0.29 rejeita isso; o SQLite de conexão única entrava em deadlock).

### 6. `testWithIsolation` usa `setIsolationLevel` do kysely {#6-testwithisolation-uses-kyselys-setisolationlevel}

O `testWithIsolation` de `@kysera/testing` não emite mais um
`SET TRANSACTION ISOLATION LEVEL` bruto (que falhava dentro de transações ativas do MySQL
e era um erro de sintaxe no SQLite). Ele agora delega para o builder de transação
ciente do dialeto do kysely.

## Novos Recursos {#new-capabilities}

### Executor cobre todas as APIs de instância derivada (incl. kysely 0.29) {#executor-covers-every-derived-instance-api-incl-kysely-029}

Plugins não são mais perdidos silenciosamente em:

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)` (anteriormente apenas `execute` era exposto)
- Transações controladas `startTransaction()`, incluindo as derivadas de savepoint
- Callbacks de `connection()`
- Forma CTE de expressão direta `with(name, query)` (novidade no kysely 0.29)

Getters nativos `#private` (`db.schema`, introspecção) agora funcionam através do
proxy — `executor.schema.createTable(...)` anteriormente lançava
`Cannot read private member`.

### Referências de tabela com alias são seguras {#aliased-table-references-are-safe}

`selectFrom('users as u')` anteriormente quebrava o soft-delete (SQL inválido) ou —
pior — ignorava silenciosamente os filtros de plugin quando uma lista de permissões `tables:` era definida.
Os plugins agora recebem o nome base da tabela além de `context.alias` /
`context.tableExpression`, e os plugins integrados qualificam suas condições
com o alias. A forma de array do cross-join aplica plugins por entrada.

Autores de plugins personalizados: qualifiquem condições de coluna com
`context.alias ?? context.table`.

### Lock consultivo no executor de migrações {#migration-runner-advisory-lock}

Implantações concorrentes não executam mais migrações em duplicidade: o executor obtém um
`pg_try_advisory_lock` do PostgreSQL / `GET_LOCK` do MySQL em torno de cada execução
(`advisoryLock: true` por padrão, `lockTimeoutMs: 60000`). Consulte o
[guia de Migrações](/pt-br/docs/guides/migrations#concurrent-deployments-advisory-lock).

### `detectDialect` identifica instâncias reais de SQLite/MSSQL {#detectdialect-identifies-real-sqlitemssql-instances}

A detecção agora se baseia no estilo de placeholder de parâmetros (`$1` / `?` / `@1`), que
não é ambíguo entre os compiladores do kysely. Instâncias reais de SQLite eram
anteriormente reportadas como `postgres` (ambos usam aspas duplas em identificadores), o que fornecia
formatos de timestamp incorretos aos plugins no SQLite.

### Correções do adaptador MySQL (`@kysera/dialects`) {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns` lidam com as chaves de resultado em maiúsculas do
  `information_schema` no MySQL 8 (anteriormente retornava entradas `undefined`)
- `getDatabaseSize` converte as strings DECIMAL/BIGINT que os drivers retornam em
  números (no adaptador PostgreSQL também)

## Endurecimento de Segurança (Camada de Plugins) {#security-hardening-plugin-layer}

### RLS agora aplica políticas de filtro em mutações no caminho DAL {#rls-now-enforces-filter-policies-on-dal-path-mutations}

Anteriormente `executor.updateTable(...)` / `executor.deleteFrom(...)` (o caminho
DAL) não recebia **nenhuma verificação de RLS** — um contexto do tenant-1 podia reescrever ou
excluir linhas do tenant-2. Instruções UPDATE e DELETE agora recebem os mesmos predicados de filtro
que SELECT anexados no nível SQL; com um contexto ausente (e
`allowUnfilteredQueries: false`), nenhuma linha é afetada.

**Limitação de INSERT:** um INSERT não possui cláusula WHERE para restringir. Verificações de política
no nível de valor (`allow`/`validate`) são executadas nos wrappers de repositório — direcione
inserções através de repositórios ou use RLS nativo do banco de dados como camada de proteção adicional.

### soft-delete: métodos "with deleted" não ignoram mais outros plugins {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` /
`hardDelete()` usavam a instância bruta do Kysely, ignorando silenciosamente **todos** os
plugins — combinado com RLS, isso vazava linhas de outros tenants. Eles agora usam uma
exclusão com escopo definido (`withPluginMetadata(executor, { includeDeleted: true })` de
`@kysera/executor`): apenas o predicado de soft-delete é ignorado, enquanto RLS e
outros plugins permanecem aplicados.

### soft-delete restringe UPDATE/DELETE {#soft-delete-narrows-updatedelete}

Atualizações/exclusões genéricas através do executor agora incluem
`deleted_at IS NULL` — linhas com soft-delete não podem mais ser silenciosamente modificadas
ou excluídas permanentemente pelo caminho genérico. `softDelete`/`restore`/`hardDelete`
desabilitam esse filtro internamente (`softDelete` permanece idempotente).

### Nomes de CTE são excluídos da interceptação de plugins {#cte-names-are-excluded-from-plugin-interception}

`executor.with('t', qb => ...)` anteriormente tratava `t` como uma tabela real —
o soft-delete emitia `t.deleted_at` (SQL inválido). Corpos de CTE continuam sendo
interceptados; nomes de CTE registrados são ignorados. A forma de construtor de nome por callback
(`with(cte => cte('name')...)`) não possui nome conhecido estaticamente e não é
rastreada.

### Repositórios ORM mantêm plugins dentro de transações {#orm-repositories-keep-plugins-inside-transactions}

`repo.withTransaction(trx)` em um repositório criado via `createORM` costumava
retornar um repositório **sem plugins** — sem métodos de soft-delete, sem timestamps,
sem linhas de auditoria, sem verificações de RLS, silenciosamente. Ele agora executa novamente toda a cadeia
de extensão de plugins sobre uma transação encapsulada por plugins.

## Lembrete de Padrão Recomendado {#recommended-pattern-reminder}

`repo.transaction(fn)` fornece ao callback um `Transaction` bruto do kysely. Chamadas no
repositório **externo** dentro do callback continuam vinculadas ao executor base —
elas escapam da transação e, devido ao mutex estrito de conexão única do kysely 0.29,
causam deadlock no SQLite. Sempre revincule:

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## Mudanças de Empacotamento {#packaging-changes}

- `@kysera/executor` agora é uma dependência peer **obrigatória** de soft-delete / timestamps /
  audit / rls (todos os quatro importam valores em tempo de execução dele; instalações sem ele
  falhavam no momento da importação).
- `RLSPluginOptionsSchema` foi movido do ponto de entrada principal de `@kysera/rls` para
  `@kysera/rls/schema` — o ponto de entrada principal não importa mais `zod` diretamente
  (que é uma dependência peer opcional), alinhando-se aos demais plugins.
