# Migration: Tauri → Electron

Status: **implemented on the `electron-migration` branch** on 2026-12-12 and verified on
Linux; on Windows, only build, tests and a clean install in CI. Launching the app on Windows,
the sandbox on Ubuntu 24.04 and the transition from a signed Tauri release still need
validation; see [what remains](#what-remains-to-validate).

## Goal

Use the same Chromium on every system to eliminate bugs caused by WebView
differences, keeping the Rust backend and the app as light and fast as possible.

Out of scope: redesigning the interface, rewriting the backend in JavaScript,
changing the database format, and adding platforms (still Linux x64 and Windows x64).

## Gains and costs

- **Linux gain:** WebKitGTK goes away, the likely source of most bugs.
- **Windows gain:** small. WebView2 is already Chromium; only the version becomes
  pinned by us. Bugs seen only on Windows need separate analysis, as they may remain.
- **Cost:** Electron ships Chromium. Measured on Linux (Fedora 44):

| | Tauri | Electron |
| --- | --- | --- |
| AppImage | 86 MB (release 0.0.2) | 128 MB |
| Idle memory (PSS, same screen) | 379 MiB | 412 MiB |
| AppImage launch to window | not measured | 1.4 s |
| Windows installer (NSIS) | 5.3 MB (release 0.0.2) | not measured; the whole CI candidate package is 117 MB |

Tauri memory was measured on a local binary from the 0.0.1 period. electron-builder's
`maximum` compression was rejected: it shrank the AppImage to 102 MB, but it took over a
minute to open.

## Architecture

```text
Renderer (React, sandboxed, no Node)
   │  window.rds.invoke(command, arguments)
Preload (only forwards)
   │  ipcRenderer.invoke
Main process (TypeScript: window, command list, dialogs, zoom, restart)
   │  napi-rs addon
Rust core (app/native/core: SQLite, Jolpica, backup, reset, updates)
```

### Rust as an addon (napi-rs)

`repository.rs`, `jolpica.rs`, `backup.rs`, `event_archive.rs`,
`saved_analysis.rs`, `saved_models.rs`, and the SQL migrations stay. The 39
commands are thin layers over them.

- A `racing-data-studio` crate in `app/native/core`, independent of the shell: a `Paths` struct replaces
  `app.path()`, `Arc<SyncState>` replaces `tauri::State`.
- The `rds-node` crate exposes it through napi-rs, running blocking operations on
  separate threads so the main process stays responsive.

### Security boundary

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`.
- The main process accepts only the commands listed in `electron/rules.cts`
  and validates the sender frame.
- The interface is served by `protocol.handle('app', …)` with the same CSP as before
  minus `ipc:` and `asset:`. No `file://`.
- Navigation and new windows blocked; Electron fuses set (no `RunAsNode`, `asar`
  only, with integrity validation).
- The interface still **never supplies file paths**: the main process opens the
  native dialog and hands the chosen path to Rust.

### Equivalents

| Tauri | Electron |
| --- | --- |
| `invoke` from `@tauri-apps/api/core` | `app/src/platform/native.ts` |
| `zoomHotkeysEnabled: false` | no menu (`Menu.setApplicationMenu(null)`) and Chromium's own zoom blocked (Ctrl + wheel, pinch) |
| `set_application_zoom` | `webContents.setZoomFactor` |
| `toggle_fullscreen` | `BrowserWindow.setFullScreen` |
| `open_github` | `shell.openExternal` with a fixed URL |
| `tauri-plugin-dialog` | `dialog.showSaveDialog` / `showOpenDialog` |
| `request_restart` | `app.relaunch()` or a new AppImage process, then `app.exit()` |
| `dev_assets.rs` | no longer needed |

## Where the data lives

| Use | Linux | Windows |
| --- | --- | --- |
| Data (SQLite) | `~/.local/share/<id>` | `%APPDATA%\<id>` |
| Config | `~/.config/<id>` | `%APPDATA%\<id>` |
| Cache | `~/.cache/<id>` | `%LOCALAPPDATA%\<id>` |
| State | `~/.local/state/<id>` | — |
| Chromium profile (new) | `~/.config/<id>/chromium` | `%LOCALAPPDATA%\<id>\chromium` |

`<id>` = `org.racingdatastudio.app`. These are the same directories as before, pinned in a
test (`app/native/core/src/paths.rs`), and the database schema did not change.

## Decisions

- **Own updater** in Rust with `minisign-verify`, the same key and feed. `electron-updater`
  checks no signature on AppImage.
- **Signing:** `@tauri-apps/cli` remains only to sign in CI.
- **AppImage sandbox:** the `--no-sandbox` electron-builder writes into the desktop entry
  was removed. The launcher still adds it where the system blocks user namespaces, so the
  app opens instead of failing. Publishing a `.deb` with an AppArmor profile would keep the
  sandbox.
- **Single instance:** opening the app again focuses the existing window.
- **WebKit workarounds in `packages/`** were kept: the chart component will become its own
  project and does not depend on Electron (a test enforces it).
- **WebView preferences** (language, zoom, tutorial, panels, automatic download) return to
  their defaults once. Existing users do not see the tutorial again.

## Verified on Linux

Rust, JavaScript and Python tests. In the real app, with isolated data: season import,
charts with no CSP violation, CSV/PNG/SVG export, backup and restore (native dialogs
stubbed), zoom, navigation blocking, single instance, and reset with restart, including in
the packaged AppImage.

## Verified in CI

Unsigned candidate (commit `82c3fbc`,
[run](https://github.com/GustavoCarisRezende/racing-data-studio/actions/runs/49054576501)):
build, tests and packages on Linux and Windows, and a silent NSIS install and uninstall on
Windows. That step does not launch the app, and there is no earlier installation to remove.

By reading the code (not executed), the update path from 0.0.2 is compatible: the same
platform keys in the feed, the same file names, a signature carrying the version, an AppImage
the old updater accepts, and a new installer that ignores the `/P /UPDATE /R` arguments the
old one passes (without `/S`, it opens the app when done).

## What remains to validate

- **Launching and using the app on Windows**, including loading the Rust addon.
- Removal of the Tauri installation by the new installer (`app/build/installer.nsh`).
- A **signed release** and the update 0.0.2 → Electron → next; see
  [Releasing](RELEASING.md#transition-from-the-tauri-builds-00x).
- The AppImage on **Ubuntu 22.04 and 24.04**, sandbox included.
- The native dialogs opened for real, and hands-on use by the maintainer.
