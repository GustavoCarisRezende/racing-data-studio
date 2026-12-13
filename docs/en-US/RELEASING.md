# Releases and automatic updates

## Implementation status

What exists today:

- Explicit application icons for Linux and Windows packaging.
- A manually triggered/tag-triggered GitHub Actions candidate build for Linux x64
  (AppImage and a tar.gz containing it) and Windows x64 (NSIS EXE for beta and
  stable versions, WiX MSI for stable versions).
- Synchronized application-version checks and a version-setting tool.
- Whitelisted packaging, notices, checksums, and an update-manifest preparation tool.
- Unit tests for versioning, packaging, and manifest preparation.
- Updater in the Rust core with a fixed beta/stable endpoint, signed-version checking,
  HTTPS-only bounded downloads, progress, and explicit installation/restart.
- PT-BR/en-US update dialog, manual menu action, background checks, and opt-in
  automatic downloads. Dirty edits block installation; the native synchronization
  gate and cooperative file lock prevent racing synchronization/reset.
- Signed release-draft and separately approved update-channel workflows.

**Production activation still requires the maintainer's public key and signing
secrets.** Without a public key, local builds do not check the network for updates.
Debug builds, raw Linux executables, non-x64 platforms, and MSI installations do
not self-update. AppImage and Windows NSIS are supported
targets; MSI remains a manual installer to avoid unvalidated MSI→EXE migrations.
Windows builds, GitHub workflows, and actual signed cross-version installation
must still be validated on their target systems before public distribution.

## Release candidates

A candidate is the set of installers built from a known commit for testing
before publication. Under **Actions → Build desktop candidate**, select
**Run workflow** and choose the branch to test. After the run, download the
packages under **Artifacts**. This workflow produces builds without updater
signatures. **Prepare signed release draft** builds signed candidates from a tag
and uploads the files to a release draft. The [beta guide](BETA.md) describes the
downloads for testers.

## Local Linux test build

See [Linux test build instructions](LINUX_TEST_BUILD.md). A local build
is not a release and cannot update itself. Local builds use the host's
system-library baseline; the CI Linux candidate uses Ubuntu 22.04.

From the repository root, after installing the prerequisites in
[development](DEVELOPMENT.md):

```sh
cd packages
npm run build
npm run notices --silent > ../release-notices.txt
cd ../app
npm run dist -- --linux appimage
cd ..
python3 -B scripts/collect-candidate.py --platform linux-x64
```

Apply the resource limits from the development guide when running native builds.
`artifacts/` must be empty: the collector refuses to mix old and new candidates.
Move an earlier candidate elsewhere rather than deleting unknown files.
The collector only includes explicit artifact paths, notices, instructions, and
LICENSE; it never archives the repository or application data directories.
The workflow generates a `*-third-party.zip` for each platform. It contains
JavaScript and Rust notices plus CycloneDX SBOMs for both npm projects and
the Cargo target. On Linux, it also includes an inventory of AppImage files
matched to Ubuntu packages, their notices, and links to their exact source
package versions. The Linux `.tar.gz` includes that ZIP with the AppImage.

Before publication, review `unmapped_payload_paths` and
`packages_without_copyright_file` in `ubuntu-packages.json`. Verify the origin
and terms of packaging components, including the AppImage runtime and Windows
installer helpers, and confirm that corresponding source is accessible where
required. Replace broken source links with a location serving the exact version.

## Versioning

Public name: **Racing Data Studio 0.0.4 Beta**. The GitHub release is titled with the technical version.
Technical version/tag: `0.0.4-beta.1` / `v0.0.4-beta.1`.
Use `beta.2`, `beta.3`, etc., followed by `0.0.4` for the stable release.

```sh
python3 -B scripts/release.py version 0.0.4-beta.1
python3 -B scripts/release.py check --version 0.0.4-beta.1
python3 -B -m unittest discover -s scripts/tests -v
```

