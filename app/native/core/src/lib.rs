//! Application core: data, synchronization, backup, reset and updates. It knows
//! nothing about the desktop shell that hosts it.
mod api;
mod f1;
mod paths;
mod reset;
mod updates;

pub use api::{Core, Startup};
pub use f1::commands::ExportTarget;
pub use updates::Restart;
