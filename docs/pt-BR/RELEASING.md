# Releases e atualizações automáticas

## Estado da implementação

O que existe hoje:

- Ícones explícitos para empacotamento Linux e Windows.
- Workflow GitHub Actions manual/por tag para Linux x64 (AppImage e tar.gz
  contendo o AppImage) e Windows x64 (EXE NSIS para beta e estável, MSI WiX
  para versões estáveis).
- Verificação de versões sincronizadas e ferramenta para alterar a versão.
- Empacotamento por lista explícita, avisos legais, checksums e preparação
  de manifesto de atualização.
- Testes unitários de versionamento, empacotamento e preparação do manifesto.
- Atualizador no núcleo Rust com endpoint fixo beta/stable, verificação de versão
  assinada, download HTTPS com limite, progresso e instalação/reinício explícitos.
- Diálogo PT-BR/en-US, ação no menu, consultas em segundo plano e download
  automático opcional. Edições pendentes bloqueiam a instalação; o gate nativo
  e a trava de arquivo impedem disputa com sincronização/reset.
- Workflows de rascunho de release assinado e promoção de canal separados.

**A ativação em produção ainda exige chave pública e secrets do mantenedor.**
Sem chave pública, builds locais não consultam a rede para atualizações.
Builds de debug, executáveis Linux avulsos, plataformas não x64 e instalações MSI
não se atualizam sozinhos. Os alvos são AppImage e
Windows NSIS; MSI continua sendo instalador manual para evitar migração MSI→EXE
sem validação. Builds Windows, workflows GitHub e instalação real entre versões
assinadas ainda precisam de validação nos sistemas-alvo antes da distribuição pública.

## Candidatos a release

Um candidato é o conjunto de instaladores compilados a partir de um commit
identificado para testar antes da publicação. Em **Actions → Build desktop
candidate**, selecione **Run workflow** e escolha a branch a testar. Após a
execução, baixe os pacotes em **Artifacts**. Esse fluxo gera candidatos sem
assinatura do atualizador. **Prepare signed release draft** gera candidatos
assinados a partir da tag e envia os arquivos para um rascunho de release.
O [guia da beta](BETA.md) descreve os downloads voltados aos testadores.

## Build local de teste Linux

Veja as [instruções de teste Linux](LINUX_TEST_BUILD.md). Um build local
não é uma release e não se atualiza sozinho. Builds locais usam a base de
bibliotecas do sistema de compilação; o candidato Linux do CI usa Ubuntu 22.04.

Na raiz do repositório, após instalar os pré-requisitos de
[desenvolvimento](DEVELOPMENT.md):

```sh
cd packages
npm run build
npm run notices --silent > ../release-notices.txt
cd ../app
npm run dist -- --linux appimage
cd ..
python3 -B scripts/collect-candidate.py --platform linux-x64
```

Aplique os limites de recursos do guia de desenvolvimento às compilações nativas.
`artifacts/` deve estar vazia: o coletor recusa misturar candidatos antigos e novos.
Mova um candidato anterior para outro local, sem apagar arquivos desconhecidos.
O coletor inclui somente caminhos explícitos dos arquivos, avisos, instruções e
LICENSE; nunca compacta o repositório nem diretórios de dados do aplicativo.
O workflow gera um ZIP `*-third-party.zip` para cada plataforma. Ele inclui os
avisos JavaScript e Rust e os SBOMs CycloneDX dos dois projetos npm e do alvo
Cargo. No Linux, o ZIP inclui um inventário dos arquivos do AppImage associados
a pacotes Ubuntu, seus avisos e links para as versões dos pacotes-fonte. Esse
ZIP acompanha também o AppImage no `.tar.gz`.

Antes de publicar, revise as entradas `unmapped_payload_paths` e
`packages_without_copyright_file` em `ubuntu-packages.json`. Confirme a origem e
os termos dos componentes do empacotador, incluindo o runtime AppImage, os
arquivos auxiliares do instalador Windows e a disponibilidade do código-fonte
correspondente onde exigido. Substitua links indisponíveis por uma fonte que
ofereça a versão correspondente.

## Versionamento

Nome público: **Racing Data Studio 0.0.4 Beta**. No GitHub, a release leva a versão técnica no título.
Versão técnica/tag: `0.0.4-beta.1` / `v0.0.4-beta.1`.
Depois, `beta.2`, `beta.3` etc., seguido de `0.0.4` para a versão estável.

```sh
python3 -B scripts/release.py version 0.0.4-beta.1
python3 -B scripts/release.py check --version 0.0.4-beta.1
python3 -B -m unittest discover -s scripts/tests -v
```

A ferramenta altera somente o pacote da aplicação, a raiz do lock npm, o manifesto do
workspace Cargo em `app/native/` e os dois crates locais no seu lock.
Versões dos pacotes independentes não mudam. O workflow confere a correspondência
entre tag e versões da aplicação. Criar/enviar uma tag é uma ação explícita do
processo de publicação; as instruções não fazem isso automaticamente.

