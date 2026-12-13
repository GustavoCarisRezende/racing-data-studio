# Como Análises calcula e desenha

Para quem contribui: as regras da tela Análises que não são óbvias pela interface. Para o uso no dia
a dia, veja o [guia de uso](USER_GUIDE.md#análises).

## Pontos e outras medidas

- Pontos aceitam soma, média, mínimo e máximo. Um valor ausente torna o grupo inteiro ausente; nunca
  vira zero nem média parcial.
- Decimais são exatos em consultas, tabelas e CSV. Médias arredondam para longe de zero em empates,
  com pelo menos 12 casas decimais ou a precisão da fonte. Gráficos usam números aproximados.
- Nenhum resultado é classificação oficial. A classificação oficial aparece só no Início.

## Pontos acumulados

- Um piloto que falta a uma sessão passada mantém o total anterior, desde que outros pilotos tenham
  resultados nela e as páginas salvas tenham passado na validação.
- Nada é preenchido antes do primeiro resultado do piloto, em eventos futuros, em sessões sem nenhum
  resultado ou quando os pontos estão explicitamente ausentes. Uma lista parcial publicada pela fonte
  com totais coerentes não se distingue de uma ausência real.
- O perfil por equipe não preenche ausências, porque a equipe do resultado ausente é desconhecida.

## Corrida e sprint juntas

**Configurar → Aparência → Somar corrida e sprint por evento** só funciona com as duas sessões
selecionadas. Nunca soma acumulados entre si. Exemplo: com 8 pontos anteriores, 2 na sprint e 18 na
corrida, o evento mostra 20 pontos e o acumulado mostra 28.

O contrato genérico é `capabilities.eventUnification` no descritor e `unifyEvents` na consulta. Os
pacotes não conhecem as sessões da F1.

## Legendas e cores

- Clicar na legenda filtra pelo ID, nunca pelo nome exibido, e mantém temporadas e sessões. Não conta como mudança na análise salva. Até 1.000 itens são listados.
- Cores e estilos de linha não mudam durante a filtragem, na tela e nas exportações.
- **Uma entrada de legenda por item** junta as temporadas de um piloto ou equipe em uma entrada
  (`visualization.unifyLegends`; ausente significa ligado). Muda só a legenda.
- Em rankings separados só por temporada, as cores identificam o piloto ou a equipe. A temporada mais
  recente usa a cor cheia e as outras ficam mais apagadas.

## Tabelas

- As colunas são ordenadas na sequência dos cliques; cada cabeçalho alterna entre crescente,
  decrescente e sem ordem. Valores ausentes ficam por último.
- O agrupamento visual só organiza as linhas: não soma nada. A coluna agrupada precisa continuar
  visível, e o título dela pode se repetir na página seguinte.
- **Reagrupar tabela** faz uma nova consulta com outro agrupamento. Remove acumulados, transforma
  filtros de exibição em filtros de entrada e descarta as colunas e a ordenação anteriores.
- `table.version: 1` só passa para `2` quando se usa uma segunda ordenação ou um agrupamento. Versões
  do app que não conhecem a versão 2 não conseguem listar essas análises salvas.
- Os nomes das rodadas vêm do calendário da mesma temporada. Se o mesmo número representa eventos
  diferentes nas temporadas escolhidas, só o número aparece.

## Pizza

- Valores negativos são recusados; os ausentes ficam de fora e são contados.
- **Outros** soma as fatias estritamente abaixo do limite escolhido e fica sempre por último. Com
  médias ou contagens distintas, é uma soma de fatias, não uma média ou contagem recalculada.
- As opções ficam em `visualization.pie`, versão 1. Abrir uma análise antiga não as acrescenta.

## Exportação

- Tabelas viram um CSV com todas as linhas e, opcionalmente, um arquivo de detalhes
  (`<nome>.manifest.json`) com filtros, versões dos dados e fontes. Confira antes de
  compartilhar: ele mostra exatamente o que você selecionou. Textos que uma planilha poderia
  executar como fórmula são protegidos.
- Gráficos viram PNG ou SVG com 1200 pixels de largura: título, filtros, significado dos eixos e das
  cores, legenda, fonte e licença, com fundo claro, escuro ou transparente. O SVG é plano, sem
  documentos aninhados nem CSS, para visualizadores simples conseguirem desenhá-lo.
- O frontend nunca informa um caminho. O diálogo nativo abre em Downloads, arquivos existentes nunca
  são substituídos, o CSV é limitado a 16 MiB e as imagens a 8 MiB.
