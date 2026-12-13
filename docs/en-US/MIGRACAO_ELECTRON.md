# Migration plan: Tauri → Electron

Status: **proposal**, written on 2026-12-12. No code has been changed.

## Goal

Use the same Chromium on every system to eliminate bugs caused by WebView
differences, keeping the Rust backend and the app as light and fast as possible.

Out of scope: redesigning the interface, rewriting the backend in JavaScript,
changing the database format, and adding platforms (still Linux x64 and Windows x64).

## Gains and costs

- **Linux gain:** WebKitGTK goes away, the likely source of most bugs. The code
  already works around it in `packages/sandbox-echarts`.
- **Windows gain:** small. WebView2 is already Chromium; only the version becomes
  pinned by us. Bugs seen only on Windows need separate analysis, as they may remain.
- **Size and memory cost:** Electron ships Chromium.

| Release 0.0.2-beta.1 | Today (Tauri) | Expected with Electron |
| --- | --- | --- |
| Windows installer (NSIS) | 5.3 MB | about 80–100 MB |
| Linux AppImage | 86 MB | about 100–130 MB |
| Idle memory | measure in step 2 | higher |

The Electron values are general references, not measurements of this project.
Step 2 measures both apps and decides whether the migration continues.

To limit the cost: a single window, `asar`, maximum compression, x64 only,
`electronLanguages: ['en-US', 'pt-BR']`, no unnecessary Node production
dependency, and the window shown only when ready (`ready-to-show`).

## Architecture

```text
Renderer (React, sandboxed, no Node)
   │  window.rds.invoke(command, arguments)
Preload (fixed command list)
   │  ipcRenderer.invoke
Main process (TypeScript: window, dialogs, zoom, relaunch)
   │  napi-rs addon
rds-core (Rust: SQLite, Jolpica, backup, reset, updates)
```

### Rust as an addon (napi-rs)

`repository.rs`, `jolpica.rs`, `backup.rs`, `event_archive.rs`,
`saved_analysis.rs`, `saved_models.rs`, and the SQL migrations stay. The 39
commands are thin layers over them.

- Create an `rds-core` crate without Tauri: a `Paths` struct replaces
  `app.path()`, `Arc<SyncState>` replaces `tauri::State`.
- Expose it through an `rds-node` crate (napi-rs), running blocking operations in
  `AsyncTask` so the main process stays responsive.
- Fallback if the addon fails the reset test or packaging: a separate Rust
  executable speaking JSON over stdin/stdout.

### Security boundary

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`.
- The preload accepts only the commands listed today in
  `capabilities/f1-main.json`; the main process validates the sender frame.
- The interface is served by `protocol.handle('app', …)` with the current CSP
  minus `ipc:` and `asset:`. No `file://`.
- Navigation and new windows blocked; Electron fuses set (no `RunAsNode`, `asar`
  only, with integrity validation).
- The interface still **never supplies file paths**: the main process opens the
  native dialog and hands the chosen path to Rust.

### Equivalents

| Today | After |
| --- | --- |
| `invoke` from `@tauri-apps/api/core` | `app/src/platform/native.ts` |
| `zoomHotkeysEnabled: false` | no menu (`Menu.setApplicationMenu(null)`) and Chromium's own zoom blocked (Ctrl + wheel, pinch) |
| `set_zoom` | `webContents.setZoomFactor` |
| `toggle_fullscreen` | `BrowserWindow.setFullScreen` |
| `open_github` | `shell.openExternal` with a fixed URL |
| `tauri-plugin-dialog` | `dialog.showSaveDialog` / `showOpenDialog` |
| `request_restart` | `app.relaunch()` + `app.exit()` |
| `dev_assets.rs` | no longer needed |

## Risks to prove first