A beta gera o instalador `*-setup.exe` com NSIS, que instala por usuário e
participa da atualização automática. O MSI (WiX) fica reservado às versões
estáveis por causa das restrições de versão numérica do WiX. Seu UpgradeCode é
fixo e a instalação e atualização do MSI seguem um fluxo manual separado.

## Configuração do mantenedor: assinatura

1. A partir de `app/`, gere o par de chaves em uma pasta privada fora do
   repositório com `npx tauri signer generate -w "$HOME/.tauri/rds-updater.key"`.
   Para proteger a chave com senha, informe uma senha forte no prompt. Você pode
   gerar 64 caracteres hexadecimais com `openssl rand -hex 32` em um terminal privado
   ou usar um gerenciador de senhas. O Tauri gera as chaves e usa a senha para
   proteger a chave privada. Guarde a chave privada e a senha em local seguro
   para manter a compatibilidade com as instalações existentes.
2. Em **Settings → Secrets and variables → Actions → Variables**, crie a
   variável de repositório `TAURI_UPDATER_PUBLIC_KEY` com o conteúdo de
   `rds-updater.key.pub`.
3. Em **Settings → Environments → release-signing**, crie os secrets
   `TAURI_SIGNING_PRIVATE_KEY` (conteúdo completo de `rds-updater.key`) e,
   se definiu uma senha, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` com essa senha.
4. `prepare-updater.py` confere se a chave pública está bem formada e se o secret
   da chave privada existe. O workflow assinado embute a chave pública no addon
   Rust, assina cada pacote com `tauri signer sign --app-version` e falha se a chave
   não tiver sido embutida. `@tauri-apps/cli` continua como dependência de
   desenvolvimento apenas para assinar, para não mudar o formato de chave e assinatura
   em que as cópias já instaladas confiam. As assinaturas não substituem assinatura
   Authenticode do Windows nem garantem reputação no SmartScreen.
5. Nos ambientes GitHub `release-signing`, `release` e `update-channel`, o
   mantenedor revisa o deploy em **Review deployments**. O rascunho assinado
   é disparado a partir de `main`. O fluxo de promoção aceita `main` e as
   tags de versão. Restrinja alterações de workflows, tags e secrets aos
   mantenedores.

Nenhum workflow gera chaves. Candidatos sem assinatura não ficam prontos para o
updater. Chaves privadas nunca devem ser commitadas nem enviadas ao aplicativo.

## Publicação e promoção do canal

Usar GitHub Releases públicas para URLs imutáveis e específicas por versão:

```text
https://github.com/GustavoCarisRezende/racing-data-studio/releases/download/v0.0.4-beta.1/<arquivo>
```

Manter manifestos estáticos separados numa branch dedicada `updates`:

```text
https://raw.githubusercontent.com/GustavoCarisRezende/racing-data-studio/updates/beta.json
https://raw.githubusercontent.com/GustavoCarisRezende/racing-data-studio/updates/stable.json
```

A branch dedicada `updates` começa com um README. O workflow de promoção
cria ou atualiza o manifesto do canal após a publicação da versão.
Não usar `releases/latest`
para descobrir betas: esse endpoint exclui pre-releases.
Não incluir token GitHub no aplicativo distribuído publicamente.

1. Commitar o código revisado e enviar uma tag existente que corresponda a todos
   os manifestos da aplicação. Não criar tag de uma árvore com mudanças sem commit.
   Antes, escreva `docs/releases/<tag>.md`: ele vira as notas da release e também aparece,
   como texto puro, no diálogo de atualização do app; por isso, evite negrito e links em
   Markdown. Crie a tag depois do merge na `main`. Enviar a tag também inicia uma execução sem
   assinatura de **Build desktop candidate** (ambiente `candidate-build`).
2. Executar **Prepare signed release draft**, selecionando essa tag. O workflow
   compila as plataformas, confere checksums, assina arquivos e cria um rascunho.
   Recusa sobrescrever uma release existente. Revisar rascunho e notas.
3. Testar instalação/atualização e publicar explicitamente o rascunho como
   pre-release para beta (o workflow nunca publica automaticamente).
4. Executar **Promote published release to update channel** a partir da referência
   da versão correspondente, escolhendo tag/canal. Para `v0.0.4-beta.1`, use
   `main` enquanto os manifestos da aplicação indicarem `0.0.4-beta.1`.
   O workflow baixa os arquivos publicados,
   confere metadados, verifica assinaturas com minisign e a chave confiável, confere
   a versão assinada, recusa versões não crescentes e envia somente o JSON completo.
   Promoções são serializadas. Uma versão estável também pode entrar em `beta`
   para os testadores migrarem; uma beta nunca entra em `stable`.

Para preparar o manifesto localmente, com `minisign` instalado e a variável
`TAURI_UPDATER_PUBLIC_KEY` definida:

```sh
python3 -B scripts/update-feed.py --version 0.0.4-beta.1 --channel beta \
  --assets downloaded-release-assets --release-json published-release.json \
  --previous previous-beta.json --output beta.candidate.json
