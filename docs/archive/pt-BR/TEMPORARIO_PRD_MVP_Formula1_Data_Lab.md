# PRD — Laboratório de Dados de Automobilismo (MVP: Fórmula 1)

> **Archived document / Documento arquivado.** Historical record; it may not match the current app. / Registro histórico; pode não corresponder ao app atual.


> **Contexto histórico:** este documento registra uma proposta, contrato ou revisão de seu período; afirmações de estado, pendências e testes não são necessariamente atuais. Para o estado beta e as diferenças de implementação, consulte [desenvolvimento](../../pt-BR/DEVELOPMENT.md) e [guia beta](../../pt-BR/BETA.md). O texto histórico abaixo foi preservado.

> **Documento temporário:** material fornecido para contextualização inicial. Manter apenas por enquanto e remover antes do primeiro commit no GitHub. As informações necessárias deverão ser incorporadas à documentação permanente antes da remoção.

> **Nome do produto:** Racing Data Studio  
> **Versão do documento:** 0.2 — arquitetura multicategoria definida; decisões de nome, plataforma, licença e idiomas atualizadas  
> **Data:** 07/11/2026  
> **Status:** escopo preliminar para orientar o desenvolvimento  
> **Modelo de distribuição:** aplicativo desktop gratuito, open source e sem monetização

## 1. Visão do produto

Construir um aplicativo desktop **local-first** para a comunidade de automobilismo explorar, comparar e visualizar dados históricos com liberdade, sem depender de uma plataforma online, conta de usuário ou servidor iniciado manualmente. **O MVP oferecerá exclusivamente Fórmula 1**, mas a aplicação nascerá com uma tela de seleção de categorias e com isolamento arquitetural para futuras integrações (como NASCAR, IndyCar e categorias regionais).

Em vez de limitar o usuário a dashboards fixos, o produto oferecerá um **laboratório visual de dados**: a pessoa escolhe temporadas, pilotos, equipes, métricas e tipos de gráfico, podendo montar suas próprias análises.

**Proposta de valor:** transformar resultados históricos de corridas e sprints em conjuntos de dados acessíveis, comparáveis e exploráveis, mantendo as informações no computador do próprio usuário. **Estratégia de evolução:** uma interface compartilhada que abre módulos independentes por categoria.

## 2. Público-alvo e problema

**Público inicial:** entusiastas de F1, grupos de amigos que analisam campeonatos e pessoas interessadas em estatísticas esportivas, sem exigir conhecimento de SQL ou programação. **Público futuro:** entusiastas de outras categorias de automobilismo.

**Problema:** resultados oficiais e tabelas tradicionais permitem consultar acontecimentos isolados, mas não oferecem a mesma liberdade para cruzar temporadas, medir evolução de pilotos/equipes e construir visualizações personalizadas.

## 3. Objetivo e critérios de sucesso do MVP

### Objetivo

Validar a experiência completa: **instalar → escolher Fórmula 1 na tela de categorias → importar temporadas → explorar resultados → comparar → salvar análises → reabrir offline**.

### Critérios de aceite

1. O usuário abre o aplicativo como um programa comum, **sem precisar iniciar servidor web**, e encontra uma **tela inicial de seleção de categorias**.
2. **Fórmula 1** é a única categoria navegável no MVP; as demais não possuem integração funcional nem exigem implementação antecipada.
3. Consegue escolher uma temporada disponível e importar **calendário, resultados de corridas e resultados de sprints existentes** a partir da Jolpica F1 API.
4. Os dados da F1 ficam persistidos exclusivamente no **SQLite local da categoria F1** (`f1.sqlite` como nome ilustrativo), em diretório de dados do aplicativo, e continuam acessíveis offline. **Não há SQLite central compartilhado entre categorias.**
5. Pode visualizar resultados em tabela e criar ao menos gráficos de **linhas e barras**, com filtros por temporada, piloto e equipe.
6. Pode comparar pelo menos **dois pilotos ou duas equipes**, inclusive entre duas temporadas já importadas.
7. Pode salvar uma configuração de análise e recuperá-la depois de fechar/reabrir o aplicativo.
8. A importação é reexecutável sem duplicar dados e informa andamento, conclusão ou erro.

## 4. Escopo funcional

### 4.1. Dentro do MVP

