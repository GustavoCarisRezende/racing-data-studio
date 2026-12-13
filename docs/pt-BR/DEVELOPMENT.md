# Desenvolvimento e arquitetura

Esta documentação descreve o código atual. A aplicação está sendo preparada como `0.0.4-beta.1`; essa versão não indica publicação. Veja o [estado da implementação de releases](RELEASING.md). Os artefatos anunciados em Releases definem a disponibilidade. Linux recebeu testes; Windows e macOS, seus instaladores e o uso completo em Wayland nativo ainda precisam de validação.

## Arquitetura e dados

`app/` contém a interface React/TypeScript/Vite, a casca Electron (`app/electron/`) e o backend Rust (`app/native/`), carregado como addon Node-API. O registro em `app/src/categories/` isola categorias; F1 é a única funcional. `app/native/core/src/f1/` é dono de rede, repositório e regras F1. `packages/` fornece contratos, núcleo, UI React e renderer ECharts independentes da categoria; o host injeta provider, store e serviços. Veja [contrato v1](SANDBOX_INTEGRATION.md), [v3](SANDBOX_V3_ACCUMULATION.md) e [pacotes](packages/README.md); o [handoff v2](../archive/pt-BR/SANDBOX_V2_HANDOFF.md) datado e outras revisões estão [arquivados](../archive/README.md). Os contratos de protocolo, documento, transformação e esquema são versionados separadamente; documentos incompatíveis não devem ser reinterpretados silenciosamente.

### Mapa do código

| Caminho | Responsabilidade |
|---|---|
| `app/src/main.tsx`, `onboarding*.ts*` | Shell, idioma lembrado (`racing-data-studio.locale`), rotas no hash (`#/f1/analysis`, voltar/avançar), ajuda e tutorial de 14 passos (versão 2) |
| `app/src/categories/f1/index.tsx` | Tela F1 com quatro seções: Início, Análises, Eventos, Dados |
| `app/src/categories/f1/{home-view,data-view,explore}.tsx` | Resumo do Início, Dados (importação, temporadas, versões, backup, fonte) e Eventos |
| `app/src/categories/f1/use-f1-seasons.ts` | Temporadas locais, catálogo remoto e sincronização compartilhados por Início e Dados |
| `app/src/categories/f1/outcome-dialog.tsx` | Diálogo de sucesso ou falha das operações iniciadas em Dados |
| `app/src/categories/f1/{presets,team-colors}.ts` | Análises prontas (e preset por evento) e cores aproximadas das equipes |
| `app/src/categories/f1/analysis-*.ts*`, `export-service.ts` | Adapter/provider analítico, store, tela de Análises e serviços de exportação |
| `app/src/dev/` | Modo demo no navegador com IPC simulado e dados sintéticos (só desenvolvimento) |
| `app/src/platform/native.ts` | Única porta da interface para o processo desktop (`window.rds`) |
| `app/electron/{main,preload,rules}.cts` | Janela, sandbox, protocolo `app://`, navegação e lista de comandos, diálogos nativos, zoom, tela cheia, reinício |
| `app/native/core/src/{api,paths,reset,updates}.rs` | Despacho e validação dos comandos, diretórios de dados, reset, atualização assinada |
| `app/native/core/src/f1/commands.rs` | Comandos da F1, gate de sincronização e trava de arquivo |
| `app/native/core/src/f1/{repository.rs,jolpica.rs,event_archive.rs}` | SQLite/migrations, cliente remoto e cópias por evento |
| `app/native/core/src/f1/{saved_analysis.rs,saved_models.rs,migrations/}` | Validação/persistência de documentos e evolução de schema |
| `app/native/node/` | Bindings Node-API; dados trafegam como texto JSON e o trabalho bloqueante roda fora da thread do JavaScript |
| `packages/sandbox-{contracts,core,react,echarts}/` | Contratos, transformações, editor e renderer compartilhados; `sandbox-react` é dividido em `index`, `config-panel`, `presets`, `dialogs`, `errors`, `result-table`, `quick-filters` e partes menores |
| `app/tests/`, `packages/tests/`, testes Rust junto aos módulos | Testes com escopos e fixtures distintos |
| `app/scripts/screenshots.cjs` | Capturas de tela da documentação em todos os idiomas |
| `scripts/reset-local-data.py` | Ferramenta manual Linux, separada do reset nativo |

