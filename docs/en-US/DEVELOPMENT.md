# Development and architecture

This documentation describes the current code. The application is being prepared as `0.0.4-beta.1`; this version is not a claim of publication. See [release implementation status](RELEASING.md). Artifacts announced in Releases determine availability. Linux has received testing; Windows, macOS, their installers, and full native Wayland operation still require validation.

## Architecture and data

`app/` contains the React/TypeScript/Vite interface, the Electron shell (`app/electron/`) and the Rust backend (`app/native/`), loaded as a Node-API addon. The registry in `app/src/categories/` isolates categories; F1 is the only functional category. `app/native/core/src/f1/` owns F1 networking, storage, and rules. `packages/` provides category-independent contracts, core logic, React UI, and the ECharts renderer; the host injects the provider, store, and services. See the [v1 contract](SANDBOX_INTEGRATION.md), [v3](SANDBOX_V3_ACCUMULATION.md), and [packages](packages/README.md); the dated [v2 handoff](../archive/en-US/SANDBOX_V2_HANDOFF.md) and other reviews are [archived](../archive/README.md). Protocol, document, transformation, and schema contracts are versioned separately; incompatible documents must not be silently reinterpreted.

### Code map

| Path | Responsibility |
|---|---|
| `app/src/main.tsx`, `onboarding*.ts*` | Shell, remembered language (`racing-data-studio.locale`), hash routing (`#/f1/analysis`, back/forward), help, and the 14-step tutorial (version 2) |
| `app/src/categories/f1/index.tsx` | F1 screen with four sections: Home, Analyses, Events, Data |
| `app/src/categories/f1/{home-view,data-view,explore}.tsx` | Home summary, Data (import, seasons, versions, backup, source), and Events |
| `app/src/categories/f1/use-f1-seasons.ts` | Local seasons, remote catalog, and synchronization shared by Home and Data |
| `app/src/categories/f1/outcome-dialog.tsx` | Success or failure dialog for operations started in Data |
| `app/src/categories/f1/{presets,team-colors}.ts` | Ready-made analyses (and per-event preset) and approximate team colors |
| `app/src/categories/f1/analysis-*.ts*`, `export-service.ts` | Analytical adapter/provider, store, Analyses screen, and export services |
| `app/src/dev/` | Browser demo mode with simulated IPC and synthetic data (dev only) |
| `app/src/platform/native.ts` | The only door from the interface to the desktop process (`window.rds`) |
| `app/electron/{main,preload,rules}.cts` | Window, sandbox, `app://` protocol, navigation and command allowlist, native dialogs, zoom, fullscreen, restart |
| `app/native/core/src/{api,paths,reset,updates}.rs` | Command dispatch and argument validation, data directories, reset, signed updates |
| `app/native/core/src/f1/commands.rs` | F1 commands, synchronization gate and file lock |
| `app/native/core/src/f1/{repository.rs,jolpica.rs,event_archive.rs}` | SQLite/migrations, remote client, and per-event copies |
| `app/native/core/src/f1/{saved_analysis.rs,saved_models.rs,migrations/}` | Document validation/persistence and schema evolution |
| `app/native/node/` | Node-API bindings; payloads cross as JSON text, blocking work runs off the JavaScript thread |
| `packages/sandbox-{contracts,core,react,echarts}/` | Shared contracts, transformations, editor, and renderer; `sandbox-react` is split into `index`, `config-panel`, `presets`, `dialogs`, `errors`, `result-table`, `quick-filters`, and smaller parts |
| `app/tests/`, `packages/tests/`, Rust tests alongside modules | Tests with different scopes and fixtures |
| `app/scripts/screenshots.cjs` | Documentation screenshots in every language |
| `scripts/reset-local-data.py` | Manual Linux tool, separate from native reset |

