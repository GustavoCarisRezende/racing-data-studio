use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Arc,
};

use crate::{f1::commands::{acquire_file_lock, SyncState}, paths::{Paths, APP_ID}};

const MARKER_NAME: &str = ".org.racingdatastudio.app.reset-pending";
const CLEANUP_NAME: &str = ".org.racingdatastudio.app.reset-cleanup";
const STAGED_NAME: &str = ".org.racingdatastudio.app.reset-data";
const MARKER_CONTENT: &[u8] = b"racing-data-studio-reset-v1\n";
const MARKER_MAX_BYTES: u64 = 64;

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ResetStatus {
    Unchanged,
    Completed,
    RolledBack,
    CleanupPending,
}

fn marker_path(paths: &Paths) -> Result<PathBuf, String> {
    paths.data.parent()
        .ok_or_else(|| "RESET_UNSUPPORTED: diretório de dados sem pasta pai".to_string())
        .map(|parent| parent.join(MARKER_NAME))
}

fn reset_targets(paths: &Paths) -> Result<(Vec<PathBuf>, PathBuf), String> {
    let marker = marker_path(paths)?;
    let mut validated = Vec::<PathBuf>::new();
    for target in paths.roots() {
        validate_app_root(&target)?;
        let existing = target.ancestors().find(|path| path.exists())
            .ok_or("RESET_UNSUPPORTED: não foi possível resolver o diretório de dados")?;
        let target = existing.canonicalize().map_err(|e| e.to_string())?
            .join(target.strip_prefix(existing).map_err(|e| e.to_string())?);
        if validated.iter().any(|root| root != &target && (root.starts_with(&target) || target.starts_with(root))) {
            return Err("RESET_UNSUPPORTED: diretórios de dados sobrepostos".into());
        }
        if !validated.contains(&target) {
            validated.push(target);
        }
    }
    Ok((validated, marker))
}

fn validate_app_root(path: &Path) -> Result<(), String> {
    if !path.is_absolute() || path.file_name().and_then(|name| name.to_str()) != Some(APP_ID) {
        return Err(format!(
            "RESET_UNSUPPORTED: caminho de dados inesperado ({})",
            path.display()
        ));
    }
    let metadata = match fs::symlink_metadata(path) {
        Ok(metadata) => Some(metadata),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(error) => return Err(format!("RESET_FAILED: {}", error)),
    };
    if let Some(metadata) = metadata {
        if metadata.file_type().is_symlink() || !metadata.is_dir() {
            return Err(format!(
                "RESET_UNSUPPORTED: diretório de dados não é seguro ({})",
                path.display()
            ));
        }
    }
    let parent = path
        .parent()
        .ok_or_else(|| "RESET_UNSUPPORTED: diretório de dados sem pasta pai".to_string())?;
    let mut existing_parent = parent;
    while !existing_parent.exists() {
        existing_parent = existing_parent.parent().ok_or_else(|| {
            "RESET_UNSUPPORTED: diretório de dados sem pasta pai".to_string()
        })?;
    }
    let canonical_parent = existing_parent
        .canonicalize()
        .map_err(|e| format!("RESET_FAILED: {}", e))?;
    if canonical_parent.parent().is_none() {
        return Err("RESET_UNSUPPORTED: diretório de dados aponta para a raiz".into());
    }
    if path.exists() {
        let canonical = path
            .canonicalize()
            .map_err(|e| format!("RESET_FAILED: {}", e))?;
        let canonical_suffix = canonical.file_name().and_then(|name| name.to_str())
            == path.file_name().and_then(|name| name.to_str());
        if !canonical_suffix {
            return Err("RESET_UNSUPPORTED: caminho de dados resolve fora da pasta do app".into());
        }
    }
    Ok(())
}

fn create_marker(marker: &Path) -> Result<(), String> {
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(marker)
        .map_err(|e| format!("RESET_FAILED: não foi possível preparar a restauração: {e}"))?;
    if let Err(error) = file.write_all(MARKER_CONTENT).and_then(|_| file.sync_all()).and_then(|_| sync_parent(marker)) {
        drop(file);
        let _ = fs::remove_file(marker);
        return Err(format!(
            "RESET_FAILED: não foi possível preparar a restauração: {error}"
        ));
    }
    Ok(())
}

