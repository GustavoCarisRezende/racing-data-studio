# Beta aberta: testes e contribuições

A beta aberta convida a comunidade a testar o aplicativo e relatar problemas. Em [Releases](https://github.com/GustavoCarisRezende/racing-data-studio/releases), abra a pré-release da beta, quando disponível, e procure os arquivos em **Assets**.

- **Windows x64** — baixe e execute o instalador `*-setup.exe`. Ele não tem certificado da Microsoft, então o Windows pode mostrar um alerta do SmartScreen; baixe somente da página de Releases do projeto.
- **Linux x64** — baixe o `.AppImage`, dê permissão de execução nas propriedades do arquivo ou com `chmod +x` e abra-o. O `.tar.gz` contém o mesmo AppImage e instruções de uso. Veja o [guia para Linux](LINUX_TEST_BUILD.md).

Não há instalador para macOS. Se não houver um arquivo adequado para seu sistema, executar a partir do código exige ferramentas de desenvolvimento: clone `https://github.com/GustavoCarisRezende/racing-data-studio.git` com Git, entre na pasta `racing-data-studio` e siga os pré-requisitos e comandos de [desenvolvimento](DEVELOPMENT.md#pré-requisitos-e-comandos). Não é necessário criar conta para usar o aplicativo; uma conta GitHub é necessária para abrir uma issue. A prévia no navegador não substitui o aplicativo desktop.

## Primeiro uso

Para orientações completas, exemplos e solução de problemas, consulte o [guia de uso](USER_GUIDE.md).

1. Abra o aplicativo desktop. O tutorial inicial é opcional: use **Pular tutorial** para sair. Para revê-lo, abra o menu hambúrguer à direita do seletor de idioma e escolha **Como usar o app**. O idioma pode ser alterado no cabeçalho; a escolha é lembrada.
2. Entre em **Fórmula 1**. No **Início**, use **Importar temporada <ano>**, ou abra **Dados**, escolha uma temporada e clique em **Importar**; aguarde o fim. É necessário acesso à internet. Se o catálogo falhar, a lista alternativa de anos não garante disponibilidade na fonte.
3. Em **Eventos**, escolha uma temporada e um evento para consultar resultados disponíveis; **Analisar este evento** abre o evento em Análises. Eventos futuros ou fontes incompletas podem não ter resultados.
4. Em **Análises**, comece por uma análise pronta e depois experimente os chips de filtro, os tipos de gráfico e **Configurar**. **Salvar** guarda análises reutilizáveis; **Exportar** salva gráficos em PNG/SVG ou a tabela completa em CSV. Confira avisos e a fonte dos dados antes de interpretar resultados.
5. Em **Dados**, escolha uma temporada para ver as versões salvas: você pode usar uma versão anterior de uma temporada ou restaurá-la como nova cópia. As análises usam as versões em uso. Análises salvas antigas podem estar vinculadas a versões específicas; antes de excluir uma versão, a confirmação lista as análises vinculadas que também serão excluídas se você prosseguir.

Uma atualização bem-sucedida cria uma nova versão e passa a usá-la, mesmo com conteúdo idêntico. Importar e atualizar exigem rede; exploração dos dados já importados é local. O Início mostra a classificação oficial publicada pela fonte; os pontos e acumulados em Análises são exploratórios, não classificação oficial. A fonte pode ter dados incompletos, inclusive quando a importação termina sem erro.

## Quem vem da 0.0.2

A 0.0.3 é feita com Electron em vez de Tauri. Suas temporadas, versões e análises salvas são as mesmas: o formato dos dados não mudou. Idioma, zoom, registro do tutorial, painéis e download automático voltam ao padrão uma vez. No Windows, a instalação anterior é substituída. O download é bem maior, porque o app agora leva o próprio motor de navegador.

Editar um gráfico não pede mais confirmação para descartar: o que você não salvar se perde ao abrir outra análise, sair da categoria ou fechar o app.

## Quem vem da 0.0.1

Na primeira abertura, a 0.0.2 atualiza os dados salvos. Depois disso, a 0.0.1 não abre mais com eles. Antes de atualizar, o app guarda sozinho uma cópia dos dados antigos, se houver espaço em disco; mesmo assim, vale fazer o seu próprio backup na 0.0.1. Backups da 0.0.1 podem ser restaurados na 0.0.2, mas não o contrário.

As temporadas que você já tem mostram a soma dos resultados até serem atualizadas uma vez.

**Para voltar à 0.0.1.** A cópia é uma foto dos seus dados no momento da atualização, então o que você fez na 0.0.2 não vai junto:

1. Feche o app e abra a pasta de dados `categories`: `~/.local/share/org.racingdatastudio.app/categories` no Linux, `%APPDATA%\org.racingdatastudio.app\categories` no Windows.
2. Mova o `f1.sqlite` para outra pasta, para poder voltar à 0.0.2 depois.
3. Renomeie `f1-before-update-v10.sqlite` para `f1.sqlite` e abra a 0.0.1. Se essa cópia não existir, abra a 0.0.1 sem nenhum `f1.sqlite` e restaure um backup ZIP feito na 0.0.1.

A 0.0.1 vai continuar oferecendo a atualização. **Restaurar Configurações Padrão** também apaga a cópia. Quando estiver satisfeito com a 0.0.2, você pode apagar o `f1-before-update-v10.sqlite` para liberar espaço.

## Dados locais e reset

As versões das temporadas ficam no mesmo banco local e não são cópias externas independentes. No Linux, o banco normalmente fica em `~/.local/share/org.racingdatastudio.app/categories/f1.sqlite` ou sob `$XDG_DATA_HOME/org.racingdatastudio.app`. Cópias por evento são suplementares e não restauram o banco.

Em **Dados → Backup**, use **Criar backup** para manter uma cópia externa das temporadas, das versões e das análises salvas da Fórmula 1 em um ZIP. **Restaurar backup** substitui o banco local da categoria após confirmação. Guarde o ZIP fora da pasta do app e consulte os termos da fonte dos dados antes de redistribuí-lo.

A opção **Restaurar Configurações Padrão** do menu pede confirmação e reinicia o aplicativo; ela apaga permanentemente dados locais, versões, análises salvas, preferências e a cópia guardada antes da atualização. Cancelar não apaga. Exportações em outros locais não são apagadas. Para detalhes técnicos e diferenças de desenvolvimento, veja [usabilidade e reset](DESKTOP_USABILITY.md).

## Como contribuir sem programar

1. Pesquise [issues existentes](https://github.com/GustavoCarisRezende/racing-data-studio/issues) para evitar duplicatas; acrescente informações úteis a uma issue relacionada, se houver.
2. Copie as partes pertinentes do [modelo de contribuição](models/CONTRIBUTION_TEMPLATE.md).
3. Abra uma [nova issue](https://github.com/GustavoCarisRezende/racing-data-studio/issues/new), dê um título claro e cole as informações. Pode sugerir uma etiqueta adequada, sem presumir que exista no repositório.
4. Relate um problema por issue quando possível. Informe versão, sistema e passos reproduzíveis; capturas ou logs ajudam, mas remova dados pessoais, caminhos privados e informações sensíveis. **Não envie seu banco de dados ou dados pessoais.**

Sugestões e correções são bem-vindas, mas não há garantia de aceitação nem prazo de resposta. Ao contribuir, você aceita os [termos de contribuição](../../CONTRIBUTING.md). O app está sob a [PolyForm Noncommercial License](../../LICENSE), [uso comercial exige contrato](../../COMMERCIAL.md), e `packages/` é [Apache-2.0](../../packages/LICENSE); dados da [Jolpica F1](https://github.com/jolpica/jolpica-f1) têm termos próprios, incluindo CC BY-NC-SA 4.0 e uso não comercial. Consulte os termos atuais antes de redistribuir dados.
