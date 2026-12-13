//! The boundary with the desktop shell. `call` is what the interface may reach, and none
//! of its commands takes a file path. Methods that do take one are for the host process,
//! with paths that come from its native file choosers.
use std::{path::{Path, PathBuf}, sync::Arc};

use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::Value;

use crate::{
    f1::{commands::{self, ExportRequest, ExportTarget, SyncState}, repository::F1Repository},
    paths::Paths,
    reset::{self, ResetStatus},
    updates::{Restart, UpdateState},
};

pub struct Core {
    paths: Paths,
    sync: Arc<SyncState>,
    updates: Arc<UpdateState>,
    reset: ResetStatus,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Startup {
    pub profile_dir: PathBuf,
    /// First run over an installation made by a WebView build.
    pub upgraded: bool,
}

fn parse<T: DeserializeOwned>(args: Value) -> Result<T, String> {
    serde_json::from_value(args).map_err(|_| "INVALID_ARGUMENTS".to_string())
}

fn json<T: Serialize>(result: Result<T, String>) -> Result<Value, String> {
    serde_json::to_value(result?).map_err(|_| "INVALID_RESPONSE".to_string())
}

#[derive(Deserialize)] struct Year { year: u16 }
#[derive(Deserialize)] struct Id { id: String }
#[derive(Deserialize)] #[serde(rename_all = "camelCase")] struct Save { document: Value, expected_revision: Option<String> }
#[derive(Deserialize)] #[serde(rename_all = "camelCase")] struct Delete { id: String, expected_revision: String }
#[derive(Deserialize)] struct Catalog { #[serde(default)] revisions: Option<Vec<crate::f1::Revision>> }
#[derive(Deserialize)] struct Pinned { revisions: Vec<crate::f1::Revision> }
#[derive(Deserialize)] struct YearId { year: u16, id: i64 }
#[derive(Deserialize)] #[serde(rename_all = "camelCase")] struct Snapshot { year: i32, snapshot_id: i64 }
#[derive(Deserialize)] #[serde(rename_all = "camelCase")] struct Rename { year: i32, snapshot_id: i64, name: String }
#[derive(Deserialize)] #[serde(rename_all = "camelCase")] struct Remove { year: i32, snapshot_id: i64, confirmed: Vec<crate::f1::SnapshotDependent> }
#[derive(Deserialize)] struct Install { confirmed: bool }

impl Core {
    /// Applies a pending reset. Call before the host opens its browser profile.
    pub fn start(executable: &Path) -> Result<Self, String> {
        let paths = Paths::resolve()?;
        let reset = reset::apply_pending_reset(&paths)?;
        Ok(Self { updates: Arc::new(UpdateState::new(executable)), sync: Arc::default(), paths, reset })
    }

    pub fn startup(&self) -> Startup {
        let profile_dir = self.paths.chromium_profile();
        Startup { upgraded: !profile_dir.exists() && self.paths.has_webview_storage(), profile_dir }
    }

    /// Creates or upgrades the database, so a broken one is reported at startup.
    pub fn open_database(&self) -> Result<(), String> {
        F1Repository::open(&self.paths.data).map(drop).map_err(|e| e.to_string())
    }

