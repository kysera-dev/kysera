---
title: "repository"
description: "Introspecção e gerenciamento de repositórios"
slug: "/pt-br/docs/cli/repository"
locale: "pt-br"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

Ferramentas de introspecção e gerenciamento de repositórios para analisar e validar suas classes de repositório.

## Comandos {#commands}

| Comando    | Descrição                                              |
| ---------- | ------------------------------------------------------ |
| `list`     | Lista todas as classes de repositório no projeto       |
| `inspect`  | Inspeciona um repositório em detalhes                  |
| `validate` | Valida schemas em relação ao banco de dados            |
| `methods`  | Exibe os métodos de repositório disponíveis            |

## list {#list}

Lista todas as classes de repositório encontradas no projeto.

```bash
kysera repository list [options]
```

### Opções {#options}

| Opção                    | Descrição                                                 |
| ------------------------ | --------------------------------------------------------- |
| `-d, --directory <path>` | Diretório a ser verificado (padrão: src)                  |
| `-p, --pattern <glob>`   | Padrão de arquivo a corresponder (padrão: \**/*Repository.ts) |
| `--show-methods`         | Exibe os métodos do repositório                           |
| `--show-schemas`         | Exibe os schemas das entidades                            |
| `--json`                 | Saída em JSON                                             |
| `--config <path>`        | Caminho para o arquivo de configuração                    |

### Exemplos {#examples}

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

### Saída {#output}

**Visualização em tabela (padrão):**

| Repositório    | Tabela | Caminho                     | Métodos | Recursos |
| -------------- | ------ | --------------------------- | ------- | -------- |
| UserRepository | users  | src/repos/UserRepository.ts | 12      | V P S    |

Indicadores de recursos:

- `V` - Possui validação (Zod/Valibot)
- `P` - Possui paginação
- `S` - Possui soft delete

**Visualização detalhada (com `--show-methods` ou `--show-schemas`):**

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

### Resumo {#summary}

O comando fornece um resumo exibindo:

- Total de repositórios encontrados
- Porcentagem com validação
- Porcentagem com paginação
- Porcentagem com soft delete

## inspect {#inspect}

Inspeciona um repositório específico em detalhes.

```bash
kysera repository inspect [options]
```

O repositório é selecionado com `-f/--file` ou `-c/--className` — não há argumento posicional.

### Opções {#options-1}

| Opção                    | Descrição                               |
| ------------------------ | --------------------------------------- |
| `-f, --file <path>`      | Arquivo do repositório a inspecionar    |
| `-c, --className <name>` | Nome da classe do repositório           |
| `--show-ast`             | Exibe a árvore sintática abstrata (AST) |
| `--show-dependencies`    | Exibe o grafo de dependências           |
| `--show-complexity`      | Exibe métricas de complexidade          |
| `--show-database`        | Exibe informações da tabela no banco    |
| `--json`                 | Saída em JSON                           |
| `--config <path>`        | Caminho para o arquivo de configuração  |

### Exemplos {#examples-1}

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

### Saída {#output-1}

A inspeção fornece:

- Caminho e localização do arquivo
- Nome da tabela
- Tipo da entidade
- Todos os métodos com assinaturas
- Dependências
- Plugins utilizados
- Detalhes do schema de validação

## validate {#validate}

Valida os schemas dos repositórios em relação ao schema real do banco de dados.

```bash
kysera repository validate [options]
```

### Opções {#options-2}

| Opção                    | Descrição                                                     |
| ------------------------ | ------------------------------------------------------------- |
| `-d, --directory <path>` | Diretório a ser verificado (padrão: src)                      |
| `-p, --pattern <glob>`   | Padrão de arquivo a corresponder (padrão: \**/*Repository.ts) |
| `--fix`                  | Tenta corrigir os problemas                                   |
| `--force`                | Confirma correções automáticas sem solicitar confirmação      |
| `--strict`               | Validação estrita (falha em avisos)                           |
| `--show-details`         | Exibe resultados detalhados da validação                      |
| `--json`                 | Saída em JSON                                                 |
| `--config <path>`        | Caminho para o arquivo de configuração                        |

### Exemplos {#examples-2}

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

### Verificações de validação {#validation-checks}

O validador verifica:

| Verificação            | Descrição                                                 |
| ---------------------- | --------------------------------------------------------- |
| Existência de colunas  | As propriedades do schema correspondem às colunas do banco |
| Compatibilidade de tipos | Os tipos TypeScript correspondem aos tipos SQL          |
| Campos anuláveis       | Propriedades opcionais correspondem às restrições NULL    |
| Chaves primárias       | Campos de ID correspondem à definição da chave primária   |
| Chaves estrangeiras    | Referências correspondem às restrições de chave estrangeira |

### Saída {#output-2}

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

Exibe os métodos disponíveis em todos os repositórios.

```bash
kysera repository methods [options]
```

### Opções {#options-3}

| Opção                     | Descrição                                                     |
| ------------------------- | ------------------------------------------------------------- |
| `-r, --repository <name>` | Nome da classe do repositório                                 |
| `-f, --file <path>`       | Caminho do arquivo do repositório                             |
| `-g, --group-by <type>`   | Agrupar por: visibility, type, category (padrão: visibility)  |
| `--filter <pattern>`      | Filtra métodos por padrão de nome                             |
| `--show-signatures`       | Exibe as assinaturas completas dos métodos                    |
| `--show-examples`         | Exibe exemplos de uso                                         |
| `--show-complexity`       | Exibe métricas de complexidade                                |
| `--markdown`              | Saída como documentação em Markdown                           |
| `--json`                  | Saída em JSON                                                 |
| `--config <path>`         | Caminho para o arquivo de configuração                        |

### Exemplos {#examples-3}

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

### Saída {#output-3}

**Visualização padrão:**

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

**Com assinaturas:**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## Casos de uso {#use-cases}

### Revisão de código {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### Sincronização com o banco de dados {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### Documentação {#documentation}

```bash
# Generate method inventory
kysera repository methods --file src/repositories/UserRepository.ts --json > repository-methods.json

# Export repository details
kysera repository list --json --show-methods > repositories.json
```

### Integração de novos desenvolvedores {#onboarding}

```bash
# Understand available queries
kysera repository methods --filter "find*"

# Inspect specific repository
kysera repository inspect -c UserRepository
```

## Configuração {#configuration}

Os comandos de repositório verificam o diretório especificado por `-d/--directory` (padrão: `src`) com o glob `-p/--pattern` (padrão: `**/*Repository.ts`). Os locais de saída para o código gerado vêm da seção `generate` de `kysera.config.ts`:

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## Veja também {#see-also}

- [Comandos de geração](/pt-br/docs/cli/generate) - Gere código de repositório
- [@kysera/repository](/pt-br/docs/api/repository) - API de repositório
- [Padrão Repository](/pt-br/docs/core-concepts/repository-pattern) - Conceitos de repositório