| Área | Funcionalidade |
|---|---|
| Tela inicial | Exibir um catálogo de categorias; somente **Fórmula 1** pode ser aberta no MVP |
| Identidade de categoria | Cada categoria possui um identificador técnico, nome de exibição e representação visual independente, definidos em um manifesto |
| Temporadas | Selecionar ano, importar e visualizar status da importação; permitir atualização manual |
| Fonte de dados | **Somente Jolpica F1 API**, utilizando endpoints estáveis compatíveis com Ergast |
| Calendário | Importar GPs/rodadas, circuito, data da corrida e metadados de sessões quando disponíveis |
| Resultados | Importar classificações finais e pontos de **corridas principais (Race)** e **sprints (Sprint)** |
| Catálogo | Consultar temporadas, eventos, sessões, pilotos, equipes e resultados em tabelas |
| Exploração | Filtrar, agrupar e escolher campos/métricas e visualizações sem escrever código |
| Comparações | Pontos por evento, pontos acumulados, posições finais e comparações entre pilotos/equipes/temporadas |
| Persistência | **SQLite exclusivo da F1** para seus dados, status de importação e análises salvas; padrão de um banco por categoria nas futuras integrações |
| Modularidade | Implementar a F1 como módulo próprio, incluindo integração, schema, migrations, consultas e métricas; consumir somente contratos de interface compartilhados |
| Offline | Consulta, gráficos e análises de temporadas já importadas sem conexão |
| Transparência | Exibir fonte, atribuição, licença dos dados e data da última importação |

### 4.2. Fora do MVP

- Resultados e tempos de **treinos livres (TL1, TL2, TL3)** e classificações (**Qualifying / Sprint Qualifying**): o modelo os prevê, mas a importação desses resultados ficará para versões futuras.
- Telemetria, voltas individuais, pit stops, pneus, clima, rádio, acompanhamento ao vivo ou atualização automática em background.
- Contas, login, sincronização em nuvem, backend próprio, compartilhamento online de dashboards e recursos de monetização.
- Editor de consultas SQL para usuários, gráficos altamente especializados de engenharia e fórmulas personalizadas complexas.
- Dependência da OpenF1 ou extração automatizada de F1 TV / formula1.com.
- Importação, modelagem, cálculos, telas especializadas ou SQLite de NASCAR, IndyCar, Super Formula, WEC e demais categorias.
- Sistema de plugins distribuíveis, marketplace de integrações, sincronização entre categorias ou comparações diretas entre categorias.

> **Importante:** no MVP, TL1, TL2, TL3, Qualifying e Sprint Qualifying podem existir como **sessões do calendário** se a Jolpica disponibilizar seus metadados. Isso **não significa** que seus resultados serão importados ou que haverá dados de todas essas sessões em todas as temporadas.

## 5. Arquitetura multicategoria e isolamento de módulos

### 5.1. Decisão arquitetural obrigatória

**A aplicação será multicategoria na navegação e modular na arquitetura, mas o MVP implementará apenas a categoria Fórmula 1.** Cada nova categoria terá **seu próprio banco SQLite, seu próprio schema e migrations**, além de seu próprio módulo de integração, importação, normalização, consultas, regras esportivas e datasets de análise. Não haverá banco único de resultados nem schema universal obrigatório para todas as categorias.

O objetivo não é afirmar que as competições seguem o mesmo regulamento: NASCAR pode ter estágios, campeonatos de endurance podem ter vários pilotos por carro, e outras categorias podem exigir representações diferentes de eventos e resultados. **Cada módulo é dono do seu domínio e de seus dados.**

### 5.2. Responsabilidades compartilhadas versus isoladas

| Compartilhado pela aplicação | Exclusivo de cada categoria |
|---|---|
| Shell desktop, navegação e tela inicial | Provedor(es) de dados e credenciais, se aplicáveis |
| Registro e seleção de categorias | Banco SQLite, schema, migrations e dados |
| Design system, componentes e laboratório visual | Entidades de domínio, regras, agregações e consultas |
| Contrato genérico para apresentar datasets à UI | Transformação da fonte para datasets exploráveis |
| Gerenciamento do ciclo de vida da categoria ativa | Fluxos específicos de importação e estados locais |
| Preferências gerais do aplicativo e recursos nativos comuns | Análises salvas vinculadas à categoria e seus datasets |