```mermaid
flowchart TD
  UI["React: shell / F1 / Sandbox"] --> Adapter["Adapter F1: provider / store / host"]
  Adapter --> Contracts["Contratos e núcleo da Sandbox"]
  Contracts --> Renderer["Renderer ECharts"]
  Adapter --> IPC["IPC do Electron"]
  UI --> IPC
  IPC --> Repo["Repositório F1 Rust"]
  Repo --> DB[("SQLite: páginas, snapshots, documentos")]
  IPC --> Client["Cliente Jolpica Rust"]
  Client --> API["Jolpica HTTPS"]
  Client --> Repo
```

No fluxo analítico, Rust fornece um catálogo de temporadas e projeta os snapshots necessários para cada consulta. O adapter TypeScript agrega os resultados em memória. Gráficos consultam dados locais. A importação e o catálogo remoto usam Rust.

O SQLite `categories/f1.sqlite` fica no diretório de dados do app. As migrações são transacionais até o esquema **11** e rejeitam versões futuras. As páginas JSON importadas são fonte local autoritativa; consultas projetam seus dados. A migração 9 acrescenta nomes e a 10 registra o snapshot ativo, inicialmente o de maior ID. `latest` no contrato de modelos resolve o **ativo**, não necessariamente o maior ID; uma seleção resolvida fica congelada enquanto usada. Análises legadas fixam revisões. Ao excluir um snapshot inativo, o aplicativo lista as análises vinculadas e exige confirmação da lista atual.

A sincronização paginada valida origem, páginas e cobertura detectável contra a versão mais recente salva, não contra uma versão histórica ativada. Cada sucesso grava e ativa novo snapshot, inclusive conteúdo idêntico (que preserva data de origem). Falhas preservam versões anteriores. Essas verificações não provam completude; correções legítimas podem ser recusadas. Uma trava cooperativa em memória e arquivo limita concorrência local; não coordena máquinas. Cópias por evento são manuais, suplementares e disponíveis no Linux; não são restauração nem backup.

### Migrations e tabelas

`repository.rs` executa as migrations pendentes em uma transação `IMMEDIATE`, atualizando `PRAGMA user_version`; erro provoca rollback. A versão 11 é a máxima suportada. A migration 11 adiciona `f1_standings_pages`, com a classificação oficial opcional de cada versão (`driverstandings` e `constructorstandings`): falha ao baixá-la não impede a importação. Backups do schema 10 são atualizados em uma cópia temporária antes de restaurar. Antes de atualizar um banco antigo, `F1Repository::open` guarda `categories/f1-before-update-v<schema>.sqlite`, se possível. Não há downgrade automático garantido.

| Versão / arquivo em `app/native/core/src/f1/migrations/` | Efeito |
|---|---|
| `001_initial.sql` | Cria `seasons` com identidade por ano. |
| `002_snapshots.sql` | Cria `f1_imports` e `f1_import_pages` para snapshots e páginas originais. |
| `003_restore_provenance.sql` | Adiciona `source_imported_at` a importações para preservar origem da restauração. |
| `004_saved_analyses.sql` | Cria `f1_saved_analyses`, documentos fixados com revisão. |
| `005_saved_models.sql` | Cria `f1_saved_models`, documentos reutilizáveis com revisão. |
| `006_model_v3.sql` | Cria índice de revisão em modelos e estabelece gate de compatibilidade v3. |
| `007_default_models.sql` | Gate da política de padrões; o código Rust cria padrões apenas em banco novo, não recria exclusões num upgrade. |
| `008_grouped_calculation.sql` | Gate do perfil acumulado por equipe/piloto; não modifica linhas. |
| `009_snapshot_metadata.sql` | Cria metadados de nomes exclusivos por temporada. |
| `010_active_snapshot.sql` | Cria seleção ativa por temporada e inicializa com maior ID existente. |
| `011_standings.sql` | Cria `f1_standings_pages`, a classificação oficial opcional de cada snapshot, removida junto com ele. |

