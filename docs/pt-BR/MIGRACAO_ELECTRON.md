# Migração: Tauri → Electron

Situação: **implementada no branch `electron-migration`** em 12/12/2026, verificada no
Linux; no Windows, só build, testes e instalação limpa pelo CI. Falta abrir o app no
Windows, o sandbox no Ubuntu 24.04 e a transição a partir de uma release Tauri assinada; veja [o que falta](#o-que-falta-validar).

## Objetivo

Usar o mesmo Chromium em todos os sistemas, para acabar com os bugs causados
pelas diferenças entre as WebViews, mantendo o backend em Rust e o app o mais
leve e rápido possível.

Fora do escopo: redesenhar a interface, reescrever o backend em JavaScript,
mudar o formato do banco e adicionar plataformas (seguem Linux x64 e Windows x64).

## O que se ganha e o que se paga

- **Ganho no Linux:** sai o WebKitGTK, fonte provável da maior parte dos bugs.
- **Ganho no Windows:** pequeno. O WebView2 já é Chromium; muda apenas que a
  versão passa a ser fixada por nós. Bugs vistos só no Windows precisam ser
  analisados à parte, porque podem não desaparecer.
- **Custo:** o Electron leva o Chromium junto. Medições no Linux (Fedora 44):

| | Tauri | Electron |
| --- | --- | --- |
| AppImage | 86 MB (release 0.0.2) | 128 MB |
| Memória em repouso (PSS, mesma tela) | 379 MiB | 412 MiB |
| Abertura do AppImage até a janela | não medido | 1,4 s |
| Instalador Windows (NSIS) | 5,3 MB (release 0.0.2) | não medido; o pacote candidato inteiro do CI tem 117 MB |

A memória do Tauri foi medida em um binário local da época da 0.0.1. A compressão `maximum`
do electron-builder foi descartada: reduzia o AppImage para 102 MB, mas ele levava mais de
um minuto para abrir.

## Arquitetura

```text
Renderer (React, sandbox, sem Node)
   │  window.rds.invoke(comando, argumentos)
Preload (apenas repassa)
   │  ipcRenderer.invoke
Processo principal (TypeScript: janela, lista de comandos, diálogos, zoom, reinício)
   │  addon napi-rs
núcleo Rust (app/native/core: SQLite, Jolpica, backup, reset, atualização)
```

### Rust como addon (napi-rs)

`repository.rs`, `jolpica.rs`, `backup.rs`, `event_archive.rs`,
`saved_analysis.rs`, `saved_models.rs` e as migrações SQL continuam. Os 39
comandos são camadas finas sobre eles.

- O crate `racing-data-studio` em `app/native/core`, sem dependência da casca: um `struct Paths`
  substitui `app.path()`, `Arc<SyncState>` substitui `tauri::State`.
- O crate `rds-node` o expõe por napi-rs, com as operações bloqueantes em
  threads separadas para não travar o processo principal.

### Fronteira de segurança

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`.
- O processo principal aceita somente os comandos listados em `electron/rules.cts`
  e valida o frame de origem.
- Interface servida por `protocol.handle('app', …)`, com a mesma CSP de antes sem `ipc:`
  e `asset:`. Sem `file://`.
- Navegação e janelas novas bloqueadas; fuses do Electron ligados (sem
  `RunAsNode`, somente `asar`, com verificação de integridade).
- A interface continua **sem fornecer caminhos de arquivo**: o processo principal
  abre o diálogo nativo e entrega o caminho escolhido ao Rust.

### Equivalências

| Tauri | Electron |
| --- | --- |
| `invoke` de `@tauri-apps/api/core` | `app/src/platform/native.ts` |
| `zoomHotkeysEnabled: false` | sem menu (`Menu.setApplicationMenu(null)`) e zoom próprio do Chromium bloqueado (Ctrl + roda, pinça) |
| `set_application_zoom` | `webContents.setZoomFactor` |
| `toggle_fullscreen` | `BrowserWindow.setFullScreen` |
| `open_github` | `shell.openExternal` com URL fixa |
| `tauri-plugin-dialog` | `dialog.showSaveDialog` / `showOpenDialog` |
| `request_restart` | `app.relaunch()` ou novo processo do AppImage, depois `app.exit()` |
| `dev_assets.rs` | deixa de ser necessário |

## Onde ficam os dados

| Uso | Linux | Windows |
| --- | --- | --- |
| Dados (SQLite) | `~/.local/share/<id>` | `%APPDATA%\<id>` |
| Configuração | `~/.config/<id>` | `%APPDATA%\<id>` |
| Cache | `~/.cache/<id>` | `%LOCALAPPDATA%\<id>` |
| Estado | `~/.local/state/<id>` | — |
| Perfil do Chromium (novo) | `~/.config/<id>/chromium` | `%LOCALAPPDATA%\<id>\chromium` |

`<id>` = `org.racingdatastudio.app`. São os mesmos diretórios de antes, fixados em teste
(`app/native/core/src/paths.rs`), e o esquema do banco não mudou.

## Decisões tomadas

- **Atualizador próprio** em Rust, com `minisign-verify`, a mesma chave e o mesmo feed. O
  `electron-updater` não confere assinatura no AppImage.
- **Assinatura:** `@tauri-apps/cli` continua apenas para assinar no CI.
- **Sandbox no AppImage:** o `--no-sandbox` que o electron-builder grava no atalho foi
  removido. O lançador ainda o acrescenta onde o sistema bloqueia *user namespaces*, para o
  app abrir em vez de falhar. Publicar um `.deb` com perfil AppArmor manteria o sandbox.
- **Instância única:** abrir o app de novo foca a janela existente.
- **Contornos do WebKit em `packages/`** foram mantidos: o componente de gráficos vai virar
  um projeto próprio e não depende do Electron (há um teste para isso).
- **Preferências** da WebView (idioma, zoom, tutorial, painéis, download automático) voltam
  ao padrão uma vez. Quem já usava o app não vê o tutorial de novo.

## O que foi verificado no Linux

Testes Rust, JavaScript e Python. No app real, com dados isolados: importação de temporada,
gráficos sem violação de CSP, exportação CSV/PNG/SVG, backup e restauração (diálogos
nativos simulados), zoom, bloqueio de navegação, instância única e reset com reinício,
inclusive no AppImage empacotado.

## O que o CI verificou

Candidato não assinado (commit `82c3fbc`,
[execução](https://github.com/GustavoCarisRezende/racing-data-studio/actions/runs/49054576501)):
build, testes e pacotes no Linux e no Windows, e instalação e desinstalação silenciosas do
NSIS no Windows. O app não é aberto nesse passo, e não há instalação anterior para remover.

Por leitura de código (não executado), o caminho de atualização da 0.0.2 é compatível: mesmas
chaves de plataforma no feed, mesmos nomes de arquivo, assinatura com a versão, AppImage
aceito pelo atualizador antigo e o instalador novo ignorando os argumentos `/P /UPDATE /R`
que o antigo envia (sem `/S`, ele abre o app ao terminar).

## O que falta validar

- **Abrir e usar o app no Windows**, inclusive carregar o addon Rust.
- A remoção da instalação Tauri pelo instalador novo (`app/build/installer.nsh`).
- Uma **release assinada** e a atualização 0.0.2 → Electron → seguinte; veja
  [Releases](RELEASING.md#transição-a-partir-das-versões-tauri-00x).
- O AppImage no **Ubuntu 22.04 e 24.04**, inclusive o sandbox.
- Os diálogos nativos abertos de verdade e o uso em tela pelo mantenedor.
