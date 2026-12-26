---
title: "plugin"
description: "Gerenciamento e configuração de plugins"
slug: "/pt-br/docs/cli/plugin"
locale: "pt-br"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

Ferramentas de gerenciamento e configuração de plugins para descobrir, habilitar e configurar plugins do Kysera.

## Comandos {#commands}

| Comando   | Descrição                               |
| --------- | --------------------------------------- |
| `list`    | Lista os plugins disponíveis e instalados |
| `enable`  | Habilita um plugin                      |
| `disable` | Desabilita um plugin                    |
| `config`  | Configura as opções de um plugin        |

## list {#list}

A listagem padrão inspeciona os pacotes instalados em `node_modules/@kysera` e as entradas locais de `plugins/`. `--available` exibe um catálogo integrado cujas versões de exemplo não refletem o registro. Se ambas as flags forem definidas, `--installed` tem precedência.

```bash
kysera plugin list [options]
```

### Opções {#options}

| Opção                   | Descrição                                 |
| ----------------------- | ----------------------------------------- |
| `--installed`           | Mostra apenas os plugins instalados       |
| `--available`           | Mostra o catálogo integrado               |
| `--enabled`             | Mostra apenas os plugins habilitados      |
| `--disabled`            | Mostra apenas os plugins desabilitados    |
| `-c, --category <type>` | Filtra por categoria                      |
| `-s, --search <query>`  | Pesquisa plugins por nome ou descrição    |
| `--show-details`        | Mostra informações detalhadas do plugin   |
| `--json`                | Saída em formato JSON                     |
| `--config <path>`       | Caminho para o arquivo de configuração    |

### Categorias de Plugins {#plugin-categories}

| Categoria    | Descrição                            |
| ------------ | ------------------------------------ |
| `database`   | Plugins de nível de banco de dados   |
| `schema`     | Plugins de modificação de schema     |
| `query`      | Plugins de aprimoramento de consultas |
| `audit`      | Plugins de auditoria e registro de logs |
| `cache`      | Plugins de cache                     |
| `validation` | Plugins de validação                 |

### Exemplos {#examples}

```bash
# List local plugins
kysera plugin list

# List installed plugins only
kysera plugin list --installed

# Show the built-in catalog
kysera plugin list --available

# Filter by category
kysera plugin list --category audit

# Search plugins
kysera plugin list --search "soft delete"

# Show detailed information
kysera plugin list --show-details

# Show only enabled plugins
kysera plugin list --enabled
```

### Saída {#output}

A lista local obtém nomes e versões dos manifestos dos pacotes. Use `--show-details` para visualizar metadados adicionais quando disponíveis. O estado de habilitação indicado reflete a configuração carregada. Verifique a configuração do executor da aplicação para confirmar o comportamento em tempo de execução.

### Status dos Plugins {#plugin-status}

| Status       | Indicador | Descrição                                         |
| ------------ | --------- | ------------------------------------------------- |
| Habilitado   | ●         | Habilitado na configuração                        |
| Desabilitado | ●         | O plugin está instalado, mas não ativo            |
| Instalado    | ●         | O plugin está instalado, status desconhecido      |
| Disponível   | ◯         | Listado no catálogo integrado                     |

## enable {#enable}

Habilita um plugin instalado.

```bash
kysera plugin enable [name] [options]
```

### Argumentos {#arguments}

| Argumento | Descrição                                                  |
| --------- | ---------------------------------------------------------- |
| `name`    | Nome do plugin (ex.: @kysera/audit); opcional com `--all`  |

### Opções {#options-1}

| Opção             | Descrição                              |
| ----------------- | -------------------------------------- |
| `--all`           | Habilita todos os plugins instalados   |
| `-f, --force`     | Força a habilitação sem verificações   |
| `--configure`     | Configura o plugin após habilitá-lo    |
| `--restart`       | Exibe um lembrete de reinicialização   |
| `--json`          | Saída em formato JSON                  |
| `--config <path>` | Caminho para o arquivo de configuração |

### Exemplos {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### Efeito {#effect}

A CLI valida o plugin e salva seu estado habilitado na configuração selecionada. `--restart` exibe um lembrete. Aplique a nova configuração na sua aplicação e reinicie-a separadamente quando necessário.

## disable {#disable}

Desabilita um plugin habilitado sem desinstalá-lo.

```bash
kysera plugin disable [name] [options]
```

### Argumentos {#arguments-1}

| Argumento | Descrição                                                  |
| --------- | ---------------------------------------------------------- |
| `name`    | Nome do plugin (ex.: @kysera/audit); opcional com `--all`  |

