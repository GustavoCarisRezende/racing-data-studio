# Plano de migração: Tauri → Electron

Situação: **proposta**, escrita em 12/12/2026. Nenhum código foi alterado.

## Objetivo

Usar o mesmo Chromium em todos os sistemas, para acabar com os bugs causados
pelas diferenças entre as WebViews, mantendo o backend em Rust e o app o mais
leve e rápido possível.

Fora do escopo: redesenhar a interface, reescrever o backend em JavaScript,
mudar o formato do banco e adicionar plataformas (seguem Linux x64 e Windows x64).

## O que se ganha e o que se paga

- **Ganho no Linux:** sai o WebKitGTK, fonte provável da maior parte dos bugs.
  O código já tem contornos para ele em `packages/sandbox-echarts`.
- **Ganho no Windows:** pequeno. O WebView2 já é Chromium; muda apenas que a
  versão passa a ser fixada por nós. Bugs vistos só no Windows precisam ser
  analisados à parte, porque podem não desaparecer.
- **Custo em tamanho e memória:** o Electron leva o Chromium junto.

| Release 0.0.2-beta.1 | Hoje (Tauri) | Esperado com Electron |
| --- | --- | --- |
| Instalador Windows (NSIS) | 5,3 MB | cerca de 80–100 MB |
| AppImage Linux | 86 MB | cerca de 100–130 MB |
| Memória em repouso | medir na etapa 2 | maior |

Os valores do Electron são referências gerais, não medições deste projeto. A
etapa 2 mede os dois apps e decide se a migração continua.

Para conter o custo: uma única janela, `asar`, compressão máxima, somente x64,
`electronLanguages: ['en-US', 'pt-BR']`, nenhuma dependência de produção em Node
além da necessária e janela exibida apenas quando pronta (`ready-to-show`).

## Arquitetura

```text
Renderer (React, sandbox, sem Node)
   │  window.rds.invoke(comando, argumentos)
Preload (lista fixa de comandos)
   │  ipcRenderer.invoke
Processo principal (TypeScript: janela, diálogos, zoom, relançamento)
   │  addon napi-rs
rds-core (Rust: SQLite, Jolpica, backup, reset, atualização)
```

### Rust como addon (napi-rs)

`repository.rs`, `jolpica.rs`, `backup.rs`, `event_archive.rs`,
`saved_analysis.rs`, `saved_models.rs` e as migrações SQL continuam. Os 39
comandos são camadas finas sobre eles.

- Criar o crate `rds-core`, sem dependência de Tauri: um `struct Paths`
  substitui `app.path()`, `Arc<SyncState>` substitui `tauri::State`.
- Expor por um crate `rds-node` (napi-rs), com as operações bloqueantes em
  `AsyncTask` para não travar o processo principal.
- Alternativa, se o addon der problema no teste de reset ou no empacotamento:
  executável Rust separado, falando JSON por stdin/stdout.

### Fronteira de segurança

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`.
- O preload aceita somente os comandos hoje listados em
  `capabilities/f1-main.json`; o processo principal valida o frame de origem.
- Interface servida por `protocol.handle('app', …)`, com a CSP atual sem `ipc:`
  e `asset:`. Sem `file://`.
- Navegação e janelas novas bloqueadas; fuses do Electron ligados (sem
  `RunAsNode`, somente `asar`, com verificação de integridade).
- A interface continua **sem fornecer caminhos de arquivo**: o processo principal
  abre o diálogo nativo e entrega o caminho escolhido ao Rust.

### Equivalências

| Hoje | Depois |
| --- | --- |
| `invoke` de `@tauri-apps/api/core` | `app/src/platform/native.ts` |
| `zoomHotkeysEnabled: false` | sem menu (`Menu.setApplicationMenu(null)`) e zoom próprio do Chromium bloqueado (Ctrl + roda, pinça) |
| `set_zoom` | `webContents.setZoomFactor` |
| `toggle_fullscreen` | `BrowserWindow.setFullScreen` |
| `open_github` | `shell.openExternal` com URL fixa |
| `tauri-plugin-dialog` | `dialog.showSaveDialog` / `showOpenDialog` |
| `request_restart` | `app.relaunch()` + `app.exit()` |
| `dev_assets.rs` | deixa de ser necessário |

## Riscos que precisam de prova antes

1. **Banco do usuário.** O Rust deve usar exatamente os diretórios de hoje. Os
   padrões do Electron são outros e o banco "sumiria". Fixar em teste:

   | Uso | Linux | Windows |
   | --- | --- | --- |
   | Dados (SQLite) | `~/.local/share/<id>` | `%APPDATA%\<id>` |
   | Configuração | `~/.config/<id>` | `%APPDATA%\<id>` |
   | Cache | `~/.cache/<id>` | `%LOCALAPPDATA%\<id>` |
   | Estado | `~/.local/state/<id>` | — |
   | Perfil do Chromium (novo) | `~/.config/<id>/chromium` | `%LOCALAPPDATA%\<id>\chromium` |

   `<id>` = `org.racingdatastudio.app`. As variáveis XDG continuam valendo.

