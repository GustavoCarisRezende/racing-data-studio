//! Signed self-update. The feed, the signing key and the trusted-comment version binding are
//! the ones the Tauri builds use, so those installations can update into this one.
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex},
    time::{Duration, Instant},
};

use crate::f1::commands::{acquire_file_lock, SyncState};

const FEED_ROOT: &str = "https://raw.githubusercontent.com/GustavoCarisRezende/racing-data-studio/updates";
const ASSET_ROOT: &str = "/GustavoCarisRezende/racing-data-studio/releases/download/";
const DOWNLOAD_LIMIT: usize = 512 * 1024 * 1024;
const FEED_LIMIT: usize = 1024 * 1024;
const USER_AGENT: &str = "RacingDataStudio-Updater";
/// Embedded at build time by signed builds; other builds never check for updates.
const PUBLIC_KEY: Option<&str> = option_env!("TAURI_UPDATER_PUBLIC_KEY");

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    enabled: bool,
    phase: String,
    current_version: String,
    version: Option<String>,
    notes: Option<String>,
    downloaded: u64,
    total: Option<u64>,
    error: Option<String>,
}

/// What the host does after a successful install.
#[derive(Debug, PartialEq, Eq)]
pub enum Restart {
    /// The application file was replaced; start it again.
    Relaunch,
    /// The installer is running and will start the new version.
    Quit,
}

#[derive(Clone, Debug, PartialEq, Eq)]
enum Installation {
    AppImage(PathBuf),
    Nsis,
}

#[derive(Clone)]
struct Release {
    version: String,
    url: String,
    signature: String,
}

#[derive(Deserialize)]
struct Feed {
    version: String,
    notes: Option<String>,
    platforms: HashMap<String, Platform>,
}

#[derive(Deserialize)]
struct Platform {
    url: String,
    signature: String,
}

struct Inner {
    status: Status,
    update: Option<Release>,
    bytes: Option<Arc<Vec<u8>>>,
    checked_at: Option<Instant>,
}

pub struct UpdateState {
    busy: AtomicBool,
    inner: Mutex<Inner>,
    installation: Option<Installation>,
}

struct Operation(Arc<UpdateState>);
impl Drop for Operation {
    fn drop(&mut self) { self.0.busy.store(false, Ordering::Release); }
}

/// Holds the synchronization gate while installing.
struct Maintenance(Arc<SyncState>);
impl Drop for Maintenance {
    fn drop(&mut self) { self.0.cancel_reset(); }
}

fn channel(version: &str) -> &'static str {
    if version.contains("-beta.") { "beta" } else { "stable" }
}

fn target() -> &'static str {
    if cfg!(target_os = "windows") { "windows-x86_64" } else { "linux-x86_64" }
}

fn newer(current: &str, release: &str) -> bool {
    let (Ok(current), Ok(release)) = (semver::Version::parse(current), semver::Version::parse(release)) else { return false };
    release > current
        && (release.pre.is_empty() || release.pre.as_str().starts_with("beta."))
        && (!current.pre.is_empty() || release.pre.is_empty())
}

fn valid_asset(url: &str, version: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(url) else { return false; };
    url.scheme() == "https" && url.host_str() == Some("github.com")
        && url.username().is_empty() && url.password().is_none()
        && url.port().is_none() && url.query().is_none() && url.fragment().is_none()
        && url.path().starts_with(&format!("{ASSET_ROOT}v{version}/"))
}

/// Keys and signatures are base64 of the minisign text files, as the Tauri CLI writes them.
fn decode_text(value: &str) -> Option<String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    String::from_utf8(STANDARD.decode(value.trim()).ok()?).ok()
}

/// Verifies the artifact and requires the signature to name the announced version: the feed
/// itself is unsigned, so without this it could pair a new version number with an old file.
fn verify(data: &[u8], signature: &str, public_key: &str, version: &str) -> Result<(), String> {
    let invalid = || "UPDATE_SIGNATURE_INVALID".to_string();
    let key = minisign_verify::PublicKey::decode(&decode_text(public_key).ok_or_else(invalid)?).map_err(|_| invalid())?;
    let signature = minisign_verify::Signature::decode(&decode_text(signature).ok_or_else(invalid)?).map_err(|_| invalid())?;
    key.verify(data, &signature, true).map_err(|_| invalid())?;
    // Read only after `verify`, which also checks the signature over this comment.
    let signed = signature.trusted_comment().split('\t').find_map(|field| field.strip_prefix("version:")).ok_or_else(invalid)?;
    let parse = |value: &str| semver::Version::parse(value.trim_start_matches('v')).ok();
    if parse(signed).is_some_and(|signed| Some(signed) == parse(version)) { Ok(()) } else { Err(invalid()) }
}