`seasons` identifica anos; `f1_imports` identifica capturas e tempos; `f1_import_pages` guarda JSON por endpoint e offset; `f1_snapshot_metadata` guarda rótulos, sem alterar conteúdo; `f1_active_snapshots` aponta a captura escolhida; `f1_standings_pages` guarda a classificação oficial da fonte, quando disponível; `f1_saved_analyses` e `f1_saved_models` guardam documentos e revisões para controle otimista. Não são tabelas normalizadas de pilotos ou resultados: as páginas são projetadas em consultas.

| Seleção | Efeito |
|---|---|
| Ativa | Usada na exploração e resolução inicial de modelos; pode ser histórica. Ativar não copia. |
| Mais recente armazenada | Maior ID; referência para detectar regressões na sincronização, mesmo se outra estiver ativa. |
| `latest` de modelo | Resolve a ativa local no momento da abertura; depois a seleção vale para consultas/facetas até o host avisar de dados novos. |
| `pinned` de análise legada | Exige as revisões originais e transformação compatível; não faz fallback silencioso. |

Restaurar uma captura anterior valida e copia seu conteúdo para nova captura ativa; restaurar a já ativa pode ser uma operação sem cópia. Renomear o próprio nome automático sem nome personalizado não grava metadados. A exclusão de um snapshot inativo e de suas análises dependentes ocorre na mesma transação.

### Comandos IPC

A interface chama `invoke(nome, argumentos)` com nomes de argumento em camelCase. O preload apenas repassa; o processo principal aceita somente a janela do app, confere o nome nas listas de `rules.cts` e então trata o comando (diálogos, zoom, tela cheia, links, reinício) ou o entrega ao núcleo, que valida os argumentos em `api.rs`. Nenhum comando alcançável pela interface recebe caminho de arquivo. Erros chegam à interface como códigos em texto simples.

| Grupo e comandos | Parâmetros principais / finalidade |
|---|---|
| `f1_remote_seasons`, `f1_local_seasons`, `f1_sync_status` | Sem argumentos de usuário: catálogo remoto, temporadas locais e progresso. |
| `f1_sync`, `f1_season_details`, `f1_snapshots` | `year`: importar, ler eventos/resultados ativos e a classificação oficial (`standings`, nulo se indisponível) ou listar histórico. |
| `f1_analysis_catalog`, `f1_analysis_snapshots`, `f1_analysis_pinned` | Consultam metadados de revisões, todas as capturas ativas ou revisões específicas, respectivamente. |
| `f1_analyses_list`, `f1_analysis_load/save/delete` | Lista ou `id`; gravação usa `document` e `expectedRevision`, exclusão usa `id` e revisão esperada. |
| `f1_models_list`, `f1_model_load/save/delete` | Store v2; `id`, `document`, `expectedRevision` conforme operação. |
| `f1_models_v3_list`, `f1_model_v3_load/save/delete`, `f1_models_restore_defaults` | Store v3 lê v2/v3; mesmos argumentos CRUD. Restaurar padrões ausentes não recebe documento e não sobrescreve existentes. A interface atual não chama mais esse último comando. |
| `f1_snapshot_rename/activate/dependents/delete` | `year` e `snapshotId`. A renomeação recebe `name`, e a exclusão recebe a lista `confirmed` da consulta de dependentes. |
| `f1_backup_database` | `restore` escolhe entre exportar e restaurar o banco da F1 pelo seletor nativo. |
| `f1_restore_snapshot`, `f1_copy_snapshot_events` | `year`, `id`; restaurar ou criar projeções suplementares por evento, estas apenas no Linux. |
| `f1_export_text` | `kind` (`csv`, `svg`, `png`), `content` e `manifest` opcional para CSV. O seletor nativo, aberto em Downloads, escolhe o destino. |
| `reset_application`, `open_github`, `toggle_fullscreen` | Sem argumentos de usuário; reset confirmado na UI, URL fixa e alternância de tela cheia. |
| `update_status`, `update_check`, `update_download`, `update_install`, `reset_status` | Sem argumentos: atualizações do aplicativo e resultado do último reset. |
| `set_application_zoom` | `factor` finito entre 0.7 e 2.0; zoom nativo restrito à janela principal. |

