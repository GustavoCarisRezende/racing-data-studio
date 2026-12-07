# User guide — Racing Data Studio

This guide explains how to use the desktop application. Data comes from an external
source and may be incomplete. Home shows the source's official standings when available;
analyses are exploratory and **not official standings**.
See the [testing and contribution guide](BETA.md) for installation.

> Screenshots use synthetic data: drivers, teams and results are fictional.

## Contents

1. [Getting around](#getting-around)
2. [Home](#home)
3. [Data: import seasons and manage versions](#data-import-seasons-and-manage-versions)
4. [Events](#events)
5. [Analyses](#analyses)
6. [Reading the numbers](#reading-the-numbers)
7. [Saving and exporting](#saving-and-exporting)
8. [Quick recipes](#quick-recipes)
9. [Local data, backup, reset and privacy](#local-data-backup-reset-and-privacy)
10. [Troubleshooting](#troubleshooting)

## Getting around

1. Open the app and choose **Formula 1** (the only working category for now). Return to
   the category list with **← Categories**.
2. Formula 1 has four sections: **Home**, **Analyses**, **Events** and **Data**.
   Switching sections keeps an open analysis as it is.
3. Choose **Português (Brasil)** or **English (US)** in the header. The choice is remembered
   the next time you open the app.
4. The app remembers where you are: the browser/mouse **Back** and **Forward** buttons move
   between screens. If you leave Formula 1 with unsaved changes in an analysis, the app asks
   before discarding them.
5. The optional tutorial (14 short steps) appears on first use. Use **Skip tutorial** to
   leave it; reopen it from the header menu (three lines, next to the language) with
   **How to use the app**.

Shortcuts: on the category list `Ctrl+K`/`⌘K` focuses search and `Esc` leaves it; in the
section tabs use the arrow keys, `Home` and `End`; on desktop `F11` toggles fullscreen.

**Zoom.** `Ctrl +`/`Ctrl =`, `Ctrl −` and `Ctrl 0` (or `⌘` on macOS) increase, decrease or
reset interface zoom between 70% and 200%; the level is remembered. **Fit to window** in the
header menu picks a readable scale between 85% and 100% once; long content may still scroll.
Zoom changes only the presentation, never your data.

## Home

On first use, Home shows a single card: **Import season <previous year>** downloads that
season with one click, and **Choose another season** opens **Data**. Nothing is downloaded
until you click.

After you import, Home shows one season at a time:

![Home](../images/en-US/home.png)

- **Standings**, on the left: the full **Drivers** or **Teams** table (**Teams** from 1958, when that championship began). Change the season with
  the selector next to the title; the rest of the screen follows. The table is the **official
  standings** published by the source, downloaded with the season. Versions imported before
  this feature show the sum of the results, with a note and the button **Update to get the
  official standings**.
- **Start an analysis**: the ready-made analyses, opened in **Analyses** for that season.
- **Latest race**, with the top ten and their points, and **Next race**, with the days left and
  the weekend schedule in your computer's time. Once the season is over, the second card shows
  the titles and highlights: most wins, podiums and starts from 1st (as in the image above).
- **Race by race winners**: click a round to open that event in **Events**.
- For the current season, **Update**, above the table, fetches new results.

## Data: import seasons and manage versions

![Data](../images/en-US/data.png)

### Import or update a season

1. Open **Data**. Your seasons are on the left; the chosen one appears on the right, with
   **Update season** and its saved versions.
2. To add another, use **Import another season**: choose a year in the searchable list (tick
   **Only seasons not imported yet** to hide years you already have) and click **Import**. The
   app downloads the calendar, race and sprint results and the official standings from Jolpica
   F1. Progress is shown by stage; wait for it to finish.

Internet access is needed only to import or update; everything else works offline. If the
online season list cannot be reached, the app shows a local list of years, which does not
guarantee that the source has data for them. Current or future seasons may have a calendar
without results yet: update later. If an import fails, your existing data is kept; open
**Technical details** to see the error. An update that seems to remove earlier data may be
rejected, even if the source made a legitimate correction.

### Versions of a season

Each successful import or update saves a new **version** of the season and starts using it,
even when nothing changed. Older versions are kept so you can go back. **Saved versions**
lists those of the chosen season, newest first; the one marked **In use** feeds Events, Home and new analyses.

| Action | What it does |
|---|---|
| **Use this version** | Switches to that version without copying anything. |
| **More → Rename** | Changes only the displayed name (up to 80 characters, unique within the season, case-insensitive). Automatic names such as “Version #3” are reserved. |
| **More → Restore as a new copy** | Checks the older version, copies it as a new version and puts it in use. All versions are kept. |
| **More → Save per-event copies (Linux)** | Only on Linux: writes extra per-event files under `categories/f1/events/<year>-<round>/`. They are not a backup and cannot be restored by the app. |
| **Delete** (bin icon) | After confirmation, permanently removes a version. The version in use cannot be deleted. If older saved analyses depend on that version, the confirmation lists them and they are deleted too; if the list changes, the app asks again. |

The local save time and the source date (shown in UTC) mean different things. Event dates
are shown as provided, without time-zone conversion; only **Next race**, on Home, uses your
computer's time.

After each operation in **Data**, a dialog says whether it worked (green) or not (red).

### Backup and data source

**Backup → Create backup** saves one ZIP file with all your F1 seasons, versions and saved
analyses (suggested name `rds-F1_YYYYMMDDhhmm.zip`, opened in Documents when available).
**Restore backup** accepts that ZIP (or a `.sqlite` file from inside one), checks it and, after
confirmation, **replaces** all current F1 data. Preferences, exported files and per-event
copies are not included. The **Data source** card shows the source, its license and terms.

## Events

![Events](../images/en-US/events.png)

Choose an imported season (the version in use) and search events by name, circuit or round.
Select an event to see position, driver, team, points and status as reported; missing values
appear as a dash. Switch between **Race** and **Sprint** when sprint results exist.
**Analyze this event** opens a chart of points per driver for that event in **Analyses**.

An event marked **Pending** is future or has no results in your copy; this does not tell you
whether the source has published them. A notice about possibly missing results can be
dismissed and may reappear when the data changes.

## Analyses

![Championship battle](../images/en-US/analysis.png)

The chart comes first. Above it are the analysis title and the actions:
**Saved analyses**, **Save**, **Export** and **Settings** (shows or hides the settings panel on
the right, which starts hidden; the app remembers if you leave it open). Click the title (or the pencil) to rename; a **Changes not yet saved** badge appears
when something differs from the saved version.

### Start from a ready-made analysis

The **Analyses** gallery (you can collapse it) offers: Championship battle, Driver ranking,
Team ranking, Points per round, Grid vs gains, Positions gained, Share of points, Points
table, Points by driver and team, and Cumulative in bars. They are fixed: you can adjust one and
save your own copy, but not change or delete the originals. Choosing one keeps the selected seasons and resets the other filters; if you have
unsaved changes, the app asks first. When you open Analyses on your own for the first time after
starting the app, **Championship battle** appears; if your data cannot support it (for example, session times are missing), the
app quietly starts from the default view instead.

Analyses you save appear in the same gallery with a star (★): one click opens them. To delete
one, use **Saved analyses**.

### Filters

Filters are chips: **Season**, **Drivers**, **Teams**, **Rounds** and **Sessions**. Click a chip
to open it, search and tick values; the chip shows what is selected. **All · no restriction**
removes that filter. **More filters** opens a dialog for other fields and conditions (text,
range, missing/present). Different filters combine with AND, values within one filter with OR.
**Clear filters** removes your filters but keeps the selected seasons.

Up to 20 seasons can be selected. Filter lists show up to 1,000 values and 200 can be ticked.

### Chart type and settings

Choose **Line**, **Bar**, **Table**, **Pie** or **Scatter** above the chart. The **Settings** panel
is grouped as:

- **What to show** — X axis/rows, measure (including **Championship points (cumulative)**),
  one series per, and extra breakdowns.
- **Calculation** — how to combine values (sum, average, minimum, maximum) and, where
  possible, **Accumulate along the X axis** (running total).
- **Comparison** — **Compare seasons** keeps each season as its own series; the same round
  number in two seasons may be a different event.
- **Appearance** — combine race and sprint per event (only when both sessions are selected),
  one legend entry per item, and **Use team colors**.

Table-specific options (columns, sorting, **Regroup table**) and pie options (order, legend,
labels, group small slices into “Other”) appear in the panel when relevant.

While new results load, the previous chart stays visible, dimmed, with **Updating…**. If a
combination does not work, the message explains why in plain language and usually offers one
button to fix it: remove the incompatible filter, **Show as table**, **Turn off the running
total** or **Start a new analysis**.

### Reading charts

- Lines and bars use approximate team colors (teammates are told apart by dashed or dotted
  lines); other series use a fixed palette.
- Hovering a line chart lists every series at that round, best first. The legend is also
  ordered by value; clicking legend items filters series (in rankings, the legend lists the
  ranked drivers or teams). The active items are highlighted, and legend clicks alone do not
  count as unsaved changes.
- In rankings with more than one season, each driver or team keeps its color: the most recent
  season is shown in full color and the others look faded (example below).
- **Grid vs gains** shows each driver by name: further right means a better start; above the zero
  line they gain places until the finish, below it they lose them.
- The **?** button, at the top right of the chart, holds notes about the data.
- Above the chart, tags say what each axis and the colors represent (for example
  **X axis: Round · Y axis: Points · Colors: Driver**); the legend has a heading and the
  exported image repeats this information in its header.
- Position measures (starting or finish position) are drawn with P1 at the top.
- Bars over drivers or teams become a sorted horizontal ranking with value labels.
- Long axes (more than 30 categories) can be zoomed on screen.
- Values shared by every series (for example the season when only one is selected) are left
  out of the labels.

![Driver ranking across two seasons](../images/en-US/ranking.png)

## Reading the numbers

| Measure | Meaning |
|---|---|
| **Points** | Sum, average, minimum or maximum of reported points. |
| **Championship points (cumulative)** | Points added up event by event in calendar order. Round and session filters only hide points: earlier events still count. Requires clear session dates and times. |
| **Starting position** / **Finish position** | Average, minimum or maximum per session; grid 0 counts as unknown. Not a championship position. |
| **Positions gained** | Starting minus finishing position; positive means places gained, not the number of overtakes. |
| **Completed laps** | Sum, average, minimum or maximum; zero laps is valid. |
| **Result occurrences** | How many results are included, not points. |

- Results and running totals **are not official standings**: penalties, dropped scores and
  historical rules are not necessarily applied.
- Missing values are not zero, and lines do not connect gaps.
- Charts use rounded numbers; the **Table** and CSV show exact values.
- A query can return at most 5,000 grouped rows; if there is too much data, select fewer
  seasons, drivers or teams. Results are never silently sampled.
- **Data source and versions**, below the chart, lists the source and which season versions
  were used.

## Saving and exporting

**Saved analyses** lists the analyses you saved; click a card to open it, use the bin
to delete it (with confirmation), or start a **New blank analysis**. **More options** refreshes
the list.

**Save** asks whether to update the open analysis or save a new one (names up to 30
characters), and whether to **Remember filters** and **Remember selected seasons**. A saved
analysis stores settings, not data: it opens with the season versions currently in use. If
another change conflicts, the app reports it instead of overwriting.

**Export** (the save dialog opens in your Downloads folder):

- **Charts** — PNG (default) or SVG, with a **Light** (default, for documents and slides),
  **Dark** or **Transparent** background. The image includes the title, a line summarizing the
  filters, the legend and a footer with the data source and license (CC BY-NC-SA 4.0).
- **Table** — a CSV with every filtered row in order and the visible columns, not only the
  current page. Optionally also save a details file (JSON) recording filters, data versions
  and sources. Text that could be read as a spreadsheet formula is protected.

You choose the destination in the system dialog; cancelling saves nothing, and existing files
are not replaced. Check the data license before sharing.

## Quick recipes

1. **See a race:** **Data** → import the year → **Events** → choose the event → switch
   Race/Sprint.
2. **Follow the championship:** **Analyses** → **Championship battle** → use the **Drivers**
   chip to focus on a few drivers.
3. **Compare two seasons:** import both → tick them in the **Season** chip (or **Settings →
   Comparison → Compare seasons**) → choose a measure.
4. **Analyze one event:** **Events** → choose the event → **Analyze this event**.
5. **Go back to older data:** **Data** → choose the season → **Use this version**; reopen the analysis
   to use it.
6. **Share a chart:** adjust it → **Save** → **Export** → PNG, light background.

## Local data, backup, reset and privacy

Seasons, versions and saved analyses stay on this device; the network is used only to fetch
the season list and when you import or update. On Linux the database is normally
`~/.local/share/org.racingdatastudio.app/categories/f1.sqlite` (or under
`$XDG_DATA_HOME/org.racingdatastudio.app`); on Windows it is under
`%APPDATA%\org.racingdatastudio.app`. Use **Data → Backup** to keep a copy elsewhere.

**Restore Default Settings**, in the header menu, restarts the app and **permanently deletes**
all its local data: seasons, versions, saved analyses, preferences, per-event copies and
the copy kept before an upgrade.
Files you exported elsewhere are kept. See
[reset details](DESKTOP_USABILITY.md#native-reset-and-linux-development-cleanup).

Jolpica data has [its own terms](https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md),
including attribution, CC BY-NC-SA 4.0 and non-commercial use. When reporting problems, do not
send personal databases or sensitive data; anonymize screenshots and logs.

## Troubleshooting

**App updates.** On supported installations, the app checks for updates by itself shortly after
opening and every six hours, and shows a notice when there is one. You can also open the header
menu → **Check for updates**, and tick **Download updates automatically** there.
Installing still requires **Install and restart** and confirmation; save your work and let
imports finish first. Updates keep imported data and saved analyses. Unsigned local builds
and MSI installations do not update themselves; see [release and updater status](RELEASING.md).

| Situation | What to try |
|---|---|
| Season list unavailable | Check the connection and try later; the local year list does not guarantee data exists. |
| Import failed | Open **Technical details**, wait and retry. Your versions are kept. |
| No results | Import the season in **Data**; future or incomplete events may only have a calendar. |
| “Too much data” | Select fewer seasons, drivers or teams, or use **Show as table**. |
| Running total unavailable | Some sessions lack clear dates/times; use **Turn off the running total** or another measure. |
| Pie cannot be drawn | Pie needs non-negative values with a positive total; use bars or the table. |
| Analysis data no longer available | Its season version was removed or replaced; use **Start a new analysis**. |
| Export failed | Check write permission and choose a name that does not exist yet; retry. |

To contribute, search existing reports and use the
[issue template](models/CONTRIBUTION_TEMPLATE.md); see also the
[testing guide](BETA.md#contribute-without-programming).
