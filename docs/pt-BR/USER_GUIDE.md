# Guia de uso — Racing Data Studio

Este guia explica como usar o aplicativo desktop. Os dados vêm de uma fonte externa e podem
estar incompletos. O Início mostra a classificação oficial da fonte, quando disponível; as análises
são exploratórias e **não são classificação oficial**.
Consulte o [guia de testes e contribuições](BETA.md) para instalação.

> As capturas usam dados sintéticos: pilotos, equipes e resultados são fictícios.

## Índice

1. [Como navegar](#como-navegar)
2. [Início](#início)
3. [Dados: importar temporadas e gerenciar versões](#dados-importar-temporadas-e-gerenciar-versões)
4. [Eventos](#eventos)
5. [Análises](#análises)
6. [Como ler os números](#como-ler-os-números)
7. [Salvar e exportar](#salvar-e-exportar)
8. [Receitas rápidas](#receitas-rápidas)
9. [Dados locais, backup, reset e privacidade](#dados-locais-backup-reset-e-privacidade)
10. [Problemas frequentes](#problemas-frequentes)

## Como navegar

1. Abra o app e escolha **Fórmula 1** (por enquanto, a única categoria funcional). Volte à
   lista de categorias por **← Categorias**.
2. A Fórmula 1 tem quatro seções: **Início**, **Análises**, **Eventos** e **Dados**. Trocar de
   seção mantém a análise aberta como está.
3. Escolha **Português (Brasil)** ou **English (US)** no cabeçalho. A escolha é lembrada na
   próxima vez que você abrir o app.
4. O app lembra onde você está: os botões **Voltar** e **Avançar** do navegador/mouse
   alternam entre as telas. Se você sair da Fórmula 1 com alterações não salvas em uma
   análise, o app pergunta antes de descartá-las.
5. O tutorial opcional (14 passos curtos) aparece no primeiro acesso. Use **Pular tutorial**
   para sair; reabra-o pelo menu do cabeçalho (três linhas, ao lado do idioma) em
   **Como usar o app**.

Atalhos: na lista de categorias, `Ctrl+K`/`⌘K` foca a busca e `Esc` sai dela; nas abas das
seções, use setas, `Home` e `End`; no desktop, `F11` alterna a tela cheia.

**Zoom.** `Ctrl +`/`Ctrl =`, `Ctrl −` e `Ctrl 0` (ou `⌘` no macOS) aumentam, diminuem ou
redefinem o zoom entre 70% e 200%; o nível é lembrado. **Ajustar à janela**, no menu do
cabeçalho, escolhe uma escala legível entre 85% e 100% uma vez; conteúdo longo ainda pode
exigir rolagem. O zoom muda só a apresentação, nunca os dados.

## Início

No primeiro acesso, o Início mostra um único cartão: **Importar temporada <ano anterior>**
baixa essa temporada com um clique, e **Escolher outra temporada** abre **Dados**. Nada é
baixado até você clicar.

Depois de importar, o Início mostra uma temporada por vez:

![Início](../images/pt-BR/home.png)

- **Classificação**, à esquerda: a tabela completa de **Pilotos** ou **Equipes** (**Equipes** a partir de 1958,
  quando esse campeonato começou). Troque a
  temporada no seletor ao lado do título; o resto da tela acompanha. A tabela é a
  **classificação oficial** publicada pela fonte, baixada junto com a temporada. Versões
  importadas antes desse recurso mostram a soma dos resultados, com um aviso e o botão
  **Atualizar para buscar a classificação oficial**.
- **Comece uma análise**: as análises prontas, abertas em **Análises** já com essa temporada.
- **Última corrida**, com os dez primeiros e seus pontos, e **Próxima corrida**, com a contagem
  de dias e a programação do fim de semana no horário do seu computador. Quando a temporada
  termina, o segundo cartão mostra os títulos e os destaques: quem mais venceu, subiu ao pódio
  e largou em 1º (como na imagem acima).
- **Vencedores corrida a corrida**: clique em uma rodada para abrir o evento em **Eventos**.
- Na temporada atual, **Atualizar**, acima da tabela, busca novos resultados.

## Dados: importar temporadas e gerenciar versões

![Dados](../images/pt-BR/data.png)

### Importar ou atualizar uma temporada

1. Abra **Dados**. À esquerda ficam as suas temporadas; a escolhida aparece à direita, com
   **Atualizar temporada** e as versões salvas.
2. Para trazer mais uma, use **Importar outra temporada**: escolha um ano na lista pesquisável
   (marque **Só temporadas ainda não importadas** para esconder os que você já tem) e clique em
   **Importar**. O app baixa calendário, resultados de corrida e sprint e a classificação
   oficial da Jolpica F1. O progresso aparece por etapa; aguarde o fim.

A internet só é necessária para importar ou atualizar; todo o resto funciona offline. Se a
lista online de temporadas não responder, o app mostra uma lista local de anos, que não
garante que a fonte tenha dados para eles. Temporadas atuais ou futuras podem ter calendário
ainda sem resultados: atualize depois. Se uma importação falhar, seus dados existentes são
mantidos; abra **Detalhes técnicos** para ver o erro. Uma atualização que pareça remover dados
anteriores pode ser recusada, mesmo que a fonte tenha feito uma correção legítima.

### Versões de uma temporada

Cada importação ou atualização bem-sucedida salva uma nova **versão** da temporada e passa a
usá-la, mesmo quando nada mudou. As versões anteriores são mantidas para você poder voltar.
**Versões salvas** lista as da temporada escolhida, da mais nova para a mais antiga; a marcada como
**Em uso** alimenta Eventos, Início e novas análises.

| Ação | O que faz |
|---|---|
| **Usar esta versão** | Passa a usar essa versão, sem copiar nada. |
| **Mais → Renomear** | Muda só o nome exibido (até 80 caracteres, único na temporada, sem diferenciar maiúsculas). Nomes automáticos como “Versão #3” são reservados. |
| **Mais → Restaurar como nova cópia** | Verifica a versão anterior, copia-a como nova versão e a coloca em uso. Todas as versões são mantidas. |
| **Mais → Salvar cópias por evento (Linux)** | Só no Linux: grava arquivos extras por evento em `categories/f1/events/<ano>-<rodada>/`. Não são backup e o app não os usa para restaurar. |
| **Excluir** (ícone de lixeira) | Após confirmação, remove a versão permanentemente. A versão em uso não pode ser excluída. Se análises salvas antigas dependerem dessa versão, a confirmação as lista e elas também são excluídas; se a lista mudar, o app pergunta de novo. |

O horário do salvamento local e a data na fonte (em UTC) têm significados diferentes. As datas
dos eventos aparecem como informadas, sem conversão de fuso; só **Próxima corrida**, no Início,
usa o horário do seu computador.

Ao fim de cada operação em **Dados**, uma janela diz se deu certo (verde) ou não (vermelho).

### Backup e fonte dos dados

**Backup → Criar backup** salva um único arquivo ZIP com todas as temporadas, versões e
análises salvas da F1 (nome sugerido `rds-F1_YYYYMMDDhhmm.zip`, aberto em Documentos quando
disponível). **Restaurar backup** aceita esse ZIP (ou o arquivo `.sqlite` de dentro dele), verifica o
arquivo e, após confirmação, **substitui** todos os dados atuais da F1. Preferências, arquivos
exportados e cópias por evento não entram no backup. O cartão **Fonte dos dados** mostra a
fonte, a licença e os termos.

## Eventos

![Eventos](../images/pt-BR/events.png)

Escolha uma temporada importada (a versão em uso) e busque eventos por nome, circuito ou
rodada. Selecione um evento para ver posição, piloto, equipe, pontos e status como informados;
valores ausentes aparecem como traço. Alterne entre **Corrida** e **Sprint** quando houver
resultados de sprint. **Analisar este evento** abre em **Análises** um gráfico de pontos por
piloto nesse evento.

Um evento marcado como **Pendente** é futuro ou não tem resultados na sua cópia; isso não diz
se a fonte já os publicou. Um aviso sobre resultados possivelmente ausentes pode ser
dispensado e voltar quando os dados mudarem.

## Análises

![Evolução do campeonato](../images/pt-BR/analysis.png)

O gráfico vem primeiro. Acima dele ficam o título da análise e as ações: **Análises salvas**,
**Salvar**, **Exportar** e **Configurar** (mostra ou esconde o painel de configurações à
direita, que começa oculto; o app lembra se você o deixou aberto). Clique no título (ou no lápis) para renomear; o aviso **Alterações ainda não salvas**
aparece quando algo difere da versão salva.

### Comece por uma análise pronta

A galeria **Análises** (você pode recolhê-la) oferece: Evolução do campeonato, Ranking de pilotos,
Ranking de equipes, Pontos por rodada, Largada × ganhos, Posições ganhas, Divisão dos
pontos, Tabela de pontos, Pontos por piloto e equipe e Acumulado em barras. Elas são fixas: você
pode ajustar e salvar uma cópia sua, mas não alterar nem excluir as originais. Escolher uma mantém as temporadas selecionadas e redefine os outros filtros;
se houver alterações não salvas, o app pergunta antes. Quando você abre Análises por conta própria pela primeira
vez depois de iniciar o app, aparece a **Evolução do campeonato**; se os dados não permitirem (por exemplo, faltam horários das
sessões), o app começa discretamente pela visualização padrão.

As análises que você salva aparecem na mesma galeria, com uma estrela (★): um clique abre. Para
excluir uma, use **Análises salvas**.

### Filtros

Os filtros são chips: **Temporada**, **Pilotos**, **Equipes**, **Rodadas** e **Sessões**. Clique em
um chip para abri-lo, busque e marque valores; o chip mostra o que está selecionado.
**Todos · sem restrição** remove aquele filtro. **Mais filtros** abre um diálogo com outros campos
e condições (texto, intervalo, ausente/presente). Filtros diferentes se combinam com E; valores
dentro do mesmo filtro, com OU. **Limpar filtros** remove seus filtros, mas mantém as temporadas
selecionadas.

É possível selecionar até 20 temporadas. As listas de filtro mostram até 1.000 valores e
permitem marcar 200.

### Tipo de gráfico e configurações

Escolha **Linha**, **Barra**, **Tabela**, **Pizza** ou **Dispersão** acima do gráfico. O painel
**Configurar** é agrupado em:

- **O que mostrar** — eixo X/linhas, medida (inclusive **Pontos acumulados no campeonato**), uma
  série por e detalhamentos extras.
- **Cálculo** — como combinar os valores (soma, média, mínimo, máximo) e, quando possível,
  **Acumular ao longo do eixo X** (acumulado).
- **Comparação** — **Comparar temporadas** mantém cada temporada como série própria; a mesma
  rodada em duas temporadas pode ser outro evento.
- **Aparência** — somar corrida e sprint por evento (só quando as duas sessões estão
  selecionadas), uma entrada de legenda por item e **Usar cores das equipes**.

Opções da tabela (colunas, ordenação, **Reagrupar tabela**) e da pizza (ordem, legenda, rótulos,
agrupar fatias pequenas em “Outros”) aparecem no painel quando fazem sentido.

Enquanto novos resultados carregam, o gráfico anterior continua visível, esmaecido, com
**Atualizando…**. Se uma combinação não funcionar, a mensagem explica o motivo em linguagem
simples e normalmente oferece um botão para corrigir: remover o filtro incompatível,
**Ver como tabela**, **Desligar o acumulado** ou **Começar uma nova análise**.

### Como ler os gráficos

- Linhas e barras usam cores aproximadas das equipes (companheiros de equipe se distinguem por
  linhas tracejadas ou pontilhadas); as demais séries usam uma paleta fixa.
- Ao passar o mouse sobre um gráfico de linha, todas as séries daquela rodada aparecem, da
  melhor para a pior. A legenda também é ordenada por valor; clicar nos itens filtra as séries (nos rankings, a
  legenda lista os pilotos ou equipes do ranking). Os itens ativos ficam destacados, e cliques
  só na legenda não contam como alteração não salva.
- Nos rankings com mais de uma temporada, cada piloto ou equipe mantém sua cor: a temporada mais
  recente aparece na cor cheia e as outras ficam mais apagadas (exemplo abaixo).
- **Largada × ganhos** mostra cada piloto pelo nome: quanto mais à direita, melhor ele larga; acima
  da linha do zero, ganha posições até a chegada; abaixo, perde.
- O botão **?**, no canto superior direito do gráfico, guarda observações sobre os dados.
- Acima do gráfico, etiquetas dizem o que cada eixo e as cores representam (por exemplo
  **Eixo X: Rodada · Eixo Y: Pontos · Cores: Piloto**); a legenda tem um título e a imagem
  exportada repete essas informações no cabeçalho.
- Medidas de posição (largada ou chegada) são desenhadas com P1 no topo.
- Barras de pilotos ou equipes viram um ranking horizontal ordenado, com rótulos de valor.
- Eixos longos (mais de 30 categorias) podem receber zoom na tela.
- Valores comuns a todas as séries (por exemplo, a temporada quando só uma está selecionada)
  ficam fora dos rótulos.

![Ranking de pilotos em duas temporadas](../images/pt-BR/ranking.png)

## Como ler os números

| Medida | Significado |
|---|---|
| **Pontos** | Soma, média, mínimo ou máximo dos pontos informados. |
| **Pontos acumulados no campeonato** | Pontos somados evento a evento, na ordem do calendário. Filtros de rodada e sessão só escondem pontos: eventos anteriores continuam contando. Exige data e hora claras das sessões. |
| **Posição de largada** / **Posição final** | Média, mínimo ou máximo por sessão; largada 0 conta como desconhecida. Não é posição no campeonato. |
| **Saldo de posições** | Largada menos posição final; positivo indica posições ganhas, não número de ultrapassagens. |
| **Voltas completadas** | Soma, média, mínimo ou máximo; zero voltas é válido. |
| **Ocorrências de resultado** | Quantos resultados entram na consulta, não pontos. |

- Resultados e acumulados **não são classificação oficial**: punições, descartes e regras
  históricas não são necessariamente aplicados.
- Valores ausentes não são zero, e as linhas não ligam lacunas.
- Gráficos usam números arredondados; a **Tabela** e o CSV mostram valores exatos.
- Uma consulta retorna no máximo 5.000 linhas agrupadas; se houver dados demais, selecione
  menos temporadas, pilotos ou equipes. Os resultados nunca são amostrados em silêncio.
- **Fonte dos dados e versões**, abaixo do gráfico, mostra a fonte e quais versões das
  temporadas foram usadas.

## Salvar e exportar

**Análises salvas** lista as análises que você salvou; clique em um cartão para abri-lo, use a
lixeira para excluir (com confirmação) ou comece uma **Nova análise em branco**. **Mais opções**
atualiza a lista.

**Salvar** pergunta se você quer atualizar a análise aberta ou salvar uma nova (nomes com até
30 caracteres), e se deve **Lembrar filtros** e **Lembrar temporadas selecionadas**. Uma análise
salva guarda configurações, não dados: ela abre com as versões das temporadas em uso no momento.
Se outra alteração entrar em conflito, o app avisa em vez de sobrescrever.

**Exportar** (a janela de salvar abre na pasta Downloads):

- **Gráficos** — PNG (padrão) ou SVG, com fundo **Claro** (padrão, para documentos e slides),
  **Escuro** ou **Transparente**. A imagem inclui o título, uma linha resumindo os filtros, a
  legenda e um rodapé com a fonte dos dados e a licença (CC BY-NC-SA 4.0).
- **Tabela** — um CSV com todas as linhas filtradas, na ordem e com as colunas visíveis, não só
  a página atual. Opcionalmente, salve também um arquivo de detalhes (JSON) com filtros, versões
  dos dados e fontes. Textos que poderiam ser lidos como fórmula de planilha são protegidos.

Você escolhe o destino no diálogo do sistema; cancelar não salva nada, e arquivos existentes não
são substituídos. Confira a licença dos dados antes de compartilhar.

## Receitas rápidas

1. **Ver uma corrida:** **Dados** → importe o ano → **Eventos** → escolha o evento → alterne
   Corrida/Sprint.
2. **Acompanhar o campeonato:** **Análises** → **Evolução do campeonato** → use o chip **Pilotos**
   para focar em alguns pilotos.
3. **Comparar duas temporadas:** importe as duas → marque-as no chip **Temporada** (ou
   **Configurar → Comparação → Comparar temporadas**) → escolha uma medida.
4. **Analisar um evento:** **Eventos** → escolha o evento → **Analisar este evento**.
5. **Voltar a dados anteriores:** **Dados** → escolha a temporada → **Usar esta versão**; reabra a análise
   para usá-la.
6. **Compartilhar um gráfico:** ajuste-o → **Salvar** → **Exportar** → PNG, fundo claro.

## Dados locais, backup, reset e privacidade

Temporadas, versões e análises salvas ficam neste dispositivo; a rede só é usada para consultar
a lista de temporadas e quando você importa ou atualiza. No Linux, o banco normalmente fica em
`~/.local/share/org.racingdatastudio.app/categories/f1.sqlite` (ou sob
`$XDG_DATA_HOME/org.racingdatastudio.app`); no Windows, fica em
`%APPDATA%\org.racingdatastudio.app`. Use **Dados → Backup** para guardar uma cópia em
outro lugar.

**Restaurar Configurações Padrão**, no menu do cabeçalho, reinicia o app e **apaga
permanentemente** todos os seus dados locais: temporadas, versões, análises salvas, preferências
cópias por evento e a cópia guardada antes de uma atualização. Arquivos exportados para outros locais são mantidos. Veja os
[detalhes do reset](DESKTOP_USABILITY.md#reset-nativo-e-limpeza-de-desenvolvimento-no-linux).

Os dados da Jolpica têm [termos próprios](https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md),
incluindo atribuição, CC BY-NC-SA 4.0 e uso não comercial. Ao relatar problemas, não envie
bancos pessoais nem dados sensíveis; anonimize capturas de tela e logs.

## Problemas frequentes

**Atualizações do aplicativo.** Em instalações compatíveis, o app procura atualizações sozinho
logo após abrir e a cada seis horas, e avisa quando há uma. Você também pode abrir o menu do
cabeçalho → **Verificar atualizações** e marcar ali **Baixar atualizações automaticamente**. A instalação ainda exige **Instalar e reiniciar** e confirmação;
salve seu trabalho e espere as importações terminarem antes. Atualizações mantêm os dados
importados e as análises salvas. Builds locais sem assinatura e instalações MSI não se atualizam
sozinhas; veja o [estado de releases e do atualizador](RELEASING.md).

| Situação | O que tentar |
|---|---|
| Lista de temporadas indisponível | Confira a conexão e tente mais tarde; a lista local de anos não garante que haja dados. |
| Importação falhou | Abra **Detalhes técnicos**, aguarde e tente de novo. Suas versões são mantidas. |
| Sem resultados | Importe a temporada em **Dados**; eventos futuros ou incompletos podem ter só calendário. |
| “Há dados demais” | Selecione menos temporadas, pilotos ou equipes, ou use **Ver como tabela**. |
| Acumulado indisponível | Algumas sessões não têm data/hora claras; use **Desligar o acumulado** ou outra medida. |
| Pizza não pode ser desenhada | A pizza precisa de valores não negativos com total positivo; use barras ou a tabela. |
| Dados da análise não estão mais disponíveis | A versão da temporada foi removida ou substituída; use **Começar uma nova análise**. |
| Exportação falhou | Confira a permissão de escrita e escolha um nome que ainda não exista; tente de novo. |

Para contribuir, procure relatos existentes e use o [modelo de issue](models/CONTRIBUTION_TEMPLATE.md);
veja também o [guia de testes](BETA.md#como-contribuir-sem-programar).
