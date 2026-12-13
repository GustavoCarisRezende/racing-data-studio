# Racing Data Studio

> [!WARNING]
> **Beta aberta:** ajude a testar o Racing Data Studio e aprimorar os detalhes finais. Sua contribuição é bem-vinda: leia o [guia de testes](BETA.md) e [relate problemas ou sugira melhorias](https://github.com/GustavoCarisRezende/racing-data-studio/issues/new) usando o [modelo de contribuição](models/CONTRIBUTION_TEMPLATE.md).

[English documentation](../../README.md)

Aplicativo desktop gratuito, de código disponível e **local-first** para explorar dados de automobilismo sem escrever SQL. A Fórmula 1 é a única categoria funcional; as análises são exploratórias, **não classificações oficiais**.

## O que você pode fazer

- Importar temporadas da Jolpica com um clique e ver no **Início** um resumo: a classificação oficial de pilotos e equipes publicada pela fonte, a última e a próxima corrida e todos os vencedores da temporada.
- Navegar pelos **Eventos** de cada temporada, com resultados de corrida e sprint, e abrir qualquer evento em uma análise.
- Em **Análises**, começar por análises prontas (evolução do campeonato, rankings de pilotos e equipes, largada × ganhos e outras), filtrar por temporada, piloto, equipe, rodada e sessão, e alternar entre linha, barras, tabela, pizza e dispersão, com cores aproximadas das equipes.
- Salvar análises, exportar gráficos em PNG/SVG (com título, filtros e fonte) ou tabelas em CSV.
- Em **Dados**, manter versões de cada temporada para voltar a dados anteriores e criar ou restaurar um backup.
- Usar a interface em português ou inglês (a escolha é lembrada) e acompanhar o tutorial opcional de primeiro acesso.

## Capturas de tela

**Início**

![Início](../images/pt-BR/home.png)

| Análises: evolução do campeonato | Análises: comparação de duas temporadas |
|---|---|
| ![Análises: evolução do campeonato](../images/pt-BR/analysis.png) | ![Análises: comparação de duas temporadas](../images/pt-BR/ranking.png) |

| Eventos | Dados |
|---|---|
| ![Eventos](../images/pt-BR/events.png) | ![Dados](../images/pt-BR/data.png) |

*As capturas usam dados sintéticos: pilotos, equipes e resultados são fictícios.*

## Primeiros passos

Baixe o instalador do Windows (`-setup.exe`) ou o `.AppImage` do Linux em [Releases](https://github.com/GustavoCarisRezende/racing-data-studio/releases). Para compilar, veja [desenvolvimento e arquitetura](DEVELOPMENT.md). Os testes se concentraram no Linux; o Windows ainda precisa de mais testes e não há instalador para macOS. Veja como participar no [guia de testes](BETA.md).

## Dados e responsabilidade

A importação exige internet; consultas já importadas são locais. A fonte pode estar incompleta ou indisponível. Cada importação ou atualização guarda uma versão local da temporada, e as anteriores continuam disponíveis. Corridas em andamento, alterações de regulamento e regras históricas não são necessariamente refletidas nas análises.

Dados: [Jolpica F1 API](https://github.com/jolpica/jolpica-f1), contribuidores Jolpica, [CC BY-NC-SA 4.0 e termos da fonte](https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md), incluindo uso não comercial. Confira os termos atuais antes de usar ou distribuir. O app é gratuito para uso não comercial, sob a [PolyForm Noncommercial License](../../LICENSE); vendê-lo ou usá-lo em uma empresa [exige contrato](../../COMMERCIAL.md). A pasta [`packages/`](../../packages) é [Apache-2.0](../../packages/LICENSE). O projeto não é afiliado, aprovado ou endossado pela Fórmula 1.

## Documentação

- [Guia de uso](USER_GUIDE.md) · [Próximas etapas](ROADMAP.md) · [Testes e contribuição](BETA.md) · [Termos de contribuição](../../CONTRIBUTING.md) · [Modelo de issue](models/CONTRIBUTION_TEMPLATE.md)
- [Índice da documentação](../README.md) · [Desenvolvimento, arquitetura, segurança e testes](DEVELOPMENT.md)
- [Implementação de releases e updater](RELEASING.md) · [Builds de teste Linux](LINUX_TEST_BUILD.md)
- [Pacotes da sandbox: arquitetura, API e limites](packages/README.md) · [Usabilidade desktop, versões e reset](DESKTOP_USABILITY.md) · [Identidade visual](IDENTIDADE_VISUAL.md)

- [Plano de migração para Electron](MIGRACAO_ELECTRON.md) (proposta)

### Referências técnicas

- [Contrato de integração (v1)](SANDBOX_INTEGRATION.md) · [Contrato de acumulados v3](SANDBOX_V3_ACCUMULATION.md) · [Segurança dos pacotes](packages/SECURITY.md)
- [Como Análises calcula e desenha](ANALYSIS_RULES.md)

### Registros históricos

Revisões datadas, handoffs, registros de status, o histórico de validação dos pacotes e o PRD inicial estão no [arquivo](../archive/README.md). Eles mantêm o escopo original e podem não corresponder à interface atual.

## Para agentes de IA

Comece pelo [guia direto para agentes](AI_AGENTS.md).