fn sync_parent(path: &Path) -> std::io::Result<()> {
    #[cfg(unix)]
    if let Some(parent) = path.parent() {
        File::open(parent)?.sync_all()?;
    }
    #[cfg(not(unix))]
    let _ = path;
    Ok(())
}

/// Schedules the reset. The host must restart the process when this succeeds.
pub fn reset_application(paths: &Paths, state: &Arc<SyncState>) -> Result<(), String> {
    state.reserve_reset().map_err(|_| "RESET_BUSY".to_string())?;
    let result = reset_targets(paths).and_then(|(targets, marker)| {
        let lock = acquire_file_lock(&paths.data).map_err(|_| "RESET_BUSY".to_string())?;
        if marker_is_pending(&marker.with_file_name(CLEANUP_NAME))? {
            return Err("RESET_BUSY: a limpeza anterior está pendente".into());
        }
        for target in &targets {
            if reset_directory_exists(&target.with_file_name(STAGED_NAME))? {
                return Err("RESET_BUSY: há dados de uma restauração pendente".into());
            }
        }
        create_marker(&marker)?;
        // Keep the lock until this process exits. The replacement process starts
        // while this one is closing, so startup allows a bounded handover.
        std::mem::forget(lock);
        Ok(())
    });
    if let Err(error) = result {
        state.cancel_reset();
        return Err(error);
    }
    Ok(())
}

/// Runs before the database or the Chromium profile is opened.
pub fn apply_pending_reset(paths: &Paths) -> Result<ResetStatus, String> {
    let marker = marker_path(paths)?;
    let pending = marker_is_pending(&marker)?;
    if !pending && !marker_is_pending(&marker.with_file_name(CLEANUP_NAME))? {
        return Ok(ResetStatus::Unchanged);
    }

    let (targets, marker) = reset_targets(paths)?;
    // The lock is outside every reset target, so deleting the data roots
    // cannot unlink the inode and allow another process to start a sync.
    let _sync_lock = if pending {
        wait_for_restart_lock(&paths.data)?
    } else if let Ok(lock) = acquire_file_lock(&paths.data) {
        lock
    } else {
        return Ok(ResetStatus::CleanupPending);
    };
    apply_reset_targets(&targets, &marker)
}

fn wait_for_restart_lock(data_dir: &Path) -> Result<File, String> {
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
    loop {
        if let Ok(lock) = acquire_file_lock(data_dir) {
            return Ok(lock);
        }
        if std::time::Instant::now() >= deadline {
            return Err("RESET_BUSY: outra instância está usando os dados".into());
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
}

fn marker_is_pending(marker: &Path) -> Result<bool, String> {
    let metadata = match fs::symlink_metadata(marker) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(format!("RESET_FAILED: {}", error)),
    };
    if metadata.file_type().is_symlink() || !metadata.is_file() || metadata.len() > MARKER_MAX_BYTES {
        return Err("RESET_FAILED: marcador de restauração inválido".into());
    }
    let mut contents = Vec::new();
    File::open(marker)
        .and_then(|file| file.take(MARKER_MAX_BYTES + 1).read_to_end(&mut contents))
        .map_err(|e| format!("RESET_FAILED: {}", e))?;
    if contents != MARKER_CONTENT {
        return Err("RESET_FAILED: marcador de restauração inválido".into());
    }
    Ok(true)
}

fn reset_directory_exists(path: &Path) -> Result<bool, String> {
    match fs::symlink_metadata(path) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(format!("RESET_FAILED: {error}")),
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_dir() => {
            Err(format!("RESET_FAILED: caminho inesperado ({})", path.display()))
        }
        Ok(_) => Ok(true),
    }
}