`CORE_COMMANDS` e `HOST_COMMANDS` em `app/electron/rules.cts` são a lista permitida; `app/tests/shell.test.mjs` confere que ela bate com `api.rs` e cobre tudo que a interface chama. Restrições e validações no backend continuam necessárias; não confie só na UI.

### Métricas e semântica

Pontos usam soma, média, mínimo e máximo; ausências participantes propagam nulo. Decimais são agregados exatamente, com média arredondada nos empates para longe de zero e pelo menos 12 casas ou a precisão da origem. Gráficos usam aproximação numérica; para valores exatos consulte tabela/CSV. Não inferir zeros nem classificação oficial.

Grid, posição final e saldo (`grid - posição final`) aceitam média/mínimo/máximo, não soma; grid zero é desconhecido, e um dos operandos ausente torna saldo nulo. Saldo positivo indica posições ganhas, não número de ultrapassagens. Voltas completadas aceitam soma/média/mínimo/máximo e zero é válido. Contagem mede ocorrências. Posições exigem sessão no grão; unificação de corrida/sprint reagrupa ocorrências, não cria uma posição oficial do evento. Acumulados dependem de população e cronologia válidas; faltas de horário/ordem podem produzir erro, e dados da fonte podem estar incompletos.

## Pré-requisitos e comandos

Use Node compatível com ambos workspaces: `^22.22.2 || ^24.15.0 || >=26.0.0`. Instale Rust/Cargo (1.88 ou mais novo) e um compilador C; não é preciso instalar WebKitGTK nem outros pacotes de desenvolvimento de WebView. Confira `node --version`, `npm --version`, `rustc --version` e `cargo --version`. Dependências diretas e lockfiles estão fixados; não há toolchain Rust pinada no repositório. `npm ci --ignore-scripts` evita scripts de dependências, por isso o binário do Electron é baixado num passo separado e explícito; verifique procedência e lockfiles.

```sh
cd packages
npm ci --ignore-scripts
npm run build
cd ../app
npm ci --ignore-scripts
node node_modules/electron/install.js
npm run build
npm run build:native
npm start
```

Para trabalhar na interface com recarga automática, deixe `npm run dev` rodando em um terminal e abra a casca desktop apontando para ele em outro com `npm run desktop:dev` (addon em modo debug; reinicie após mudanças em Rust ou na casca). `npm run dist` gera o pacote do sistema atual em `app/release/`.

Vite resolve os pacotes privados a partir de `packages/*/dist` e deduplica React. Recompile os pacotes após alterações neles. `npm run dev` sozinho é apenas prévia web, não valida IPC nem acesso a dados desktop (veja o modo demo abaixo).

### Modo demo no navegador

Para trabalhar na interface sem a casca desktop nem dados reais, rode `cd app && npm run dev` e abra:

- `http://127.0.0.1:1420/?demo` — duas temporadas sintéticas já importadas (uma com duas versões) e as análises salvas padrão;
- `http://127.0.0.1:1420/?demo=empty` — a experiência de primeiro acesso, sem temporadas locais.

Acrescente `&lang=en` para nomes fictícios em inglês (equipes, eventos e circuitos).