The tool updates only the application package, npm lock root, the Cargo workspace
manifest in `app/native/`, and the two local crates in its lock file. Independent package versions stay
unchanged. The candidate workflow checks that a tag matches all application
versions. Creating/pushing a tag is an explicit publication-process action;
these instructions do not create one automatically.

Beta builds produce the `*-setup.exe` installer with NSIS for per-user
installation and automatic updates. The MSI (WiX) is reserved for stable
versions because WiX requires numeric version components. It has a fixed
UpgradeCode and its installation and upgrades follow a separate manual process.

## Maintainer setup: signing

1. From `app/`, generate the key pair in a private directory outside the
   repository with `npx tauri signer generate -w "$HOME/.tauri/rds-updater.key"`.
   To protect the key with a password, enter one at the prompt. You can generate
   a random 64-character password with `openssl rand -hex 32` in a private
   terminal or use a password manager. Tauri generates the keys and uses the
   password to protect the private key. Keep a safe copy of the private key and
   password to maintain compatibility with existing installations.
2. Under **Settings → Secrets and variables → Actions → Variables**, create the
   repository variable `TAURI_UPDATER_PUBLIC_KEY` containing `rds-updater.key.pub`.
3. Under **Settings → Environments → release-signing**, create the secrets
   `TAURI_SIGNING_PRIVATE_KEY` (the full contents of `rds-updater.key`) and,
   if you set a password, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` with that password.
4. `prepare-updater.py` checks that the public key is well formed and that the
   private key secret exists. The signed workflow embeds the public key into the
   Rust addon, signs each package with `tauri signer sign --app-version`, and fails if
   the key was not embedded. `@tauri-apps/cli` stays as a development dependency only
   for signing, so the key and signature format that installed copies trust do not change.
   Updater signatures do not replace Windows
   Authenticode signing or guarantee SmartScreen reputation.
5. The maintainer reviews deployments through **Review deployments** in the
   GitHub environments `release-signing`, `release`, and `update-channel`.
   Dispatch the signed draft from `main`. Promotion accepts `main` and version
   tags. Restrict workflow, tag, and secret changes to maintainers.

No workflow generates signing keys. Unsigned candidates are deliberately not
updater-ready. Private keys must never be committed or sent to the application.

## Publication and channel promotion

Use public GitHub Releases for immutable, version-specific artifact URLs:

```text
https://github.com/GustavoCarisRezende/racing-data-studio/releases/download/v0.0.4-beta.1/<asset>
```

Keep separate static manifests in a dedicated `updates` branch:

```text
https://raw.githubusercontent.com/GustavoCarisRezende/racing-data-studio/updates/beta.json
https://raw.githubusercontent.com/GustavoCarisRezende/racing-data-studio/updates/stable.json
```

The dedicated `updates` branch starts with a README. The promotion workflow
creates or updates a channel manifest after the release is published. Do not use GitHub's
`releases/latest` endpoint for beta discovery; it excludes pre-releases.
No GitHub token belongs in a publicly distributed app.

1. Commit reviewed code and push an existing version tag matching every application
   manifest. Do not tag an uncommitted working tree. First write `docs/releases/<tag>.md`: it becomes
   the release notes and also appears, as plain text, in the app's update dialog, so avoid bold text
   and Markdown links. Tag after merging into `main`. Pushing the tag also starts an unsigned
   **Build desktop candidate** run (environment `candidate-build`).
2. Run **Prepare signed release draft**, selecting that tag. It builds both
   platforms, verifies candidate checksums, signs artifacts, and creates a draft.
   It refuses to overwrite an existing release. Review the draft and release notes.
3. Test installation/update, then explicitly publish the draft as a pre-release
   for beta (the workflow never publishes it).
4. Run **Promote published release to update channel** from the matching version
   ref, selecting the tag/channel. For `v0.0.4-beta.1`, use `main` while the
   application manifests still report `0.0.4-beta.1`. The workflow downloads published assets, checks metadata,
   verifies signatures using minisign and the trusted public key, verifies the
   signed version, rejects non-increasing versions, and pushes only the complete
   channel JSON. Promotions are serialized. A stable release may also be promoted
   to `beta` so testers can graduate; a beta may never enter `stable`.

For local manifest preparation, with `minisign` installed and
`TAURI_UPDATER_PUBLIC_KEY` set:

```sh
python3 -B scripts/update-feed.py --version 0.0.4-beta.1 --channel beta \
  --assets downloaded-release-assets --release-json published-release.json \
  --previous previous-beta.json --output beta.candidate.json