**Contrato entre módulos e interface:** cada módulo expõe sua identidade (`id` estável, nome de exibição, descrição/ícone próprio, disponibilidade), pontos de entrada de navegação e datasets com metadados de colunas, tipos, medidas, dimensões e linhas de dados. A UI recebe esse contrato para renderizar tabelas e gráficos, **sem executar SQL diretamente em schemas de outras categorias** e sem impor uma estrutura idêntica de resultados.

**Identidade visual:** usar texto e ícones próprios no MVP. Logos oficiais de campeonatos só podem ser usados após verificação dos direitos de marca.

### 5.3. Organização conceitual

```text
Aplicativo Tauri
├── Shell compartilhado
│   ├── Tela inicial / seletor de categorias
│   ├── Layout, navegação, componentes e laboratório visual
│   └── Registro de categorias e contratos de datasets
└── Módulos independentes
    ├── f1/                             [MVP]
    │   ├── Identidade e rotas
    │   ├── Provedor Jolpica e importador
    │   ├── Schema SQLite + migrations
    │   ├── Repositórios e regras da F1
    │   └── Datasets e análises da F1
    ├── nascar/                         [futuro; NÃO implementar]
    └── indycar/                        [futuro; NÃO implementar]

Dados locais do usuário (diretório da aplicação)
├── settings.json                       # preferências globais, se necessárias
└── categories/
    ├── f1.sqlite                       # criado e gerenciado pelo módulo F1
    ├── nascar.sqlite                   # exemplo futuro, não criado no MVP
    └── indycar.sqlite                  # exemplo futuro, não criado no MVP
```

**Regras de isolamento:**

- **Um arquivo SQLite por categoria**, nunca por temporada. Cada arquivo contém todas as temporadas importadas daquela categoria.
- Cada módulo controla **seus próprios IDs, chaves, índices, versões de schema e migrations**; mudanças na F1 não exigem migrations em outras categorias.
- O módulo F1 não importa pacotes de domínio NASCAR/IndyCar (e vice-versa); a UI compartilha somente contratos e componentes de apresentação.
- O shell pode descobrir quais módulos estão disponíveis, mas **não consulta tabelas internas** dos seus SQLite.
- **Sem joins SQL entre categorias** no MVP. Comparações futuras entre categorias exigirão uma funcionalidade explícita de exportação/transformação, se um dia fizerem sentido.
- Os bancos são gerados e armazenados **somente na máquina do usuário**; não são distribuídos no GitHub nem nos instaladores.
- Adiar mecanismos sofisticados de carregamento dinâmico ou plugins de terceiros. O MVP pode registrar estaticamente apenas o módulo F1.

### 5.4. Modelo conceitual do SQLite da Fórmula 1 (MVP)

**O modelo abaixo é próprio da F1 e não precisa ser reutilizado pelas outras categorias.** Distingue **evento (GP/fim de semana)** de **sessão**:

```text
Season (temporada)
  └── Event (GP / rodada)
        ├── Session: FP1
        ├── Session: FP2
        ├── Session: FP3
        ├── Session: QUALIFYING
        ├── Session: SPRINT_QUALIFYING
        ├── Session: SPRINT
        │     └── Result[]    ← MVP
        └── Session: RACE
              └── Result[]    ← MVP

Driver ─── Result ─── Constructor
```

**Exemplo:** a temporada de 2024 contém o evento “GP de São Paulo”, que possui as sessões correspondentes ao formato daquele fim de semana. Somente as sessões **SPRINT** e **RACE** terão resultados persistidos na primeira versão.

#### Entidades propostas para a F1