O modo demo instala um backend IPC simulado, em memória, com dados sintéticos determinísticos: pilotos e equipes são fictícios, nada toca o disco nem a rede, e o estado é reiniciado ao recarregar. Qualquer ano pode ser "importado" (leva alguns segundos). É exclusivo de desenvolvimento e fica fora das builds de produção. Detalhes: [`app/src/dev/README.md`](../../app/src/dev/README.md). O modo demo não valida IPC nativo, SQLite, o importador nem o comportamento desktop.

### Capturas de tela da documentação

`docs/images/<idioma>/` tem as mesmas telas em cada idioma, sempre em 1920×1080. Para atualizar
todas após uma mudança na interface, compile os pacotes e rode a partir de `app/`:

```sh
npm run screenshots               # todas as telas
npm run screenshots -- home data  # só algumas
```

O script usa o próprio Chromium do app, inicia o seu servidor de prévia e usa o modo demo, sem
dados reais. Use imagem em português só em documentos em português e a em inglês só nos em inglês.

## Testes e recursos

Nunca rode as suítes sem limite de memória: compare nós do DOM com `assert.ok(a === b)`, porque um `assert.equal` entre dois nós, ao falhar, faz o Node imprimir a página inteira e pode consumir toda a memória.

Execute testes somente em ambiente apropriado, com dados isolados e limites de memória e tempo; não use o banco pessoal. `npm test` usa concorrência padrão do Node; os exemplos abaixo invocam explicitamente um arquivo de teste por vez (`--test-concurrency=1`) e compilam os pacotes antes. Testes do app incluem integração Vite e leem a casca compilada; rode antes `npm run build` em `app/`. Em Linux com systemd de usuário, exemplos a partir da raiz, executados separadamente:

```sh
systemd-run --user --scope -p MemoryMax=3G -p MemorySwapMax=0 -p TasksMax=256 timeout 15m bash -c 'cd packages && export NODE_OPTIONS=--max-old-space-size=1536 && npm run build && node --test --test-concurrency=1 tests/*.test.mjs'
systemd-run --user --scope -p MemoryMax=3G -p MemorySwapMax=0 -p TasksMax=256 timeout 15m bash -c 'cd app && NODE_OPTIONS=--max-old-space-size=1536 node --experimental-strip-types --test --test-concurrency=1 tests/*.test.mjs'
systemd-run --user --scope -p MemoryMax=4G -p MemorySwapMax=0 -p TasksMax=256 timeout 30m bash -c 'cd app && CARGO_BUILD_JOBS=1 cargo test --manifest-path native/Cargo.toml --locked'
```

Suítes recentes de UI incluem `packages/tests/ux-refactor.test.mjs` (análises prontas, estilo dos gráficos e cores das equipes, chips de filtro, erros em linguagem simples, resultado anterior esmaecido), `app/tests/shell-routing.test.mjs` (rotas no hash, idioma lembrado, resumo do Início) e `app/tests/demo-ipc.test.mjs` (backend simulado do modo demo).

A disponibilidade de cgroups/systemd varia. Suítes não substituem teste visual nativo, acessibilidade ou desempenho. Os testes de rede `live_read_only_smoke` e `live_standings_match_the_reader` são ignorados por padrão e consultam a fonte real se executados explicitamente. Audite dependências com `npm audit` em cada workspace e ferramenta Rust confiável como `cargo audit`; esses comandos exigem rede e não comprovam segurança completa. Registros anteriores de execução são históricos, não promessa de validação desta revisão.

| Camada | Verificar | Limitação |
|---|---|---|
| Unitária e contratos | Validação, decimais, filtros, versões e conflitos em `packages/tests/`; lógica Rust em testes de módulo | Fixtures não provam IPC ou apresentação nativa. |
| Integração | Adapter F1 com readers sintéticos, migrações/repositório em banco temporário, build dos workspaces | Isolar dados e não presumir acesso à rede ou dados reais. |
| UI | jsdom e testes da aplicação; inspeção visual com dados simulados | jsdom não valida layout, leitor de tela ou CSP real. |
| Desktop nativo | Importar, reabrir offline, usar/restaurar versões, exportar/cancelar, tutorial e reset em perfil XDG isolado | Usar dados descartáveis e diretórios separados; Linux testado parcialmente, outras plataformas pendentes. |

