//! The directories every installed copy already uses. They must not change: a different
//! data directory would make an existing database look lost.
use std::path::PathBuf;

pub const APP_ID: &str = "org.racingdatastudio.app";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Paths {
    /// SQLite database and event copies.
    pub data: PathBuf,
    pub config: PathBuf,
    pub local_data: PathBuf,
    pub cache: PathBuf,
    /// Only Linux has a separate state directory.
    pub state: Option<PathBuf>,
}

impl Paths {
    pub fn resolve() -> Result<Self, String> {
        let app = |dir: Option<PathBuf>| dir.map(|dir| dir.join(APP_ID))
            .ok_or_else(|| "DATA_PATH_UNAVAILABLE".to_string());
        Ok(Self {
            data: app(dirs::data_dir())?,
            config: app(dirs::config_dir())?,
            local_data: app(dirs::data_local_dir())?,
            cache: app(dirs::cache_dir())?,
            state: if cfg!(target_os = "linux") { Some(linux_state_dir()?) } else { None },
        })
    }

    /// Every directory the application reset removes.
    pub fn roots(&self) -> Vec<PathBuf> {
        let mut roots = vec![self.data.clone(), self.config.clone(), self.local_data.clone(), self.cache.clone()];
        roots.extend(self.state.clone());
        roots
    }

    /// Chromium's profile lives inside a reset root, and away from the database.
    pub fn chromium_profile(&self) -> PathBuf {
        if cfg!(target_os = "windows") { &self.local_data } else { &self.config }.join("chromium")
    }

    /// Storage left by the WebView builds (WebKitGTK on Linux, WebView2 on Windows).
    pub fn has_webview_storage(&self) -> bool {
        self.data.join("localstorage").is_dir() || self.local_data.join("EBWebView").is_dir()
    }
}

/// A relative `XDG_STATE_HOME` is kept as is: only the reset uses this directory, and it
/// refuses relative paths, so a bad value never keeps the application from opening.
fn linux_state_dir() -> Result<PathBuf, String> {
    let base = match std::env::var_os("XDG_STATE_HOME") {
        Some(path) => PathBuf::from(path),
        None => std::env::var_os("HOME")
            .map(PathBuf::from)
            .ok_or_else(|| "RESET_UNSUPPORTED: diretório pessoal indisponível".to_string())?
            .join(".local/state"),
    };
    Ok(base.join(APP_ID))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Runs in one test because it changes process environment variables.
    #[cfg(target_os = "linux")]
    #[test]
    fn linux_paths_match_the_directories_used_by_the_tauri_builds() {
        let keys = ["HOME", "XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME"];
        let saved: Vec<_> = keys.iter().map(std::env::var_os).collect();
        std::env::set_var("HOME", "/home/someone");
        for key in &keys[1..] { std::env::remove_var(key); }
        let paths = Paths::resolve().unwrap();
        assert_eq!(paths.data, PathBuf::from("/home/someone/.local/share/org.racingdatastudio.app"));
        assert_eq!(paths.local_data, paths.data);
        assert_eq!(paths.config, PathBuf::from("/home/someone/.config/org.racingdatastudio.app"));
        assert_eq!(paths.cache, PathBuf::from("/home/someone/.cache/org.racingdatastudio.app"));
        assert_eq!(paths.state, Some(PathBuf::from("/home/someone/.local/state/org.racingdatastudio.app")));
        assert_eq!(paths.chromium_profile(), PathBuf::from("/home/someone/.config/org.racingdatastudio.app/chromium"));
        std::env::set_var("XDG_DATA_HOME", "/elsewhere");
        assert_eq!(Paths::resolve().unwrap().data, PathBuf::from("/elsewhere/org.racingdatastudio.app"));
        std::env::set_var("XDG_STATE_HOME", "relative");
        assert!(!Paths::resolve().unwrap().state.unwrap().is_absolute());
        for (key, value) in keys.iter().zip(saved) {
            match value { Some(value) => std::env::set_var(key, value), None => std::env::remove_var(key) }
        }
    }
}