fn read_package(mut reader: impl std::io::Read, limit: usize, mut progress: impl FnMut(usize)) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let size = reader.read(&mut buffer).map_err(|_| "UPDATE_DOWNLOAD_FAILED")?;
        if size == 0 { return Ok(bytes); }
        if size > limit.saturating_sub(bytes.len()) { return Err("UPDATE_TOO_LARGE".into()); }
        bytes.extend_from_slice(&buffer[..size]);
        progress(size);
    }
}

fn client(timeout: Duration) -> Result<reqwest::blocking::Client, reqwest::Error> {
    reqwest::blocking::Client::builder()
        .https_only(true)
        .timeout(timeout)
        .connect_timeout(Duration::from_secs(5))
        .redirect(reqwest::redirect::Policy::limited(5))
        .user_agent(USER_AGENT)
        .build()
}

/// `None` when the channel has nothing published.
fn fetch_feed(version: &str) -> Result<Option<Feed>, String> {
    let failed = |_| "UPDATE_CHECK_FAILED".to_string();
    let response = client(Duration::from_secs(15)).map_err(failed)?
        .get(format!("{FEED_ROOT}/{}.json", channel(version)))
        .send().and_then(|r| r.error_for_status()).map_err(failed)?;
    if response.status() == reqwest::StatusCode::NO_CONTENT { return Ok(None); }
    let body = read_package(response, FEED_LIMIT, |_| {}).map_err(|_| "UPDATE_CHECK_FAILED")?;
    serde_json::from_slice(&body).map(Some).map_err(|_| "UPDATE_CHECK_FAILED".into())
}

/// The installation kind decides how to replace it. An MSI or a bare executable returns
/// `None`, so neither is silently turned into something else.
fn detect_installation(executable: &Path) -> Option<Installation> {
    if cfg!(debug_assertions) || !cfg!(target_arch = "x86_64") { return None; }
    if cfg!(target_os = "linux") {
        let image = PathBuf::from(std::env::var_os("APPIMAGE")?);
        // APPIMAGE is inherited by child processes: only trust it for our own mount.
        let mount = PathBuf::from(std::env::var_os("APPDIR")?);
        return (image.is_file() && executable.starts_with(mount)).then_some(Installation::AppImage(image));
    }
    if cfg!(target_os = "windows") {
        let uninstaller = executable.parent()?.join("Uninstall Racing Data Studio.exe");
        return uninstaller.is_file().then_some(Installation::Nsis);
    }
    None
}

/// Replaces the running AppImage, keeping its permissions and restoring it on failure.
#[cfg(unix)]
fn replace_appimage(image: &Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::{fs, os::unix::fs::{MetadataExt, PermissionsExt}};
    if !bytes.starts_with(b"\x7fELF") {
        return Err(std::io::Error::other("not an AppImage"));
    }
    let metadata = fs::metadata(image)?;
    // The backup is moved by rename, so it has to share a filesystem with the image.
    let candidates = [Some(std::env::temp_dir()), dirs::cache_dir(), image.parent().map(Path::to_path_buf)];
    for directory in candidates.into_iter().flatten() {
        let Ok(temp) = tempfile::Builder::new().prefix("rds-current-app").tempdir_in(&directory) else { continue };
        if temp.path().metadata()?.dev() != metadata.dev() { continue; }
        fs::set_permissions(temp.path(), fs::Permissions::from_mode(0o700))?;
        let backup = temp.path().join("current.AppImage");
        match fs::rename(image, &backup) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::CrossesDevices => continue,
            Err(error) => return Err(error),
        }
        if let Err(error) = fs::write(image, bytes).and_then(|_| fs::set_permissions(image, metadata.permissions())) {
            fs::rename(&backup, image)?;
            return Err(error);
        }
        return Ok(());
    }
    Err(std::io::Error::other("no temporary directory on the same filesystem"))
}

#[cfg(not(unix))]
fn replace_appimage(_image: &Path, _bytes: &[u8]) -> std::io::Result<()> {
    Err(std::io::Error::other("unsupported"))
}

/// The installer outlives this process: it closes the application, installs and reopens it.
#[cfg(windows)]
fn run_installer(bytes: &[u8]) -> std::io::Result<()> {
    use std::{io::Write, os::windows::process::CommandExt};
    const DETACHED_PROCESS: u32 = 0x0000_0008;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    if !bytes.starts_with(b"MZ") {
        return Err(std::io::Error::other("not an installer"));
    }
    let directory = tempfile::Builder::new().prefix("rds-updater-").tempdir()?.keep();
    let path = directory.join("racing-data-studio-setup.exe");
    let mut file = std::fs::File::create_new(&path)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    std::process::Command::new(&path)
        .args(["--updated", "--force-run"])
        .creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP)
        .spawn()
        .map(drop)
}