| Entidade | Campos principais | Observações |
|---|---|---|
| `seasons` | `year`, `import_status`, `imported_at` | Controle da disponibilidade local da F1 |
| `events` | `id`, `season_year`, `round`, `name`, `circuit_id`, `race_date_utc` | GP por rodada/temporada; par `(season_year, round)` como chave natural |
| `sessions` | `id`, `event_id`, `type`, `scheduled_at_utc`, `source_name` | Sessões opcionais e horários possivelmente ausentes |
| `circuits` | `id`, `name`, `country`, `locality` | Identificadores da fonte preservados |
| `drivers` | `id`, `given_name`, `family_name`, `code` | Identificadores históricos estáveis da fonte |
| `constructors` | `id`, `name` | Equipes identificadas pela fonte |
| `results` | `id`, `session_id`, `driver_id`, `constructor_id`, `position`, `position_text`, `grid`, `points`, `laps`, `status` | Registros apenas de RACE e SPRINT no MVP; valores ausentes são permitidos |
| `saved_analyses` | `id`, `name`, `dataset_key`, `visualization_engine`, `configuration_json`, `updated_at` | Análises da F1 salvas no próprio SQLite da F1 |
| `import_runs` | `id`, `season_year`, `status`, `started_at`, `finished_at`, `error_message` | Auditoria e recuperação da importação |

**Tipos de sessão previstos:** `FP1`, `FP2`, `FP3`, `QUALIFYING`, `SPRINT_QUALIFYING`, `SPRINT`, `RACE`; manter o nome bruto recebido (`source_name`) para acomodar denominações históricas como **Sprint Shootout**. Adicionar tipos novos sem exigir redesenho do banco.

**Regras de modelagem para a F1:**

- Nem todo GP tem sprint; nem toda temporada contém os mesmos tipos de sessão. **Não fabricar sessões ou resultados ausentes.**
- O agendamento de sessões antigas pode estar incompleto; `scheduled_at_utc` é opcional e não indica existência de resultado.
- Preservar `position_text` e `status` da fonte para lidar com abandonos, desclassificações e classificações especiais; não presumir que toda posição é um número.
- Persistir os **pontos informados pela API**, em vez de recalculá-los com uma regra única — a pontuação da F1 mudou ao longo da história.
- O vínculo com a equipe fica no **resultado da sessão**, não em um atributo fixo do piloto, pois há mudanças de equipe entre temporadas e durante uma temporada.
- Definir chaves e índices definitivos após conferir exemplos históricos da API; evitar pressupor unicidade que falhe em temporadas antigas.

## 6. Dados e integrações — módulo F1

### Fonte única

**Jolpica F1 API (somente módulo F1):** `https://api.jolpi.ca/ergast/f1/`

Endpoints iniciais (JSON):

```text
GET /{year}/races.json        # calendário / metadados do GP e sessões, quando presentes
GET /{year}/results.json      # resultados das corridas
GET /{year}/sprint.json       # resultados das sprints existentes
```

Exemplo completo: `https://api.jolpi.ca/ergast/f1/2024/results.json`

A API é paginada. O importador deve percorrer `limit`, `offset` e `total`, tratar respostas vazias e **não interpretar ausência de sprint como erro** para uma temporada sem essa modalidade.

**Acesso:** endpoints públicos sem chave no fluxo básico, sujeitos aos termos e limites vigentes. Como referência em 07/11/2026: **4 requisições/segundo** (rajada) e **500/hora** (uso não autenticado); esses limites podem mudar.

### Estratégia de importação

1. Usuário seleciona uma temporada e clica em **Importar**.
2. Aplicativo busca calendário, resultados Race e resultados Sprint, em páginas.
3. Valida, transforma e normaliza o retorno para o modelo local.
4. Executa inserção/atualização idempotente e transacional **no SQLite exclusivo da F1**.
5. Registra status da importação, quantidade de eventos/resultados e data de atualização.
6. Em falhas de rede ou HTTP 429, informa o problema, respeita espera/retry e permite tentar novamente sem corromper os dados existentes.

**Política de atualização:** manual no MVP; temporadas concluídas não precisam ser baixadas repetidamente. O SQLite da F1 é salvo na **pasta de dados do sistema pertencente ao aplicativo**, fora do repositório Git. Outros módulos terão seus próprios arquivos e políticas de importação, quando forem implementados.

## 7. Laboratório de visualização (sandbox)

O princípio é oferecer **conjuntos de dados de análise**, derivados das tabelas do módulo ativo, e deixar o usuário definir como visualizá-los. A **interface é compartilhada**, mas cada categoria fornece seus próprios datasets e métricas. Não existe obrigação de alinhar os schemas SQLite de categorias diferentes.

**Datasets iniciais sugeridos para o módulo F1:**

