# Visual identity

## Application icon

The native window and distributable packages use the RDS logo from
[`app/src/assets/rds-logo.svg`](../../app/src/assets/rds-logo.svg), rasterized on a
transparent square canvas. `app/src-tauri/icons/` contains 512, 256, and 128 pixel
PNGs and a multiresolution Windows ICO. The previous generic 32px placeholder
is no longer used.

To regenerate deterministically from `app/`:

```sh
npm run tauri icon -- src/assets/rds-logo.svg --fit contain --output /tmp/rds-icons
```

Copy only `icon.png`, `128x128.png`, `128x128@2x.png`, and `icon.ico` into
`app/src-tauri/icons/`, then rebuild the packages. AppImage bundles contain a
desktop entry, icon, and `.DirIcon`; a file-manager thumbnail or menu/dock launcher
also depends on desktop integration. Not every Linux file manager displays an
embedded AppImage icon without integration.

## Interface

The interface uses a restrained dark palette, independent of the official identity of any category. The window bar is native, and the catalog shows only categories that really work. Main colors, defined in `app/src/style.css` and `packages/sandbox-react/src/style.css`:

| Use | Color |
|---|---|
| Background | `#0B0E13` |
| Cards | `#141B25` |
| Dialogs | `#171D28` |
| Primary text | `#F6F7F9` |
| Secondary text | `#AAB4C3` |
| Confirm button | `#D61F44` (hover `#EE2A51`) |
| Selection and focus | `#FF5470` |
| Success | `#75DFA0` |

Maintain readable contrast, visible focus and accessible labels. Search remains visible and must work with the keyboard, with a clear empty state; the grid should adapt to different widths without inventing categories. Cards use their own icons, honest descriptions and subtle hover highlighting.

### Buttons and results

Every dialog uses the same pair of buttons, aligned to the right:

| Button | Look | App class | Sandbox class |
|---|---|---|---|
| Cancel or close (first) | Quiet outline, transparent background | `dialog-cancel` | `rds-sb-cancel` |
| Confirm (last) | Solid red, white text | `dialog-confirm` | `rds-sb-primary` |

They sit inside `dialog-actions` (app) or `rds-sb-dialog-actions` (sandbox). For destructive
actions the initial focus is on Cancel. Operations started in Data report through `OutcomeDialog`:
green border and icon for success, red for failure, always with text.