#[cfg(not(windows))]
fn run_installer(_bytes: &[u8]) -> std::io::Result<()> {
    Err(std::io::Error::other("unsupported"))
}

impl UpdateState {
    pub fn new(executable: &Path) -> Self {
        Self::with_installation(detect_installation(executable))
    }

    fn with_installation(installation: Option<Installation>) -> Self {
        Self {
            busy: AtomicBool::new(false),
            inner: Mutex::new(Inner {
                status: Status {
                    enabled: false, phase: "disabled".into(),
                    current_version: env!("CARGO_PKG_VERSION").into(),
                    version: None, notes: None, downloaded: 0, total: None, error: None,
                },
                update: None, bytes: None, checked_at: None,
            }),
            installation,
        }
    }

    fn public_key(&self) -> Option<&'static str> {
        self.installation.as_ref()?;
        PUBLIC_KEY.filter(|key| !key.trim().is_empty())
    }

    fn begin(self: &Arc<Self>) -> Result<Operation, String> {
        self.busy.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .map_err(|_| "UPDATE_BUSY".to_string())?;
        Ok(Operation(self.clone()))
    }
    fn change(&self, f: impl FnOnce(&mut Inner)) -> Result<(), String> {
        let mut inner = self.inner.lock().map_err(|_| "UPDATE_STATE_UNAVAILABLE")?;
        f(&mut inner);
        Ok(())
    }
    fn snapshot(&self) -> Result<Status, String> {
        self.inner.lock().map(|i| i.status.clone()).map_err(|_| "UPDATE_STATE_UNAVAILABLE".into())
    }
    fn failed(&self, code: &str) -> Result<Status, String> {
        self.change(|i| { i.status.phase = "error".into(); i.status.error = Some(code.into()); })?;
        self.snapshot()
    }

    pub fn status(&self) -> Result<Status, String> {
        let enabled = self.public_key().is_some();
        self.change(|i| {
            i.status.enabled = enabled;
            if i.status.phase == "disabled" && enabled { i.status.phase = "idle".into(); }
        })?;
        self.snapshot()
    }

    pub fn check(self: &Arc<Self>) -> Result<Status, String> {
        if self.public_key().is_none() { return self.snapshot(); }
        let _operation = self.begin()?;
        {
            let inner = self.inner.lock().map_err(|_| "UPDATE_STATE_UNAVAILABLE")?;
            // Applies to manual checks too. Prevent polling GitHub on repeated clicks.
            if inner.checked_at.is_some_and(|t| t.elapsed() < Duration::from_secs(60)) {
                return Ok(inner.status.clone());
            }
            if inner.bytes.is_some() { return Ok(inner.status.clone()); }
        }
        self.change(|i| {
            i.checked_at = Some(Instant::now());
            i.status.enabled = true;
            i.status.phase = "checking".into(); i.status.error = None;
        })?;
        match fetch_feed(env!("CARGO_PKG_VERSION")) {
            Ok(feed) => self.offer(feed),
            Err(code) => self.failed(&code),
        }
    }

    fn offer(&self, feed: Option<Feed>) -> Result<Status, String> {
        let feed = feed.filter(|feed| newer(env!("CARGO_PKG_VERSION"), feed.version.trim_start_matches('v')));
        let Some(mut feed) = feed else {
            self.change(|i| {
                i.status.phase = "current".into(); i.status.version = None; i.status.notes = None;
                i.update = None; i.bytes = None;
            })?;
            return self.snapshot();
        };
        let version = feed.version.trim_start_matches('v').to_string();
        let Some(platform) = feed.platforms.remove(target()) else { return self.failed("UPDATE_CHECK_FAILED") };
        if !valid_asset(&platform.url, &version) {
            return self.failed("UPDATE_SOURCE_DENIED");
        }
        self.change(|i| {
            i.status.phase = "available".into(); i.status.version = Some(version.clone());
            i.status.notes = feed.notes; i.status.downloaded = 0;
            i.status.total = None; i.status.error = None;
            i.update = Some(Release { version, url: platform.url, signature: platform.signature }); i.bytes = None;
        })?;
        self.snapshot()
    }

    pub fn download(self: &Arc<Self>) -> Result<Status, String> {
        let _operation = self.begin()?;
        let public_key = self.public_key().ok_or("UPDATE_NOT_AVAILABLE")?;
        let update = self.inner.lock().map_err(|_| "UPDATE_STATE_UNAVAILABLE")?
            .update.clone().ok_or("UPDATE_NOT_AVAILABLE")?;
        self.change(|i| {
            i.status.phase = "downloading".into(); i.status.error = None;
            i.status.downloaded = 0; i.status.total = None; i.bytes = None;
        })?;
        let downloaded = (|| -> Result<Vec<u8>, String> {
            let response = client(Duration::from_secs(180)).map_err(|_| "UPDATE_DOWNLOAD_FAILED")?
                .get(&update.url).send()
                .and_then(|r| r.error_for_status()).map_err(|_| "UPDATE_DOWNLOAD_FAILED")?;
            let total = response.content_length();
            if total.is_some_and(|n| n > DOWNLOAD_LIMIT as u64) { return Err("UPDATE_TOO_LARGE".into()); }
            let bytes = read_package(response, DOWNLOAD_LIMIT, |size| {
                let _ = self.change(|i| {
                    i.status.downloaded = i.status.downloaded.saturating_add(size as u64);
                    i.status.total = total;
                });
            })?;
            verify(&bytes, &update.signature, public_key, &update.version)?;
            Ok(bytes)
        })();
        match downloaded {
            Ok(bytes) => self.change(|i| {
                i.bytes = Some(Arc::new(bytes)); i.status.phase = "ready".into();
            })?,
            Err(code) => return self.failed(&code),
        }
        self.snapshot()
    }

    pub fn install(self: &Arc<Self>, sync: &Arc<SyncState>, data_dir: &Path, confirmed: bool) -> Result<Restart, String> {
        if !confirmed { return Err("UPDATE_CONFIRMATION_REQUIRED".into()); }
        let operation = self.begin()?;
        // Shares the synchronization/reset gate; a status poll alone would race.
        sync.reserve_reset().map_err(|_| "UPDATE_SYNC_BUSY".to_string())?;
        let maintenance = Maintenance(sync.clone());
        let (update, bytes) = {
            let inner = self.inner.lock().map_err(|_| "UPDATE_STATE_UNAVAILABLE")?;
            (inner.update.clone().ok_or("UPDATE_NOT_AVAILABLE")?, inner.bytes.clone().ok_or("UPDATE_NOT_DOWNLOADED")?)
        };
        let file_lock = acquire_file_lock(data_dir).map_err(|_| "UPDATE_SYNC_BUSY".to_string())?;
        self.change(|i| { i.status.phase = "installing".into(); i.status.error = None; })?;
        let installed = self.public_key().ok_or_else(|| "UPDATE_NOT_AVAILABLE".to_string())
            // Checked again on the exact bytes about to be installed.
            .and_then(|key| verify(&bytes, &update.signature, key, &update.version))
            .and_then(|_| match &self.installation {
                Some(Installation::AppImage(image)) => replace_appimage(image, &bytes).map(|_| Restart::Relaunch).map_err(|_| "UPDATE_INSTALL_FAILED".into()),
                Some(Installation::Nsis) => run_installer(&bytes).map(|_| Restart::Quit).map_err(|_| "UPDATE_INSTALL_FAILED".into()),
                None => Err("UPDATE_INSTALL_FAILED".into()),
            });
        match installed {
            Ok(restart) => {
                // Nothing else may start while the process is on its way out.
                std::mem::forget((operation, maintenance, file_lock));
                Ok(restart)
            }
            Err(code) => {
                let _ = self.failed("UPDATE_INSTALL_FAILED");
                Err(code)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: &str = include_str!("../tests/fixtures/updater-test.pub");
    const PAYLOAD: &[u8] = include_bytes!("../tests/fixtures/payload.bin");
    const SIGNATURE: &str = include_str!("../tests/fixtures/payload.bin.sig");
    const UNVERSIONED: &str = include_str!("../tests/fixtures/payload-unversioned.bin.sig");

    fn state() -> Arc<UpdateState> {
        Arc::new(UpdateState::with_installation(None))
    }

    #[test]
    fn fixed_channels_and_assets() {
        assert_eq!(channel("0.0.1-beta.2"), "beta");
        assert_eq!(channel("0.0.1"), "stable");
        assert!(valid_asset("https://github.com/GustavoCarisRezende/racing-data-studio/releases/download/v0.0.1/a.AppImage", "0.0.1"));
        for url in [
            "http://github.com/GustavoCarisRezende/racing-data-studio/releases/download/v0.0.1/a",
            "https://evil.test/GustavoCarisRezende/racing-data-studio/releases/download/v0.0.1/a",
            "https://github.com/other/repo/releases/download/v0.0.1/a",
            "https://github.com/GustavoCarisRezende/racing-data-studio/releases/download/v0.0.2/a",
        ] { assert!(!valid_asset(url, "0.0.1")); }
    }

    #[test]
    fn only_newer_releases_of_the_same_or_a_more_stable_channel() {
        assert!(newer("0.0.2-beta.1", "0.0.2-beta.2"));
        assert!(newer("0.0.2-beta.1", "0.0.2"));
        assert!(!newer("0.0.2", "0.0.3-beta.1"));
        assert!(!newer("0.0.2", "0.0.2"));
        assert!(!newer("0.0.2", "0.0.1"));
        assert!(!newer("0.0.2-beta.1", "0.0.3-rc.1"));
        assert!(!newer("0.0.2", "not a version"));
    }

    #[test]
    fn signature_binds_the_bytes_and_the_announced_version() {
        verify(PAYLOAD, SIGNATURE, KEY, "9.9.9").unwrap();
        verify(PAYLOAD, SIGNATURE, KEY, "v9.9.9").unwrap();
        for (data, signature, key, version) in [
            (&PAYLOAD[1..], SIGNATURE, KEY, "9.9.9"),
            (PAYLOAD, SIGNATURE, KEY, "100.0.0"),
            (PAYLOAD, UNVERSIONED, KEY, "9.9.9"),
            (PAYLOAD, SIGNATURE, "bm90IGEga2V5", "9.9.9"),
            (PAYLOAD, "", KEY, "9.9.9"),
        ] { assert_eq!(verify(data, signature, key, version), Err("UPDATE_SIGNATURE_INVALID".into())); }
    }

    #[test]
    fn a_feed_in_the_published_format_is_offered_only_from_the_release_assets() {
        let feed = |url: &str| -> Feed {
            serde_json::from_value(serde_json::json!({
                "version": "999.0.0", "notes": "n", "pub_date": "2026-12-07T01:51:17Z",
                "platforms": { "linux-x86_64": { "url": url, "signature": "s" }, "windows-x86_64": { "url": url, "signature": "s" } }
            })).unwrap()
        };
        let good = "https://github.com/GustavoCarisRezende/racing-data-studio/releases/download/v999.0.0/a";
        let status = state().offer(Some(feed(good))).unwrap();
        assert_eq!((status.phase.as_str(), status.version.as_deref()), ("available", Some("999.0.0")));
        assert_eq!(state().offer(Some(feed("https://evil.test/a"))).unwrap().error.as_deref(), Some("UPDATE_SOURCE_DENIED"));
        assert_eq!(state().offer(None).unwrap().phase, "current");
    }

    #[test]
    fn operations_are_exclusive_and_release_on_drop() {
        let state = state();
        let guard = state.begin().unwrap();
        assert!(state.begin().is_err());
        drop(guard);
        assert!(state.begin().is_ok());
    }

    #[test]
    fn a_build_that_cannot_update_stays_disabled() {
        assert_eq!(state().status().unwrap().phase, "disabled");
        assert_eq!(state().check().unwrap().phase, "disabled");
        assert_eq!(state().download().map(|_| ()), Err("UPDATE_NOT_AVAILABLE".into()));
        assert_eq!(state().install(&Arc::default(), Path::new("/nonexistent/x"), false), Err("UPDATE_CONFIRMATION_REQUIRED".into()));
    }

    #[test]
    fn streamed_body_is_bounded_even_without_content_length() {
        let mut count = 0;
        assert_eq!(read_package(&b"test"[..], 4, |size| count += size).unwrap(), b"test");
        assert_eq!(count, 4);
        assert!(read_package(&b"oversized"[..], 4, |_| {}).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn appimage_replacement_keeps_permissions_and_rejects_other_files() {
        use std::{fs, os::unix::fs::PermissionsExt};
        let directory = tempfile::tempdir().unwrap();
        let image = directory.path().join("app.AppImage");
        fs::write(&image, b"\x7fELF old").unwrap();
        fs::set_permissions(&image, fs::Permissions::from_mode(0o750)).unwrap();
        assert!(replace_appimage(&image, b"<html>").is_err());
        assert_eq!(fs::read(&image).unwrap(), b"\x7fELF old");
        replace_appimage(&image, b"\x7fELF new").unwrap();
        assert_eq!(fs::read(&image).unwrap(), b"\x7fELF new");
        assert_eq!(fs::metadata(&image).unwrap().permissions().mode() & 0o777, 0o750);
    }
}