fn apply_reset_targets(targets: &[PathBuf], marker: &Path) -> Result<ResetStatus, String> {
    let cleanup = marker.with_file_name(CLEANUP_NAME);
    let cleaning = marker_is_pending(&cleanup)?;
    let pending = marker_is_pending(marker)?;
    if !pending && !cleaning {
        return Ok(ResetStatus::Unchanged);
    }
    if pending && cleaning {
        return Err("RESET_FAILED: foram encontrados dois marcadores de restauração".into());
    }
    for target in targets {
        validate_app_root(target)?;
        reset_directory_exists(&target.with_file_name(STAGED_NAME))?;
    }

    if pending {
        // Until the marker moves, every rename can be reversed or resumed after a crash.
        let stage = || -> Result<(), String> {
            for target in targets {
                let staged = target.with_file_name(STAGED_NAME);
                if !reset_directory_exists(target)? {
                    continue;
                }
                if reset_directory_exists(&staged)? {
                    return Err(format!("RESET_FAILED: o diretório de dados voltou a existir ({})", target.display()));
                }
                fs::rename(target, &staged).and_then(|_| sync_parent(&staged)).map_err(|e| e.to_string())?;
            }
            fs::rename(marker, &cleanup).map_err(|e| e.to_string())
        };
        if let Err(error) = stage() {
            for target in targets.iter().rev() {
                let staged = target.with_file_name(STAGED_NAME);
                if reset_directory_exists(&staged)? {
                    if reset_directory_exists(target)? {
                        return Err(format!("RESET_FAILED: não foi possível recuperar {} ({error})", target.display()));
                    }
                    fs::rename(&staged, target).and_then(|_| sync_parent(target))
                        .map_err(|e| format!("RESET_FAILED: não foi possível recuperar {} ({e})", target.display()))?;
                }
            }
            fs::remove_file(marker).and_then(|_| sync_parent(marker)).map_err(|e| e.to_string())?;
            eprintln!("Reset cancelled and staged data restored: {error}");
            return Ok(ResetStatus::RolledBack);
        }
        if let Err(error) = sync_parent(&cleanup) {
            eprintln!("Reset cleanup deferred: {error}");
            return Ok(ResetStatus::CleanupPending);
        }
    }

    // The app can use fresh directories even if removing the old contents fails.
    let remove_staged = || -> Result<(), String> {
        for target in targets {
            let staged = target.with_file_name(STAGED_NAME);
            if reset_directory_exists(&staged)? {
                fs::remove_dir_all(&staged).and_then(|_| sync_parent(&staged)).map_err(|e| e.to_string())?;
            }
        }
        fs::remove_file(&cleanup).map_err(|e| e.to_string())
    };
    match remove_staged() {
        Ok(()) => Ok(ResetStatus::Completed),
        Err(error) => {
            eprintln!("Reset cleanup deferred: {error}");
            Ok(ResetStatus::CleanupPending)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture_root() -> PathBuf {
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let base = std::env::temp_dir().join(format!(
            "rds-reset-fixture-{}-{nonce}",
            std::process::id()
        ));
        fs::create_dir(&base).unwrap();
        base
    }

    #[test]
    fn pending_reset_is_bounded_idempotent_and_preserves_siblings() {
        let base = fixture_root();
        let data_root = base.join("data").join(APP_ID);
        let config_root = base.join("config").join(APP_ID);
        let marker = base.join(MARKER_NAME);
        let sibling = base.join("keep.txt");
        fs::create_dir_all(&data_root).unwrap();
        fs::create_dir_all(&config_root).unwrap();
        fs::write(data_root.join("db.sqlite"), b"fixture").unwrap();
        fs::write(config_root.join("settings.json"), b"fixture").unwrap();
        fs::write(&sibling, b"preserve").unwrap();

        assert_eq!(apply_reset_targets(
            &[data_root.clone(), config_root.clone()],
            &marker
        )
        .unwrap(), ResetStatus::Unchanged);
        fs::write(&marker, b"not-a-reset-marker").unwrap();
        assert!(apply_reset_targets(&[data_root.clone(), config_root.clone()], &marker).is_err());
        assert!(data_root.exists());
        assert!(config_root.exists());

        fs::write(&marker, MARKER_CONTENT).unwrap();
        assert_eq!(apply_reset_targets(&[data_root.clone(), config_root.clone()], &marker).unwrap(), ResetStatus::Completed);
        assert!(!data_root.exists());
        assert!(!config_root.exists());
        assert!(!marker.exists());
        assert_eq!(fs::read(&sibling).unwrap(), b"preserve");
        assert_eq!(apply_reset_targets(&[data_root, config_root], &marker).unwrap(), ResetStatus::Unchanged);
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn startup_resumes_a_reset_after_one_directory_has_already_moved() {
        let base = fixture_root();
        let data = base.join("data").join(APP_ID);
        let cache = base.join("cache").join(APP_ID);
        let marker = base.join(MARKER_NAME);
        fs::create_dir_all(&data).unwrap();
        fs::create_dir_all(&cache).unwrap();
        create_marker(&marker).unwrap();
        fs::rename(&data, data.with_file_name(STAGED_NAME)).unwrap();
        assert_eq!(apply_reset_targets(&[data.clone(), cache.clone()], &marker).unwrap(), ResetStatus::Completed);
        assert!(!data.exists() && !cache.exists());
        assert!(!data.with_file_name(STAGED_NAME).exists());
        fs::remove_dir_all(&base).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn permission_failure_distinguishes_rollback_from_deferred_cleanup() {
        use std::os::unix::fs::PermissionsExt;
        let base = fixture_root();
        let data = base.join("data").join(APP_ID);
        let cache = base.join("cache").join(APP_ID);
        let cache_parent = cache.parent().unwrap();
        let marker = base.join(MARKER_NAME);
        fs::create_dir_all(&data).unwrap();
        fs::create_dir_all(&cache).unwrap();
        fs::write(data.join("db.sqlite"), b"original").unwrap();
        fs::write(cache.join("webview"), b"old").unwrap();
        fs::set_permissions(cache_parent, fs::Permissions::from_mode(0o555)).unwrap();
        if File::create(cache_parent.join("privilege-check")).is_ok() {
            fs::set_permissions(cache_parent, fs::Permissions::from_mode(0o755)).unwrap();
            fs::remove_dir_all(&base).unwrap();
            return;
        }
        create_marker(&marker).unwrap();
        assert_eq!(apply_reset_targets(&[data.clone(), cache.clone()], &marker).unwrap(), ResetStatus::RolledBack);
        assert_eq!(fs::read(data.join("db.sqlite")).unwrap(), b"original");
        assert!(!marker.exists());

        fs::set_permissions(cache_parent, fs::Permissions::from_mode(0o755)).unwrap();
        fs::set_permissions(&cache, fs::Permissions::from_mode(0o555)).unwrap();
        create_marker(&marker).unwrap();
        assert_eq!(apply_reset_targets(&[data.clone(), cache.clone()], &marker).unwrap(), ResetStatus::CleanupPending);
        assert!(!data.exists() && !cache.exists());
        fs::create_dir(&data).unwrap();
        fs::write(data.join("db.sqlite"), b"new").unwrap();
        fs::set_permissions(cache.with_file_name(STAGED_NAME), fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(apply_reset_targets(&[data.clone(), cache], &marker).unwrap(), ResetStatus::Completed);
        assert_eq!(fs::read(data.join("db.sqlite")).unwrap(), b"new");
        fs::remove_dir_all(&base).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn validates_all_roots_before_deleting_anything_and_rejects_symlinks() {
        let base = fixture_root();
        let good_root = base.join("good").join(APP_ID);
        let linked_root = base.join("linked").join(APP_ID);
        let outside = base.join("outside");
        let marker = base.join(MARKER_NAME);
        fs::create_dir_all(&good_root).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::create_dir_all(linked_root.parent().unwrap()).unwrap();
        fs::write(good_root.join("db.sqlite"), b"fixture").unwrap();
        fs::write(outside.join("important.txt"), b"preserve").unwrap();
        std::os::unix::fs::symlink(&outside, &linked_root).unwrap();
        fs::write(&marker, MARKER_CONTENT).unwrap();

        assert!(apply_reset_targets(&[good_root.clone(), linked_root], &marker).is_err());
        assert!(good_root.exists());
        assert_eq!(fs::read(outside.join("important.txt")).unwrap(), b"preserve");
        assert!(marker.exists());
        fs::remove_dir_all(&base).unwrap();
    }
}
