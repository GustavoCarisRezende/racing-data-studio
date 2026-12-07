# Racing Data Studio

> [!WARNING]
> **Open beta:** Help test Racing Data Studio and polish the final details. Contributions are welcome: read the [testing guide](docs/en-US/BETA.md) and [report an issue or suggest an improvement](https://github.com/GustavoCarisRezende/racing-data-studio/issues/new) using the [contribution template](docs/en-US/models/CONTRIBUTION_TEMPLATE.md).

🇧🇷 [Leia a documentação em Português (Brasil)](docs/pt-BR/README.md)

A free, source-available, **local-first** desktop application for exploring motorsport data without writing SQL. Formula 1 is the only functional category; analyses are exploratory, **not official standings**.

## What you can do

- Import seasons from Jolpica with one click and get a **Home** summary: the source's official driver and team standings, the latest and next races, and every winner of the season.
- Browse each season's **Events**, with race and sprint results, and open any event in an analysis.
- In **Analyses**, start from ready-made analyses (championship battle, driver and team rankings, grid vs gains and more), filter by season, driver, team, round and session, and switch between line, bar, table, pie and scatter charts with approximate team colors.
- Save your analyses and export charts as PNG/SVG (with title, filters and source) or tables as CSV.
- In **Data**, keep versions of each season to go back to earlier data, and create or restore a backup.
- Use the interface in Portuguese or English (your choice is remembered) and follow the optional first-run tutorial.

## Screenshots

**Home**

![Home](docs/images/en-US/home.png)

| Analyses: championship battle | Analyses: comparing two seasons |
|---|---|
| ![Analyses: championship battle](docs/images/en-US/analysis.png) | ![Analyses: comparing two seasons](docs/images/en-US/ranking.png) |

| Events | Data |
|---|---|
| ![Events](docs/images/en-US/events.png) | ![Data](docs/images/en-US/data.png) |

*Screenshots use synthetic data: drivers, teams and results are fictional.*

## Getting started

Download the Windows installer (`-setup.exe`) or the Linux `.AppImage` from [Releases](https://github.com/GustavoCarisRezende/racing-data-studio/releases). To build from source, see [development and architecture](docs/en-US/DEVELOPMENT.md). Testing has focused on Linux; Windows still needs more testing and there is no macOS installer. See the [testing guide](docs/en-US/BETA.md) for participation instructions.

## Data and responsibility

Importing requires internet access; queries against imported data are local. The source may be incomplete or unavailable. Each import or update keeps a local version of the season, and earlier versions stay available. Ongoing races, regulation changes and historical rules are not necessarily reflected in analyses.

Data: [Jolpica F1 API](https://github.com/jolpica/jolpica-f1), Jolpica contributors, [CC BY-NC-SA 4.0 and source terms](https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md), including non-commercial use. Check the current terms before use or distribution. The app is free for noncommercial use under the [PolyForm Noncommercial License](LICENSE); selling it or using it in a company [needs a contract](COMMERCIAL.md). [`packages/`](packages) is [Apache-2.0](packages/LICENSE). The project is not affiliated with, approved by or endorsed by Formula 1.

## Documentation

- [User guide](docs/en-US/USER_GUIDE.md) · [Next steps](docs/en-US/ROADMAP.md) · [Testing and contribution guide](docs/en-US/BETA.md) · [Contribution terms](CONTRIBUTING.md) · [Issue template](docs/en-US/models/CONTRIBUTION_TEMPLATE.md)
- [Documentation index](docs/README.md) · [Development, architecture, security and testing](docs/en-US/DEVELOPMENT.md)
- [Sandbox packages](docs/en-US/packages/README.md) · [Desktop usability, versions and reset](docs/en-US/DESKTOP_USABILITY.md) · [Visual identity](docs/en-US/IDENTIDADE_VISUAL.md)
- Other documents in `docs/` include behavior references and contracts; dated reviews and handoffs are kept in the [archive](docs/archive/README.md) and may not match the current interface.

## For AI agents

Start with the [agent-oriented repository guide](docs/en-US/AI_AGENTS.md).
