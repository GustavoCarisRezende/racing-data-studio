# Usabilidade desktop, versões das temporadas e reset

## Comportamento atual

Tutorial opcional, versões das temporadas (chamadas de snapshots no código), reset nativo e recuperação de desenvolvimento estão disponíveis. Na interface, snapshots são **versões**, o snapshot ativo é a versão **em uso** e modelos são **análises salvas**. Validações descritas abaixo têm escopo e data próprios; não equivalem à validação completa de todas as plataformas.

## Interface

### Janelas desktop com pouca altura

Com largura efetiva de pelo menos 900 pixels CSS e altura útil de aproximadamente
850 pixels ou menos, normalizada para zoom de 100%,
o título da categoria aparece centralizado no cabeçalho da aplicação.
O conteúdo mantém seu título semântico para leitores de tela, sem exibir um
segundo título. Janelas mais altas mantêm o título original no conteúdo.

A regra considera a área útil, não a resolução física do monitor: escala do
sistema e decorações da janela afetam o espaço disponível. Reduzir o zoom não
desativa o modo compacto só porque a altura CSS aumenta. Redimensionar a janela
continua atualizando o layout. No modo compacto,
o cabeçalho e a navegação têm menos espaçamento e a descrição vazia deixa de
reservar espaço. A altura do gráfico de Análises se adapta entre 260 e 560 pixels
(300 a 620 pixels fora desse modo).
Os controles mantêm o tamanho normal; configurações, tabelas e legendas longas
continuam acessíveis por rolagem. Layouts estreitos/móveis mantêm o fluxo
empilhado, sem cortar conteúdo.

### Zoom da interface e ajuste à janela

O zoom desktop usa o WebView nativo, não uma transformação CSS. **Ctrl +** (ou
**Ctrl =**) aumenta, **Ctrl −** diminui e **Ctrl 0** retorna a 100%; **⌘** também
funciona no macOS. O menu do cabeçalho mostra a porcentagem atual e controles
para aumentar, diminuir e redefinir. Os níveis manuais vão de 70% a 200%.
O nível aplicado é salvo localmente e restaurado na abertura; armazenamento
indisponível não impede alterar o zoom na sessão.

**Ajustar à janela** é uma ação explícita no menu. Considera a visualização
principal (inclusive a legenda), ou o conteúdo atual quando não há visualização.
Mede o layout real em 100%, 95%, 90% e 85%, parando no primeiro que cabe ou mantendo
o melhor layout legível. Assim considera os breakpoints responsivos, sem reduzir
continuamente o documento inteiro para eliminar toda rolagem. Tabelas, legendas
e configurações longas ainda podem exigir rolagem.

A escala escolhida é mantida, mas o ajuste não fica ativo ao redimensionar.
Acione-o novamente se necessário. O zoom não altera filtros, modelos ou dados
importados. Erros nativos preservam o nível anterior quando possível; falhas ao
salvar a preferência são informadas separadamente. A prévia web mantém os
controles nativos de zoom desabilitados. O comando IPC `set_application_zoom`
é restrito à janela principal e valida um fator finito entre 0.7 e 2.0;
nenhuma permissão genérica de WebView é concedida ao frontend.

### Tutorial de primeiro acesso

No primeiro acesso, um tutorial opcional de 14 passos apresenta: boas-vindas,
escolha da categoria, Início, a aba Dados, a importação em Dados, a aba Eventos,
Eventos, a aba Análises, análises prontas, filtros, tipo de gráfico, configurações,
salvar e exportar, e conclusão. Popups apontam para os controles enquanto o
restante da tela fica escurecido. “Pular tutorial” encerra o guia; a conclusão ou
dispensa fica salva localmente (com a versão 2 do tutorial), separada das análises
salvas. Quem concluiu o tour anterior, de 26 passos, vê o novo uma vez.

