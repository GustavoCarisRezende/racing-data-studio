# Identidade visual

## Ícone da aplicação

A janela nativa e os pacotes usam a marca RDS de
[`app/src/assets/rds-logo.svg`](../../app/src/assets/rds-logo.svg), rasterizada em
uma área quadrada transparente. `app/src-tauri/icons/` contém PNGs de 512, 256 e
128 pixels e um ICO Windows com múltiplas resoluções. O ícone genérico provisório
de 32px deixou de ser usado.

Para regenerar a partir de `app/`:

```sh
npm run tauri icon -- src/assets/rds-logo.svg --fit contain --output /tmp/rds-icons
```

Copie somente `icon.png`, `128x128.png`, `128x128@2x.png` e `icon.ico` para
`app/src-tauri/icons/` e recompile os pacotes. O AppImage contém entrada desktop,
ícone e `.DirIcon`; a miniatura no gerenciador de arquivos ou o lançador no
menu/dock também dependem da integração com o ambiente desktop. Nem todo
gerenciador de arquivos Linux mostra o ícone embutido sem essa integração.

## Interface

A interface usa uma paleta escura e sóbria, independente da identidade oficial de qualquer categoria. A barra de janela é nativa, e o catálogo mostra só categorias que funcionam de verdade. Cores principais, definidas em `app/src/style.css` e `packages/sandbox-react/src/style.css`:

| Uso | Cor |
|---|---|
| Fundo | `#0B0E13` |
| Cartões | `#141B25` |
| Diálogos | `#171D28` |
| Texto principal | `#F6F7F9` |
| Texto secundário | `#AAB4C3` |
| Botão de confirmar | `#D61F44` (hover `#EE2A51`) |
| Seleção e foco | `#FF5470` |
| Sucesso | `#75DFA0` |

Manter contraste legível, foco visível e rótulos acessíveis. A busca permanece visível e deve funcionar por teclado, com estado vazio claro; a grade deve se adaptar a diferentes larguras sem inventar categorias. Os cartões usam ícones próprios, descrição honesta e destaque discreto no hover.

### Botões e avisos

Todo diálogo usa o mesmo par de botões, alinhado à direita:

| Botão | Aparência | Classe no app | Classe no sandbox |
|---|---|---|---|
| Cancelar ou fechar (primeiro) | Contorno discreto, fundo transparente | `dialog-cancel` | `rds-sb-cancel` |
| Confirmar (último) | Vermelho sólido, texto branco | `dialog-confirm` | `rds-sb-primary` |

Os botões ficam dentro de `dialog-actions` (app) ou `rds-sb-dialog-actions` (sandbox). Em ações
destrutivas, o foco inicial fica em Cancelar. O resultado de uma operação iniciada em Dados usa
`OutcomeDialog`: borda e ícone verdes para sucesso, vermelhos para falha, sempre com texto.