    pub fn call(&self, command: &str, args: Value) -> Result<Value, String> {
        let (dir, sync, updates) = (self.paths.data.as_path(), &self.sync, &self.updates);
        match command {
            "reset_status" => json(Ok(self.reset)),
            "reset_application" => json(reset::reset_application(&self.paths, sync)),
            "update_status" => json(updates.status()),
            "update_check" => json(updates.check()),
            "update_download" => json(updates.download()),
            "f1_sync_status" => commands::sync_status(sync),
            "f1_sync" => { let a: Year = parse(args)?; json(commands::sync(dir, sync, a.year)) }
            "f1_local_seasons" => json(commands::local_seasons(dir)),
            "f1_analysis_snapshots" => json(commands::analysis_snapshots(dir)),
            "f1_analysis_catalog" => { let a: Catalog = parse(if args.is_null() { Value::Object(Default::default()) } else { args })?; json(commands::analysis_catalog(dir, a.revisions)) }
            "f1_analysis_pinned" => { let a: Pinned = parse(args)?; json(commands::analysis_pinned(dir, a.revisions)) }
            "f1_analyses_list" => json(commands::analyses_list(dir)),
            "f1_analysis_load" => { let a: Id = parse(args)?; commands::analysis_load(dir, &a.id) }
            "f1_analysis_save" => { let a: Save = parse(args)?; commands::analysis_save(dir, sync, a.document, a.expected_revision) }
            "f1_analysis_delete" => { let a: Delete = parse(args)?; json(commands::analysis_delete(dir, sync, &a.id, &a.expected_revision)) }
            "f1_models_list" => json(commands::models_list(dir)),
            "f1_model_load" => { let a: Id = parse(args)?; commands::model_load(dir, &a.id) }
            "f1_model_save" => { let a: Save = parse(args)?; commands::model_save(dir, sync, a.document, a.expected_revision) }
            "f1_model_delete" => { let a: Delete = parse(args)?; json(commands::model_delete(dir, sync, &a.id, &a.expected_revision)) }
            "f1_models_v3_list" => json(commands::models_v3_list(dir)),
            "f1_model_v3_load" => { let a: Id = parse(args)?; commands::model_v3_load(dir, &a.id) }
            "f1_model_v3_save" => { let a: Save = parse(args)?; commands::model_v3_save(dir, sync, a.document, a.expected_revision) }
            "f1_model_v3_delete" => { let a: Delete = parse(args)?; json(commands::model_v3_delete(dir, sync, &a.id, &a.expected_revision)) }
            "f1_models_restore_defaults" => json(commands::models_restore_defaults(dir, sync)),
            "f1_season_details" => { let a: Year = parse(args)?; commands::season_details(dir, a.year) }
            "f1_remote_seasons" => json(commands::remote_seasons()),
            "f1_snapshots" => { let a: Year = parse(args)?; json(commands::snapshots(dir, a.year)) }
            "f1_restore_snapshot" => { let a: YearId = parse(args)?; json(commands::restore_snapshot(dir, sync, a.year, a.id)) }
            "f1_copy_snapshot_events" => { let a: YearId = parse(args)?; json(commands::copy_snapshot_events(dir, sync, a.year, a.id)) }
            "f1_snapshot_rename" => { let a: Rename = parse(args)?; json(commands::snapshot_rename(dir, sync, a.year, a.snapshot_id, &a.name)) }
            "f1_snapshot_activate" => { let a: Snapshot = parse(args)?; json(commands::snapshot_activate(dir, sync, a.year, a.snapshot_id)) }
            "f1_snapshot_dependents" => { let a: Snapshot = parse(args)?; json(commands::snapshot_dependents(dir, a.year, a.snapshot_id)) }
            "f1_snapshot_delete" => { let a: Remove = parse(args)?; json(commands::snapshot_delete(dir, sync, a.year, a.snapshot_id, a.confirmed)) }
            _ => Err("UNKNOWN_COMMAND".into()),
        }
    }

    /// Returns how the host must restart once the update is in place.
    pub fn install_update(&self, args: Value) -> Result<Restart, String> {
        let a: Install = parse(args)?;
        self.updates.install(&self.sync, &self.paths.data, a.confirmed)
    }

    pub fn export_target(&self, args: Value) -> Result<ExportTarget, String> {
        commands::export_target(&parse::<ExportRequest>(args)?)
    }

    pub fn export_write(&self, args: Value, path: &Path) -> Result<(), String> {
        commands::export_write(&parse::<ExportRequest>(args)?, path)
    }

    pub fn backup_file_name(&self) -> String {
        commands::backup_file_name()
    }

    pub fn backup_database(&self, restore: bool, path: PathBuf) -> Result<(), String> {
        commands::backup_database(&self.paths.data, restore, path)
    }
}