```mermaid
flowchart TD
  UI["React: shell / F1 / Sandbox"] --> Adapter["F1 adapter: provider / store / host"]
  Adapter --> Contracts["Sandbox contracts and core"]
  Contracts --> Renderer["ECharts renderer"]
  Adapter --> IPC["Electron IPC"]
  UI --> IPC
  IPC --> Repo["Rust F1 repository"]
  Repo --> DB[("SQLite: pages, snapshots, documents")]
  IPC --> Client["Rust Jolpica client"]
  Client --> API["Jolpica HTTPS"]
  Client --> Repo
```

For analytics, Rust provides a season catalog and projects the snapshots needed for each query. The TypeScript adapter aggregates the results in memory. Charts use local data. The importer and remote catalog use Rust.

The SQLite database `categories/f1.sqlite` lives in the application's data directory. Migrations are transactional through schema **11** and reject future versions. Imported JSON pages are the authoritative local source; queries project their data. Migration 9 adds names and migration 10 records the active snapshot, initially the highest-ID snapshot. Migration 11 adds `f1_standings_pages`, the optional official standings of each version (`driverstandings` and `constructorstandings`): failing to download them does not fail the import. Schema 10 backups are upgraded in a temporary copy before restoring. Before upgrading an older database, `F1Repository::open` keeps `categories/f1-before-update-v<schema>.sqlite`, best effort. In the model contract, `latest` resolves the **active** snapshot, not necessarily the highest ID; a resolved selection remains frozen while in use. Legacy analyses pin revisions. When deleting an inactive snapshot, the app lists any linked analyses and requires confirmation of the current list.

Paginated synchronization validates origin, pages, and detectable coverage against the most recently saved version, not an activated historical version. Every successful synchronization saves and activates a new snapshot, including identical content (which preserves the source date). Failures preserve previous versions. These checks do not prove completeness; legitimate corrections may be rejected. Cooperative in-memory and file locks limit local concurrency; they do not coordinate machines. Per-event copies are manual, supplemental, and available on Linux; they are neither restoration nor database backups.

### Migrations and tables

`repository.rs` runs pending migrations in an `IMMEDIATE` transaction, updating `PRAGMA user_version`; errors cause rollback. Version 11 is the highest supported version. Automatic downgrade is not guaranteed.

| Version / file in `app/native/core/src/f1/migrations/` | Effect |
|---|---|
| `001_initial.sql` | Creates `seasons`, identified by year. |
| `002_snapshots.sql` | Creates `f1_imports` and `f1_import_pages` for snapshots and original pages. |
| `003_restore_provenance.sql` | Adds `source_imported_at` to imports to preserve restoration provenance. |
| `004_saved_analyses.sql` | Creates `f1_saved_analyses`, revisioned pinned documents. |
| `005_saved_models.sql` | Creates `f1_saved_models`, revisioned reusable documents. |
| `006_model_v3.sql` | Creates a model revision index and establishes a v3 compatibility gate. |
| `007_default_models.sql` | Default-model policy gate; Rust creates defaults only in a new database, not to reverse deletions during upgrades. |
| `008_grouped_calculation.sql` | Gate for the team/driver accumulation profile; does not modify rows. |
| `009_snapshot_metadata.sql` | Creates metadata for names unique within a season. |
| `010_active_snapshot.sql` | Creates the active selection per season and initializes it with the highest existing ID. |
| `011_standings.sql` | Creates `f1_standings_pages`, the optional official standings of each snapshot, removed with it. |

`seasons` identifies years; `f1_imports` identifies snapshots and timestamps; `f1_import_pages` stores JSON by endpoint and offset; `f1_snapshot_metadata` stores labels without changing content; `f1_active_snapshots` points to the selected snapshot; `f1_standings_pages` stores the source's official standings when available; `f1_saved_analyses` and `f1_saved_models` store documents and revisions for optimistic concurrency control. These are not normalized driver or result tables: pages are projected during queries.

| Selection | Effect |
|---|---|
| Active | Used for exploration and initial model resolution; may be historical. Activation does not copy data. |
| Most recently stored | Highest ID; the reference for detecting synchronization regressions even when another snapshot is active. |
| Model `latest` | Resolves the local active snapshot when opened; the selection is then used for queries/facets until the host reports new data. |
| Legacy analysis `pinned` | Requires original revisions and a compatible transformation; no silent fallback. |