**Como usar o app**, no menu hambúrguer à direita do idioma no cabeçalho,
reinicia o guia. Alterações não salvas exigem confirmação antes do reinício.
Quando já existem temporadas importadas, nenhuma nova importação é exigida.
Sem dados, o guia sugere importar uma temporada: a importação depende de uma ação
explícita, e o guia só avança após o sucesso. Uma falha permite repetir a operação
ou sair. No navegador ou com controles indisponíveis, o guia oferece explicações
sem executar operações nativas.

Os textos acompanham o idioma escolhido, que é lembrado entre aberturas. O teclado
permite acessar os controles do popup, focar o recurso destacado e sair com Escape.
O guia não altera análises salvas, filtros ou versões automaticamente. O script de
reset também remove a marca local de conclusão/dispensa do tutorial.

- A Fórmula 1 tem quatro seções — Início, Análises, Eventos e Dados — com a mesma
  largura, tipografia e posição das abas. A localização fica no hash da URL (por
  exemplo `#/f1/analysis`), então voltar e avançar do navegador/mouse funcionam.
  Trocar de seção mantém a análise aberta; sair da categoria com alterações não
  salvas na análise pede confirmação.
- A busca por ano fica dentro da lista pesquisável de temporadas em **Dados** e filtra o
  catálogo já carregado, sem chamadas de rede por tecla. O gatilho identifica o
  ano confirmado; digitar não confirma outra temporada automaticamente.
  “Só temporadas ainda não importadas” combina a busca com os anos sem versão
  local. Se a seleção não for válida ou o catálogo local não puder
  ser verificado, a importação permanece desabilitada.
  Setas navegam com rolagem até a opção ativa; Enter ou clique confirmam e
  devolvem o foco ao gatilho. Escape, Tab e clique fora fecham a lista sem
  confirmar outro ano.
- **Dados** mostra à esquerda as temporadas importadas e **Importar outra temporada**, e à
  direita a temporada escolhida, com **Atualizar temporada** e as versões salvas. Backup e
  fonte dos dados ficam abaixo. Toda operação termina com um diálogo de sucesso (verde) ou
  falha (vermelho); durante o tour, as importações informam o resultado na própria tela. No
  primeiro acesso, o Início oferece a importação da temporada anterior com um clique.
- Início e Eventos usam toda a altura da janela. Em telas largas, o Início lista os vencedores
  em quatro linhas e, em janelas com pelo menos 1260 pixels de altura, mostra a equipe.
- “Sobre o projeto” resume finalidade, primeiros passos, dados e privacidade,
  contribuição de novas categorias e licenças, em português e inglês. Novas
  categorias exigem implementação e registro de um módulo; não são instaladas
  automaticamente pela interface.

## Versões das temporadas (snapshots)

### Campos de resultados no sandbox

Os resultados de corrida e sprint preservados nos snapshots também fornecem
posição de largada, posição final na classificação e voltas completadas. O saldo
de posições é calculado como largada menos posição final: positivo indica ganho
líquido de posições, não uma contagem de ultrapassagens.

Uma largada informada como zero não é uma posição válida para essa comparação;
nesses casos, a posição de largada analítica e o saldo ficam desconhecidos.
Valores ausentes permanecem nulos; zero voltas completadas é válido.
Os JSONs originais são preservados e não é necessário consultar novos endpoints.
Posições são referentes a cada sessão, não à classificação do campeonato.
Posições e saldo oferecem média, mínimo e máximo, sem soma nem acumulado.
Voltas também permitem soma. Ao unificar corrida e sprint, as agregações usam
as ocorrências originais de ambas as sessões; não representam uma posição única
do evento. Para posições, preferir tabela, linhas, barras ou dispersão: fatias
de médias em pizza não representam partes de um total.

O SQLite continua autoritativo. A migration 9 adiciona uma tabela separada de
nomes visuais; não recria a tabela de páginas nem regrava documentos existentes.
A migration 10 registra o snapshot ativo de cada temporada e inicialmente
seleciona a versão de maior ID. “Usar esta versão” muda essa seleção sem copiar
dados; o marcador “Em uso” não depende da ordem da lista. Consultas atuais
usam essa seleção; referências fixas continuam usando seus IDs originais.