### Opções {#options-2}

| Opção             | Descrição                                              |
| ----------------- | ------------------------------------------------------ |
| `--all`           | Desabilita todos os plugins habilitados                |
| `-f, --force`     | Força a desabilitação sem verificações de dependência  |
| `--keep-config`   | Mantém a configuração do plugin                        |
| `--restart`       | Exibe um lembrete de reinicialização                   |
| `--json`          | Saída em formato JSON                                  |
| `--config <path>` | Caminho para o arquivo de configuração                 |

### Exemplos {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### Efeito {#effect-1}

A CLI salva `enabled: false` e mantém o pacote instalado. Use `--keep-config` para preservar as configurações. Uma aplicação em execução continua usando seus plugins existentes até recarregar a configuração.

## config {#config}

Configura as opções de um plugin.

```bash
kysera plugin config [name] [options]
```

### Argumentos {#arguments-2}

| Argumento | Descrição                                   |
| --------- | ------------------------------------------- |
| `name`    | Nome do plugin (ex.: @kysera/soft-delete)   |

### Opções {#options-3}

| Opção             | Descrição                                           |
| ----------------- | --------------------------------------------------- |
| `-g, --get <key>` | Obtém um valor de configuração                      |
| `-s, --set <key>` | Define uma chave de configuração                    |
| `--value <value>` | Valor para a chave informada via `--set`            |
| `--reset`         | Redefine para a configuração padrão                 |
| `--force`         | Confirma a redefinição sem solicitar interação      |
| `--show`          | Exibe a configuração atual                          |
| `--edit`          | Edita a configuração interativamente                |
| `--validate`      | Valida a configuração                               |
| `--export <file>` | Exporta a configuração para um arquivo              |
| `--import <file>` | Importa a configuração de um arquivo                |
| `--json`          | Saída em formato JSON                               |
| `--config <path>` | Caminho para o arquivo de configuração              |

A definição de um valor usa o par `--set <key> --value <value>` — uma chave por invocação; execute o comando novamente para cada chave adicional.

### Exemplos {#examples-3}

```bash
# Show current configuration
kysera plugin config @kysera/soft-delete --show

# Set a configuration value (one key per invocation)
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at

# Get a specific value
kysera plugin config @kysera/soft-delete --get deletedAtColumn

# Edit interactively
kysera plugin config @kysera/audit --edit

# Reset to defaults
kysera plugin config @kysera/soft-delete --reset
```

### Configuração em kysera.config.ts {#configuration-in-kyseraconfigts}

A configuração de plugins é armazenada no arquivo de configuração sob as chaves `softDelete`, `timestamps`, `audit` e `rls`:

```typescript example
export default {
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at',
      includeDeleted: false
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: true,
      auditTable: 'audit_logs'
    }
  }
}
```

## Plugins Oficiais {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

Suporte a soft delete com filtragem automática.

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

Timestamps automáticos de created_at e updated_at.

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

Registro abrangente de logs de auditoria.

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

Row-Level Security (segurança em nível de linha) para aplicações multi-tenant.

```bash
kysera plugin enable @kysera/rls
```

## Plugins Personalizados {#custom-plugins}

Você pode criar plugins personalizados em um diretório `plugins/`:

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

Plugins personalizados são descobertos automaticamente por `kysera plugin list`.

## Veja Também {#see-also}

- [Visão Geral dos Plugins](/pt-br/docs/plugins/overview) - Arquitetura de plugins
- [@kysera/soft-delete](/pt-br/docs/plugins/soft-delete) - Plugin de soft delete
- [@kysera/audit](/pt-br/docs/plugins/audit) - Plugin de auditoria
- [@kysera/timestamps](/pt-br/docs/plugins/timestamps) - Plugin de timestamps
- [Criação de Plugins](/pt-br/docs/plugins/authoring-guide) - Crie plugins personalizados

## Uso não interativo e cancelamento {#non-interactive-use-and-cancellation}

`plugin enable --all`, `plugin disable --all` e `plugin config --reset`
exigem uma confirmação positiva. Em CI, pipes ou no modo `--json`, adicione `--force`
explicitamente. Para enable/disable, `--force` também ignora as verificações
documentadas de plugins; não se trata apenas de uma opção de exibição. Escolher um plugin e editar seus
campos exige um terminal interativo. Use um nome explícito e `--set --value`
em automações. Cancelar qualquer seleção ou campo editado interrompe a operação sem salvar
configurações parciais.

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