Restoring an earlier snapshot validates and copies its content into a new active snapshot; restoring the already active snapshot may perform no copy. Confirming its own automatic name without a custom name does not write metadata. Deleting an inactive snapshot removes its dependent analyses in the same transaction.

### IPC commands

The interface calls `invoke(name, arguments)` with camelCase argument names. The preload only forwards the call; the main process accepts it from the application window, checks the name against the lists in `rules.cts`, and either handles it (dialogs, zoom, fullscreen, links, restart) or passes it to the core, which validates the arguments in `api.rs`. No command reachable from the interface takes a file path. Errors reach the interface as plain string codes.

| Group and commands | Main parameters / purpose |
|---|---|
| `f1_remote_seasons`, `f1_local_seasons`, `f1_sync_status` | No user arguments: remote catalog, local seasons, and progress. |
| `f1_sync`, `f1_season_details`, `f1_snapshots` | `year`: import, read active events/results and official standings (`standings`, null when unavailable), or list history. |
| `f1_analysis_catalog`, `f1_analysis_snapshots`, `f1_analysis_pinned` | Read revision metadata, all active snapshots, or specific revisions, respectively. |
| `f1_analyses_list`, `f1_analysis_load/save/delete` | List or `id`; saving uses `document` and `expectedRevision`, deletion uses `id` and the expected revision. |
| `f1_models_list`, `f1_model_load/save/delete` | v2 store; `id`, `document`, `expectedRevision` as appropriate. |
| `f1_models_v3_list`, `f1_model_v3_load/save/delete`, `f1_models_restore_defaults` | v3 store reads v2/v3; same CRUD arguments. Restoring missing defaults takes no document and does not overwrite existing models; the current interface no longer calls it. |
| `f1_snapshot_rename/activate/dependents/delete` | `year` and `snapshotId`. Rename also receives `name`, and delete receives the `confirmed` list returned by the dependency check. |
| `f1_backup_database` | `restore` selects whether to export or restore the F1 database via a native file picker. |
| `f1_restore_snapshot`, `f1_copy_snapshot_events` | `year`, `id`; restore or create supplemental per-event projections, the latter Linux-only. |
| `f1_export_text` | `kind` (`csv`, `svg`, `png`), `content`, and an optional `manifest` for CSV. A native picker, opened in Downloads, selects the destination. |
| `reset_application`, `open_github`, `toggle_fullscreen` | No user arguments; UI-confirmed reset, fixed URL, and fullscreen toggle. |
| `update_status`, `update_check`, `update_download`, `update_install`, `reset_status` | No arguments: application updates and the result of the last reset. |
| `set_application_zoom` | Finite `factor` from 0.7 to 2.0; native zoom restricted to the main window. |

`CORE_COMMANDS` and `HOST_COMMANDS` in `app/electron/rules.cts` are the allowlist; `app/tests/shell.test.mjs` checks that it matches `api.rs` and covers everything the interface invokes. Backend restrictions and validation remain necessary; do not rely solely on the UI.

### Metrics and semantics

Points support sum, average, minimum, and maximum; missing participating values propagate null. Decimals are aggregated exactly, with averages rounded away from zero at ties and at least 12 decimal places or the source precision. Charts use numerical approximations; consult tables/CSV for exact values. Do not infer zeros or official standings.

Grid, finishing position, and position change (`grid - finishing position`) support average/minimum/maximum, not sum; grid zero is unknown, and either missing operand makes position change null. A positive change indicates positions gained, not an overtake count. Completed laps support sum/average/minimum/maximum and zero is valid. Count measures occurrences. Positions require session in the grain; race/sprint unification regroups occurrences, not an official event position. Accumulations require valid population and chronology; missing times/order may cause errors, and source data may be incomplete.

## Prerequisites and commands