```

`published-release.json` é a resposta da API GitHub para a release, não uma
declaração manual de publicação. O helper exige AppImage Linux e EXE Windows,
assinaturas, URLs exatas publicadas, tamanhos correspondentes e estado de upload.
A CLI exige verificação criptográfica, inclusive da versão assinada, antes de
gravar o manifesto. O helper não envia/promove manifestos; somente o workflow
separado e aprovado realiza essa etapa.

## Comportamento no aplicativo

O núcleo Rust fixa endpoints, chave pública, alvo e URLs de download. A interface
não escolhe URLs arbitrárias nem pula a verificação. A assinatura é conferida após o
download e de novo antes de instalar, e a versão assinada precisa ser igual à
anunciada, o que impede apresentar um arquivo antigo assinado como versão nova. Um
AppImage é substituído no lugar; uma instalação NSIS executa o novo instalador. Outras
instalações (MSI, pasta descompactada ou desenvolvimento) ficam com atualização desativada.

Consultas começam cinco segundos após abrir e se repetem a cada seis horas;
requisições manuais também respeitam um intervalo nativo de 60 segundos. Consultas
têm timeout de 15 segundos. Downloads usam HTTPS (inclusive redirecionamentos),
timeout de 180 segundos e teto de 512 MiB mesmo sem Content-Length. O arquivo fica
em memória e não é recuperado após reiniciar. Falha de verificação nunca habilita instalação.

O download automático começa desativado e a preferência é salva localmente.
A instalação nunca é automática: abra o diálogo, salve edições pendentes, escolha
**Instalar e reiniciar** e confirme. Windows encerra ao chamar o instalador;
Linux substitui o AppImage gravável e reinicia. Importações, modelos e preferências
não são resetados. Linux exige permissão de escrita no local do AppImage.
Falhas de rede não bloqueiam o uso local nem abrem diálogos espontâneos.

## Validação de instalação e atualização

O workflow **Check desktop changes** roda a compilação do frontend e as suítes
JavaScript, Rust e Python em pull requests no Linux e no Windows. O workflow de
candidatos usa a mesma ação de validação antes de empacotar os instaladores.
No Windows, ele também executa uma instalação e desinstalação silenciosas
do EXE gerado no runner descartável.

`cargo test` confere assinaturas feitas com uma chave descartável, o vínculo com a
versão, o formato do feed e a troca do AppImage. Não exercita uma release real.

### Transição a partir das versões Tauri (0.0.x)

As cópias 0.0.1 e 0.0.2 instaladas leem `updates/beta.json` e só aceitam pacotes assinados
com a chave atual, então a primeira versão Electron é publicada como qualquer outra.
As cópias instaladas só enxergam uma release depois que ela chega ao canal, então a
atualização por dentro do app não pode ser ensaiada antes da promoção. Antes de promover,
confira em máquinas reais, partindo da 0.0.2 com análises salvas:

- [ ] Windows: rodar o instalador novo por cima da 0.0.2; a instalação antiga em
      `%LOCALAPPDATA%\Racing Data Studio` é removida (`app/build/installer.nsh`), fica uma
      única entrada nos aplicativos instalados, os atalhos abrem o app novo e o banco está íntegro.
- [ ] Linux: abrir o AppImage novo depois da 0.0.2; as análises salvas continuam lá.

Logo depois de promover:

- [ ] Atualizar uma cópia 0.0.2 por dentro do app nos dois sistemas (o AppImage é
      substituído, o instalador do Windows é executado). Isso alcança todos os usuários beta,
      então guarde o manifesto anterior de `updates/beta.json` para restaurar se falhar.
- [ ] Na release seguinte, conferir a atualização entre duas versões Electron.

Idioma, zoom, estado do tutorial, painéis e download automático ficavam na WebView antiga
e voltam ao padrão uma vez; diga isso nas notas da release.

## Critérios de liberação

- [ ] Validar instalação limpa e atualização entre duas versões descartáveis assinadas.
- [ ] Testar assinatura inválida, falta de rede, download interrompido e local sem escrita.
- [ ] Testar AppImage Linux (inclusive extraído do tar.gz) e EXE→EXE. Testar MSI para versões estáveis.
- [ ] Preservar importações, modelos, preferências e comportamento das migrations.
- [ ] Confirmar isolamento beta/stable e ausência de downgrade automático.
- [ ] Revisar licenças nativas, avisos, SBOM e situação da assinatura Windows.
- [ ] Exigir aprovação explícita do mantenedor antes de publicar release/canal.

As assinaturas seguem o formato [minisign](https://jedisct1.github.io/minisign/).