- `session_results`: temporada, GP, rodada, tipo de sessão, piloto, equipe, posição, status e pontos.
- `driver_progress`: temporada, rodada, piloto, pontos de corrida, pontos de sprint e pontos acumulados.
- `constructor_progress`: equivalente à visão anterior, com agregação por equipe.

**Visualizações mínimas:** tabela explorável, barras e linhas. Gráficos de pizza, dispersão, áreas e outras opções serão oferecidos conforme a biblioteca escolhida, sem prometer todos no MVP.

**Comparações-chave:** evolução de pontos por rodada, pontuação acumulada e comparação lado a lado de pilotos ou equipes. No somatório por GP, permitir distinguir pontos de **Race**, **Sprint** e **Race + Sprint**, evitando contagem duplicada. Comparações entre temporadas devem manter claro qual ano/rodada cada ponto representa.

### Decisão em aberto: Graphic Walker × Perspective

**Não integrar ambas obrigatoriamente no MVP.** Realizar uma prova de conceito curta com os **mesmos datasets**, dentro do Tauri, e escolher **uma interface principal** antes da implementação completa. Projetar a camada de dados de maneira desacoplada, permitindo incorporar a segunda futuramente se houver benefício concreto.

| Critério de avaliação | O que verificar |
|---|---|
| Usabilidade | Arrastar campos, trocar gráfico, filtrar e agrupar sem programar |
| Persistência | Salvar e restaurar configuração de análise no SQLite |
| Desempenho | Uso de RAM e responsividade com 1, 2 e várias temporadas |
| Offline | Funcionamento integral no aplicativo instalado, sem serviços externos |
| Empacotamento | Compatibilidade com WebView, Web Workers/WASM e builds Tauri |
| Extensibilidade | Integração de datasets preparados e evolução para múltiplos painéis |
| Manutenção | Licença, maturidade, peso da dependência e complexidade de integração |

**Hipótese inicial:** começar a prova de conceito por **Graphic Walker** (foco em exploração visual drag-and-drop) e comparar com **Perspective** (forte em visualização de dados e múltiplos painéis). A biblioteca vencedora deve permitir salvar suas configurações em `saved_analyses` **do módulo F1**, sem acoplar a UI ao formato interno do banco ou da ferramenta. Categorias futuras podem persistir suas análises em seus próprios SQLite.

## 8. Stack técnica

| Camada | Escolha para o MVP | Justificativa |
|---|---|---|
| Aplicativo desktop | **Tauri v2** | Aplicativo instalável; reutiliza WebView do sistema; sem servidor local obrigatório |
| UI | **React + TypeScript + Vite** | Interface rica, ecossistema de visualização e desenvolvimento rápido |
| Lógica nativa / importação | **Rust (Tauri Commands)** | Requisições, transformação e operações em disco fora da interface |
| Persistência | **SQLite por categoria**, com migrations independentes | No MVP, apenas `f1.sqlite`; cada módulo futuro terá seu próprio schema e arquivo |
| Integração SQLite | **Plugin SQL do Tauri** ou camada Rust equivalente | Escolher no desenvolvimento; cada módulo acessa somente seu SQLite por repositórios próprios |
| Arquitetura modular | **Shell compartilhado + módulos de categoria** | Interfaces comuns de navegação/datasets sem impor schema de domínio universal |
| Exploração visual | **Graphic Walker OU Perspective — pendente de POC** | Sandbox configurável sem reconstruir um editor gráfico do zero |
| Testes | Testes unitários para normalização e agregações; testes de fluxo para importação | Proteger consistência histórica e evitar duplicidades |
| Distribuição | Releases no **GitHub** | Instaladores/binários para sistemas suportados; sem publicar bancos reais |

**Arquitetura de alto nível:**

```text
Tauri / React: shell compartilhado
├── Tela inicial (seleção de categoria)
├── Navegação e laboratório de gráficos reutilizáveis
└── Registro de módulos
     └── F1 [único módulo ativo no MVP]
          ├── UI de temporadas, eventos e resultados
          ├── Datasets e métricas de análise da F1
          ├── Commands Rust / Jolpica / normalização
          └── SQLite exclusivo: categories/f1.sqlite
                    ↑
             Download sob demanda via HTTPS
                    ↑
               Jolpica F1 API

Módulos futuros: seus próprios importadores, repositórios e arquivos SQLite.
```