```

`published-release.json` is the GitHub release API response, not a handcrafted
claim of publication. The helper requires both Linux AppImage and Windows EXE,
their signatures, exact published URLs, matching sizes, and uploaded asset states.
The CLI requires cryptographic verification, including the signed version, before
writing a manifest. The helper itself never uploads/promotes a feed; only the
separately approved workflow does that.

## Application behavior

The Rust core fixes endpoints, public key, target, and download URLs. The interface
cannot select arbitrary URLs or bypass verification. Signatures are verified after the
download and again before installing, and the signed version must equal the announced
one, preventing relabeling an old signed artifact as a newer release. An AppImage is
replaced in place; an NSIS installation runs the new installer. Other installations
(MSI, unpacked or development runs) keep updates disabled.

Checks start five seconds after opening and repeat every six hours while running;
manual requests also have a native 60-second cooldown. Checks time out after
15 seconds. Downloads use HTTPS (including redirects), a 180-second timeout and a
512 MiB ceiling even without Content-Length. Downloaded bytes are held in memory,
not restored across restarts. A verification failure never becomes installable.

Automatic download defaults off and is stored locally when enabled. Installation
is never automatic: open the update dialog, save pending edits, select
**Install and restart**, then confirm. Windows exits when launching the installer;
Linux replaces the writable AppImage and restarts. Imported data, saved analyses, and
preferences are not reset. Linux needs write access to the AppImage location.
Offline checks fail without blocking local use or opening unsolicited dialogs.

## Installation and update validation

On pull requests, **Check desktop changes** builds the frontend and runs the
JavaScript, Rust and Python suites on Linux and Windows. Candidate builds use the
same validation action before packaging installers.
On Windows, it also silently installs and uninstalls the generated EXE
on the disposable runner.

`cargo test` verifies signatures made with a throwaway key, the version binding,
the feed format, and the AppImage replacement. It does not exercise a real release.

### Transition from the Tauri builds (0.0.x)

Installed 0.0.1 and 0.0.2 copies read `updates/beta.json` and accept only packages
signed with the existing key, so the first Electron release is published like any other.
Installed copies only see a release after it reaches the channel, so the in-app update cannot
be rehearsed before promotion. Before promoting, check on real machines, starting from 0.0.2
with saved analyses:

- [ ] Windows: run the new installer over 0.0.2; the old installation in
      `%LOCALAPPDATA%\Racing Data Studio` is removed (`app/build/installer.nsh`), one entry
      remains in installed apps, shortcuts open the new app, and the database is intact.
- [ ] Linux: open the new AppImage after 0.0.2; the saved analyses are there.

Right after promoting:

- [ ] Update a 0.0.2 copy from inside the app on both systems (the AppImage is replaced, the
      Windows installer runs). This reaches every beta user, so keep the previous manifest of
      `updates/beta.json` at hand to restore if it fails.
- [ ] With the following release, check the update between two Electron versions.

Language, zoom, tutorial status, panel state and automatic download lived in the old
WebView and return to their defaults once; say so in the release notes.

## Release gate

- [ ] Validate clean install and update between two signed disposable versions.
- [ ] Test bad signatures, no network, interrupted downloads, and unwritable paths.
- [ ] Test Linux AppImage (including extracted tar.gz) and EXE→EXE. Test MSI for stable versions.
- [ ] Preserve imports, models, preferences, and database migration behavior.
- [ ] Confirm beta/stable isolation and no automatic downgrades.
- [ ] Review native dependency licenses, notices, SBOM, and Windows signing status.
- [ ] Require explicit maintainer approval before release/channel publication.

Signatures use the [minisign](https://jedisct1.github.io/minisign/) format.
