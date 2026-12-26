---
title: "Publicando o Kysera"
description: "Prepare um lote com tag do Kysera, exija CI e verifique o registro e a GitHub Release por meio do Xec."
slug: "/pt-br/docs/guides/releasing"
locale: "pt-br"
canonicalId: "guides/releasing"
canonicalSha256: "030ea3539e7870f1"
---

# Publicando o Kysera {#releasing-kysera}

O Kysera publica suas bibliotecas e o `@kysera/cli` juntos. Uma versão,
um commit e um conjunto de arquivos compactados identificam a release. Mantenha esses
arquivos até que o Xec confirme tanto o registro quanto o GitHub.

## Pré-requisitos {#private-registry-release}

Trabalhe a partir de um checkout limpo da branch `main` com o histórico completo do Git, Node.js
22.18 ou superior, a versão do pnpm fixada em `package.json`, npm e `tar`.
Verifique se `origin` aponta para o repositório do Kysera e se você consegue fazer push
da branch e da tag. Autentique o `gh` com permissão para ler execuções de workflow
e criar releases.

Defina `VERSION` para a versão estável no formato `MAJOR.MINOR.PATCH` sem
o prefixo `v`. Use o controlador local do Omnitron para a publicação, fora
do CI. A [instalação de pacotes](/pt-br/docs/getting-started#prerequisites) e
a verificação no registro utilizam acesso público.

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

Verifique o inventário para todas as 13 bibliotecas e a CLI. Revise cada
`--dry-run` antes de usar `--yes`. A pré-visualização verifica apenas o plano local.
Ela não faz alterações e não pode confirmar tags remotas, CI, conteúdo do registro
ou uma GitHub Release.

## Release com alterações remotas no Git {#release-with-remote-git-changes}

**1. Prepare localmente.** Faça commit das alterações pretendidas e das notas de release
antes de começar. O Xec faz o commit das alterações de versão, valida um snapshot limpo
e cria a tag de release local após os arquivos compactados passarem na verificação.

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

Revise o commit, a tag `v$VERSION` e o arquivo `release.json` em
`.release-artifacts/<version>/<commit>/`. Faça backup desse diretório junto com
os arquivos compactados. Mantenha o checkout limpo e no commit da release.

**2. Faça push do commit revisado e da tag.** Permaneça na `main`. O Xec faz push da
branch e da tag selecionada para `origin` de forma atômica. Esta etapa não publica
pacotes nem uma GitHub Release.

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

Aguarde a execução `push` mais recente de `.github/workflows/ci.yml` na `main`
nesse commit exato ser concluída com sucesso. Uma verificação de pull request, um build de tag ou
uma execução bem-sucedida em um commit diferente não satisfaz esse requisito.

**3. Publique e verifique ambos os destinos.** Use o checkout original
e os arquivos compactados salvos.

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

Verifique no JSON final a versão e o commit revisados, a contagem esperada
de pacotes, `sources` contendo `registry` e `github`, e a
URL da GitHub Release. Um push de tag bem-sucedido por si só deixa a release
inacabada.

## Limites da release {#release-boundaries}

- **Preparação.** O comando compartilhado `workspaceRelease` atualiza as versões dos
  pacotes públicos e finaliza as entradas aplicáveis do changelog. Ele usa
  o lockfile congelado para o workspace e uma cópia isolada do
  commit. O `xec run release:check` do Kysera executa
  `pnpm -r --include-workspace-root rebuild --pending`, compila com o Turbo,
  audita as versões bloqueadas, verifica os exemplos dos READMEs e executa os testes dos pacotes
  com no máximo duas tarefas do Turbo em paralelo.
  A auditoria consulta o OSV. A flag opcional `--offline` em `--prepare`
  limita a instalação do pnpm ao store local.
- **Aceitação da CLI.** O Xec verifica os arquivos empacotados. Um consumidor isolado
  descompacta a CLI candidata, executa seu binário com `--version`,
  importa a API pública e verifica os tipos de configuração e seed contra
  as declarações empacotadas. Uma falha nessa verificação bloqueia a tag local.
- **Publicação.** O Xec compara os objetos de tag local, remoto e do GitHub,
  verifica o repositório e qualquer release existente e então exige um CI
  bem-sucedido. Apenas uploads ausentes precisam de uma sessão de publicador. O Xec verifica os
  metadados, o canal de distribuição e o SHA-512 de novos downloads públicos
  para todo o lote. Uma tag `latest` mais recente é preservada.
- **GitHub.** Após a verificação do registro, o Xec cria uma release ausente
  e a lê de volta para verificar sua tag, URL, estado de publicação, tipo de
  release e notas. Um rascunho existente ou corpo diferente exige revisão.
  O Xec o deixa intacto.

As notas do GitHub incluem a lista de pacotes e o histórico de commits. Para descrever
apenas as alterações desde um ancestral publicado verificado, adicione `--notes-from`
com seu ID de commit completo em letras minúsculas em ambos os comandos de envio. Use a mesma
base para cada nova tentativa e recuperação no GitHub.

A GitHub Release estável mais recente solicita uma implantação separada no Pages.
Confirme o job **verify** na execução de **Deploy Documentation** na `main`
e abra sua URL do Pages. Para tentar novamente ou incluir alterações na documentação, siga o
[guia de publicação do site](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish).

Para construir uma imagem da CLI, acione `cli-image.yml`
manualmente na tag de release estável `v$VERSION`. Ele verifica a release
publicada e o manifesto da CLI, e então faz push de `ghcr.io/kysera-dev/cli:$VERSION`
sem criar outra GitHub Release.

## Recuperar uma release parcial {#recover-a-partial-release}

Primeiro estabeleça qual etapa foi concluída. Preserve o `release.json`, os
arquivos compactados exatos e quaisquer recibos `publication.jsonl`. Nunca mova uma tag
publicada nem substitua uma versão publicada.

| Último resultado conhecido | Próxima ação |
| --- | --- |
| A preparação falhou antes da criação da tag | Inspecione o commit local e a primeira verificação que falhou. Corrija a causa e revise a preparação novamente. |
| O resultado do push não está claro | Compare a branch e a tag com `origin`. Repita `--push` no mesmo commit, se necessário. |
| O CI está pendente ou falhou | Aguarde uma execução de push bem-sucedida no commit exato. Uma alteração de código-fonte exige um novo candidato. |
| Um upload ou requisição ao GitHub perdeu sua resposta | Repita a mesma operação `--ship --managed-registry`. `--resume --managed-registry` seleciona o mesmo caminho. |
| Um arquivo compactado salvo está ausente ou seu digest difere | Restaure o lote original a partir do backup. Se os bytes publicados entrarem em conflito, pare e investigue antes de selecionar uma nova versão. |

Os uploads são visíveis individualmente. Em uma nova tentativa, o Xec verifica os pacotes existentes
e os uploads registrados antes de enviar quaisquer pacotes ausentes. Se o registro ainda
estiver indexando um upload, mantenha seu recibo e tente a verificação novamente mais tarde.

**Recuperação somente no GitHub.** Use isso quando a tag remota já existir e todo
o conjunto de pacotes já tiver sido publicado. Revise o plano local primeiro.

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

O comando confirmado pode criar uma GitHub Release ausente. Ele verifica novamente
o lote publicado de forma anônima sem fazer upload, solicitar uma sessão de
publicador, mover tags ou exigir uma nova execução de CI. Um pacote ausente bloqueia
a recuperação. Use o caminho normal de envio para concluir um upload incompleto.

Para recuperar uma release mais antiga a partir de ferramentas mais recentes, adicione
`--workspace /path/to/clean-tagged-checkout` a ambos os comandos somente no GitHub.
O checkout histórico deve conter a tag original, o commit e o lote
salvo. Esta opção se aplica apenas a `--github-only`.

## Verificar as ferramentas {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

As verificações locais cobrem os comandos do projeto e os exemplos dos READMEs. O
grupo de testes também executa a suíte do workspace. Para o ambiente de integração
separado, consulte [testes em múltiplos bancos de dados](/pt-br/docs/guides/multi-database#testing-across-databases).