**Princípios:** sem backend central, sem autenticação, sem telemetria de uso e com acesso de rede restrito às origens necessárias. Não enviar bancos ou resultados para o GitHub. O WebView renderiza a interface, mas o usuário não precisa abrir um navegador. **O shell não deve conhecer tabelas ou regras internas do SQLite da F1.**

## 9. Experiência e telas do MVP

1. **Tela inicial — Selecionar categoria:** primeira tela apresentada ao abrir o aplicativo; mostra categorias com sua identidade visual (nome, descrição/ícone e estado). **Fórmula 1** é a única opção **Disponível** e leva ao seu módulo. Outras categorias podem aparecer como **Planejadas / Em breve**, sem botões que prometam funcionalidade inexistente. Também é aceitável exibir só F1 inicialmente, desde que o layout permita novas categorias.
2. **F1 / Minhas temporadas:** lista de temporadas disponíveis localmente, estados *não importada / importando / importada / erro*, botão **Importar** e opção **Atualizar**.
3. **F1 / Eventos:** navegação por temporada e GP; lista de sessões do fim de semana; somente **Race** e **Sprint** exibem resultados nesta versão.
4. **F1 / Resultados:** tabela com pilotos, equipes, posições, pontos, grid, voltas e status conforme disponibilidade dos dados.
5. **F1 / Laboratório:** seleção do dataset, filtros, escolha de campos/tipo de gráfico, comparação e ação **Salvar análise**.
6. **F1 / Minhas análises:** lista e reabertura dos gráficos/configurações salvos no banco da F1.
7. **Sobre / Fontes:** informações do projeto, licença de código, créditos e condições da Jolpica, aviso de não afiliação à F1.

**Navegação:** o usuário pode voltar da área de F1 à seleção de categorias. Toda a estrutura de navegação e apresentação é compartilhada, mas o conteúdo, as consultas e as regras vêm do módulo selecionado. Não será preciso implementar um módulo fictício para categorias futuras.

### Jornada principal

> Abro o programa → vejo o catálogo de categorias → seleciono **Fórmula 1** → importo 2024 e 2025 → escolho “evolução de pilotos” → seleciono dois pilotos → coloco rodada no eixo X e pontos acumulados no Y → comparo as curvas → salvo a análise → fecho e reabro sem internet.

## 10. Requisitos não funcionais

- **Performance:** interface responsiva durante importações; consultas e agregações sem travar a janela. Evitar enviar datasets enormes desnecessariamente para o React.
- **Confiabilidade:** importações idempotentes, transações, migrations versionadas **por categoria** e tratamento explícito de falta de rede/limites da API.
- **Portabilidade:** arquitetura multiplataforma, com objetivo de suportar Linux, Windows e macOS. Desenvolvimento, testes iniciais e primeiro instalador priorizam Fedora Linux 44 com KDE; as demais plataformas dependem de validação.
- **Idiomas:** interface do MVP disponível em inglês (Estados Unidos) e português (Brasil).
- **Privacidade:** dados e análises permanecem locais; nenhuma conta ou sincronização externa.
- **Manutenibilidade:** módulo F1 encapsulando Jolpica, schema, migrations, repositórios e análises; futuros módulos independentes; camada de visualização substituível. A UI consome contratos e não tabelas específicas.
- **Acessibilidade:** navegação por teclado, contraste adequado e rótulos claros para métricas e filtros.
- **Isolamento:** falha de importação ou migração de uma categoria não modifica o SQLite de outra; cada módulo usa o seu arquivo.
- **Identidade e descoberta:** IDs de categoria estáveis (ex.: `f1`), catálogo apto a crescer sem alterar a UI fundamental.

## 11. Licenças, atribuição e cuidados legais

- **Código:** publicar sob **Apache License 2.0**; incluir o texto da licença no repositório antes da distribuição.
- **Dados:** a Jolpica declara licença **CC BY-NC-SA 4.0** e uso gratuito não comercial. Exibir atribuição e ligação para os termos; documentar a origem dos dados e observar condições de reutilização, adaptação e compartilhamento aplicáveis.
- **Distribuição:** não incluir dumps, bancos SQLite de categorias preenchidos ou coleções de resultados de terceiros no GitHub ou nos instaladores. Dados são obtidos pelo usuário ao solicitar a importação.
- **Marcas:** usar identidade independente; não usar logos oficiais sem autorização e incluir aviso de que o projeto não é afiliado, aprovado ou endossado pela Fórmula 1.
- **Risco residual:** uso local, gratuito e licença da API **não constituem autorização expressa da F1** nem eliminam eventuais reivindicações sobre bases de dados. Revisar as regras antes de divulgação pública mais ampla.

