# Desktop usability, season versions and reset

## Current behavior

The optional tutorial, season versions (called snapshots in code), native reset, and development recovery are available. In the interface, snapshots are **versions**, the active snapshot is the version **in use**, and models are **saved analyses**. The validations described below have their own scope and date; they do not constitute full validation of every platform.

## Interface

### Short desktop windows

With at least 900 effective CSS pixels of width and about 850 pixels or less of
usable height normalized to 100% page zoom, the category title is shown at the
center of the application header.
The content keeps its semantic heading for screen readers, without displaying a
second title. Taller windows keep the original title in the content.

This uses available viewport dimensions, not physical monitor resolution:
desktop scaling and window decorations affect the usable area. Reducing page
zoom does not turn compact mode off merely because CSS viewport height increases.
Actual window resizing still updates the layout. In compact mode,
the header and navigation spacing are reduced and the empty description spacer is
removed. The Analyses chart height adapts between 260 and 560 pixels (300 to 620
pixels otherwise). Controls retain their normal
size; long settings, tables, and legends remain reachable through normal scrolling.
Narrow/mobile layouts retain their stacked flow rather than clipping content.

### Interface zoom and fit to window

Desktop zoom uses the native WebView, not a CSS transform. **Ctrl +** (or **Ctrl =**)
increases zoom, **Ctrl −** decreases it, and **Ctrl 0** restores 100%; **⌘** works
on macOS. The header menu shows the current percentage with zoom/reset controls.
Manual levels range from 70% to 200%. The applied level is saved locally and
restored on startup; blocked storage does not prevent changing zoom in the session.

**Fit to window** is an explicit menu action. It checks the main visualization
(including its legend), or the current content if no visualization is present.
It measures actual layout at 100%, 95%, 90%, and 85%, stopping at the first fit
or retaining the best readable layout. This accounts for responsive breakpoints;
it does not repeatedly shrink the entire document to eliminate every scrollbar.
Long tables, legends, or settings may still require scrolling.

The chosen scale is retained, but fit mode does not keep running after resizing.
Use the action again if needed. Zoom does not change filters, models, or imported
data. Native errors leave the previous level intact when possible; preference
errors are reported separately. Native zoom controls are disabled in web previews.
The `set_application_zoom` IPC command is restricted to the main window and
validates a finite factor between 0.7 and 2.0; no unrestricted WebView permission
is granted to frontend code.

### First-use tutorial

On first use, an optional 14-step tutorial walks through: welcome, category choice, Home, the Data tab, importing in Data, the Events tab, Events, the Analyses tab, ready-made analyses, filters, chart type, settings, save and export, and finish. Popups point to controls while the rest of the screen is dimmed. “Skip tutorial” ends the guide; completion or dismissal is saved locally (with tutorial version 2), separately from saved analyses. People who completed the earlier 26-step tour see the new one once.

**How to use the app**, in the hamburger menu to the right of the language selector, restarts the guide. Unsaved changes require confirmation before restarting. When seasons are already imported, no new import is required. Without data, the guide suggests importing a season: import requires an explicit action, and the guide advances only after success. A failure allows retrying or leaving. In a browser or when controls are unavailable, the guide provides explanations without running native operations.

Text follows the selected language, which is remembered between launches. Keyboard navigation can access popup controls, focus the highlighted feature, and exit with Escape. The guide does not automatically change saved analyses, filters, or versions. The reset script also removes the local tutorial completion/dismissal flag.

- Formula 1 has four sections — Home, Analyses, Events and Data — that share the same width, typography and tab position. The location is kept in the URL hash (for example `#/f1/analysis`), so browser/mouse back and forward work. Switching sections keeps the open analysis; leaving the category with unsaved analysis changes asks for confirmation.
- Year search is inside the searchable season list in **Data** and filters the already loaded catalog, without network calls on each keystroke. The trigger identifies the confirmed year; typing does not automatically confirm another season. “Only seasons not imported yet” combines search with years that have no local version. Import remains disabled if the selection is invalid or the local catalog cannot be checked. Arrow keys scroll to the active option; Enter or a click confirms and returns focus to the trigger. Escape, Tab, and clicking outside close the list without confirming another year.
- **Data** shows imported seasons and **Import another season** on the left, and the chosen season on the right, with **Update season** and its saved versions. Backup and data source sit below. Every operation ends with a success (green) or failure (red) dialog; during the tour, imports report inline instead. On first run, Home offers a one-click import of the previous season.
- Home and Events use the full height of the window. Home lists race winners in four rows on wide screens and shows each winner's team in windows at least 1260 pixels tall.
- “About the project” summarizes purpose, first steps, data/privacy, contributions of new categories, and licenses in Portuguese and English. New categories require implementing and registering a module; the interface does not install them automatically.

## Season versions (snapshots)

### Result fields in the Sandbox

Race and sprint results preserved in snapshots also provide starting position, classified finishing position, and completed laps. Position change is calculated as starting minus finishing position: positive means net positions gained, not an overtake count.

A reported starting position of zero is not valid for this comparison; analytical starting position and position change are unknown in that case. Missing values remain null; zero completed laps is valid. Original JSON is preserved, and no new endpoints are needed. Positions refer to each session, not championship standings. Positions and position change support average, minimum, and maximum, without sum or accumulation. Laps also support sum. When race and sprint are unified, aggregations use original occurrences from both sessions; they do not represent a single event position. For positions, prefer tables, lines, bars, or scatter plots: pie slices of averages are not parts of a whole.

SQLite remains authoritative. Migration 9 adds a separate display-name table; it does not recreate the page table or rewrite existing documents. Migration 10 records each season's active snapshot and initially selects the highest-ID version. “Use this version” changes this selection without copying data; the “In use” marker does not depend on list order. Current queries use this selection; pinned references keep using their original IDs.

