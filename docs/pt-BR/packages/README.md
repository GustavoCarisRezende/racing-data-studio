# Sandbox independente — v0.1.0

Biblioteca própria do Racing Data Studio, sem imports da aplicação, F1, Electron,
SQLite ou fontes de dados. O host F1 em `app/` faz a integração; os pacotes não
acessam banco/importador. Testes usam somente fixtures. Licença do código e das fixtures:
[Apache-2.0](../../../packages/LICENSE).

## Pacotes

| Pacote | Responsabilidade |
|---|---|
| `@rds/sandbox-contracts` | Metadados/seleção v1, queries v1/v2/v3, análises fixas v1, modelos latest v2/v3 e validação runtime |
| `@rds/sandbox-core` | Defaults, configuração, queries, modelo gráfico, valores exatos e CSV + manifesto |
| `@rds/sandbox-react` | Editor responsivo, filtros, tabela, salvar/abrir por store injetado e i18n |
| `@rds/sandbox-echarts` | Adapter modular ECharts 6.1.0 (Canvas na tela, SVG nas exportações); linhas, barras, pizza e dispersão |

Os pacotes são privados e ESM, com exports de `dist/`; não são publicados no npm.
`sandbox-react` não depende do adapter ECharts. React é peer dependency: a aplicação
deve resolver **uma única instância** de React/React DOM. O workspace tem lockfile
próprio, sem alterar `app/package.json` ou seu lockfile.

## Instalar e verificar

Execute **dentro de `packages/`**, nunca na raiz ou em `app/` para estes testes:

```sh
npm ci --ignore-scripts --registry=https://registry.npmjs.org
npm run build
NODE_OPTIONS=--max-old-space-size=1536 node --test --test-concurrency=1 tests/*.test.mjs
npm run size
npm audit
npm audit signatures
npm run notices
```