Este documento descreve decisões de produto e engenharia; **não é parecer jurídico**.

## 12. Sequência sugerida de implementação

**Etapa 1 — Base desktop e navegação:** iniciar Tauri/React/TypeScript; implementar shell, tela de seleção de categorias e registro com apenas F1; configurar diretório local, `f1.sqlite` e migrations exclusivas da categoria.

**Etapa 2 — Módulo F1 / Importador:** implementar cliente Jolpica, paginação, limite de requisições, mapeamento de calendários e resultados Race/Sprint, repositórios próprios, transações e progresso.

**Etapa 3 — Módulo F1 / Dados de análise:** produzir views/datasets por piloto e equipe, com métricas de pontos por rodada e acumulados, expondo-os à interface por um contrato desacoplado do SQLite.

**Etapa 4 — POC de visualização:** comparar Graphic Walker e Perspective com os mesmos dados; registrar escolha e implementar salvar/reabrir análise.

**Etapa 5 — Entrega MVP:** testar entrada pelo seletor de categoria, navegação por GP, tabelas, comparações, isolamento do `f1.sqlite`, testes offline, documentação, créditos, empacotamento e release no GitHub.

## 13. Decisões pendentes

| Questão | Encaminhamento |
|---|---|
| Como o manifesto de categoria será registrado? | Definir contrato mínimo de `id`, nome, ícone/descrição, disponibilidade, rotas e fábrica do módulo; registro estático é suficiente para MVP |
| Formato do contrato de datasets à UI | Definir metadados de campos, tipos, medidas/dimensões e paginação/consulta conforme biblioteca escolhida; não padronizar schemas internos |
| Organização de preferências globais | Preferir arquivo de configuração do aplicativo; evitar criar SQLite central para dados de categorias |
| Graphic Walker ou Perspective? | Decidir após POC no Tauri; não assumir duas interfaces no MVP |
| Plugin SQL versus acesso exclusivamente via Rust | Prototipar e padronizar a camada de repositórios |
| Formato exato das análises salvas | Definir contrato próprio versionado, compatível com futuras mudanças de biblioteca |
| Importação dos resultados de Qualifying / treinos | Planejar para pós-MVP; verificar maturidade e cobertura dos endpoints futuros |

## 14. Referências técnicas (consultadas em 07/11/2026)

- [Jolpica — documentação e endpoints](https://github.com/jolpica/jolpica-f1/blob/main/docs/README.md)
- [Jolpica — calendário e metadados de sessões](https://github.com/jolpica/jolpica-f1/blob/main/docs/endpoints/races.md)
- [Jolpica — resultados de corrida](https://github.com/jolpica/jolpica-f1/blob/main/docs/endpoints/results.md)
- [Jolpica — resultados de sprint](https://github.com/jolpica/jolpica-f1/blob/main/docs/endpoints/sprint.md)
- [Jolpica — termos de uso e licença de dados](https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md)
- [Jolpica — limites da API](https://github.com/jolpica/jolpica-f1/blob/main/docs/rate_limits.md)
- [Tauri v2 — plugin SQLite](https://v2.tauri.app/plugin/sql/)
- [Graphic Walker](https://github.com/Kanaries/graphic-walker)
- [Perspective](https://github.com/perspective-dev/perspective)

---

**Resumo executivo:** plataforma desktop gratuita e open source, desenvolvida em **Tauri + React + TypeScript + Rust**, com **tela inicial de categorias**, **shell de interface compartilhado** e **módulos independentes com um SQLite exclusivo por categoria**. O MVP implementa **somente Fórmula 1**, com `f1.sqlite`, importação sob demanda da **Jolpica**, resultados históricos de **corrida e sprint**, modelagem própria de sessões e laboratório de gráficos cuja biblioteca será escolhida entre **Graphic Walker e Perspective** após protótipo comparativo. NASCAR, IndyCar e outras categorias são possíveis expansões, **não entregas do MVP**.