### Checklist antes de disponibilizar uma versão

- [ ] Confirmar versão/canal e notas de mudanças, sem renomear versões declaradas sem decisão de release.
- [ ] Executar testes isolados, builds e validação nativa para cada plataforma anunciada; registrar escopo e pendências.
- [ ] Verificar migrations, atualização, recuperação, reset e ausência de dados pessoais no artefato.
- [ ] Revisar dependências, lockfiles, auditorias, licenças, avisos, atribuição Jolpica e SBOM do produto.
- [ ] Verificar CSP, lista de comandos, limites de exportação, acessibilidade, privacidade e condições da fonte.
- [ ] Decidir e validar empacotamento, assinaturas e distribuição; conferir artefatos e instruções apenas quando existirem.
- [ ] Atualizar notas de release, limitações e link de downloads após publicação efetiva; o link [Releases](https://github.com/GustavoCarisRezende/racing-data-studio/releases) por si só não comprova publicação.

## Reset

Confirmar `reset_application` registra o pedido e reinicia o app. A limpeza acontece na inicialização seguinte, antes de o banco ser aberto e antes de o Chromium abrir seu perfil (que fica dentro do diretório de configuração no Linux e do AppData Local no Windows, e por isso também é apagado). Em Linux, as raízes de dados, configuração, cache e estado do aplicativo são afetadas; exportações fora delas não são removidas. A operação é irreversível. O binário não executa nem requer Python para esse reset. O script opcional `scripts/reset-local-data.py` é ferramenta separada de desenvolvimento Linux: sem `--yes` mostra os destinos; consulte [detalhes e proteção de caminhos](DESKTOP_USABILITY.md).

Uma execução de desenvolvimento reinicia do mesmo jeito; mantenha `npm run dev` rodando para o novo processo encontrar o Vite. Testes de reset devem usar raízes XDG isoladas; não executar contra dados reais.

## Segurança, licença e limites

O renderer roda em sandbox, sem Node, com isolamento de contexto e lista fixa de comandos. É servido por `app://` com uma CSP que permite apenas os próprios arquivos, portanto não tem acesso de rede direto à Jolpica. Navegação, janelas novas e permissões são bloqueadas; os dois links externos abrem no navegador do sistema. Os fuses do Electron desativam `RunAsNode` e a inspeção do Node e exigem o arquivo `asar` com verificação de integridade. Rust usa HTTPS com URL fixa, paginação e limites/tentativas; cotas são compartilhadas por IP e podem mudar. O seletor nativo escolhe o destino de exportação; o frontend nunca fornece caminho. Exportações não sobrescrevem silenciosamente e têm limites de tamanho. Consulte [segurança dos pacotes](packages/SECURITY.md) e [regras de análise e exportação](ANALYSIS_RULES.md).

No Linux, o sandbox do Chromium precisa de *user namespaces* sem privilégio. Onde o sistema bloqueia (por exemplo Ubuntu 24.04 com a política AppArmor padrão), o lançador do AppImage acrescenta `--no-sandbox` para o app abrir mesmo assim. O app carrega apenas os próprios arquivos locais, mas isso remove uma camada de proteção; um `.deb` com perfil AppArmor seria a forma de mantê-la.

Na interface, snapshots são chamados de **versões** (a versão em uso é o snapshot ativo) e modelos reutilizáveis de **análises salvas**; código, comandos IPC e banco mantêm os nomes originais.

O app está sob a [PolyForm Noncommercial License](../../LICENSE), [uso comercial exige contrato](../../COMMERCIAL.md), e `packages/` é [Apache-2.0](../../packages/LICENSE); dados [Jolpica F1](https://github.com/jolpica/jolpica-f1) sob termos próprios, incluindo CC BY-NC-SA 4.0 e uso não comercial. Verifique licença, atribuição e termos atuais antes de distribuir. Não é aconselhamento jurídico nem afiliação à Fórmula 1.
