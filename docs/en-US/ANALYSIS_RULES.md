# How Analyses calculates and draws

For contributors: the rules behind the Analyses screen that are not obvious from the interface.
For everyday use, see the [user guide](USER_GUIDE.md#analyses).

## Points and other measures

- Points support sum, average, minimum and maximum. A missing value makes the whole group missing;
  it never becomes zero or a partial average.
- Decimals are exact in queries, tables and CSV. Averages round half away from zero, keeping at
  least 12 decimal places or the source precision. Charts use approximate numbers.
- No result is an official standing. Official standings appear only on Home.

## Cumulative points

- A driver who misses a past session keeps the previous total, provided other drivers have results
  in that session and the stored pages passed validation.
- Nothing is filled before a driver's first result, in future events, in sessions without any
  result, or when points are explicitly missing. A partial list published by the source with
  consistent totals cannot be told apart from a real absence.
- The by-team profile does not fill absences, because the team of a missing result is unknown.

## Race and sprint together

**Settings → Appearance → Combine race and sprint per event** works only while both sessions are
selected. It never adds running totals together. Example: with 8 earlier points, 2 in the sprint and
18 in the race, the event shows 20 points and the running total shows 28.

The generic contract is `capabilities.eventUnification` in the descriptor and `unifyEvents` in the
query. The packages know nothing about F1 sessions.

## Legends and colors

- Clicking the legend filters by ID, never by displayed name, and keeps seasons and sessions. It does not count as a change to the saved analysis. Up to 1,000 items are listed.
- Colors and line styles stay the same while filtering, on screen and in exports.
- **One legend entry per item** joins the seasons of a driver or team into one entry
  (`visualization.unifyLegends`; absent means on). It changes only the legend.
- In rankings split only by season, colors identify the driver or team. The most recent season uses
  the full color and the others are faded.

## Tables

- Columns sort in click order; each header cycles through ascending, descending and unsorted.
  Missing values come last.
- Visual grouping only organizes rows: it does not add anything up. The grouped column must stay
  visible, and its heading can repeat on the next page.
- **Regroup table** runs a new query with another grouping. It removes running totals, turns display
  filters into input filters and discards the previous columns and sorting.
- `table.version: 1` is upgraded to `2` only when a second sort or a grouping is used. App versions
  that do not know version 2 cannot list those saved analyses.
- Round names come from the calendar of the same season. If one round number means different events
  in the selected seasons, only the number is shown.

## Pie charts

- Negative values are rejected and missing ones are left out and counted.
- **Other** adds up the slices strictly below the chosen limit and always comes last. With averages
  or distinct counts it is a sum of slices, not a recalculated average or count.
- Options live in `visualization.pie`, version 1. Opening an older analysis does not add them.

## Export

- Tables become a CSV with every row, plus an optional details file (`<name>.manifest.json`) with
  filters, data versions and sources. Review it before sharing: it shows exactly what you selected. Text that a spreadsheet could run as a formula is protected.
- Charts become PNG or SVG, 1200 pixels wide: title, filters, what each axis and color means, legend,
  source and license, on a light, dark or transparent background. The SVG is flat, without nested
  documents or CSS, so simple viewers can draw it.
- The frontend never supplies a path. The native dialog opens in Downloads, existing files are never
  replaced, CSV is limited to 16 MiB and images to 8 MiB.