Use Node compatible with both workspaces: `^22.22.2 || ^24.15.0 || >=26.0.0`. Install Rust/Cargo (1.88 or newer) and a C compiler; no WebKitGTK or other WebView development packages are needed. Check `node --version`, `npm --version`, `rustc --version`, and `cargo --version`. Direct dependencies and lockfiles are pinned; the repository does not pin a Rust toolchain. `npm ci --ignore-scripts` avoids dependency scripts, so Electron's binary is downloaded by a separate, explicit step; verify provenance and lockfiles.

```sh
cd packages
npm ci --ignore-scripts
npm run build
cd ../app
npm ci --ignore-scripts
node node_modules/electron/install.js
npm run build
npm run build:native
npm start
```

For interface work with hot reload, keep `npm run dev` running in one terminal and start the desktop shell against it in another with `npm run desktop:dev` (debug addon; restart it after Rust or shell changes). `npm run dist` builds the package for the current system into `app/release/`.

Vite resolves private packages from `packages/*/dist` and deduplicates React. Rebuild packages after changing them. `npm run dev` alone is only a web preview, not validation of IPC or desktop data access (see demo mode below).

### Browser demo mode

To work on the interface without the desktop shell or real data, run `cd app && npm run dev` and open:

- `http://127.0.0.1:1420/?demo` — two synthetic seasons already imported (one with two versions) and the default saved analyses;
- `http://127.0.0.1:1420/?demo=empty` — the first-run experience, with no local seasons.

Add `&lang=en` for English fictional names (teams, events and circuits).

Demo mode installs a simulated, in-memory IPC backend with deterministic synthetic data: drivers and teams are fictional, nothing touches disk or the network, and state resets on reload. Any year can be "imported" (it takes a few seconds). It is development-only and excluded from production builds. Details: [`app/src/dev/README.md`](../../app/src/dev/README.md). Demo mode does not validate native IPC, SQLite, the importer, or desktop behavior.

### Documentation screenshots

`docs/images/<locale>/` has the same screens in each language, always 1920×1080. To refresh all of
them after an interface change, build the packages and run from `app/`:

```sh
npm run screenshots               # every screen
npm run screenshots -- home data  # only some
```

The script uses the app's own Chromium, starts its own preview server and uses demo mode, so no
real data is involved. Use a Portuguese image only in Portuguese documents and an English one only
in English documents.

## Tests and resource limits

Run tests only in an appropriate environment, with isolated data and memory/time limits; do not use a personal database. `npm test` uses Node's default concurrency; the examples below explicitly run one test file at a time (`--test-concurrency=1`) and build packages first. App tests include Vite integration and read the compiled shell, so run `npm run build` in `app/` first. Never run the suites without a memory limit: compare DOM nodes with `assert.ok(a === b)`, because a failing `assert.equal` on two nodes makes Node print the whole page and can use all memory. On Linux with user systemd, run these examples separately from the repository root:

```sh
systemd-run --user --scope -p MemoryMax=3G -p MemorySwapMax=0 -p TasksMax=256 timeout 15m bash -c 'cd packages && export NODE_OPTIONS=--max-old-space-size=1536 && npm run build && node --test --test-concurrency=1 tests/*.test.mjs'
systemd-run --user --scope -p MemoryMax=3G -p MemorySwapMax=0 -p TasksMax=256 timeout 15m bash -c 'cd app && NODE_OPTIONS=--max-old-space-size=1536 node --experimental-strip-types --test --test-concurrency=1 tests/*.test.mjs'
systemd-run --user --scope -p MemoryMax=4G -p MemorySwapMax=0 -p TasksMax=256 timeout 30m bash -c 'cd app && CARGO_BUILD_JOBS=1 cargo test --manifest-path native/Cargo.toml --locked'
```

Recent UI suites include `packages/tests/ux-refactor.test.mjs` (ready-made analyses, chart styling and team colors, filter chips, plain-language errors, dimmed previous result), `app/tests/shell-routing.test.mjs` (hash routes, remembered language, Home summary), and `app/tests/demo-ipc.test.mjs` (the simulated demo backend).