Toda sincronização bem-sucedida cria e ativa uma versão nova, mesmo quando as
páginas são idênticas. Nesse caso, a data de origem é preservada. As verificações
contra redução de dados continuam comparando a versão mais recente armazenada,
não uma versão histórica ativada pelo usuário.

- Nomes são aparados, limitados a 80 caracteres e não aceitam caracteres de
  controle. A chave de comparação desconsidera diferenças de caixa e algumas
  variantes Unicode; não é uma normalização canônica Unicode completa.
- A unicidade vale na mesma temporada. Nomes automáticos `Snapshot #<id>` (exibidos
  como “Versão #<id>”) são reservados para evitar colisões visuais. Confirmar o próprio nome automático
  sem alterá-lo não grava metadados.
- As ações ficam à direita do nome: **Usar esta versão** (oculta na versão em uso), um menu
  **Mais** com **Renomear**, **Restaurar como nova cópia** e, só no Linux, **Salvar cópias por
  evento (Linux)**, e a lixeira de Excluir, por último, com rótulo acessível. O registro ocupa
  uma linha horizontal em telas largas e pode quebrar em telas menores. A exclusão exige
  confirmação modal.
- A versão em uso é protegida. Para capturas inativas, o aplicativo informa
  quais análises legadas serão excluídas junto com a captura e pede confirmação.
- A verificação da lista confirmada e a exclusão dessas análises, páginas e
  snapshot ocorrem na mesma transação de escrita.
- Renomear não altera IDs ou nomes de arquivos. Excluir não apaga cópias por
  evento já publicadas; essas cópias não são cópias completas do banco.
- Se a lista de análises vinculadas mudar, o diálogo de exclusão pergunta de novo. Outras falhas
  abrem o diálogo de erro; conflitos de nome também aparecem junto ao campo de edição.

## Janela e links

O painel **Análises salvas** abre uma análise ao clicar no cartão e permite excluir
registros atuais e análises legadas, com revisão otimista para evitar excluir uma
versão alterada por outra operação. “Nova análise em branco” inicia uma configuração
desvinculada; alterações não salvas exigem confirmação. O nome é editado direto no
título no topo da tela de Análises (ou pelo ícone de lápis) e persistido ao salvar;
o aviso de alterações não salvas aparece ao lado. Não há modos Visualizar/Editar
separados: **Configurar** mostra ou esconde o painel de configurações.

Os instantes das operações do sistema são exibidos no fuso local do usuário,
sem mudar os valores UTC armazenados. Datas de eventos e dos dados das análises não são
convertidas; a exceção é **Próxima corrida**, no Início, que mostra a programação no fuso do
computador. Os diálogos têm Cancelar primeiro e Confirmar por último.

A janela Tauri inicia maximizada, não em tela cheia. F11 alterna a tela cheia
total e restaura a maximização anterior. Chamadas simultâneas e repetição
automática da tecla não geram alternâncias sobrepostas.

O GitHub é aberto por um comando nativo restrito à janela `main`, sem parâmetro
de URL ou caminho. A URL é fixa. A prévia web usa a abertura normal do navegador;
não recebe permissões nativas.

## Verificação

As verificações abaixo são registros datados anteriores ao layout atual de quatro seções; citam os nomes de abas e de snapshots daquela época.

Os testes de interação devem comparar identidade de nós DOM por expressões
booleanas, evitando que diagnósticos de asserções tentem imprimir árvores jsdom
inteiras. Uma asserção incorreta do parentesco do seletor atingiu o limite de
3 GB; corrigida, a suíte focada passou com pico de aproximadamente 166 MB.
Para novas validações, usar execução serial, limite de heap e limites de memória,
swap e tempo no cgroup.

- Testes Rust cobrem preservação de páginas, análises e modelos na migration 9,
  nomes e conflitos, proteções de exclusão, persistência ao reabrir e rollback de
  páginas após uma falha injetada no DELETE do snapshot.
- Na prévia Chromium com IPC e dados sintéticos, foram conferidos posição das
  abas, busca local sem consultas extras, bloqueios e confirmação da exclusão,
  renomeação com ID preservado e erros localizados junto aos controles.
- No aplicativo nativo Linux, com dados isolados em `/tmp/opencode`, foi
  verificada a maximização inicial, entrada/saída de tela cheia via F11 e a
  ativação do link do rodapé. O lançador de navegador foi substituído no ambiente
  do teste para capturar a URL correta sem abrir uma página externa.
- O teste nativo usou XWayland. Windows, macOS, o navegador externo real e o uso
  completo do aplicativo em Wayland nativo ainda precisam de verificação.

As verificações automatizadas usam dados isolados. Separadamente, por solicitação
explícita do usuário, os dados locais do aplicativo foram apagados para reiniciar
os testes de desenvolvimento.

## Reset nativo e limpeza de desenvolvimento no Linux

O menu hambúrguer também oferece **Restaurar Configurações Padrão**, em
vermelho após um separador. No desktop, a opção abre um aviso de exclusão
permanente; abrir ou cancelar o aviso não limpa dados. Confirmar prepara a
limpeza e o reinício do aplicativo. Cancelar recebe o foco inicial por segurança,
e vem primeiro, antes do botão sólido de confirmar.

Na inicialização, a implementação nativa move os diretórios do app para pastas
temporárias vizinhas antes de abrir o banco e o WebView. Uma falha nessa etapa
desfaz as movimentações. Após confirmar essa etapa, a limpeza das pastas
temporárias pode ser retomada em outra inicialização. Isso inclui o armazenamento
local do tutorial. Exportações externas são preservadas.

O fluxo nativo foi conferido no Linux/XWayland com diretórios XDG isolados:
confirmação real via IPC, encerramento/reabertura, remoção dos arquivos de teste
em dados/configuração/cache/estado, banco reiniciado sem importações e retorno às
boas-vindas. Arquivos vizinhos fora das raízes do app foram preservados. Esse teste
não usou os dados reais do usuário; o reinício ainda não foi verificado em Windows
ou macOS.

Em desenvolvimento, o Vite pode ser encerrado pelo CLI ao reiniciar o aplicativo.
Por isso, o processo reaberto após a restauração usa uma cópia local da interface
de `app/dist`, pelo protocolo interno do Tauri, sem depender de `127.0.0.1:1420`.
O comando de desenvolvimento gera essa cópia antes de iniciar o Vite. A cópia é
validada antes de aceitar a restauração; se estiver ausente ou inválida, a
operação é recusada sem apagar os dados. O início normal de desenvolvimento
continua usando Vite/HMR; para voltar ao HMR após uma restauração, encerre a
instância de recuperação e execute novamente o comando de desenvolvimento.

Com o aplicativo fechado:

```sh
python3 -B scripts/reset-local-data.py         # prévia, não apaga
python3 -B scripts/reset-local-data.py --yes   # exclusão permanente
python3 -B -m unittest discover -s scripts/tests -v
```

O script remove somente os diretórios `org.racingdatastudio.app` em
`XDG_DATA_HOME`, `XDG_CONFIG_HOME`, `XDG_CACHE_HOME` e `XDG_STATE_HOME` (ou seus
locais padrão no diretório do usuário). Isso inclui banco SQLite, versões das temporadas
(snapshots), análises salvas (modelos), preferências, cópias por evento e
armazenamento do WebView.
Não limpa outros aplicativos nem altera o código-fonte. Recusa diretórios-alvo
simbólicos e execução enquanto detecta o processo nativo aberto. Não é importado
pelo frontend nem faz parte dos recursos da build; serve apenas ao desenvolvimento.
