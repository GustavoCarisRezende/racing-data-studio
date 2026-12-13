# Guia para agentes de IA

[English](../en-US/AI_AGENTS.md) · [README do projeto](../../README.md)

## Comece aqui

- Examine código e testes relevantes antes de mudar comportamento. Código e contratos
  atuais são autoritativos; revisões e handoffs datados refletem seu contexto histórico,
  não necessariamente a implementação atual.
- Consulte o [índice em português](README.md), o [guia de desenvolvimento](DEVELOPMENT.md),
  o [guia de uso](USER_GUIDE.md), o [guia de testes](BETA.md) e o
  [modelo de contribuição](models/CONTRIBUTION_TEMPLATE.md).
- Não altere a documentação do comportamento nem enfraqueça testes apenas para
  passar uma mudança. Preserve identificadores, APIs, versões, caminhos e resultados históricos.

## Mapa do repositório

- `app/src/main.tsx` e arquivos de onboarding: shell, rotas no hash (`#/f1/<seção>`),
  idioma lembrado e tutorial de 14 passos (`TUTORIAL_VERSION = 2`).
- `app/src/categories/f1/index.tsx`: tela F1 com quatro seções (`home`, `analysis`,
  `events`, `data`); o painel de Análises continua montado ao trocar de seção.
- `app/src/categories/f1/home-view.tsx`, `data-view.tsx`, `explore.tsx`: resumo do Início
  (classificação oficial da fonte quando a versão a tem; senão, soma identificada como não oficial), Dados (importação, temporadas, versões, backup, fonte) e Eventos.
- `app/src/categories/f1/use-f1-seasons.ts`: estado compartilhado de temporadas locais,
  catálogo e sincronização.
- `app/src/categories/f1/presets.ts`, `team-colors.ts`: análises prontas e cores aproximadas
  das equipes (`seriesStyle`); `analysis-*.ts*`: provider, store e tela de Análises.
- `app/src/dev/`: modo demo no navegador (`?demo`, `?demo=empty`), IPC simulado e dados
  sintéticos; só desenvolvimento, fora das builds de produção.
- `app/electron/`: casca Electron (janela, sandbox, lista de comandos em `rules.cts`, diálogos).
- `app/src/platform/native.ts`: única porta da interface para o processo desktop.
- `app/native/core/src/`: backend Rust; `api.rs` é o limite IPC, `f1/` persistência,
  cliente remoto, cópias por evento e migrations; `reset.rs`, `updates.rs`, `paths.rs`.
- `app/native/node/`: bindings Node-API.
- `packages/sandbox-{contracts,core,react,echarts}/`: contratos, transformações,
  UI React e renderer independentes da categoria. O host F1 injeta serviços.
  `sandbox-react/src/` é dividido em `index.tsx` (estado e layout), `config-panel.tsx`,
  `presets.tsx`, `dialogs.tsx`, `errors.ts` (problemas em linguagem simples com uma ação de
  correção), `result-table.tsx`, `quick-filters.tsx` e partes menores; `messages.ts` reúne os textos.
- O vocabulário da UI difere do código: "versão" = snapshot, "em uso" = ativo,
  "análise salva" = modelo. Mantenha a linguagem simples nos textos para o usuário.
- `packages/tests/`, `app/tests/` e testes dos módulos Rust cobrem limites diferentes.
- `docs/images/<idioma>/` tem as mesmas capturas de 1920×1080 em cada idioma, geradas por
  `app/scripts/screenshots.cjs` com dados sintéticos. `docs/archive/` guarda revisões e handoffs
  datados; são históricos.

## Invariantes de dados e protocolo

- Páginas JSON importadas são a fonte local de verdade. Queries projetam dados em
  memória; gráficos não acessam rede. A fonte pode estar incompleta.
- Preserve decimais exatos no transporte, tabela e CSV; gráficos usam aproximações.
  Ausência não é zero e os resultados não são classificação oficial.
- `latest` de modelo resolve o snapshot local ativo, não necessariamente o último
  salvo; a seleção resolvida permanece fixa durante o uso, até o
  host avisar que os dados mudaram (`dataRevision`: importação, outra versão em uso, backup restaurado). Análises legadas `pinned`
  exigem revisões originais e transformação compatível.
- Snapshots preservam conteúdo importado. Sincronização bem-sucedida cria e ativa um
  novo snapshot mesmo com conteúdo idêntico; restaurar uma captura anterior cria
  nova cópia ativa. Ativar apenas seleciona uma captura existente.
- Versões de protocolo, documento, transformação e schema são independentes. Preserve
  os gates de compatibilidade; as migrations SQLite chegam ao schema 11 e rejeitam
  versões futuras. Não reinterprete documentos antigos silenciosamente.
- Preserve a semântica das datas e horas de eventos da fonte: não as converta como
  horários locais de metadados (só Próxima corrida, no Início, mostra horário local). Confira formatadores e testes pertinentes.
- Reset e exclusão são irreversíveis. Execute-os somente com autorização explícita;
  use diretórios XDG isolados e dados descartáveis em testes, nunca banco pessoal.
- `packages/` é o componente de gráficos e vai virar um projeto próprio: mantenha-o sem dependências
  de Electron, da aplicação ou nativas.
- A lista de comandos IPC fica em `app/electron/rules.cts`; examine também as validações do backend.
  O destino de exportação vem do seletor nativo, nunca de um caminho fornecido pela interface.
- Os diretórios de dados em `app/native/core/src/paths.rs` não podem mudar: os bancos existentes estão lá.

## UI e validação

- Mantenha o comportamento da UI em português e inglês alinhado, inclusive variantes
  e diálogos. Todo diálogo tem Cancelar discreto primeiro e Confirmar sólido por último
  (veja a [identidade visual](IDENTIDADE_VISUAL.md)). Seletores nativos de arquivos são serviços da plataforma; teste seus limites.
- Prefira fixtures sintéticas e evite rede real e dados de usuários em capturas/testes.
- Mantenha assertions de DOM limitadas e compare condições booleanas quando adequado,
  evitando serializar árvores DOM grandes em falhas.
- Não instale dependências automaticamente. Quando já estiverem disponíveis e houver
  autorização, use os comandos seriais com limite de memória abaixo. Execute cada um
  separadamente na raiz; os exemplos Linux exigem systemd de usuário:

```sh
systemd-run --user --scope -p MemoryMax=3G -p MemorySwapMax=0 -p TasksMax=256 timeout 15m bash -c 'cd packages && export NODE_OPTIONS=--max-old-space-size=1536 && npm run build && node --test --test-concurrency=1 tests/*.test.mjs'
systemd-run --user --scope -p MemoryMax=3G -p MemorySwapMax=0 -p TasksMax=256 timeout 15m bash -c 'cd app && NODE_OPTIONS=--max-old-space-size=1536 node --experimental-strip-types --test --test-concurrency=1 tests/*.test.mjs'
systemd-run --user --scope -p MemoryMax=4G -p MemorySwapMax=0 -p TasksMax=256 timeout 30m bash -c 'cd app && CARGO_BUILD_JOBS=1 cargo test --manifest-path native/Cargo.toml --locked'
```

Para builds de desenvolvimento, execute `npm run build` em `packages/` antes de
`npm run build` em `app/`. Consulte o guia de desenvolvimento para pré-requisitos,
escopo e limitações; relate o que foi executado sem inferir validação de plataforma ou release.