Availability of cgroups/systemd varies. Suites do not replace native visual, accessibility, or performance testing. The `live_read_only_smoke` and `live_standings_match_the_reader` network tests are ignored by default and query the real source if explicitly run. Audit dependencies with `npm audit` in each workspace and a trusted Rust tool such as `cargo audit`; these commands require network access and do not prove complete security. Earlier execution records are historical, not a claim that this documentation revision was tested.

| Layer | What to check | Limitation |
|---|---|---|
| Unit and contracts | Validation, decimals, filters, versions, and conflicts in `packages/tests/`; Rust logic in module tests | Fixtures do not prove IPC or native presentation. |
| Integration | F1 adapter with synthetic readers, migrations/repository in a temporary database, workspace builds | Isolate data; do not assume network or real-data access. |
| UI | jsdom and application tests; visual inspection with simulated data | jsdom does not validate layout, screen readers, or real CSP. |
| Native desktop | Import, reopen offline, use/restore versions, export/cancel, tutorial, and reset in an isolated XDG profile | Use disposable data and separate directories; Linux partially tested, other platforms pending. |

### Checklist before making a version available

- [ ] Confirm version/channel and change notes without renaming declared versions outside a release decision.
- [ ] Run isolated tests, builds, and native validation for each announced platform; record scope and outstanding checks.
- [ ] Check migrations, upgrades, recovery, reset, and the absence of personal data in artifacts.
- [ ] Review dependencies, lockfiles, audits, licenses, notices, Jolpica attribution, and product SBOM.
- [ ] Check CSP, the command allowlist, export limits, accessibility, privacy, and source terms.
- [ ] Decide and validate packaging, signatures, and distribution; check artifacts and instructions only when they exist.
- [ ] Update release notes, limitations, and download links after actual publication; the [Releases](https://github.com/GustavoCarisRezende/racing-data-studio/releases) link alone does not prove publication.

## Reset

Confirming `reset_application` records the request and restarts the app. The cleanup happens on the next startup, before the database is opened and before Chromium opens its profile (which lives inside the configuration directory on Linux and Local AppData on Windows, so it is cleared too). On Linux, application data, configuration, cache, and state roots are affected; exports outside them are not removed. The operation is irreversible. The binary neither runs nor requires Python for this reset. The optional `scripts/reset-local-data.py` script is a separate Linux development tool: without `--yes`, it previews targets; see [details and path protection](DESKTOP_USABILITY.md).

A development run restarts the same way; keep `npm run dev` running so the new process finds Vite. Reset tests must use isolated XDG roots, never real data.

## Security, licensing, and limits

The renderer is sandboxed, without Node, with context isolation and a fixed command allowlist. It is served from `app://` with a CSP that allows only its own files, so it has no direct network access to Jolpica. Navigation, new windows and permissions are blocked; the two external links open in the system browser. Electron fuses disable `RunAsNode` and Node inspection and require the `asar` archive with integrity checks. Rust uses HTTPS with a fixed URL, pagination, and limits/retries; quotas are shared per IP and may change. A native picker selects export destinations; the frontend never supplies a path. Exports do not silently overwrite files and have size limits. See [package security](packages/SECURITY.md) and [analysis and export rules](ANALYSIS_RULES.md).

On Linux, Chromium's sandbox needs unprivileged user namespaces. Where the system blocks them (for example Ubuntu 24.04 with its default AppArmor policy), the AppImage launcher adds `--no-sandbox` so the app still opens. The app loads only its own local files, but this removes one layer of protection; a `.deb` with an AppArmor profile would be the way to keep it.

In the UI, snapshots are called **versions** (the one in use is the active snapshot) and reusable models are called **saved analyses**; code, IPC commands, and the database keep the original names.

The app is under the [PolyForm Noncommercial License](../../LICENSE), [commercial use needs a contract](../../COMMERCIAL.md), and `packages/` is [Apache-2.0](../../packages/LICENSE); [Jolpica F1](https://github.com/jolpica/jolpica-f1) data has its own terms, including CC BY-NC-SA 4.0 and noncommercial use. Check current licensing, attribution, and terms before distribution. This is neither legal advice nor Formula 1 affiliation.
