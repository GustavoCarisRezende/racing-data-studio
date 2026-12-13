# Open testing and contributions

The open beta invites the community to test the application and report problems. In [Releases](https://github.com/GustavoCarisRezende/racing-data-studio/releases), open the beta pre-release when available and find the downloads under **Assets**.

- **Windows x64** — download and run the `*-setup.exe` installer. It has no Microsoft certificate, so Windows may show a SmartScreen warning; download it only from the project's Releases page.
- **Linux x64** — download the `.AppImage`, make it executable in the file properties or with `chmod +x`, and open it. The `.tar.gz` contains the same AppImage and instructions. See the [Linux guide](LINUX_TEST_BUILD.md).

There is no macOS installer. If there is no suitable file for your system, running from source requires development tools: clone `https://github.com/GustavoCarisRezende/racing-data-studio.git` with Git, enter `racing-data-studio`, and follow the [development prerequisites and commands](DEVELOPMENT.md#prerequisites-and-commands). No account is needed to use the application; a GitHub account is needed to open an issue. The browser preview does not replace the desktop application.

## First use

For complete instructions, examples and troubleshooting, see the [user guide](USER_GUIDE.md).

1. Open the desktop application. The first-run tutorial is optional: select **Skip tutorial** to leave. To see it again, open the hamburger menu to the right of the language selector and select **How to use the app**. Change the language in the header; the choice is remembered.
2. Enter **Formula 1**. On **Home**, use **Import season <year>**, or open **Data**, choose a season and select **Import**; wait for completion. Internet access is required. If the catalog fails, the alternative year list does not guarantee availability at the source.
3. In **Events**, choose a season and event to see available results; **Analyze this event** opens it in Analyses. Future events or incomplete sources may have no results.
4. In **Analyses**, start from a ready-made analysis, then try the filter chips, chart types and **Settings**. **Save** keeps reusable analyses; **Export** saves charts as PNG/SVG or the complete table as CSV. Check notices and the data source before interpreting results.
5. In **Data**, choose a season to see its saved versions: use an earlier version of a season or restore it as a new copy. Analyses use the versions in use. Older saved analyses can be linked to specific versions; before deleting a version, the confirmation lists the linked analyses that will also be deleted if you proceed.

A successful update creates a new version and starts using it even when content is identical. Importing and updating require a network; exploring imported data is local. Home shows the official standings published by the source; points and cumulative values in Analyses are exploratory, not official standings. Source data can be incomplete even when an import finishes successfully.

## Coming from 0.0.2

0.0.3 is built with Electron instead of Tauri. Your seasons, versions and saved analyses are the same: the data format did not change. Language, zoom, the tutorial record, panel state and automatic download go back to their defaults once. On Windows the previous installation is replaced. The download is much larger, because the app now ships its own browser engine.

Editing a chart no longer asks before discarding: whatever you do not save is lost when you open another analysis, leave the category or close the app.

## Coming from 0.0.1

On first launch, 0.0.2 upgrades your saved data. After that, 0.0.1 no longer starts with it. Before upgrading, the app keeps a copy of the old data by itself, if there is enough disk space; making your own backup in 0.0.1 as well is still a good idea. Backups made in 0.0.1 can be restored in 0.0.2, but not the other way around.

Seasons you already have show the sum of results until you update them once.

**Going back to 0.0.1.** The copy is a picture of your data at the moment of the upgrade, so anything you did in 0.0.2 stays behind:

1. Close the app and open its `categories` data folder: `~/.local/share/org.racingdatastudio.app/categories` on Linux, `%APPDATA%\org.racingdatastudio.app\categories` on Windows.
2. Move `f1.sqlite` to another folder, so you can return to 0.0.2 later.
3. Rename `f1-before-update-v10.sqlite` to `f1.sqlite` and open 0.0.1. If that copy does not exist, open 0.0.1 without any `f1.sqlite` and restore a ZIP backup made in 0.0.1.

0.0.1 will keep offering the update. **Restore Default Settings** also deletes the copy. Once you are happy with 0.0.2, you may delete `f1-before-update-v10.sqlite` to free space.

## Local data and reset

Season versions remain in the same local database and are not independent external copies. On Linux the database is normally at `~/.local/share/org.racingdatastudio.app/categories/f1.sqlite` or under `$XDG_DATA_HOME/org.racingdatastudio.app`. Per-event copies are supplemental and do not restore the database.

In **Data → Backup**, use **Create backup** to save an external ZIP copy of your Formula 1 seasons, versions and saved analyses. **Restore backup** replaces the category's local database after confirmation. Keep the ZIP outside the app's data directory and check the data provider's terms before redistributing it.

The menu's **Restore Default Settings** option asks for confirmation and restarts the application; it permanently deletes local data, versions, saved analyses, preferences and the copy kept before the upgrade. Canceling deletes nothing. Exports elsewhere are not deleted. For technical details and development differences, see [usability and reset](DESKTOP_USABILITY.md).

## Contribute without programming

1. Search [existing issues](https://github.com/GustavoCarisRezende/racing-data-studio/issues) to avoid duplicates; add useful information to a related issue if one exists.
2. Copy the relevant parts of the [contribution template](models/CONTRIBUTION_TEMPLATE.md).
3. Open a [new issue](https://github.com/GustavoCarisRezende/racing-data-studio/issues/new), give it a clear title and paste the information. You may suggest an appropriate label without assuming it exists.
4. Report one problem per issue when possible. Include version, system and reproducible steps; screenshots or logs help, but remove personal data, private paths and sensitive information. **Do not submit your database or personal data.**

Suggestions and fixes are welcome, but acceptance and response times are not guaranteed. By contributing you accept the [contribution terms](../../CONTRIBUTING.md). The app is under the [PolyForm Noncommercial License](../../LICENSE), [commercial use needs a contract](../../COMMERCIAL.md), and `packages/` is [Apache-2.0](../../packages/LICENSE); [Jolpica F1](https://github.com/jolpica/jolpica-f1) data has its own terms, including CC BY-NC-SA 4.0 and non-commercial use. Check current terms before redistributing data.