1. **User database.** Rust must use exactly today's directories. Electron's
   defaults differ and the database would appear lost. Pin them in a test:

   | Use | Linux | Windows |
   | --- | --- | --- |
   | Data (SQLite) | `~/.local/share/<id>` | `%APPDATA%\<id>` |
   | Config | `~/.config/<id>` | `%APPDATA%\<id>` |
   | Cache | `~/.cache/<id>` | `%LOCALAPPDATA%\<id>` |
   | State | `~/.local/state/<id>` | — |
   | Chromium profile (new) | `~/.config/<id>/chromium` | `%LOCALAPPDATA%\<id>\chromium` |

   `<id>` = `org.racingdatastudio.app`. XDG variables still apply.

2. **Application reset.** The Chromium profile lives inside a directory the reset
   deletes. Startup order must be: set `userData` → apply a pending reset → only
   then request the single-instance lock and create the window. On Windows an open
   file prevents renaming the folder.
3. **Preferences.** WebView `localStorage` does not carry over to Chromium:
   language, zoom, tutorial, panels, and automatic download return to defaults.
   The database is unaffected. Do not replay the tutorial for users with data.
4. **Updater.** Do not switch to `electron-updater`: it checks no signature on
   AppImage, nor on Windows without a certificate. Keep `updates.rs` in Rust with
   the `minisign-verify` crate, the same key, feed format, and version binding.
   Reimplement only installation (AppImage swap preserving permissions; NSIS run).
5. **Existing 0.0.1 and 0.0.2 installs.** They poll `updates/beta.json` and only
   accept files signed with the current key. The first Electron release must be
   published in that format.
   - Linux: the in-place AppImage swap should work.
   - Windows: Electron's NSIS installs elsewhere and takes other arguments. A
     script must remove the Tauri install without deleting data, or users end up
     with two apps.
6. **Chromium sandbox in AppImage.** Distributions restricting user namespaces
   (such as Ubuntu 24.04) may block startup. Test in step 2 and decide between
   also shipping a `.deb` with an AppArmor profile or another solution. Do not
   disable the sandbox without recording that decision.
7. **Single instance.** Two windows cannot share a Chromium profile; opening the
   app again focuses the existing window.

## Steps

Each step is one PR. The Tauri app remains the published one until step 5.

### 1. Isolate the interface from Tauri

- `app/src/platform/native.ts` with `invoke` and `isDesktop`; replace the
  `@tauri-apps/api/core` imports.
- Adapt demo mode (`app/src/dev/`), which uses `mockIPC` today, and the tests.
- Make `packages/tests/architecture.test.mjs` forbid `electron` too.

Done when: the Tauri app works as before.

### 2. Extract `rds-core` and build a proof of concept

- Split out the crate, used by Tauri.
- Minimal Electron shell in `app/electron/`, with Vite and the addon.
- Prove risks 1, 2, and 6; measure installer, startup time, and memory on both
  systems; open a large chart.

Done when: there is a **go or stop** decision backed by numbers.

### 3. Port commands and native features

The 39 commands, dialogs, zoom, full screen, link, reset, and CSP.

Done when: Rust and interface tests pass and every flow works on Linux and Windows.

### 4. Packaging and CI

- `electron-builder`: AppImage, `tar.gz`, NSIS, and MSI for stable versions.
- Adjust `release.py`, `collect-candidate.py`, `release-materials.sh`,
  `notices.mjs` (Electron and Chromium licenses), and the workflows, including
  the Windows install test; remove `libwebkit2gtk`.

Done when: CI produces installable candidates for both systems.

### 5. Updater and transition release

- Port update installation and CI signing.
- Test 0.0.2 (Tauri) → Electron → next version, on both systems, with a database
  containing saved analyses.

Done when: updating preserves the database and leaves a single install.

### 6. Cleanup

Remove `app/src-tauri` and `@tauri-apps/*`; update the README and guides; drop
WebKit-only workarounds that are no longer needed.

## Rules during the migration

- JavaScript tests one file at a time, with a 2 GB limit and a timeout.
- The migration does not change the database schema.
- Pinned versions. On 2026-12-12 npm listed `electron` 45.7.0,
  `electron-builder` 26.18.0, and `@napi-rs/cli` 3.12.0; recheck in step 2.