Every successful synchronization creates and activates a new version, even when pages are identical. In that case, the source date is preserved. Checks against data reduction still compare against the most recently stored version, not a user-activated historical version.

- Names are trimmed, limited to 80 characters, and reject control characters. The comparison key ignores case and some Unicode variants; it is not full canonical Unicode normalization.
- Uniqueness applies within a season. Automatic names `Snapshot #<id>` (shown as “Version #<id>”) are reserved to avoid visual collisions. Confirming its own unchanged automatic name does not write metadata.
- Actions appear to the right of the name: **Use this version** (hidden for the version in use), a **More** menu with **Rename**, **Restore as a new copy** and, only on Linux, **Save per-event copies (Linux)**, and a bin icon for Delete, last, with an accessible label. The record occupies one horizontal row on wide screens and can wrap on smaller screens. Deletion requires modal confirmation.
- The version in use is protected. When deleting an inactive snapshot, the confirmation lists any legacy analyses that will be deleted with it.
- The app checks the confirmed list and deletes those analyses, pages and the snapshot in the same write transaction.
- Renaming does not change IDs or filenames. Deletion does not remove already published per-event copies; these copies are not full database copies.
- If the list of linked analyses changes, the deletion dialog asks again. Other errors open the failure dialog; name conflicts also appear beside the edit field.

## Window and links

The **Saved analyses** panel opens an analysis when its card is clicked and can delete current records and legacy analyses, using optimistic revisions to avoid deleting a version changed by another operation. “New blank analysis” starts an unlinked configuration; unsaved changes require confirmation. The name is edited directly in the title at the top of the Analyses screen (or via the pencil icon) and persisted on save; an “unsaved changes” badge appears beside it. There are no separate View/Edit modes: **Settings** shows or hides the settings panel.

System-operation timestamps are displayed in the user's local time zone without changing stored UTC values. Event dates and analytical data dates are not converted; the exception is **Next race** on Home, which shows the schedule in the computer's time zone. Dialogs place Cancel first and Confirm last.

The Tauri window starts maximized, not fullscreen. F11 toggles full fullscreen and restores previous maximization. Concurrent calls and automatic key repeat do not cause overlapping toggles.

GitHub opens through a native command restricted to the `main` window, with no URL or path parameter. The URL is fixed. The web preview uses normal browser opening and receives no native permissions.

## Verification

The checks below are dated records from before the current four-section layout; they refer to the tab and snapshot names of that time.

Interaction tests should compare DOM node identity using boolean expressions so assertion diagnostics do not try to print entire jsdom trees. An incorrect assertion about the selector's parent reached the 3 GB limit; after correction, the focused suite passed with a peak of approximately 166 MB. New validations should use serial execution, a heap limit, and cgroup memory, swap, and time limits.

- Rust tests cover preservation of pages, analyses, and models in migration 9; names/conflicts; deletion protections; persistence after reopening; and page rollback after an injected failure in snapshot DELETE.
- A Chromium preview with synthetic IPC/data checked tab position, local search without extra requests, deletion protections/confirmation, renaming with preserved ID, and localized errors beside controls.
- The native Linux app, using isolated data in `/tmp/opencode`, was checked for initial maximization, entering/leaving fullscreen with F11, and activating the footer link. The test environment replaced the browser launcher to capture the correct URL without opening an external page.
- The native test used XWayland. Windows, macOS, the real external browser, and full native Wayland operation still need verification.

Automated checks use isolated data. Separately, at the user's explicit request, local application data was deleted to restart development testing.

## Native reset and Linux development cleanup

The hamburger menu also offers **Restore Default Settings**, in red after a separator. On desktop, it opens a permanent-deletion warning; opening or canceling the warning does not clear data. Confirmation prepares cleanup and application restart. Cancel receives initial focus for safety; it comes first, before the solid Confirm button.

The build does not run the Python script: it uses an equivalent native implementation and does not require Python. Cleanup runs on startup before opening the database and WebView; it includes local storage recording tutorial completion. Exports saved outside application directories are not deleted. The option is unavailable in a browser.

The native flow was checked on Linux/XWayland with isolated XDG directories: actual IPC confirmation, shutdown/reopening, removal of test files from data/configuration/cache/state, a database reset without imports, and a return to welcome screens. Neighboring files outside application roots were preserved. This test did not use real user data; restart has not yet been checked on Windows or macOS.

In development, the CLI may stop Vite when restarting the app. The reopened process after reset therefore uses a local interface copy from `app/dist`, through Tauri's internal protocol, without depending on `127.0.0.1:1420`. The development command generates this copy before starting Vite. The copy is validated before reset is accepted; if it is missing or invalid, the operation is refused without deleting data. Normal development startup still uses Vite/HMR; to return to HMR after reset, close the recovery instance and run the development command again.

With the application closed, run the optional Linux script from the repository root:

```sh
python3 -B scripts/reset-local-data.py         # preview; does not delete
python3 -B scripts/reset-local-data.py --yes   # permanent deletion
python3 -B -m unittest discover -s scripts/tests -v
```

The script removes only `org.racingdatastudio.app` directories under `XDG_DATA_HOME`, `XDG_CONFIG_HOME`, `XDG_CACHE_HOME`, and `XDG_STATE_HOME` (or their defaults under the user's home directory). This includes the SQLite database, season versions (snapshots), saved analyses (models), preferences, per-event copies, and WebView storage. It neither clears other applications nor changes source code. It rejects symbolic target directories and execution while it detects the native process running. It is not imported by the frontend or included in build resources; it is for development only.
