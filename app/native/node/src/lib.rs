//! Thin Node-API layer. Payloads cross as JSON text; errors are the core's string codes.
use std::{path::{Path, PathBuf}, sync::{Arc, OnceLock}};

use rds_core::{Core, Restart};
use napi::{Error, Result, Status};
use napi_derive::napi;
use serde_json::{json, Value};

static CORE: OnceLock<Arc<Core>> = OnceLock::new();

fn failed(message: impl ToString) -> Error {
    Error::new(Status::GenericFailure, message.to_string())
}

fn instance() -> Result<Arc<Core>> {
    CORE.get().cloned().ok_or_else(|| failed("NOT_STARTED"))
}

fn parse(args: &str) -> Result<Value> {
    serde_json::from_str(args).map_err(|_| failed("INVALID_ARGUMENTS"))
}

/// Everything that touches disk or network runs off the JavaScript thread.
async fn background<T: Send + 'static>(work: impl FnOnce(Arc<Core>) -> std::result::Result<T, String> + Send + 'static) -> Result<T> {
    let core = instance()?;
    tokio::task::spawn_blocking(move || work(core)).await.map_err(|_| failed("WORKER_FAILED"))?.map_err(failed)
}

/// Applies a pending reset and returns `{ profileDir, upgraded }`.
#[napi]
pub fn start(executable: String) -> Result<String> {
    let core = Core::start(Path::new(&executable)).map_err(failed)?;
    let startup = serde_json::to_string(&core.startup()).map_err(failed)?;
    CORE.set(Arc::new(core)).map_err(|_| failed("ALREADY_STARTED"))?;
    Ok(startup)
}

#[napi]
pub fn open_database() -> Result<()> {
    instance()?.open_database().map_err(failed)
}

#[napi]
pub async fn call(command: String, args: String) -> Result<String> {
    let args = parse(&args)?;
    background(move |core| core.call(&command, args).map(|value| value.to_string())).await
}

/// Returns `"relaunch"` or `"quit"`.
#[napi]
pub async fn install_update(args: String) -> Result<String> {
    let args = parse(&args)?;
    background(move |core| core.install_update(args).map(|restart| match restart {
        Restart::Relaunch => "relaunch".to_string(),
        Restart::Quit => "quit".to_string(),
    })).await
}

/// Validates an export and describes the save dialog: `{ name, filter, extension }`.
#[napi]
pub async fn export_target(args: String) -> Result<String> {
    let args = parse(&args)?;
    background(move |core| core.export_target(args).map(|target| json!(target).to_string())).await
}

#[napi]
pub async fn export_write(args: String, path: String) -> Result<()> {
    let args = parse(&args)?;
    background(move |core| core.export_write(args, Path::new(&path))).await
}

#[napi]
pub fn backup_file_name() -> Result<String> {
    Ok(instance()?.backup_file_name())
}

#[napi]
pub async fn backup_database(restore: bool, path: String) -> Result<()> {
    background(move |core| core.backup_database(restore, PathBuf::from(path))).await
}
