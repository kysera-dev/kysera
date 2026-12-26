---
title: "doctor"
description: "Diagnostique a integridade do ambiente, configuração, driver e banco de dados"
slug: "/pt-br/docs/cli/doctor"
locale: "pt-br"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

Verificação única de integridade do ambiente. Recorra ao `kysera doctor` quando algo parecer errado — a CLI não encontra sua configuração, um driver não carrega, migrações se comportam de maneira inesperada — ou como a primeira etapa em um pipeline de CI para falhar rapidamente antes de executar migrações. Ele verifica o runtime, a descoberta e validação de configuração, o driver de banco de dados, a conectividade com o banco de dados, o estado das migrações e as versões instaladas dos pacotes `@kysera/*`, exibindo em seguida um relatório de aprovação/aviso/falha.

```bash
kysera doctor
```

## Opções {#options}

| Opção                 | Descrição                              |
| --------------------- | -------------------------------------- |
| `--json`              | Saída em JSON                          |
| `-c, --config <path>` | Caminho para o arquivo de configuração |

## O que é verificado {#what-gets-checked}

As verificações seguem o namespace `<section>.<name>` e são agrupadas em cinco seções:

| Seção      | Verificações                                                                                                                                                            |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`  | Versão do Node em relação à restrição `engines` da CLI (`>=22.18.0`); plataforma/arquitetura (informa Bun quando executado no Bun)                                      |
| `config`   | Qual arquivo de configuração venceu a descoberta (`--config` > `KYSERA_CONFIG` > busca ascendente); entradas de ambiente visíveis (`DATABASE_URL`, `.env`); validação   |
| `drivers`  | Se o driver para o dialeto configurado (`pg`, `mysql2` ou `better-sqlite3`) pode ser importado e qual versão é resolvida                                                |
| `database` | Conectividade com latência (`SELECT 1`); estado das migrações (presença da tabela de rastreamento, contagem de executadas vs. pendentes)                                |
| `versions` | A própria versão da CLI mais cada pacote `@kysera/*` encontrado em `node_modules`, com um aviso quando as versões divergem da versão da CLI                            |

Cada sondagem relata verificações em vez de abortar: um ambiente com problemas é a entrada esperada aqui, portanto uma sondagem que falha torna-se uma verificação `fail` e as seções restantes continuam sendo executadas. Verificações que dependem de um pré-requisito ausente (nenhum banco de dados configurado, banco de dados inacessível) são relatadas como avisos ignorados em vez de falhas.

## Código de saída {#exit-code}

`kysera doctor` sai com código `0` quando nenhuma verificação falha — avisos são permitidos — e `1` caso contrário. Isso o torna diretamente utilizável como um gate de CI.

## Exemplo {#example}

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

## Saída em JSON {#json-output}

Com `--json`, o relatório é um único objeto — `checks` é um array de `{ id, status, detail }` e `summary` agrega as contagens, sendo `summary.status` o pior status individual:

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

## Receitas de CI {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="Avisos são informativos"}
Migrações pendentes, um arquivo de configuração ausente (os padrões são usados) ou divergência de versão do `@kysera/*` aparecem como `warn`, não `fail` — o código de saída permanece `0`. Fixe a forma mais rigorosa `jq -e '.summary.status == "pass"'` quando quiser que avisos também quebrem o build.
:::

## Veja também {#see-also}

- [health](/pt-br/docs/cli/health) — verificações de integridade recorrentes e métricas depois que o ambiente estiver comprovadamente funcional
- [migrate](/pt-br/docs/cli/migrate) — aja sobre o aviso de migrações pendentes
- [Configuração](/pt-br/docs/cli/configuration) — como funcionam a descoberta e a precedência de configuração