2. **Restaurar o app (reset).** O perfil do Chromium fica dentro de um diretório
   que o reset apaga. A ordem na inicialização deve ser: definir `userData` →
   aplicar o reset pendente → só então pedir a trava de instância única e criar a
   janela. No Windows, um arquivo aberto impede renomear a pasta.
3. **Preferências.** O `localStorage` da WebView não passa para o Chromium:
   idioma, zoom, tutorial, painéis e download automático voltam ao padrão. O
   banco não é afetado. Não repetir o tutorial para quem já tem dados.
4. **Atualizador.** Não trocar pelo `electron-updater`: no AppImage ele não
   confere assinatura e, sem certificado, também não no Windows. Manter
   `updates.rs` em Rust com o crate `minisign-verify`, mesma chave, mesmo formato
   de feed, mesma vinculação da versão à assinatura. Reimplementar somente a
   instalação (troca do AppImage preservando permissões; execução do NSIS).
5. **Quem já instalou a 0.0.1 ou a 0.0.2.** Esses apps consultam
   `updates/beta.json` e só aceitam arquivos assinados com a chave atual. A
   primeira versão Electron deve ser publicada nesse formato.
   - Linux: a troca do AppImage no lugar deve funcionar.
   - Windows: o NSIS do Electron instala em outro local e recebe outros
     argumentos. É preciso um script que remova a instalação Tauri sem apagar os
     dados; caso contrário ficam dois apps instalados.
6. **Sandbox do Chromium em AppImage.** Distribuições que restringem *user
   namespaces* (como Ubuntu 24.04) podem impedir o app de abrir. Testar na etapa
   2 e decidir entre publicar também `.deb` com perfil AppArmor ou outra saída.
   Não desligar o sandbox sem registrar essa decisão.
7. **Instância única.** Duas janelas não podem dividir o mesmo perfil do
   Chromium; abrir o app de novo passa a focar a janela existente.

## Etapas

Cada etapa é um PR. Até a etapa 5 o app Tauri continua sendo o publicado.

### 1. Isolar a interface do Tauri

- `app/src/platform/native.ts` com `invoke` e `isDesktop`; trocar os imports de
  `@tauri-apps/api/core`.
- Adaptar o modo demo (`app/src/dev/`), que hoje usa `mockIPC`, e os testes.
- Fazer `packages/tests/architecture.test.mjs` proibir também `electron`.

Pronto quando: o app Tauri funciona como antes.

### 2. Extrair o `rds-core` e fazer a prova de conceito

- Separar o crate, com o Tauri usando-o.
- Casca Electron mínima em `app/electron/`, com Vite e o addon.
- Provar os riscos 1, 2 e 6; medir instalador, tempo de abertura e memória nos
  dois sistemas; abrir um gráfico grande.

Pronto quando: há uma decisão **seguir ou parar** com os números na mão.

### 3. Portar os comandos e recursos nativos

Os 39 comandos, diálogos, zoom, tela cheia, link, reset e CSP.

Pronto quando: os testes Rust e de interface passam e todos os fluxos funcionam
no Linux e no Windows.

### 4. Empacotamento e CI

- `electron-builder`: AppImage, `tar.gz`, NSIS e, para estáveis, MSI.
- Ajustar `release.py`, `collect-candidate.py`, `release-materials.sh`,
  `notices.mjs` (licenças do Electron e do Chromium) e os workflows, incluindo o
  teste de instalação no Windows; remover `libwebkit2gtk`.

Pronto quando: o CI gera candidatos instaláveis nos dois sistemas.

### 5. Atualizador e versão de transição

- Portar a instalação da atualização e a assinatura no CI.
- Testar 0.0.2 (Tauri) → Electron → versão seguinte, nos dois sistemas, com um
  banco que tenha análises salvas.

Pronto quando: a atualização preserva o banco e deixa uma única instalação.

### 6. Limpeza

Remover `app/src-tauri` e as dependências `@tauri-apps/*`; atualizar README e
guias; retirar contornos exclusivos do WebKit que não forem mais necessários.

## Regras durante a migração

- Testes JavaScript um arquivo por vez, com limite de 2 GB e tempo máximo.
- A migração não altera o esquema do banco.
- Versões fixas. Em 12/12/2026 o npm indicava `electron` 45.7.0,
  `electron-builder` 26.18.0 e `@napi-rs/cli` 3.12.0; conferir na etapa 2.