Use também os [comandos de teste com limites de recursos](../DEVELOPMENT.md#testes-e-recursos)
para limitar memória/swap no cgroup e tempo. O comando serial acima substitui
a execução com concorrência padrão de `npm test`.

Node suportado pelo workspace de testes: `^22.22.2 || ^24.15.0 || >=26.0.0`
(o requisito mais alto vem do jsdom de desenvolvimento). Validado com Node
24.18.0. Não é necessário executar TypeScript diretamente no Node: `tsc -b`
emite JS ESM, e o runner nativo executa `tests/*.test.mjs`. Não há servidor,
download de navegador, script de instalação autorizado ou dependência do Node
da aplicação. Build incremental e `node_modules` são ignorados no Git.

O esbuild usado somente na medição utiliza o binário da dependência opcional
da plataforma. Se a plataforma não tiver esse pacote, **não habilite todos os
scripts de instalação**: revise a distribuição oficial e instale o binário
compatível de forma explícita. Essa ferramenta não faz parte do runtime.

## Composição

```tsx
import { Sandbox } from '@rds/sandbox-react';
import { EChartsRenderer } from '@rds/sandbox-echarts';
import '@rds/sandbox-react/style.css';

// Instâncias estáveis (useMemo ou módulo), implementadas pelo host.
<Sandbox
  provider={provider}
  store={analysisStore}           // v1; .models opcional habilita store de modelos v2
  host={hostServices}             // opcional: sem exportFiles, não há exportação
  ChartRenderer={EChartsRenderer} // opcional: sem renderer, editor só oferece tabela
  locale="pt-BR"
  selection={selectionRequest}    // opcional: padrão latest, escopo local do provider
  presetRequest={request}         // opcional: abre uma análise pronta vinda de outra tela
  initialPresetId="meu-preset"    // opcional: preset de host.presets para a primeira visualização
  dataRevision={revision}         // opcional: mude quando os dados do provider mudarem
/>
```

Para exemplo executável sem I/O, use `examples/memory-provider.mjs` com
`fixtures/orchard.dataset.json` e `fixtures/orchard.rows.json`, na pasta
`packages/` da raiz do repositório. É um adapter
**específico de fixture**, não uma engine genérica para produção. Seu store é
volátil: persistência entre reinícios é responsabilidade do store real.

Guia de integração completo: [SANDBOX_INTEGRATION.md](../SANDBOX_INTEGRATION.md).
**Acumulado entre sessões com recorte múltiplo, grão extra e opt-in v3:**
[SANDBOX_V3_ACCUMULATION.md](../SANDBOX_V3_ACCUMULATION.md).
Históricos (arquivados): [interfaces e handoff v2](../../archive/pt-BR/SANDBOX_V2_HANDOFF.md),
[correção da UI de 12 de novembro](../../archive/pt-BR/SANDBOX_UI_RECOVERY.md) e o
[registro de validação dos pacotes](../../archive/pt-BR/packages/VALIDATION.md).
Revisão de dependências e CSP: [SECURITY.md](SECURITY.md).

Os modelos v2/v3 aceitam `saveFilters` e `saveDataSelection`, booleanos
opcionais que o store deve preservar. Ausência equivale a `true` para documentos
anteriores. O campo de seleção principal é o `multiSelection.fieldId` ou, na
ausência dele, `presentation.primaryFilterFieldId`: seu filtro é salvo e
restaurado conforme `saveDataSelection`; os demais seguem `saveFilters`.
Com `saveDataSelection: false`, `binding.partitionIds` é salvo vazio e a
seleção corrente é mantida ao abrir um modelo do mesmo dataset.

## Presets, estilos de série e apresentação dos gráficos

Acréscimos usados pela tela de Análises redesenhada. Todos são opcionais e retrocompatíveis;
documentos salvos não mudam.

- **Contratos.** `MetricDescriptor.zeroLabels?: { positive, negative }` nomeia o que fica acima e
  abaixo de zero em uma dispersão (ganhos e perdas). `MetricDescriptor.preferredDirection?: 'higher' | 'lower'` é uma dica de
  apresentação (`'lower'` para posições: gráficos podem inverter o eixo). `AnalysisPreset`
  (`id`, `title`/`description` localizados, `icon` opcional, `visualization`,
  `calculationProfileId` e `filters` opcionais) descreve uma análise pronta; é validado contra o
  descriptor ao ser aplicado. `SeriesStyleHint` (`color` em `#rgb`/`#rrggbb`, `variant` 0 sólida,
  1 tracejada, 2 pontilhada, 3 traço-ponto) é uma dica de cor do host.
  `SandboxHostServices.presets` mostra a galeria de análises prontas;
  `SandboxHostServices.seriesStyle` mapeia os valores agrupados de uma série para uma dica (por
  exemplo, cores das equipes). Ambos são só apresentação.
- **Props React.** `presetRequest?: { preset, nonce }` pede que o Sandbox abra um preset vindo de
  outra tela (mude `nonce` para repetir; edições não salvas são substituídas sem perguntar). Mude `dataRevision`
  quando os dados do provider mudarem: o catálogo é relido e o gráfico, os filtros e as edições
  na tela passam para os dados atuais. Análises fixadas mantêm suas revisões.
  `initialPresetId` escolhe um preset de `host.presets` para a primeira visualização intocada; se
  a primeira consulta dele falhar (por exemplo, por falta de cronologia), o Sandbox volta discretamente ao padrão do dataset.
  `initialSettingsOpen` e `onSettingsOpenChange` controlam o painel de configurações, e
  `onAnalysisChosen` informa uma escolha feita na galeria. `@rds/sandbox-react/icons` exporta `Icon`
  sem carregar o editor. Avisos da consulta e observações do gráfico ficam no botão “?”.
- **Helpers do núcleo.** `applyVisualizationPatch(descriptor, current, patch)` aplica uma edição e
  corrige configurações dependentes, retornando a nova spec (com as flags
  `adjustedToTable`/`pieGrouped`) ou um `VisualizationIssue`.
  `applyPreset(descriptor, preset, currentFilters)` monta a configuração do preset mantendo o
  filtro de seleção (por exemplo, temporadas), ou retorna `null`. `styleSeries(model, style)`
  aplica dicas de cor validadas e dá variantes distintas a séries com a mesma cor.
  `describeFilters(descriptor, filters, locale)` gera um resumo dos filtros em uma linha (usado
  nas imagens exportadas). `coreText(locale)` retorna os textos localizados do núcleo.
- **ChartModel.** `xOrdered` (falso quando o eixo de categorias não tem ordem natural: barras
  viram ranking), `yInverse` (menor é melhor: eixo de valores invertido), `xInverse` (medida X da
  dispersão) e `color`/`variant` por série. `itemColors` indica que as cores identificam os itens
  (pilotos, equipes), não as séries: rankings separados só por partição usam o `tone` de cada série
  (0 é a cor cheia) e os pontos da dispersão apontam para `categories`. `zeroLine` nomeia os dois
  lados do zero em uma dispersão.
- **Adapter ECharts.** Exporta `CHART_PALETTE` (12 cores validadas; além disso, os estilos de linha
  se alternam), `CHART_THEMES` (`dark`/`light`), `seriesVisual`, `shade`, `seriesRank` e
  `orderedLegend` (legenda do melhor para o pior). `EChartsRenderer` aceita `theme` e `labels`;
  na tela, atualiza uma única instância do gráfico, usa tooltip por eixo listando todas as séries
  da melhor para a pior, rótulos no fim das linhas com até 12 séries e zoom para eixos com mais de
  30 categorias. `toEChartsOption(model, { theme, locale, interactive })` mantém a interação
  desligada por padrão.
- **Exportação de imagem.** `exportChartImage`/`ImageExportOptions` (e `ChartExportOptions` em
  `sandbox-react`) aceitam `background` (`'light'` padrão, `'dark'`, `'transparent'`),
  `subtitle` (por exemplo, resumo dos filtros) e `footer` (por exemplo, atribuição e licença). A
  imagem acrescenta cabeçalho escapado, grade de legenda em quatro colunas e o rodapé ao redor do
  SVG do ECharts.

## Funcionalidades efetivas

- Catálogo e metadados por provider; dimensões e métricas não são inferidas do nome.
- Queries agrupadas tipadas, versões verificadas, IDs separados de rótulos.
- Filtros AND, com múltiplos valores OR, intervalo inclusivo, texto literal e nulos.
- Facetas opcionais com busca, paginação e contagem; sem facet, não há editor `in`.
- Tabela paginada em memória, 50 linhas por página; resultado completo separado da
  apresentação. Exportação inclui todas as linhas, nunca só a página.
- Linhas, barras, pizza e dispersão reais, apenas quando permitidas pelos dados e
  quando há renderer. Dispersão usa duas métricas distintas compatíveis; omite pares
  nulos com aviso e preserva negativos. Pizza recusa negativos/total sem valor positivo.
- Comparação como dimensão adicional; a série inclui todas as identidades agrupadas.
- Acumulado **do conjunto filtrado** legado, mais escopo opcional v2 que calcula
  antes de recortar o eixo. Ambos calculados pelo provider, particionados por todas
  as séries/comparações. Não prometem classificação oficial ou histórico completo.
- Perfil de cálculo opt-in v3 separa grão, partição e campos de recorte múltiplo
  (ex.: rodada e sessão). Cronologia/disponibilidade pertencem ao provider, sem
  inferência de ordem ou zero no núcleo; desconhecimento cronológico exige erro.
- Análises fixadas em revisões; restauração resolve `pinned` e verifica as revisões
  e versão de transformação. Sem atualização silenciosa para os dados mais recentes.
- Salvar/abrir pelo store, com revisão otimista e rejeição de documentos futuros.
- Modelos latest v2 com criar/abrir/atualizar/renomear/duplicar/excluir por store
  injetado e CAS; só habilitados com `store.models.documentVersion === 2` e
  `capabilities.latestSelection === true`. Não contêm snapshots nem linhas de dados.
- Para perfis/dimensões extras, modelo **v3** e `AnalysisStore.modelsV3` explícitos;
  esse store lê v2/v3 sem reinterpretar a versão. Sem ele, não salva novos campos
  no store antigo. Queries, documentos e constantes v1/v2 mantêm a compatibilidade.
- Multisseleção genérica pesquisável por `capabilities.multiSelection`, preservando
  o ano/dimensão selecionada na identidade de grupos. Não limitada a duas temporadas.
- Colunas selecionáveis e reordenáveis por teclado, ordenação decimal exata antes da
  paginação. Configuração `table.version: 1` persistida nos modelos v2/v3, nunca em v1.
- A UI exporta a tabela como CSV UTF-8 (mais um manifesto JSON de detalhes opcional
  quando `host.supportsExportManifest` está definido); gráficos podem ser exportados
  como PNG ou SVG, com fundo claro, escuro ou transparente, pelo serviço injetado.
- PT-BR e en-US; metadata traduzível, formatação exata de decimais, datas sem desvio
  de fuso e controles nativos por teclado. Trocar idioma não limpa a análise.
- Layout com o gráfico em primeiro lugar: cabeçalho com título editável e ações Análises salvas / Salvar / Exportar / Configurar;
  galeria opcional de análises prontas; chips de filtro que abrem como popovers e o
  diálogo Mais filtros. O painel de configurações (O que mostrar, Cálculo, Comparação,
  Aparência) fica ao lado do resultado em containers ≥900px e abaixo dele nos demais;
  Configurar o mostra ou esconde. Não há modos Visualizar/Editar separados.
- Seleção principal e visões do dataset via `presentation`; enquanto uma nova consulta
  roda, o resultado anterior continua visível, esmaecido. Erros são mensagens em
  linguagem simples com no máximo uma ação de correção.
- Botões dos cinco gráficos acima do resultado, sem seletor de tipo duplicado. Modelos padrão
  persistidos e modelos do usuário compartilham um gerenciador; restauração de
  padrões ausentes só por ação explícita/capacidade do host e com lista atualizada.
- Medidas calculadas usam `RunningSumProfile.measureLabel` no mesmo seletor de
  métricas, sem expor um editor técnico de perfis nem reinterpretar documentos antigos.
- Edições são substituídas sem avisos nem perguntas; só excluir uma análise salva pede
  confirmação. `host.onDirtyChange` informa ao shell se há edições não salvas.
- Nomes de entidades via `labelField`; códigos traduzidos por `valueLabels`;
  identidades permanecem estáveis nos filtros e consultas.
- AbortSignals, descarte de respostas antigas, debounce de queries/facetas,
  limite de células e liberação do renderer/ResizeObserver ao desmontar.

## Limites assumidos nesta versão

- UI trabalha com uma métrica, ou duas na dispersão, e até três dimensões: X/grão,
  série, comparação. Com query v3, dimensões adicionais permitem grão com quatro ou
  mais dimensões (até o limite do provider, no máximo 10). A seleção múltipla não agrega anos.
- Não há query bruta de ocorrências/calendário sem métrica: o editor exige ao menos
  uma métrica e uma dimensão compatíveis. Para datasets apenas tabulares de registros,
  será necessária extensão versionada, não uma contagem fictícia.
- Acumulados e resolução `latest` dependem do provider. O adapter F1 atual os implementa; `latest` resolve o snapshot ativo de cada temporada, não necessariamente o mais recente salvo.
- Sem fórmulas, SQL, plugins executáveis, média móvel, dashboards,
  importação de arquivos, PDF/XLSX ou autosave.
- Queries v1/v2 não têm cursor de resultados. O provider deve retornar um agregado
  completo dentro do limite ou lançar `LIMIT_EXCEEDED`. Um resultado incompleto
  pode ser inspecionado como tabela, mas não vira gráfico, análise salva ou exportação.
- Capacidade máxima declarada: 100 mil linhas; orçamento global de 500 mil células
  validadas; linha/barra limitadas a 20 mil células, dispersão a 20 mil pontos,
  pizza a 100 fatias; todos respeitam também `maxSeries` do dataset.
  Esses tetos não são promessa de responsividade em qualquer hardware.
- Facetas: até 100 valores por página solicitada, 1000 exibidos, 200 selecionados.
  Store list: até 1000 entradas nesta UI; listagem paginada fica para outro protocolo.
- A página inteira da query fica em memória; virtualização, Arrow, streaming,
  Workers e cache de consultas não estão implementados.
- Decimais são exatos na tabela/exportação e no transporte; gráficos usam Number
  aproximado, recusando magnitudes inseguras e underflow. Cálculos são do provider.
- Ausência de célula não é zero; renderer não conecta lacunas. O provider precisa
  modelar ausências esperadas: a UI não inventa calendários nem conhecimento histórico.
- Editor em memória: confirma trocas internas destrutivas e registra `beforeunload`;
  navegação externa/fechamento nativo dependem de `host.onDirtyChange`. Sem recuperação
  de rascunhos. Persistência durável é tarefa do host; o store de exemplo é volátil.
- Mudanças de schema/semântica não são migradas automaticamente: v1 rejeita versões
  incompatíveis. Nenhuma promessa de reprodutibilidade de transformações não mantidas
  pelo provider.

## Verificação e pendências

Testes incluem contratos positivos/negativos, fixtures JSON neutras para Rust,
decimais, nulos, comparação entre campanhas, acumulados, store/conflitos,
CSV, resposta obsoleta, desmontagem, i18n, ciclo React com jsdom e renderização
SVG real do ECharts em SSR. O teste de carga valida/modela/exporta 5000 linhas;
não mede renderização no WebView.

`npm run size` produz bundles em memória, sem instalar servidor ou gravar release;
mede JS minificado e gzip, com React externo. Verifica ausência de `eval/new Function`
e contribuição de gráficos não solicitados na amostra. É uma verificação limitada,
não auditoria formal de segurança nem medida do instalador final.

**Ainda necessário na integração:** build desktop empacotado com CSP real,
validação visual nos breakpoints, teclado/leitor de tela (inclusive Orca), zoom 200%,
alto contraste, desempenho/RAM em cada motor e plataforma do host, verificação adicional do backend persistente,
cancelamento nativo e revisão jurídica das licenças dos dados reais. jsdom não verifica
layout, contraste nem aplicação de CSP.
