//! F1 owns this database and its migrations; no shared motorsport schema.
use rusqlite::{Connection, OptionalExtension, TransactionBehavior};
use std::{error::Error, fs, path::Path};
use std::collections::BTreeMap;

type Result<T> = std::result::Result<T, Box<dyn Error>>;
type AnalysisImport = (i64, u16, String, String);
const SCHEMA_VERSION: i64 = 11;

pub struct F1Repository {
    // Future F1 queries and transactional writes belong here, never in the shell.
    connection: Connection,
}

impl F1Repository {
    pub fn open(app_data_dir: &Path) -> Result<Self> {
        let category_dir = app_data_dir.join("categories");
        fs::create_dir_all(&category_dir)?;
        let mut connection = Connection::open(category_dir.join("f1.sqlite"))?;
        // Older app versions cannot open an upgraded database, so keep a way back. Best effort:
        // a full disk must not stop the app from opening.
        let version: i64 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
        if version > 0 && version < SCHEMA_VERSION {
            let _ = super::backup::keep_before_update(&connection, &category_dir.join(format!("f1-before-update-v{version}.sqlite")));
        }
        migrate(&mut connection)?;
        Ok(Self { connection })
    }

    pub fn export_backup(&self, path: &Path) -> Result<()> {
        super::backup::export(&self.connection, path)
    }

    pub fn restore_backup(&mut self, path: &Path) -> Result<()> {
        super::backup::restore(&mut self.connection, path)
    }

    #[cfg(test)]
    pub fn save(&mut self, year: u16, pages: &[super::jolpica::Page]) -> Result<()> { self.save_with_standings(year, pages, &[]) }

    /// `standings` may be empty: they complement the import and never block it.
    pub fn save_with_standings(&mut self, year: u16, pages: &[super::jolpica::Page], standings: &[super::jolpica::Page]) -> Result<()> {
        let coverage = super::jolpica::validate_pages(year, pages)?;
        let tx = self.connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        // Integrity/reduction checks always compare against the latest stored import,
        // not whichever historical snapshot the user currently has active.
        let previous: Option<i64> = tx.query_row("SELECT id FROM f1_imports WHERE season_year = ?1 ORDER BY id DESC LIMIT 1", [year], |r| r.get(0)).optional()?;
        let mut source_at = None;
        if let Some(id) = previous {
            let mut stmt = tx.prepare("SELECT endpoint, page_offset, payload FROM f1_import_pages WHERE import_id = ?1 ORDER BY endpoint, page_offset")?;
            let rows = stmt.query_map([id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, String>(2)?)))?.collect::<std::result::Result<Vec<_>, _>>()?;
            let mut incoming: Vec<_> = pages.iter().map(|p| (p.endpoint.to_owned(), p.offset as i64, p.payload.clone())).collect();
            incoming.sort();
            if rows == incoming {
                source_at = Some(tx.query_row("SELECT COALESCE(source_imported_at, imported_at) FROM f1_imports WHERE id=?1", [id], |r| r.get::<_, String>(0))?);
            }
            let mut old_pages = Vec::new();
            for (endpoint, offset, payload) in rows {
                let endpoint = match endpoint.as_str() {
                    "races" => "races", "results" => "results", "sprint" => "sprint",
                    _ => return Err("Invalid endpoint in previous snapshot; update refused".into()),
                };
                let offset = usize::try_from(offset).map_err(|_| "Invalid offset in previous snapshot")?;
                old_pages.push(super::jolpica::Page { endpoint, offset, payload });
            }
            let previous = super::jolpica::validate_pages(year, &old_pages)
                .map_err(|e| format!("Cannot validate previous snapshot; update refused: {e}"))?;
            coverage.check_not_reduced(&previous)?;
        }
        tx.execute("INSERT OR IGNORE INTO seasons(year) VALUES (?1)", [year])?;
        tx.execute("INSERT INTO f1_imports(season_year, source_imported_at) VALUES (?1, ?2)", rusqlite::params![year, source_at])?;
        let id = tx.last_insert_rowid();
        for page in pages {
            tx.execute("INSERT INTO f1_import_pages(import_id, endpoint, page_offset, payload) VALUES (?1, ?2, ?3, ?4)", rusqlite::params![id, page.endpoint, page.offset as i64, page.payload])?;
        }
        for endpoint in super::jolpica::STANDINGS {
            if super::jolpica::read_standings(year, endpoint, standings).is_some() {
                for page in standings.iter().filter(|p| p.endpoint == endpoint) {
                    tx.execute("INSERT INTO f1_standings_pages(import_id, endpoint, page_offset, payload) VALUES (?1, ?2, ?3, ?4)", rusqlite::params![id, endpoint, page.offset as i64, page.payload])?;
                }
            } else if source_at.is_some() {
                // Same results as the previous version: its standings still apply.
                copy_standings(&tx, previous, id, endpoint)?;
            }
        }
        tx.execute("INSERT INTO f1_active_snapshots(season_year,snapshot_id) VALUES(?1,?2) ON CONFLICT(season_year) DO UPDATE SET snapshot_id=excluded.snapshot_id", rusqlite::params![year,id])?;
        tx.commit()?;
        Ok(())
    }

    pub fn list(&self) -> Result<Vec<serde_json::Value>> {
        let mut stmt = self.connection.prepare("SELECT s.year, i.imported_at, COALESCE(i.source_imported_at,i.imported_at) FROM seasons s LEFT JOIN f1_active_snapshots a ON a.season_year=s.year LEFT JOIN f1_imports i ON i.id=a.snapshot_id ORDER BY s.year DESC")?;
        let rows = stmt.query_map([], |r| Ok(serde_json::json!({"year": r.get::<_, i64>(0)?, "importedAt": r.get::<_, Option<String>>(1)?, "dataAt":r.get::<_, Option<String>>(2)?})))?.collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    /// Freeze the active snapshot of each local season in one SQLite read transaction.
    /// This read-only projection is bounded before it crosses IPC.
    pub fn analysis_snapshots(&mut self) -> Result<Vec<serde_json::Value>> {
        self.analysis_snapshots_for(None)
    }

    fn analysis_imports(connection: &Connection, revisions: Option<Vec<super::saved_analysis::Revision>>) -> Result<Vec<AnalysisImport>> {
        let imports = if let Some(revisions) = revisions {
            if revisions.is_empty() || revisions.len() > 151 { return Err("Invalid revisions".into()); }
            let mut seen = std::collections::HashSet::new();
            let mut imports = Vec::new();
            let mut stmt = connection.prepare("SELECT imported_at, COALESCE(source_imported_at, imported_at) FROM f1_imports WHERE id=?1 AND season_year=?2")?;
            for r in revisions {
                let year: u16 = r.partition_id.parse()?;
                let id: i64 = r.revision_id.parse()?;
                if !(1950..=2100).contains(&year) || year.to_string() != r.partition_id || id <= 0 || id.to_string() != r.revision_id || !seen.insert(year) { return Err("Invalid revision".into()); }
                let Some((stored_at, source_at)): Option<(String, String)> = stmt.query_row(rusqlite::params![id, year], |row| Ok((row.get(0)?, row.get(1)?))).optional()? else {
                    return Err("REVISION_MISSING".into());
                };
                if r.stored_at != stored_at || r.source_data_at.as_deref() != Some(&source_at) { return Err("REVISION_MISSING".into()); }
                imports.push((id, year, stored_at, source_at));
            }
            imports
        } else {
            let mut stmt = connection.prepare("SELECT i.id, i.season_year, i.imported_at, COALESCE(i.source_imported_at, i.imported_at) FROM f1_active_snapshots a JOIN f1_imports i ON i.id=a.snapshot_id ORDER BY a.season_year")?;
            let rows = stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, u16>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?)))?;
            rows.collect::<std::result::Result<Vec<_>, _>>()?
        };
        if imports.len() > 151 { return Err("Too many seasons".into()); }
        Ok(imports)
    }

    pub fn analysis_catalog(&mut self, revisions: Option<Vec<super::saved_analysis::Revision>>) -> Result<Vec<serde_json::Value>> {
        let tx = self.connection.transaction()?;
        let imports = Self::analysis_imports(&tx, revisions)?;
        let mut stmt = tx.prepare(
            "SELECT endpoint, CASE WHEN json_valid(payload)
                 THEN MAX(0, MIN(100000, COALESCE(CAST(json_extract(payload, '$.MRData.total') AS INTEGER), 0)))
                 ELSE 0 END
             FROM f1_import_pages WHERE import_id=?1 AND page_offset=0 AND endpoint IN ('results', 'sprint')"
        )?;
        let mut catalog = Vec::with_capacity(imports.len());
        for (id, year, stored_at, source_at) in imports {
            let mut counts = serde_json::json!({"results": 0, "sprint": 0});
            let mut rows = stmt.query([id])?;
            while let Some(row) = rows.next()? {
                let endpoint: String = row.get(0)?;
                counts[endpoint] = row.get::<_, u32>(1)?.into();
            }
            catalog.push(serde_json::json!({"partitionId":year.to_string(), "revisionId":id.to_string(), "storedAt":stored_at, "sourceDataAt":source_at, "counts":counts}));
        }
        drop(stmt);
        tx.commit()?;
        Ok(catalog)
    }

    pub fn analysis_snapshots_for(&mut self, revisions: Option<Vec<super::saved_analysis::Revision>>) -> Result<Vec<serde_json::Value>> {
        let tx = self.connection.transaction()?;
        let imports = Self::analysis_imports(&tx, revisions)?;
        let mut total = 0usize;
        let mut snapshots = Vec::new();
        for (id, year, stored_at, source_at) in imports {
            if id <= 0 || !(1950..=2100).contains(&year) { return Err("Invalid stored snapshot identity".into()); }
            let mut pages = Vec::new();
            {
                let mut stmt = tx.prepare("SELECT endpoint, page_offset, payload FROM f1_import_pages WHERE import_id = ?1 ORDER BY endpoint, page_offset")?;
                let mut rows = stmt.query([id])?;
                while let Some(row) = rows.next()? {
                    let name: String = row.get(0)?;
                    let endpoint = match name.as_str() { "races" => "races", "results" => "results", "sprint" => "sprint", _ => return Err("Invalid endpoint".into()) };
                    let payload: String = row.get(2)?;
                    total = total.checked_add(payload.len()).ok_or("Snapshot size overflow")?;
                    if total > 64 * 1024 * 1024 { return Err("LIMIT_EXCEEDED".into()); }
                    pages.push(super::jolpica::Page { endpoint, offset: usize::try_from(row.get::<_, i64>(1)?)?, payload });
                }
            }
            super::jolpica::validate_pages(year, &pages).map_err(|e| format!("Invalid analysis snapshot: {e}"))?;
            // Preserve only source-provided chronology. A missing sprint date/time is
            // unknown, not evidence that sprint preceded the race.
            let mut calendar = Vec::new();
            for page in pages.iter().filter(|p| p.endpoint == "races") {
                let root: serde_json::Value = serde_json::from_str(&page.payload)?;
                let races = root.pointer("/MRData/RaceTable/Races").and_then(serde_json::Value::as_array).ok_or("Invalid calendar")?;
                for race in races {
                    calendar.push(serde_json::json!({"round":race["round"], "raceName":race.get("raceName"), "date":race["date"], "time":race.get("time"), "sprintDate":race.pointer("/Sprint/date"), "sprintTime":race.pointer("/Sprint/time")}));
                }
            }
            let mut results = Vec::new();
            for page in pages.iter().filter(|p| p.endpoint != "races") {
                let root: serde_json::Value = serde_json::from_str(&page.payload)?;
                let races = root.pointer("/MRData/RaceTable/Races").and_then(serde_json::Value::as_array).ok_or("Invalid results")?;
                for race in races {
                    let key = if page.endpoint == "results" { "Results" } else { "SprintResults" };
                    for result in race.get(key).and_then(serde_json::Value::as_array).ok_or("Invalid results")? {
                        results.push(serde_json::json!({"round": race["round"], "session": page.endpoint, "result": result}));
                        if results.len() > 100_000 { return Err("Too many result occurrences".into()); }
                    }
                }
            }
            // Read-time pagination/structure validation only; this does not assert
            // semantic completeness from the source. No stored document is rewritten.
            snapshots.push(serde_json::json!({"year": year, "id": id.to_string(), "storedAt": stored_at, "sourceDataAt": source_at, "calendar": calendar, "results": results, "integrity": {"validatedEndpoints": ["races", "results", "sprint"]}}));
        }
        tx.commit()?;
        Ok(snapshots)
    }

    pub fn saved_list(&self) -> std::result::Result<Vec<serde_json::Value>, String> { super::saved_analysis::list(&self.connection) }
    pub fn models_list(&self) -> std::result::Result<Vec<serde_json::Value>, String> { super::saved_models::list(&self.connection, false) }
    pub fn model_load(&self, id: &str) -> std::result::Result<serde_json::Value, String> { super::saved_models::load(&self.connection, id, false) }
    pub fn model_save(&mut self, document: serde_json::Value, expected: Option<String>) -> std::result::Result<serde_json::Value, String> { super::saved_models::save(&mut self.connection, document, expected, false) }
    pub fn model_delete(&mut self, id: &str, expected: &str) -> std::result::Result<(), String> { super::saved_models::delete(&mut self.connection, id, expected, false) }
    pub fn models_v3_list(&self) -> std::result::Result<Vec<serde_json::Value>, String> { super::saved_models::list(&self.connection, true) }
    pub fn model_v3_load(&self, id: &str) -> std::result::Result<serde_json::Value, String> { super::saved_models::load(&self.connection, id, true) }
    pub fn model_v3_save(&mut self, document: serde_json::Value, expected: Option<String>) -> std::result::Result<serde_json::Value, String> { super::saved_models::save(&mut self.connection, document, expected, true) }
    pub fn model_v3_delete(&mut self, id: &str, expected: &str) -> std::result::Result<(), String> { super::saved_models::delete(&mut self.connection, id, expected, true) }
    pub fn models_restore_defaults(&mut self) -> std::result::Result<usize, String> { super::saved_models::restore(&mut self.connection) }
    pub fn saved_load(&self, id: &str) -> std::result::Result<serde_json::Value, String> { super::saved_analysis::load(&self.connection, id) }
    pub fn saved_save(&mut self, document: serde_json::Value, expected: Option<String>) -> std::result::Result<serde_json::Value, String> { super::saved_analysis::save(&mut self.connection, document, expected) }
    pub fn saved_delete(&mut self, id: &str, expected: &str) -> std::result::Result<(), String> { super::saved_analysis::delete(&mut self.connection, id, expected) }

    pub fn snapshots(&self, year: u16) -> Result<Vec<serde_json::Value>> {
        let tx = self.connection.unchecked_transaction()?;
        let mut stmt = tx.prepare("SELECT i.id, i.imported_at, COALESCE(i.source_imported_at, i.imported_at), m.name, i.id = a.snapshot_id FROM f1_imports i JOIN f1_active_snapshots a ON a.season_year=i.season_year LEFT JOIN f1_snapshot_metadata m ON m.snapshot_id = i.id WHERE i.season_year = ?1 ORDER BY i.id DESC")?;
        let rows = stmt.query_map([year], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, Option<String>>(3)?, r.get::<_, bool>(4)?)))?.collect::<std::result::Result<Vec<_>, _>>()?;
        let mut snapshots = Vec::new();
        for (id, imported_at, data_at, name, active) in rows {
            let (can_delete, delete_reason) = if active { (false, Some("ACTIVE_SNAPSHOT")) } else {
                (true, None)
            };
            let display_name = name.clone().unwrap_or_else(|| format!("Snapshot #{id}"));
            snapshots.push(serde_json::json!({"id":id,"importedAt":imported_at,"dataAt":data_at,"name":name,"displayName":display_name,"isActive":active,"canDelete":can_delete,"deleteReason":delete_reason}));
        }
        drop(stmt);
        tx.commit()?;
        Ok(snapshots)
    }

    pub fn activate_snapshot(&mut self, year: i32, id: i64) -> std::result::Result<(), String> {
        if !(1950..=2100).contains(&year) || id <= 0 { return Err("INVALID_SNAPSHOT".into()); }
        let tx = self.connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(|_| "DATABASE_ERROR".to_string())?;
        let exists: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM f1_imports WHERE season_year=?1 AND id=?2)", rusqlite::params![year,id], |r| r.get(0)).map_err(|_| "DATABASE_ERROR".to_string())?;
        if !exists { return Err("SNAPSHOT_NOT_FOUND".into()); }
        let mut pages = Vec::new();
        {
            let mut stmt = tx.prepare("SELECT endpoint,page_offset,payload FROM f1_import_pages WHERE import_id=?1 ORDER BY endpoint,page_offset").map_err(|_| "DATABASE_ERROR".to_string())?;
            let mut rows = stmt.query([id]).map_err(|_| "DATABASE_ERROR".to_string())?;
            while let Some(row) = rows.next().map_err(|_| "DATABASE_ERROR".to_string())? {
                let name: String = row.get(0).map_err(|_| "DATABASE_ERROR".to_string())?;
                let endpoint = match name.as_str() {
                    "races" => "races", "results" => "results", "sprint" => "sprint",
                    _ => return Err("INVALID_SNAPSHOT".into()),
                };
                let offset: i64 = row.get(1).map_err(|_| "DATABASE_ERROR".to_string())?;
                pages.push(super::jolpica::Page {
                    endpoint,
                    offset: usize::try_from(offset).map_err(|_| "INVALID_SNAPSHOT".to_string())?,
                    payload: row.get(2).map_err(|_| "DATABASE_ERROR".to_string())?,
                });
            }
        }
        super::jolpica::validate_pages(year as u16, &pages).map_err(|_| "INVALID_SNAPSHOT".to_string())?;
        tx.execute("INSERT INTO f1_active_snapshots(season_year,snapshot_id) VALUES(?1,?2) ON CONFLICT(season_year) DO UPDATE SET snapshot_id=excluded.snapshot_id", rusqlite::params![year,id]).map_err(|_| "DATABASE_ERROR".to_string())?;
        tx.commit().map_err(|_| "DATABASE_ERROR".to_string())
    }

    pub fn rename_snapshot(&mut self, year: i32, id: i64, name: &str) -> std::result::Result<(), String> {
        if !(1950..=2100).contains(&year) || id <= 0 { return Err("INVALID_SNAPSHOT".into()); }
        let (name, normalized) = normalize_snapshot_name(name)?;
        let tx = self.connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(|_| "DATABASE_ERROR".to_string())?;
        let current_name: Option<Option<String>> = tx.query_row("SELECT m.name FROM f1_imports i LEFT JOIN f1_snapshot_metadata m ON m.snapshot_id=i.id WHERE i.id=?1 AND i.season_year=?2", rusqlite::params![id, year], |r| r.get(0)).optional().map_err(|_| "DATABASE_ERROR".to_string())?;
        let current_name = current_name.ok_or("SNAPSHOT_NOT_FOUND")?;
        if current_name.is_none() && name == format!("Snapshot #{id}") { return Ok(()); }
        let mut ids = tx.prepare("SELECT id FROM f1_imports WHERE season_year=?1").map_err(|_| "DATABASE_ERROR".to_string())?;
        let mut rows = ids.query([year]).map_err(|_| "DATABASE_ERROR".to_string())?;
        while let Some(row) = rows.next().map_err(|_| "DATABASE_ERROR".to_string())? {
            let fallback = format!("Snapshot #{}", row.get::<_, i64>(0).map_err(|_| "DATABASE_ERROR".to_string())?);
            if casefold(&fallback) == normalized { return Err("NAME_CONFLICT".into()); }
        }
        drop(rows);
        drop(ids);
        tx.execute("INSERT INTO f1_snapshot_metadata(snapshot_id,season_year,name,normalized_name) VALUES(?1,?2,?3,?4) ON CONFLICT(snapshot_id) DO UPDATE SET name=excluded.name, normalized_name=excluded.normalized_name", rusqlite::params![id,year,name,normalized]).map_err(|e| if is_unique_violation(&e) { "NAME_CONFLICT".to_string() } else { "DATABASE_ERROR".to_string() })?;
        tx.commit().map_err(|_| "DATABASE_ERROR".to_string())
    }

    fn check_deletable_snapshot(connection: &Connection, year: i32, id: i64) -> std::result::Result<(), String> {
        if !(1950..=2100).contains(&year) || id <= 0 { return Err("INVALID_SNAPSHOT".into()); }
        let actual_year: Option<i32> = connection.query_row("SELECT season_year FROM f1_imports WHERE id=?1", [id], |r| r.get(0)).optional().map_err(|_| "DATABASE_ERROR".to_string())?;
        if actual_year != Some(year) { return Err("SNAPSHOT_NOT_FOUND".into()); }
        let active: bool = connection.query_row("SELECT EXISTS(SELECT 1 FROM f1_active_snapshots WHERE season_year=?1 AND snapshot_id=?2)", rusqlite::params![year,id], |r| r.get(0)).map_err(|_| "DATABASE_ERROR".to_string())?;
        if active { return Err("ACTIVE_SNAPSHOT".into()); }
        Ok(())
    }

    pub fn snapshot_dependents(&mut self, year: i32, id: i64) -> std::result::Result<Vec<super::saved_analysis::SnapshotDependent>, String> {
        let tx = self.connection.transaction().map_err(|_| "DATABASE_ERROR".to_string())?;
        Self::check_deletable_snapshot(&tx, year, id)?;
        let dependents = super::saved_analysis::snapshot_dependents(&tx, year, id)?;
        tx.commit().map_err(|_| "DATABASE_ERROR".to_string())?;
        Ok(dependents)
    }

    pub fn delete_snapshot(&mut self, year: i32, id: i64, confirmed: &[super::saved_analysis::SnapshotDependent]) -> std::result::Result<(), String> {
        let tx = self.connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(|_| "DATABASE_ERROR".to_string())?;
        Self::check_deletable_snapshot(&tx, year, id)?;
        let dependents = super::saved_analysis::snapshot_dependents(&tx, year, id)?;
        if dependents != confirmed { return Err("SNAPSHOT_DEPENDENTS_CHANGED".into()); }
        for dependent in dependents {
            tx.execute("DELETE FROM f1_saved_analyses WHERE id=?1 AND revision=?2", rusqlite::params![dependent.id, dependent.revision]).map_err(|_| "DATABASE_ERROR".to_string())?;
        }
        tx.execute("DELETE FROM f1_import_pages WHERE import_id=?1", [id]).map_err(|_| "DATABASE_ERROR".to_string())?;
        if tx.execute("DELETE FROM f1_imports WHERE id=?1 AND season_year=?2", rusqlite::params![id,year]).map_err(|_| "DATABASE_ERROR".to_string())? != 1 { return Err("SNAPSHOT_NOT_FOUND".into()); }
        tx.commit().map_err(|_| "DATABASE_ERROR".to_string())
    }

    /// Build per-event projections from one consistent SQLite read transaction.
    /// The original pages remain the authoritative, lossless season snapshot.
    pub fn event_archives(&mut self, year: u16, id: i64) -> Result<Vec<super::event_archive::EventArchive>> {
        if !(1950..=2100).contains(&year) || id <= 0 { return Err("Invalid season or snapshot ID".into()); }
        let tx = self.connection.transaction()?;
        let (saved_at, source_at): (String, String) = tx.query_row(
            "SELECT imported_at, COALESCE(source_imported_at, imported_at) FROM f1_imports WHERE id = ?1 AND season_year = ?2",
            rusqlite::params![id, year], |r| Ok((r.get(0)?, r.get(1)?)))?;
        let mut pages = Vec::new();
        {
            let mut stmt = tx.prepare("SELECT endpoint, page_offset, payload FROM f1_import_pages WHERE import_id = ?1 ORDER BY endpoint, page_offset")?;
            let mut rows = stmt.query([id])?;
            while let Some(row) = rows.next()? {
                let name: String = row.get(0)?;
                let endpoint = match name.as_str() { "races" => "races", "results" => "results", "sprint" => "sprint", _ => return Err("Invalid endpoint".into()) };
                let offset: i64 = row.get(1)?;
                pages.push(super::jolpica::Page { endpoint, offset: usize::try_from(offset)?, payload: row.get(2)? });
            }
        }
        super::jolpica::validate_pages(year, &pages).map_err(|e| format!("Invalid source snapshot: {e}"))?;
        let mut events: BTreeMap<u16, serde_json::Value> = BTreeMap::new();
        for page in &pages {
            let root: serde_json::Value = serde_json::from_str(&page.payload)?;
            let races = root.pointer("/MRData/RaceTable/Races").and_then(serde_json::Value::as_array).ok_or("Invalid races")?;
            for race in races {
                let round: u16 = race["round"].as_str().ok_or("Invalid round")?.parse()?;
                if round == 0 { return Err("Invalid round".into()); }
                if page.endpoint == "races" {
                    events.insert(round, serde_json::json!({"format":"rds-f1-event-v1", "season":year, "round":round, "snapshot_id":id, "saved_at":saved_at, "source_data_at":source_at, "calendar":race, "race_fragments":[], "sprint_fragments":[]}));
                } else {
                    let event = events.get_mut(&round).ok_or("Result absent from calendar")?;
                    let key = if page.endpoint == "results" { "race_fragments" } else { "sprint_fragments" };
                    event[key].as_array_mut().ok_or("Invalid event projection")?.push(race.clone());
                }
            }
        }
        tx.commit()?;
        Ok(events.into_iter().map(|(round, payload)| super::event_archive::EventArchive { year, round, snapshot_id: id, payload }).collect())
    }

    /// Restore by appending an independently validated copy, never changing the source.
    pub fn restore(&mut self, year: u16, id: i64) -> Result<()> {
        if id <= 0 { return Err("Invalid snapshot ID".into()); }
        let tx = self.connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let source_at: Option<String> = tx.query_row("SELECT COALESCE(source_imported_at, imported_at) FROM f1_imports WHERE id = ?1 AND season_year = ?2", rusqlite::params![id, year], |r| r.get(0)).optional()?;
        let source_at = source_at.ok_or("Snapshot not found for season")?;
        let mut pages = Vec::new();
        {
            let mut stmt = tx.prepare("SELECT endpoint, page_offset, payload FROM f1_import_pages WHERE import_id = ?1 ORDER BY endpoint, page_offset")?;
            let mut rows = stmt.query([id])?;
            while let Some(row) = rows.next()? {
                let name: String = row.get(0)?;
                let endpoint = match name.as_str() { "races" => "races", "results" => "results", "sprint" => "sprint", _ => return Err("Invalid snapshot endpoint".into()) };
                let offset: i64 = row.get(1)?;
                pages.push(super::jolpica::Page { endpoint, offset: usize::try_from(offset)?, payload: row.get(2)? });
            }
        }
        super::jolpica::validate_pages(year, &pages).map_err(|e| format!("Invalid snapshot: {e}"))?;
        let active: Option<i64> = tx.query_row("SELECT snapshot_id FROM f1_active_snapshots WHERE season_year=?1", [year], |r| r.get(0)).optional()?;
        if active == Some(id) { return Ok(()); }
        tx.execute("INSERT INTO f1_imports(season_year, source_imported_at) VALUES (?1, ?2)", rusqlite::params![year, source_at])?;
        let new_id = tx.last_insert_rowid();
        for page in pages {
            tx.execute("INSERT INTO f1_import_pages(import_id, endpoint, page_offset, payload) VALUES (?1, ?2, ?3, ?4)", rusqlite::params![new_id, page.endpoint, page.offset as i64, page.payload])?;
        }
        for endpoint in super::jolpica::STANDINGS { copy_standings(&tx, Some(id), new_id, endpoint)?; }
        tx.execute("INSERT INTO f1_active_snapshots(season_year,snapshot_id) VALUES(?1,?2) ON CONFLICT(season_year) DO UPDATE SET snapshot_id=excluded.snapshot_id", rusqlite::params![year,new_id])?;
        tx.commit()?;
        Ok(())
    }

    /// Read the active immutable source snapshot, without relying on network.
    pub fn details(&self, year: u16) -> Result<serde_json::Value> {
        let id: i64 = self.connection.query_row("SELECT snapshot_id FROM f1_active_snapshots WHERE season_year = ?1", [year], |r| r.get(0))?;
        let mut stmt = self.connection.prepare("SELECT endpoint, payload FROM f1_import_pages WHERE import_id = ?1 ORDER BY endpoint, page_offset")?;
        let rows = stmt.query_map([id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        let mut calendar = Vec::new();
        let mut results = Vec::new();
        for row in rows {
            let (endpoint, payload) = row?;
            let root: serde_json::Value = serde_json::from_str(&payload)?;
            let races = root.pointer("/MRData/RaceTable/Races").and_then(serde_json::Value::as_array).ok_or("Invalid stored snapshot")?;
            for race in races {
                if endpoint == "races" { calendar.push(race.clone()); }
                else {
                    let key = if endpoint == "results" { "Results" } else if endpoint == "sprint" { "SprintResults" } else { return Err("Invalid stored endpoint".into()); };
                    for result in race.get(key).and_then(serde_json::Value::as_array).ok_or("Invalid stored results")? {
                        results.push(serde_json::json!({"round":race["round"], "type":endpoint, "result":result}));
                    }
                }
            }
        }
        let mut pages = Vec::new();
        for endpoint in super::jolpica::STANDINGS {
            let mut stmt = self.connection.prepare("SELECT page_offset, payload FROM f1_standings_pages WHERE import_id = ?1 AND endpoint = ?2 ORDER BY page_offset")?;
            for row in stmt.query_map(rusqlite::params![id, endpoint], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))? {
                let (offset, payload) = row?;
                pages.push(super::jolpica::Page { endpoint, offset: usize::try_from(offset)?, payload });
            }
        }
        let standings = serde_json::json!({
            "drivers": super::jolpica::read_standings(year, "driverstandings", &pages),
            "constructors": super::jolpica::read_standings(year, "constructorstandings", &pages),
        });
        Ok(serde_json::json!({"calendar": calendar, "results": results, "standings": standings}))
    }
}

fn copy_standings(connection: &Connection, from: Option<i64>, to: i64, endpoint: &str) -> Result<()> {
    connection.execute("INSERT INTO f1_standings_pages(import_id, endpoint, page_offset, payload) SELECT ?2, endpoint, page_offset, payload FROM f1_standings_pages WHERE import_id = ?1 AND endpoint = ?3", rusqlite::params![from, to, endpoint])?;
    Ok(())
}

pub(super) fn migrate(connection: &mut Connection) -> Result<()> {
    connection.execute_batch("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;")?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let version: i64 = tx.pragma_query_value(None, "user_version", |row| row.get(0))?;
    if version > SCHEMA_VERSION {
        return Err(format!("F1 database schema version {version} is newer than supported version {SCHEMA_VERSION}").into());
    }
    if version < 1 {
        tx.execute_batch(include_str!("migrations/001_initial.sql"))?;
        tx.pragma_update(None, "user_version", 1)?;
    }
    if version < 2 {
        tx.execute_batch(include_str!("migrations/002_snapshots.sql"))?;
        tx.pragma_update(None, "user_version", 2)?;
    }
    if version < 3 {
        tx.execute_batch(include_str!("migrations/003_restore_provenance.sql"))?;
        tx.pragma_update(None, "user_version", 3)?;
    }
    if version < 4 {
        tx.execute_batch(include_str!("migrations/004_saved_analyses.sql"))?;
        tx.pragma_update(None, "user_version", 4)?;
    }
    if version < 5 {
        tx.execute_batch(include_str!("migrations/005_saved_models.sql"))?;
        tx.pragma_update(None, "user_version", 5)?;
    }
    if version < 6 {
        tx.execute_batch(include_str!("migrations/006_model_v3.sql"))?;
        tx.pragma_update(None, "user_version", 6)?;
    }
    if version < 7 {
        tx.execute_batch(include_str!("migrations/007_default_models.sql"))?;
        // Only a newly created database receives defaults automatically. An upgrade
        // never recreates deletions or touches an existing model.
        if version == 0 { super::saved_models::restore_initial_defaults(&tx).map_err(|e| -> Box<dyn Error> { e.into() })?; }
        tx.pragma_update(None, "user_version", 7)?;
    }
    if version < 8 {
        tx.execute_batch(include_str!("migrations/008_grouped_calculation.sql"))?;
        tx.pragma_update(None, "user_version", 8)?;
    }
    if version < 9 {
        tx.execute_batch(include_str!("migrations/009_snapshot_metadata.sql"))?;
        tx.pragma_update(None, "user_version", 9)?;
    }
    if version < 10 {
        tx.execute_batch(include_str!("migrations/010_active_snapshot.sql"))?;
        tx.pragma_update(None, "user_version", 10)?;
    }
    if version < 11 {
        tx.execute_batch(include_str!("migrations/011_standings.sql"))?;
        tx.pragma_update(None, "user_version", 11)?;
    }
    tx.commit()?;
    Ok(())
}

fn normalize_snapshot_name(value: &str) -> std::result::Result<(String, String), String> {
    let name = value.trim();
    if name.is_empty() || name.chars().count() > 80 || name.chars().any(char::is_control) {
        return Err("INVALID_NAME".into());
    }
    Ok((name.to_owned(), casefold(name)))
}
fn casefold(value: &str) -> String {
    // Stable, dependency-free folding: Unicode lowercase plus the explicit
    // multi-character/special folds below. No canonical normalization is applied.
    let mut folded = String::new();
    for ch in value.chars() {
        match ch {
            'ß' | 'ẞ' => folded.push_str("ss"),
            'ς' | 'Σ' => folded.push('σ'),
            'ſ' => folded.push('s'),
            'K' => folded.push('k'),
            'ﬀ' => folded.push_str("ff"),
            'ﬁ' => folded.push_str("fi"),
            'ﬂ' => folded.push_str("fl"),
            'ﬃ' => folded.push_str("ffi"),
            'ﬄ' => folded.push_str("ffl"),
            _ => folded.extend(ch.to_lowercase()),
        }
    }
    folded
}
fn is_unique_violation(error: &rusqlite::Error) -> bool {
    matches!(error, rusqlite::Error::SqliteFailure(code, _) if code.code == rusqlite::ffi::ErrorCode::ConstraintViolation)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot_repo() -> F1Repository {
        let mut db = Connection::open_in_memory().unwrap();
        migrate(&mut db).unwrap();
        db.execute("INSERT INTO seasons(year) VALUES (2024),(2025)", []).unwrap();
        for (year, count) in [(2024, 2), (2025, 1)] {
            let mut latest = None;
            for _ in 0..count {
                db.execute("INSERT INTO f1_imports(season_year) VALUES (?1)", [year]).unwrap();
                let id = db.last_insert_rowid();
                db.execute("INSERT INTO f1_import_pages(import_id,endpoint,page_offset,payload) VALUES (?1,'races',0,'immutable')", [id]).unwrap();
                latest = Some(id);
            }
            db.execute("INSERT INTO f1_active_snapshots(season_year,snapshot_id) VALUES(?1,?2)", rusqlite::params![year,latest]).unwrap();
        }
        F1Repository { connection: db }
    }

    fn valid_analysis(id: &str, year: &str, snapshot: &str) -> String {
        serde_json::json!({"documentVersion":1,"id":id,"revision":"0123456789abcdef0123456789abcdef","title":"Pinned","datasetId":"f1.session_results","datasetSchemaVersion":"1","datasetSemanticVersion":"1","selection":{"protocolVersion":1,"datasetId":"f1.session_results","token":"token","transformationVersion":"f1-results-1","revisions":[{"partitionId":year,"revisionId":snapshot,"sourceDataAt":"2024-01-01T00:00:00Z","storedAt":"2024-01-01T00:00:00Z"}]},"visualization":{"kind":"table","x":"season","metric":{"metricId":"points","aggregation":"sum"},"series":null,"comparison":null,"runningSum":false},"filters":[],"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"}).to_string()
    }

    #[test]
    fn database_backup_round_trips_snapshots_models_and_legacy_analyses() {
        use super::super::jolpica::fixtures::season;
        let files = tempfile::tempdir().unwrap();
        let root = files.path().join("profile");
        let backup = files.path().join("rds-F1_202611201230.zip");
        let mut repo = F1Repository::open(&root).unwrap();
        repo.save(2024, &season(&[1], &["a"])).unwrap();
        repo.save(2024, &season(&[1, 2], &["a", "b"])).unwrap();
        let snapshots = repo.snapshots(2024).unwrap();
        let pinned = snapshots[1]["id"].as_i64().unwrap();
        repo.rename_snapshot(2024, pinned, "Historical").unwrap();
        let mut analysis: serde_json::Value = serde_json::from_str(&valid_analysis("pinned", "2024", &pinned.to_string())).unwrap();
        analysis["revision"] = serde_json::Value::Null;
        analysis["selection"]["revisions"][0]["storedAt"] = snapshots[1]["importedAt"].clone();
        analysis["selection"]["revisions"][0]["sourceDataAt"] = snapshots[1]["dataAt"].clone();
        let saved = repo.saved_save(analysis, None).unwrap();
        let models = repo.models_v3_list().unwrap();
        let expected = repo.snapshots(2024).unwrap();
        super::super::backup::validate_path(&root, &backup, false).unwrap();
        assert!(super::super::backup::validate_path(&root, &root.join("categories/backup.zip"), false).is_err());
        repo.export_backup(&backup).unwrap();
        let original_backup = fs::read(&backup).unwrap();
        assert!(repo.export_backup(&backup).is_err());
        assert_eq!(fs::read(&backup).unwrap(), original_backup);
        let legacy_backup = files.path().join("backup.sqlite");
        assert!(super::super::backup::validate_path(&root, &legacy_backup, false).is_err());
        super::super::backup::validate_path(&root, &legacy_backup, true).unwrap();
        let mut archive = zip::ZipArchive::new(std::io::Cursor::new(&original_backup)).unwrap();
        assert_eq!(archive.len(), 1);
        let mut entry = archive.by_name("f1.sqlite").unwrap();
        assert_eq!(entry.compression(), zip::CompressionMethod::Deflated);
        std::io::copy(&mut entry, &mut fs::File::create(&legacy_backup).unwrap()).unwrap();

        repo.activate_snapshot(2024, pinned).unwrap();
        repo.saved_delete("pinned", saved["revision"].as_str().unwrap()).unwrap();
        let model = &models[0];
        repo.model_v3_delete(model["id"].as_str().unwrap(), model["revision"].as_str().unwrap()).unwrap();
        repo.save(2024, &season(&[1, 2, 3], &["a", "b"])).unwrap();
        let newer = repo.snapshots(2024).unwrap();

        let invalid = files.path().join("invalid.sqlite");
        let unrelated = Connection::open(&invalid).unwrap();
        unrelated.execute_batch("CREATE TABLE unrelated(id INTEGER PRIMARY KEY)").unwrap();
        assert!(repo.restore_backup(&invalid).is_err());
        assert_eq!(repo.snapshots(2024).unwrap(), newer);
        let truncated = files.path().join("truncated.zip");
        fs::write(&truncated, &original_backup[..original_backup.len() / 2]).unwrap();
        assert!(repo.restore_backup(&truncated).is_err());
        assert_eq!(repo.snapshots(2024).unwrap(), newer);

        let mut restored_legacy = F1Repository::open(&files.path().join("legacy-profile")).unwrap();
        restored_legacy.restore_backup(&legacy_backup).unwrap();
        assert_eq!(restored_legacy.snapshots(2024).unwrap(), expected);
        assert_eq!(restored_legacy.saved_load("pinned").unwrap(), saved);
        assert_eq!(restored_legacy.models_v3_list().unwrap(), models);
        repo.restore_backup(&backup).unwrap();
        drop(repo);
        let repo = F1Repository::open(&root).unwrap();
        assert_eq!(repo.snapshots(2024).unwrap(), expected);
        assert_eq!(repo.saved_load("pinned").unwrap(), saved);
        assert_eq!(repo.models_v3_list().unwrap(), models);
    }

    #[test]
    fn opening_an_older_database_keeps_a_copy_the_previous_version_can_use() {
        use super::super::jolpica::fixtures::season;
        let files = tempfile::tempdir().unwrap();
        let database = files.path().join("categories/f1.sqlite");
        let copy = files.path().join("categories/f1-before-update-v10.sqlite");
        let downgrade = || Connection::open(&database).unwrap().execute_batch("DROP TABLE f1_standings_pages; PRAGMA user_version=10;").unwrap();
        let mut repo = F1Repository::open(files.path()).unwrap();
        repo.save(2024, &season(&[1], &["a"])).unwrap();
        drop(repo);
        assert!(!copy.exists(), "new and current databases need no copy");
        downgrade();
        let mut repo = F1Repository::open(files.path()).unwrap();
        assert_eq!(repo.connection.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0)).unwrap(), SCHEMA_VERSION);
        let count = |path: &Path| { let db = Connection::open(path).unwrap(); (db.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0)).unwrap(), db.query_row("SELECT count(*) FROM f1_imports", [], |r| r.get::<_, i64>(0)).unwrap(), db.query_row("SELECT count(*) FROM sqlite_schema WHERE name='f1_standings_pages'", [], |r| r.get::<_, i64>(0)).unwrap()) };
        assert_eq!(count(&copy), (10, 1, 0));
        // Going back, importing more and updating again must refresh the copy.
        repo.save(2024, &season(&[1, 2], &["a"])).unwrap();
        drop(repo);
        downgrade();
        F1Repository::open(files.path()).unwrap();
        assert_eq!(count(&copy), (10, 2, 0));
        // Putting the copy back is all an older version needs.
        fs::rename(&copy, &database).unwrap();
        assert_eq!(count(&database), (10, 2, 0));
    }

    #[test]
    fn backup_from_schema_ten_is_upgraded_and_a_modified_one_is_rejected() {
        use super::super::jolpica::fixtures::season;
        let files = tempfile::tempdir().unwrap();
        let mut source = F1Repository::open(&files.path().join("source")).unwrap();
        source.save(2024, &season(&[1], &["a"])).unwrap();
        let expected = source.snapshots(2024).unwrap();
        let old = files.path().join("old.sqlite");
        {
            let mut db = Connection::open(&old).unwrap();
            rusqlite::backup::Backup::new(&source.connection, &mut db).unwrap().run_to_completion(100, std::time::Duration::ZERO, None).unwrap();
            db.execute_batch("DROP TABLE f1_standings_pages; PRAGMA user_version=10; PRAGMA application_id=0x52445346;").unwrap();
        }
        let mut target = F1Repository::open(&files.path().join("target")).unwrap();
        target.restore_backup(&old).unwrap();
        assert_eq!(target.snapshots(2024).unwrap(), expected);
        assert!(target.details(2024).unwrap()["standings"]["drivers"].is_null());
        assert_eq!(target.connection.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0)).unwrap(), SCHEMA_VERSION);
        Connection::open(&old).unwrap().execute_batch("CREATE TABLE extra(id INTEGER)").unwrap();
        assert!(target.restore_backup(&old).is_err());
        assert_eq!(target.snapshots(2024).unwrap(), expected);
    }

    #[test]
    fn catalog_and_scoped_query_are_available_with_an_unrelated_damaged_snapshot() {
        use super::super::jolpica::fixtures::season;
        let mut db = Connection::open_in_memory().unwrap();
        migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        repo.save(2024, &season(&[1], &["driver"])).unwrap();
        repo.connection.execute("INSERT INTO seasons(year) VALUES(2025)", []).unwrap();
        repo.connection.execute("INSERT INTO f1_imports(season_year) VALUES(2025)", []).unwrap();
        let bad = repo.connection.last_insert_rowid();
        repo.connection.execute("INSERT INTO f1_active_snapshots VALUES(2025,?1)", [bad]).unwrap();
        repo.connection.execute("INSERT INTO f1_import_pages VALUES(?1,'results',0,'damaged')", [bad]).unwrap();
        assert!(repo.analysis_snapshots().is_err());
        let catalog = repo.analysis_catalog(None).unwrap();
        assert_eq!(catalog.len(), 2);
        assert_eq!(catalog[0]["counts"]["results"], 1);
        assert_eq!(catalog[1]["counts"]["results"], 0);
        let mut revision = catalog[0].clone();
        revision.as_object_mut().unwrap().remove("counts");
        let revision = serde_json::from_value(revision).unwrap();
        let snapshots = repo.analysis_snapshots_for(Some(vec![revision])).unwrap();
        assert_eq!(snapshots[0]["year"], 2024);
        assert_eq!(snapshots[0]["results"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn snapshot_names_trim_casefold_unique_and_bounded() {
        let mut repo = snapshot_repo();
        let ids = repo.snapshots(2024).unwrap();
        let old = ids[1]["id"].as_i64().unwrap();
        repo.rename_snapshot(2024, old, &format!("Snapshot #{old}")).unwrap();
        assert_eq!(repo.snapshots(2024).unwrap()[1]["name"], serde_json::Value::Null);
        repo.rename_snapshot(2024, old, "  Weekend One  ").unwrap();
        assert_eq!(repo.snapshots(2024).unwrap()[1]["name"], "Weekend One");
        assert_eq!(repo.rename_snapshot(2024, ids[0]["id"].as_i64().unwrap(), " weekend one "), Err("NAME_CONFLICT".into()));
        assert_eq!(repo.rename_snapshot(2024, old, "   "), Err("INVALID_NAME".into()));
        assert_eq!(repo.rename_snapshot(2024, old, &"x".repeat(81)), Err("INVALID_NAME".into()));
        assert_eq!(repo.rename_snapshot(2024, old, &format!("Snapshot #{}", ids[0]["id"].as_i64().unwrap())), Err("NAME_CONFLICT".into()));
        assert_eq!(repo.rename_snapshot(2023, old, "Unused"), Err("SNAPSHOT_NOT_FOUND".into()));
        assert_eq!(repo.rename_snapshot(2024, 0, "Unused"), Err("INVALID_SNAPSHOT".into()));
        repo.rename_snapshot(2024, old, "Straße").unwrap();
        assert_eq!(repo.rename_snapshot(2024, ids[0]["id"].as_i64().unwrap(), "STRASSE"), Err("NAME_CONFLICT".into()));
        let other = repo.snapshots(2025).unwrap()[0]["id"].as_i64().unwrap();
        repo.rename_snapshot(2025, other, "weekend one").unwrap();
    }

    #[test]
    fn delete_checks_active_and_deletes_legacy_pinned_pages() {
        use super::super::jolpica::fixtures::season;
        let mut db = Connection::open_in_memory().unwrap();
        migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        repo.save(2024, &season(&[1], &["a"])).unwrap();
        let pinned = repo.snapshots(2024).unwrap()[0]["id"].as_i64().unwrap();
        repo.save(2024, &season(&[1, 2], &["a", "b"])).unwrap();
        let ids = repo.snapshots(2024).unwrap();
        let active = ids[0]["id"].as_i64().unwrap();
        assert_eq!(repo.delete_snapshot(2024, active, &[]), Err("ACTIVE_SNAPSHOT".into()));
        repo.connection.execute("INSERT INTO f1_saved_models(id,revision,document) VALUES('unrelated-model','rev','unknown document')", []).unwrap();
        // Model selections are not pinned saved analyses.
        let rev = "0123456789abcdef0123456789abcdef";
        repo.connection.execute("INSERT INTO f1_saved_analyses(id,revision,document) VALUES('pinned',?1,?2)", rusqlite::params![rev, valid_analysis("pinned", "2024", &pinned.to_string())]).unwrap();
        assert_eq!(repo.delete_snapshot(2024, pinned, &[]), Err("SNAPSHOT_DEPENDENTS_CHANGED".into()));
        let dependents = repo.snapshot_dependents(2024, pinned).unwrap();
        assert_eq!(dependents[0].title, "Pinned");
        repo.delete_snapshot(2024, pinned, &dependents).unwrap();
        assert!(repo.saved_list().unwrap().is_empty());
        assert_eq!(repo.connection.query_row("SELECT count(*) FROM f1_saved_models WHERE id='unrelated-model'", [], |r| r.get::<_, i64>(0)).unwrap(), 1);
        assert_eq!(repo.connection.query_row("SELECT count(*) FROM f1_import_pages WHERE import_id=?1", [pinned], |r| r.get::<_, i64>(0)).unwrap(), 0);
        assert_eq!(repo.snapshots(2024).unwrap().len(), 1);
        assert!(repo.snapshots(2025).unwrap().is_empty());
    }

    #[test]
    fn deleted_snapshot_stays_deleted_after_reopen() {
        let dir = std::env::temp_dir().join(format!("rds-delete-test-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&dir).unwrap();
        let old;
        {
            let mut repo = F1Repository::open(&dir).unwrap();
            repo.connection.execute("INSERT INTO seasons(year) VALUES(2024)", []).unwrap();
            repo.connection.execute("INSERT INTO f1_imports(season_year) VALUES(2024)", []).unwrap();
            old = repo.connection.last_insert_rowid();
            repo.connection.execute("INSERT INTO f1_imports(season_year) VALUES(2024)", []).unwrap();
            repo.delete_snapshot(2024, old, &[]).unwrap();
        }
        {
            let repo = F1Repository::open(&dir).unwrap();
            assert!(!repo.snapshots(2024).unwrap().iter().any(|snapshot| snapshot["id"] == old));
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn malformed_saved_analysis_blocks_unverified_snapshot_delete() {
        let mut repo = snapshot_repo();
        let old = repo.snapshots(2024).unwrap()[1]["id"].as_i64().unwrap();
        repo.connection.execute("INSERT INTO f1_saved_analyses(id,revision,document) VALUES('bad','rev','not-json')", []).unwrap();
        assert_eq!(repo.delete_snapshot(2024, old, &[]), Err("REFERENCE_CHECK_FAILED".into()));
        assert_eq!(repo.connection.query_row("SELECT document FROM f1_saved_analyses WHERE id='bad'", [], |r| r.get::<_, String>(0)).unwrap(), "not-json");
        assert!(repo.snapshots(2024).unwrap().iter().any(|snapshot| snapshot["id"] == old));
    }

    #[test]
    fn failed_parent_delete_rolls_back_prior_page_deletion() {
        let mut repo = snapshot_repo();
        let old = repo.snapshots(2024).unwrap()[1]["id"].as_i64().unwrap();
        repo.connection.execute_batch("CREATE TRIGGER reject_import_delete BEFORE DELETE ON f1_imports BEGIN SELECT RAISE(ABORT, 'injected failure'); END;").unwrap();
        let rev = "0123456789abcdef0123456789abcdef";
        repo.connection.execute("INSERT INTO f1_saved_analyses(id,revision,document) VALUES('pinned',?1,?2)", rusqlite::params![rev, valid_analysis("pinned", "2024", &old.to_string())]).unwrap();
        let dependents = repo.snapshot_dependents(2024, old).unwrap();
        assert_eq!(repo.delete_snapshot(2024, old, &dependents), Err("DATABASE_ERROR".into()));
        assert_eq!(repo.saved_list().unwrap().len(), 1);
        assert_eq!(repo.connection.query_row("SELECT count(*) FROM f1_imports WHERE id=?1", [old], |r| r.get::<_, i64>(0)).unwrap(), 1);
        assert_eq!(repo.connection.query_row("SELECT payload FROM f1_import_pages WHERE import_id=?1", [old], |r| r.get::<_, String>(0)).unwrap(), "immutable");
    }

    #[test]
    fn migration_nine_preserves_page_analysis_and_model_bytes() {
        let mut db = Connection::open_in_memory().unwrap();
        for sql in [
            include_str!("migrations/001_initial.sql"), include_str!("migrations/002_snapshots.sql"),
            include_str!("migrations/003_restore_provenance.sql"), include_str!("migrations/004_saved_analyses.sql"),
            include_str!("migrations/005_saved_models.sql"), include_str!("migrations/006_model_v3.sql"),
            include_str!("migrations/007_default_models.sql"), include_str!("migrations/008_grouped_calculation.sql"),
        ] { db.execute_batch(sql).unwrap(); }
        db.execute("INSERT INTO seasons(year) VALUES(2024)", []).unwrap();
        db.execute("INSERT INTO f1_imports(id,season_year,imported_at) VALUES(11,2024,'stored bytes')", []).unwrap();
        let payload = "{\"opaque\":\"page bytes \\u2603\"}";
        let analysis = "{\"opaque\":\"analysis bytes\"}";
        let model = "{\"opaque\":\"model bytes\"}";
        db.execute("INSERT INTO f1_import_pages VALUES(11,'races',0,?1)", [payload]).unwrap();
        db.execute("INSERT INTO f1_saved_analyses VALUES('analysis','rev',?1)", [analysis]).unwrap();
        db.execute("INSERT INTO f1_saved_models VALUES('model','rev',?1)", [model]).unwrap();
        db.pragma_update(None, "user_version", 8).unwrap();
        migrate(&mut db).unwrap();
        assert_eq!(db.query_row("SELECT payload FROM f1_import_pages WHERE import_id=11", [], |r| r.get::<_, String>(0)).unwrap(), payload);
        assert_eq!(db.query_row("SELECT document FROM f1_saved_analyses WHERE id='analysis'", [], |r| r.get::<_, String>(0)).unwrap(), analysis);
        assert_eq!(db.query_row("SELECT document FROM f1_saved_models WHERE id='model'", [], |r| r.get::<_, String>(0)).unwrap(), model);
        let foreign_key: String = db.query_row("SELECT on_delete FROM pragma_foreign_key_list('f1_import_pages') LIMIT 1", [], |r| r.get(0)).unwrap();
        assert_eq!(foreign_key.to_ascii_uppercase(), "NO ACTION");
    }

    #[test]
    fn migration_is_idempotent_and_preserves_data() {
        let mut db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("migrations/001_initial.sql")).unwrap();
        db.pragma_update(None, "user_version", 1).unwrap();
        db.execute("INSERT INTO seasons (year) VALUES (2024)", []).unwrap();
        migrate(&mut db).unwrap();
        migrate(&mut db).unwrap();
        assert_eq!(db.query_row("SELECT year FROM seasons", [], |r| r.get::<_, i64>(0)).unwrap(), 2024);
        assert_eq!(db.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0)).unwrap(), 11);
    }

    #[test]
    fn newer_schema_is_rejected_without_changes() {
        let mut db = Connection::open_in_memory().unwrap();
        db.pragma_update(None, "user_version", 99).unwrap();
        assert!(migrate(&mut db).is_err());
        assert_eq!(db.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0)).unwrap(), 99);
    }

    #[test]
    fn version_two_imports_survive_provenance_migration() {
        let mut db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("migrations/001_initial.sql")).unwrap();
        db.execute_batch(include_str!("migrations/002_snapshots.sql")).unwrap();
        db.pragma_update(None, "user_version", 2).unwrap();
        db.execute("INSERT INTO seasons(year) VALUES (2024)", []).unwrap();
        db.execute("INSERT INTO f1_imports(id, season_year, imported_at) VALUES (7, 2024, '2024-01-01T00:00:00Z')", []).unwrap();
        db.execute("INSERT INTO f1_import_pages VALUES (7, 'races', 0, 'original')", []).unwrap();
        migrate(&mut db).unwrap();
        assert_eq!(db.query_row("SELECT payload FROM f1_import_pages WHERE import_id=7", [], |r| r.get::<_, String>(0)).unwrap(), "original");
        let repo = F1Repository { connection: db };
        assert_eq!(repo.list().unwrap()[0]["dataAt"], "2024-01-01T00:00:00Z");
    }

    #[test]
    fn version_three_to_four_keeps_original_snapshots() {
        let mut db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("migrations/001_initial.sql")).unwrap();
        db.execute_batch(include_str!("migrations/002_snapshots.sql")).unwrap();
        db.execute_batch(include_str!("migrations/003_restore_provenance.sql")).unwrap();
        db.pragma_update(None, "user_version", 3).unwrap();
        db.execute("INSERT INTO seasons(year) VALUES (2024)", []).unwrap();
        db.execute("INSERT INTO f1_imports(id, season_year, imported_at) VALUES (7, 2024, '2024-01-01T00:00:00Z')", []).unwrap();
        db.execute("INSERT INTO f1_import_pages VALUES (7, 'races', 0, 'original')", []).unwrap();
        migrate(&mut db).unwrap(); migrate(&mut db).unwrap();
        assert_eq!(db.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0)).unwrap(), 11);
        assert_eq!(db.query_row("SELECT payload FROM f1_import_pages WHERE import_id=7", [], |r| r.get::<_, String>(0)).unwrap(), "original");
        assert_eq!(db.query_row("SELECT count(*) FROM f1_saved_analyses", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
    }

    #[test]
    fn models_migrate_crud_restore_and_keep_snapshots_and_v1() {
        use super::super::jolpica::fixtures::season;
        let mut db = Connection::open_in_memory().unwrap(); migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        repo.save(2024, &season(&[1], &["a"])).unwrap();
        let snapshots = repo.analysis_snapshots().unwrap();
        let v1 = serde_json::json!({"documentVersion":1,"id":"legacy","revision":null,"title":"Legacy", "datasetId":"f1.session_results","datasetSchemaVersion":"1","datasetSemanticVersion":"1", "selection":{"protocolVersion":1,"datasetId":"f1.session_results","token":"token","transformationVersion":"f1-results-1","revisions":[{"partitionId":"2024","revisionId":snapshots[0]["id"],"sourceDataAt":snapshots[0]["sourceDataAt"],"storedAt":snapshots[0]["storedAt"]}]},"visualization":{"kind":"table","x":"season","metric":{"metricId":"points","aggregation":"sum"},"series":null,"comparison":null,"runningSum":false},"filters":[],"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"});
        let legacy = repo.saved_save(v1, None).unwrap();
        assert_eq!(repo.models_list().unwrap().len(), 2);
        assert_eq!(repo.models_v3_list().unwrap().len(), 3);
        let first = repo.model_load("f1-default-driver-team").unwrap();
        let old_revision = first["revision"].as_str().unwrap().to_string();
        let mut edited = first.clone(); edited["title"] = serde_json::json!("My race");
        let edited = repo.model_save(edited, Some(old_revision.clone())).unwrap();
        assert_eq!(repo.model_save(first, Some(old_revision.clone())).unwrap_err(), "CONFLICT");
        assert_eq!(repo.model_delete("f1-default-driver-team", &old_revision).unwrap_err(), "CONFLICT");
        let sprint = repo.model_load("f1-default-teams").unwrap();
        repo.model_delete("f1-default-teams", sprint["revision"].as_str().unwrap()).unwrap();
        assert_eq!(repo.model_delete("f1-default-teams", sprint["revision"].as_str().unwrap()).unwrap_err(), "REVISION_MISSING");
        migrate(&mut repo.connection).unwrap();
        assert_eq!(repo.models_list().unwrap().len(), 1); // migration must not recreate deleted defaults
        assert_eq!(repo.models_restore_defaults().unwrap(), 1);
        assert_eq!(repo.model_load("f1-default-driver-team").unwrap(), edited);
        assert_eq!(repo.models_restore_defaults().unwrap(), 0);
        let sprint2 = repo.model_load("f1-default-driver-team").unwrap();
        let teams = repo.model_load("f1-default-teams").unwrap();
        repo.model_delete("f1-default-driver-team", sprint2["revision"].as_str().unwrap()).unwrap();
        repo.model_delete("f1-default-teams", teams["revision"].as_str().unwrap()).unwrap();
        repo.connection.execute_batch("CREATE TRIGGER fail_defaults BEFORE INSERT ON f1_saved_models WHEN NEW.id='f1-default-teams' BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END;").unwrap();
        assert!(repo.models_restore_defaults().is_err());
        assert_eq!(repo.models_list().unwrap().len(), 0); // insertion was rolled back
        repo.connection.execute_batch("DROP TRIGGER fail_defaults").unwrap();
        assert_eq!(repo.models_restore_defaults().unwrap(), 2);
        assert_eq!(repo.saved_load("legacy").unwrap(), legacy);
        assert_eq!(repo.analysis_snapshots().unwrap(), snapshots);
        let mut malformed = edited.clone(); malformed["selection"] = serde_json::json!({});
        assert_eq!(repo.model_save(malformed, Some(edited["revision"].as_str().unwrap().into())).unwrap_err(), "INVALID_CONTRACT");
        let mut invalid_chart = edited.clone(); invalid_chart["visualization"]["kind"] = serde_json::json!("scatter");
        assert_eq!(repo.model_save(invalid_chart, Some(edited["revision"].as_str().unwrap().into())).unwrap_err(), "INVALID_CONTRACT");
        let mut future = edited.clone(); future["documentVersion"] = serde_json::json!(3);
        assert_eq!(repo.model_save(future, Some(edited["revision"].as_str().unwrap().into())).unwrap_err(), "UNSUPPORTED_VERSION");
    }

    #[test]
    fn models_persist_and_conflict_across_connections() {
        let base = if std::path::Path::new("/tmp/opencode").is_dir() { std::path::PathBuf::from("/tmp/opencode") } else { std::env::temp_dir() };
        let path = base.join(format!("rds-model-test-{}-{}.sqlite", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let mut db = Connection::open(&path).unwrap(); migrate(&mut db).unwrap();
        let repo = F1Repository { connection: db };
        let initial = repo.model_load("f1-default-driver-team").unwrap();
        drop(repo);
        let mut a = Connection::open(&path).unwrap(); migrate(&mut a).unwrap();
        let mut b = Connection::open(&path).unwrap(); migrate(&mut b).unwrap();
        let mut first = F1Repository { connection: a }; let mut second = F1Repository { connection: b };
        assert_eq!(first.model_load("f1-default-driver-team").unwrap(), initial);
        let old = initial["revision"].as_str().unwrap().to_owned();
        let mut update = initial.clone(); update["title"] = serde_json::json!("Edited");
        let saved = first.model_save(update, Some(old.clone())).unwrap();
        assert_eq!(second.model_save(initial, Some(old.clone())).unwrap_err(), "CONFLICT");
        assert_eq!(second.model_delete("f1-default-driver-team", &old).unwrap_err(), "CONFLICT");
        assert_eq!(second.model_load("f1-default-driver-team").unwrap(), saved);
        drop(first); drop(second); std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn migration_five_preserves_version_four_bytes() {
        let mut db = Connection::open_in_memory().unwrap();
        for sql in [include_str!("migrations/001_initial.sql"), include_str!("migrations/002_snapshots.sql"), include_str!("migrations/003_restore_provenance.sql"), include_str!("migrations/004_saved_analyses.sql")] { db.execute_batch(sql).unwrap(); }
        db.pragma_update(None, "user_version", 4).unwrap();
        db.execute("INSERT INTO seasons(year) VALUES(2024)", []).unwrap();
        db.execute("INSERT INTO f1_imports(id,season_year) VALUES(7,2024)", []).unwrap();
        db.execute("INSERT INTO f1_import_pages VALUES(7,'races',0,'unchanged')", []).unwrap();
        db.execute("INSERT INTO f1_saved_analyses VALUES('old','rev','legacy bytes')", []).unwrap();
        migrate(&mut db).unwrap();
        assert_eq!(db.query_row("SELECT payload FROM f1_import_pages WHERE import_id=7", [], |r| r.get::<_, String>(0)).unwrap(), "unchanged");
        assert_eq!(db.query_row("SELECT document FROM f1_saved_analyses WHERE id='old'", [], |r| r.get::<_, String>(0)).unwrap(), "legacy bytes");
        assert_eq!(db.query_row("SELECT count(*) FROM f1_saved_models", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
    }

    #[test]
    fn v3_models_coexist_with_v2_and_old_commands_cannot_mutate_them() {
        let mut db = Connection::open_in_memory().unwrap(); migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        assert_eq!(repo.models_list().unwrap().len(), 2);
        assert_eq!(repo.models_v3_list().unwrap().len(), 3);
        let model = repo.model_v3_load("f1-default-cumulative").unwrap();
        assert_eq!(model["documentVersion"], 3);
        assert_eq!(repo.model_load("f1-default-cumulative").unwrap_err(), "UNSUPPORTED_VERSION");
        let rev = model["revision"].as_str().unwrap().to_owned();
        assert_eq!(repo.model_delete("f1-default-cumulative", &rev).unwrap_err(), "UNSUPPORTED_VERSION");
        let mut edit = model.clone(); edit["title"] = serde_json::json!("Edited");
        let saved = repo.model_v3_save(edit, Some(rev.clone())).unwrap();
        assert_eq!(repo.model_v3_save(model.clone(), Some(rev)).unwrap_err(), "CONFLICT");
        assert_eq!(repo.model_v3_load("f1-default-cumulative").unwrap(), saved);
        let mut malformed = saved.clone(); malformed["visualization"]["extraDimensions"] = serde_json::json!(["team"]);
        assert_eq!(repo.model_v3_save(malformed, Some(saved["revision"].as_str().unwrap().into())).unwrap_err(), "INVALID_CONTRACT");
        let mut disguised = saved.clone(); disguised["documentVersion"] = serde_json::json!(2);
        assert_eq!(repo.model_v3_save(disguised, Some(saved["revision"].as_str().unwrap().into())).unwrap_err(), "INVALID_CONTRACT");
    }

    #[test]
    fn team_grouped_calculation_is_versioned_and_persists_without_rewriting_old_models() {
        let mut db = Connection::open_in_memory().unwrap(); migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        let old = repo.model_v3_load("f1-default-cumulative").unwrap();
        let mut model = old.clone();
        model["visualization"]["series"] = serde_json::json!("team");
        model["visualization"]["extraDimensions"] = serde_json::json!(["driver", "session"]);
        model["visualization"]["calculation"]["profileId"] = serde_json::json!("driver-sessions-by-team-v1");
        let saved = repo.model_v3_save(model, Some(old["revision"].as_str().unwrap().into())).unwrap();
        assert_eq!(repo.model_v3_load("f1-default-cumulative").unwrap(), saved);
        let mut invalid = saved.clone(); invalid["visualization"]["extraDimensions"] = serde_json::json!(["session"]);
        assert_eq!(repo.model_v3_save(invalid, Some(saved["revision"].as_str().unwrap().into())).unwrap_err(), "INVALID_CONTRACT");
        assert_eq!(repo.models_v3_list().unwrap().len(), 3);
    }

    #[test]
    fn migration_eight_does_not_rewrite_models_or_snapshots() {
        let mut db = Connection::open_in_memory().unwrap(); migrate(&mut db).unwrap();
        let before: Vec<(String, String, String)> = { let mut s = db.prepare("SELECT id, revision, document FROM f1_saved_models ORDER BY id").unwrap(); s.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap().collect::<std::result::Result<_,_>>().unwrap() };
        db.execute("INSERT INTO seasons(year) VALUES(2024)", []).unwrap();
        db.execute("INSERT INTO f1_imports(id,season_year) VALUES(7,2024)", []).unwrap();
        db.execute("INSERT INTO f1_import_pages VALUES(7,'races',0,'original')", []).unwrap();
        db.execute_batch("DROP TABLE f1_active_snapshots").unwrap();
        db.pragma_update(None, "user_version", 7).unwrap(); migrate(&mut db).unwrap();
        let after: Vec<(String, String, String)> = { let mut s = db.prepare("SELECT id, revision, document FROM f1_saved_models ORDER BY id").unwrap(); s.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap().collect::<std::result::Result<_,_>>().unwrap() };
        assert_eq!(after, before);
        assert_eq!(db.query_row("SELECT payload FROM f1_import_pages WHERE import_id=7", [], |r| r.get::<_, String>(0)).unwrap(), "original");
    }

    #[test]
    fn new_database_has_exactly_requested_models_and_does_not_reseed() {
        let mut db = Connection::open_in_memory().unwrap(); migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        let ids: Vec<_> = repo.models_v3_list().unwrap().into_iter().map(|v| v["id"].as_str().unwrap().to_owned()).collect();
        assert_eq!(ids, ["f1-default-cumulative", "f1-default-driver-team", "f1-default-teams"]);
        let accumulated = repo.model_v3_load(&ids[0]).unwrap();
        let table = repo.model_v3_load(&ids[1]).unwrap();
        let pie = repo.model_v3_load(&ids[2]).unwrap();
        let mut expected: serde_json::Value = serde_json::from_str(include_str!("../../../../tests/fixtures/f1-default-team-model.json")).unwrap();
        expected["revision"] = pie["revision"].clone();
        expected["createdAt"] = pie["createdAt"].clone();
        expected["updatedAt"] = pie["updatedAt"].clone();
        assert_eq!(pie, expected);
        assert_eq!(accumulated["visualization"]["kind"], "bar");
        assert_eq!(accumulated["visualization"]["calculation"]["profileId"], "driver-all-sessions-v1");
        assert_eq!(pie["visualization"]["kind"], "pie");
        assert_eq!(pie["visualization"]["x"], "team");
        assert_eq!(table["visualization"]["kind"], "table");
        assert_eq!(table["visualization"]["table"]["columns"], serde_json::json!(["driver","team","season","points"]));
        repo.model_v3_delete(&ids[0], accumulated["revision"].as_str().unwrap()).unwrap();
        migrate(&mut repo.connection).unwrap();
        assert_eq!(repo.models_v3_list().unwrap().len(), 2);
        assert_eq!(repo.models_restore_defaults().unwrap(), 1);
        assert_eq!(repo.model_v3_load(&ids[1]).unwrap(), table);
        assert_eq!(repo.model_v3_load(&ids[2]).unwrap(), pie);
    }

    #[test]
    fn migration_seven_does_not_change_or_restore_existing_models() {
        let mut db = Connection::open_in_memory().unwrap(); migrate(&mut db).unwrap();
        db.execute("UPDATE f1_saved_models SET document='user bytes', revision='user revision' WHERE id='f1-default-teams'", []).unwrap();
        db.execute("DELETE FROM f1_saved_models WHERE id='f1-default-cumulative'", []).unwrap();
        let before: Vec<(String,String,String)> = { let mut stmt = db.prepare("SELECT id,revision,document FROM f1_saved_models ORDER BY id").unwrap(); stmt.query_map([], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?))).unwrap().collect::<std::result::Result<_,_>>().unwrap() };
        db.execute_batch("DROP TABLE f1_active_snapshots").unwrap();
        db.pragma_update(None, "user_version", 6).unwrap();
        migrate(&mut db).unwrap();
        let after: Vec<(String,String,String)> = { let mut stmt = db.prepare("SELECT id,revision,document FROM f1_saved_models ORDER BY id").unwrap(); stmt.query_map([], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?))).unwrap().collect::<std::result::Result<_,_>>().unwrap() };
        assert_eq!(after, before);
    }

    #[test]
    fn v3_migration_preserves_v2_models_and_snapshots() {
        let mut db = Connection::open_in_memory().unwrap();
        for sql in [include_str!("migrations/001_initial.sql"), include_str!("migrations/002_snapshots.sql"), include_str!("migrations/003_restore_provenance.sql"), include_str!("migrations/004_saved_analyses.sql"), include_str!("migrations/005_saved_models.sql")] { db.execute_batch(sql).unwrap(); }
        super::super::saved_models::restore_defaults(&db).unwrap();
        let before: String = db.query_row("SELECT document FROM f1_saved_models WHERE id='f1-default-driver-team'", [], |r| r.get(0)).unwrap();
        db.execute("INSERT INTO seasons(year) VALUES(2024)", []).unwrap();
        db.execute("INSERT INTO f1_imports(id,season_year) VALUES(7,2024)", []).unwrap();
        db.execute("INSERT INTO f1_import_pages VALUES(7,'races',0,'original bytes')", []).unwrap();
        db.pragma_update(None, "user_version", 5).unwrap();
        migrate(&mut db).unwrap(); migrate(&mut db).unwrap();
        assert_eq!(db.query_row("SELECT document FROM f1_saved_models WHERE id='f1-default-driver-team'", [], |r| r.get::<_, String>(0)).unwrap(), before);
        assert_eq!(db.query_row("SELECT payload FROM f1_import_pages WHERE import_id=7", [], |r| r.get::<_, String>(0)).unwrap(), "original bytes");
        assert_eq!(db.query_row("SELECT count(*) FROM f1_saved_models", [], |r| r.get::<_, i64>(0)).unwrap(), 2);
    }

    #[test]
    fn failed_save_rolls_back_and_preserves_previous_snapshot() {
        use super::super::jolpica::fixtures::season;
        let mut db = Connection::open_in_memory().unwrap();
        migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        let good = season(&[1, 2], &["a"]);
        repo.save(2024, &good).unwrap();
        repo.save(2024, &good).unwrap();
        repo.connection.execute_batch("CREATE TRIGGER fail_page BEFORE INSERT ON f1_import_pages BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END;").unwrap();
        assert!(repo.save(2024, &season(&[1, 2, 3], &["a", "b"])).is_err());
        assert_eq!(repo.connection.query_row("SELECT count(*) FROM f1_imports", [], |r| r.get::<_, i64>(0)).unwrap(), 2);
        assert_eq!(repo.connection.query_row("SELECT count(*) FROM f1_import_pages", [], |r| r.get::<_, i64>(0)).unwrap(), 6);
        assert_eq!(repo.connection.query_row("SELECT payload FROM f1_import_pages WHERE endpoint = 'races'", [], |r| r.get::<_, String>(0)).unwrap(), good[0].payload);
    }

    #[test]
    fn rejects_reduced_or_invalid_updates_but_preserves_and_appends_growth() {
        use super::super::jolpica::fixtures::season;
        let mut db = Connection::open_in_memory().unwrap();
        migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        repo.save(2024, &season(&[1, 2], &["a", "b"])).unwrap();
        assert!(repo.save(2024, &season(&[1], &["a", "b"])).is_err());
        assert!(repo.save(2024, &season(&[1, 2], &["a"])).is_err());
        assert!(repo.save(2024, &season(&[1, 2], &["a", "c"])).is_err()); // Same count, different driver.
        assert!(repo.save(2024, &season(&[1, 2], &[])).is_err());
        assert!(repo.save(2023, &season(&[1, 2], &["a", "b"])).is_err());
        assert!(repo.save(2024, &[]).is_err());
        repo.save(2024, &season(&[1, 2, 3], &["a", "b", "c"])).unwrap();
        assert_eq!(repo.connection.query_row("SELECT count(*) FROM f1_imports", [], |r| r.get::<_, i64>(0)).unwrap(), 2);
        assert_eq!(repo.connection.query_row("SELECT count(*) FROM f1_import_pages", [], |r| r.get::<_, i64>(0)).unwrap(), 6);
    }

    #[test]
    fn rejects_missing_sprint_and_driver_multiplicity() {
        use super::super::jolpica::fixtures::{page, result_race, season};
        let mut db = Connection::open_in_memory().unwrap();
        migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        let mut old = season(&[1], &["a", "a"]); // Two distinct source entries for the same driver.
        old[2] = page("sprint", 0, 1, vec![result_race(1, "sprint", &["b"])]);
        repo.save(2024, &old).unwrap();
        let mut no_sprint = season(&[1], &["a", "a"]);
        assert!(repo.save(2024, &no_sprint).is_err());
        no_sprint[2] = page("sprint", 0, 1, vec![result_race(1, "sprint", &["b"])]);
        no_sprint[1] = page("results", 0, 2, vec![result_race(1, "results", &["a", "c"])]);
        assert!(repo.save(2024, &no_sprint).is_err());
        assert_eq!(repo.connection.query_row("SELECT count(*) FROM f1_imports", [], |r| r.get::<_, i64>(0)).unwrap(), 1);
    }

    #[test]
    fn cannot_advance_from_unreadable_previous_snapshot() {
        use super::super::jolpica::fixtures::season;
        let mut db = Connection::open_in_memory().unwrap();
        migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        repo.save(2024, &season(&[1], &["a"])).unwrap();
        repo.connection.execute("UPDATE f1_import_pages SET payload = 'corrupt' WHERE endpoint = 'results'", []).unwrap();
        let error = repo.save(2024, &season(&[1, 2], &["a"])).unwrap_err().to_string();
        assert!(error.contains("previous snapshot"));
        assert_eq!(repo.connection.query_row("SELECT count(*) FROM f1_imports", [], |r| r.get::<_, i64>(0)).unwrap(), 1);
    }

    #[test]
    fn local_snapshot_can_be_queried_without_network() {
        use super::super::jolpica::fixtures::season;
        let mut db = Connection::open_in_memory().unwrap();
        migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        repo.save(2024, &season(&[1, 2], &["a", "b"])).unwrap();
        let local = repo.list().unwrap();
        assert_eq!(local[0]["year"], 2024);
        assert!(local[0]["importedAt"].is_string());
        let details = repo.details(2024).unwrap();
        assert_eq!(details["calendar"].as_array().unwrap().len(), 2);
        assert_eq!(details["results"].as_array().unwrap().len(), 2);
        assert_eq!(details["results"][0]["result"]["Driver"]["driverId"], "a");
        assert!(repo.details(2023).is_err());
    }

    #[test]
    fn active_selection_and_identical_sync_preserve_immutable_history() {
        use super::super::jolpica::fixtures::season;
        let dir = std::env::temp_dir().join(format!("rds-active-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let mut repo = F1Repository::open(&dir).unwrap();
        let old_pages = season(&[1], &["a"]);
        let new_pages = season(&[1, 2], &["a", "b"]);
        repo.save(2024, &old_pages).unwrap();
        let old = repo.snapshots(2024).unwrap()[0]["id"].as_i64().unwrap();
        repo.save(2024, &new_pages).unwrap();
        let latest = repo.snapshots(2024).unwrap()[0]["id"].as_i64().unwrap();
        repo.activate_snapshot(2024, old).unwrap();
        let snapshots = repo.snapshots(2024).unwrap();
        assert_eq!(snapshots.len(), 2);
        assert_eq!(snapshots[0]["isActive"], false);
        assert_eq!(snapshots[1]["isActive"], true);
        assert_eq!(repo.analysis_snapshots().unwrap()[0]["id"], old.to_string());
        assert!(repo.save(2024, &old_pages).is_err(), "reduction checks compare latest, not active");
        assert!(repo.activate_snapshot(2025, old).is_err());
        assert!(repo.activate_snapshot(2024, i64::MAX).is_err());
        assert_eq!(repo.delete_snapshot(2024, old, &[]), Err("ACTIVE_SNAPSHOT".into()));
        drop(repo);
        let mut repo = F1Repository::open(&dir).unwrap();
        assert_eq!(repo.analysis_snapshots().unwrap()[0]["id"], old.to_string());
        let source_at = repo.snapshots(2024).unwrap()[0]["dataAt"].clone();
        repo.save(2024, &new_pages).unwrap();
        let snapshots = repo.snapshots(2024).unwrap();
        assert_eq!(snapshots.len(), 3);
        assert_ne!(snapshots[0]["id"], latest);
        assert_eq!(snapshots[0]["isActive"], true);
        assert_eq!(snapshots[0]["dataAt"], source_at);
        drop(repo);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn standings_are_optional_follow_their_version_and_survive_identical_updates() {
        use super::super::jolpica::fixtures::{season, standings};
        let mut db = Connection::open_in_memory().unwrap();
        migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        let pages = season(&[1, 2], &["a", "b"]);
        let count = |repo: &F1Repository| repo.connection.query_row("SELECT count(*) FROM f1_standings_pages", [], |r| r.get::<_, i64>(0)).unwrap();
        repo.save(2024, &pages).unwrap();
        assert!(repo.details(2024).unwrap()["standings"]["drivers"].is_null());
        let official = vec![standings("driverstandings", 0, 2, &[("b", "1", "9"), ("a", "2", "8")]), standings("constructorstandings", 0, 0, &[])];
        repo.save_with_standings(2024, &pages, &official).unwrap();
        let details = repo.details(2024).unwrap();
        assert_eq!(details["standings"]["drivers"]["entries"][0]["Driver"]["driverId"], "b");
        assert!(details["standings"]["constructors"].is_null());
        // Identical results without standings keep the previous table; changed results do not.
        repo.save(2024, &pages).unwrap();
        assert_eq!(repo.details(2024).unwrap()["standings"], details["standings"]);
        let with_standings: i64 = repo.connection.query_row("SELECT MAX(id) FROM f1_imports", [], |r| r.get(0)).unwrap();
        repo.save(2024, &season(&[1, 2], &["a", "b", "c"])).unwrap();
        assert!(repo.details(2024).unwrap()["standings"]["drivers"].is_null());
        repo.restore(2024, with_standings).unwrap();
        assert_eq!(repo.details(2024).unwrap()["standings"], details["standings"]);
        // Damaged standings are ignored, and deleting a version removes its rows.
        repo.connection.execute("UPDATE f1_standings_pages SET payload='damaged' WHERE import_id=(SELECT MAX(id) FROM f1_imports)", []).unwrap();
        assert!(repo.details(2024).unwrap()["standings"]["drivers"].is_null());
        let before = count(&repo);
        repo.delete_snapshot(2024, with_standings, &[]).unwrap();
        assert_eq!(count(&repo), before - 1);
    }

    #[test]
    fn migration_ten_backfills_latest_without_rewriting_pages() {
        let mut db = Connection::open_in_memory().unwrap();
        migrate(&mut db).unwrap();
        db.execute_batch("DROP TABLE f1_active_snapshots; PRAGMA user_version=9; INSERT INTO seasons(year) VALUES(2024); INSERT INTO f1_imports(id,season_year) VALUES(1,2024),(2,2024); INSERT INTO f1_import_pages(import_id,endpoint,page_offset,payload) VALUES(1,'races',0,'original');").unwrap();
        migrate(&mut db).unwrap();
        assert_eq!(db.query_row("SELECT snapshot_id FROM f1_active_snapshots WHERE season_year=2024", [], |r| r.get::<_, i64>(0)).unwrap(), 2);
        assert_eq!(db.query_row("SELECT payload FROM f1_import_pages WHERE import_id=1", [], |r| r.get::<_, String>(0)).unwrap(), "original");
    }

    #[test]
    fn analysis_reads_active_valid_snapshot_without_modifying_database() {
        use super::super::jolpica::fixtures::season;
        let mut db = Connection::open_in_memory().unwrap(); migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        assert!(repo.analysis_snapshots().unwrap().is_empty());
        repo.save(2024, &season(&[1], &["a", "a"])).unwrap();
        let frozen = repo.analysis_snapshots().unwrap();
        assert_eq!(frozen[0]["results"].as_array().unwrap().len(), 2);
        assert_eq!(frozen[0]["integrity"]["validatedEndpoints"], serde_json::json!(["races", "results", "sprint"]));
        repo.save(2024, &season(&[1, 2], &["a", "a", "b"])).unwrap();
        let current = repo.analysis_snapshots().unwrap();
        assert_ne!(frozen[0]["id"], current[0]["id"]);
        assert_eq!(frozen[0]["results"].as_array().unwrap().len(), 2);
        assert_eq!(repo.snapshots(2024).unwrap().len(), 2);
        repo.connection.execute("UPDATE f1_import_pages SET payload = 'corrupt' WHERE import_id = (SELECT MAX(id) FROM f1_imports) AND endpoint = 'results'", []).unwrap();
        assert!(repo.analysis_snapshots().is_err());
    }

    #[test]
    fn analysis_calendar_preserves_reported_times_without_inference() {
        use super::super::jolpica::fixtures::{page, race, result_race};
        let mut db = Connection::open_in_memory().unwrap(); migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        let mut first = race(1);
        first["time"] = serde_json::json!("15:00:00Z");
        first["Sprint"] = serde_json::json!({"date":"2024-02-29","time":"12:00:00Z"});
        let pages = vec![page("races", 0, 2, vec![first, race(2)]), page("results", 0, 1, vec![result_race(1, "results", &["a"])]), page("sprint", 0, 0, vec![])];
        repo.save(2024, &pages).unwrap();
        let snapshots = repo.analysis_snapshots().unwrap();
        let calendar = snapshots[0]["calendar"].as_array().unwrap();
        assert_eq!(calendar[0]["raceName"], "Synthetic 1");
        assert_eq!(calendar[0]["time"], "15:00:00Z");
        assert_eq!(calendar[0]["sprintDate"], "2024-02-29");
        assert_eq!(calendar[0]["sprintTime"], "12:00:00Z");
        assert!(calendar[1]["sprintDate"].is_null());
        assert!(calendar[1]["time"].is_null());
    }

    #[test]
    fn saved_analysis_is_transactional_and_reopens_original_snapshot() {
        use super::super::jolpica::fixtures::season;
        let mut db = Connection::open_in_memory().unwrap(); migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        repo.save(2024, &season(&[1], &["a", "a"])).unwrap();
        let frozen = repo.analysis_snapshots().unwrap();
        let reference = serde_json::json!({"partitionId":"2024", "revisionId":frozen[0]["id"], "sourceDataAt":frozen[0]["sourceDataAt"], "storedAt":frozen[0]["storedAt"]});
        let doc = serde_json::json!({"documentVersion":1,"id":"analysis-1","revision":null,"title":"Synthetic", "datasetId":"f1.session_results","datasetSchemaVersion":"1","datasetSemanticVersion":"1", "selection":{"protocolVersion":1,"datasetId":"f1.session_results","token":"opaque","transformationVersion":"f1-results-1","revisions":[reference]},"visualization":{"kind":"table","x":"season","metric":{"metricId":"points","aggregation":"sum"},"series":null,"comparison":null,"runningSum":false},"filters":[],"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"});
        let saved = repo.saved_save(doc.clone(), None).unwrap();
        let revision = saved["revision"].as_str().unwrap().to_string();
        assert_eq!(repo.saved_save(doc.clone(), None).unwrap_err(), "CONFLICT");
        assert_eq!(repo.saved_list().unwrap().len(), 1);
        let mut malformed = saved.clone(); malformed["unknown"] = serde_json::json!(true);
        assert_eq!(repo.saved_save(malformed, Some(revision.clone())).unwrap_err(), "INVALID_CONTRACT");
        let mut wrong = saved.clone(); wrong["selection"]["revisions"][0]["revisionId"] = serde_json::json!("999999");
        assert_eq!(repo.saved_save(wrong, Some(revision.clone())).unwrap_err(), "REVISION_MISSING");
        let mut future = saved.clone(); future["documentVersion"] = serde_json::json!(2);
        assert_eq!(repo.saved_save(future, Some(revision.clone())).unwrap_err(), "INVALID_CONTRACT");
        let mut reversed = saved.clone(); reversed["filters"] = serde_json::json!([{"fieldId":"points_raw","op":"range","min":"2.1","max":"2.09"}]);
        assert_eq!(repo.saved_save(reversed, Some(revision.clone())).unwrap_err(), "INVALID_CONTRACT");
        let mut updated = saved.clone(); updated["title"] = serde_json::json!("Updated");
        let next = repo.saved_save(updated, Some(revision.clone())).unwrap();
        assert_ne!(next["revision"], saved["revision"]);
        assert_eq!(repo.saved_save(saved, Some(revision)).unwrap_err(), "CONFLICT");
        repo.save(2024, &season(&[1, 2], &["a", "a", "b"])).unwrap();
        let reopened = repo.saved_load("analysis-1").unwrap();
        let refs: Vec<super::super::saved_analysis::Revision> = serde_json::from_value(reopened["selection"]["revisions"].clone()).unwrap();
        assert_eq!(repo.analysis_snapshots_for(Some(refs)).unwrap(), frozen);
        assert_eq!(repo.snapshots(2024).unwrap().len(), 2);
        repo.connection.execute("DELETE FROM f1_import_pages WHERE import_id = ?1", [frozen[0]["id"].as_str().unwrap().parse::<i64>().unwrap()]).unwrap();
        let refs = serde_json::from_value(reopened["selection"]["revisions"].clone()).unwrap();
        assert!(repo.analysis_snapshots_for(Some(refs)).is_err());
    }

    #[test]
    fn saved_analysis_survives_reopen_and_conflicts_across_connections() {
        use super::super::jolpica::fixtures::season;
        let base = if std::path::Path::new("/tmp/opencode").is_dir() { std::path::PathBuf::from("/tmp/opencode") } else { std::env::temp_dir() };
        let path = base.join(format!("rds-analysis-test-{}-{}.sqlite", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let mut db = Connection::open(&path).unwrap(); migrate(&mut db).unwrap();
        let mut first = F1Repository { connection: db };
        first.save(2024, &season(&[1], &["a"])).unwrap();
        let snap = first.analysis_snapshots().unwrap();
        let doc = serde_json::json!({"documentVersion":1,"id":"saved","revision":null,"title":"Synthetic", "datasetId":"f1.session_results","datasetSchemaVersion":"1","datasetSemanticVersion":"1", "selection":{"protocolVersion":1,"datasetId":"f1.session_results","token":"token","transformationVersion":"f1-results-1","revisions":[{"partitionId":"2024","revisionId":snap[0]["id"],"sourceDataAt":snap[0]["sourceDataAt"],"storedAt":snap[0]["storedAt"]}]},"visualization":{"kind":"table","x":"season","metric":{"metricId":"points","aggregation":"sum"},"series":null,"comparison":null,"runningSum":false},"filters":[],"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"});
        let saved = first.saved_save(doc, None).unwrap();
        drop(first);
        let mut db = Connection::open(&path).unwrap(); migrate(&mut db).unwrap();
        let mut first = F1Repository { connection: db };
        let mut db2 = Connection::open(&path).unwrap(); migrate(&mut db2).unwrap();
        let mut second = F1Repository { connection: db2 };
        let a = first.saved_load("saved").unwrap(); let b = second.saved_load("saved").unwrap();
        assert_eq!(a, saved); let revision = a["revision"].as_str().unwrap().to_owned();
        first.saved_save(a, Some(revision.clone())).unwrap();
        assert_eq!(second.saved_save(b, Some(revision)).unwrap_err(), "CONFLICT");
        drop(first); drop(second);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn event_projections_preserve_fragments_and_do_not_change_sqlite() {
        use super::super::jolpica::fixtures::{page, race, result_race};
        let mut db = Connection::open_in_memory().unwrap(); migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        let pages = vec![page("races", 0, 2, vec![race(1), race(2)]), page("results", 0, 2, vec![result_race(1, "results", &["a"])]), page("results", 1, 2, vec![result_race(1, "results", &["b"])]), page("sprint", 0, 0, vec![])];
        repo.save(2024, &pages).unwrap();
        let id = repo.snapshots(2024).unwrap()[0]["id"].as_i64().unwrap();
        let events = repo.event_archives(2024, id).unwrap();
        assert_eq!(events.len(), 2);
        assert_eq!(events[0].payload["race_fragments"].as_array().unwrap().len(), 2);
        assert!(events[1].payload["race_fragments"].as_array().unwrap().is_empty());
        assert!(repo.event_archives(2023, id).is_err());
        assert_eq!(repo.snapshots(2024).unwrap().len(), 1);
        assert_eq!(repo.connection.query_row("SELECT count(*) FROM f1_import_pages", [], |r| r.get::<_, i64>(0)).unwrap(), 4);
    }

    #[test]
    fn restore_is_transactional_and_keeps_all_snapshots() {
        use super::super::jolpica::fixtures::season;
        let mut db = Connection::open_in_memory().unwrap(); migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        repo.save(2024, &season(&[1], &["a"])).unwrap();
        let old = repo.snapshots(2024).unwrap()[0]["id"].as_i64().unwrap();
        repo.connection.execute("UPDATE f1_imports SET imported_at = '2020-01-01T00:00:00Z' WHERE id = ?1", [old]).unwrap();
        repo.save(2024, &season(&[1, 2], &["a", "b"])).unwrap();
        assert!(repo.restore(2023, old).is_err());
        repo.connection.execute_batch("CREATE TRIGGER fail_restore BEFORE INSERT ON f1_import_pages BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END;").unwrap();
        assert!(repo.restore(2024, old).is_err());
        assert_eq!(repo.snapshots(2024).unwrap().len(), 2);
        assert_eq!(repo.details(2024).unwrap()["calendar"].as_array().unwrap().len(), 2);
        repo.connection.execute_batch("DROP TRIGGER fail_restore;").unwrap();
        repo.restore(2024, old).unwrap();
        assert_eq!(repo.snapshots(2024).unwrap().len(), 3);
        assert_eq!(repo.list().unwrap()[0]["dataAt"], "2020-01-01T00:00:00Z");
        assert_eq!(repo.details(2024).unwrap()["calendar"].as_array().unwrap().len(), 1);
        assert_eq!(repo.connection.query_row("SELECT count(*) FROM f1_import_pages WHERE import_id = ?1", [old], |r| r.get::<_, i64>(0)).unwrap(), 3);
    }

    #[test]
    fn corrupt_snapshot_cannot_be_restored() {
        use super::super::jolpica::fixtures::season;
        let mut db = Connection::open_in_memory().unwrap(); migrate(&mut db).unwrap();
        let mut repo = F1Repository { connection: db };
        repo.save(2024, &season(&[1], &["a"])).unwrap();
        let old = repo.snapshots(2024).unwrap()[0]["id"].as_i64().unwrap();
        repo.save(2024, &season(&[1, 2], &["a", "b"])).unwrap();
        repo.connection.execute("UPDATE f1_import_pages SET payload = 'invalid' WHERE import_id = ?1 AND endpoint = 'races'", [old]).unwrap();
        assert!(repo.restore(2024, old).is_err());
        assert_eq!(repo.snapshots(2024).unwrap().len(), 2);
        assert_eq!(repo.details(2024).unwrap()["calendar"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn opens_only_f1_database_below_app_data() {
        let dir = std::env::temp_dir().join(format!("rds-f1-test-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let repo = F1Repository::open(&dir).unwrap();
        assert!(dir.join("categories/f1.sqlite").is_file());
        assert_eq!(fs::read_dir(dir.join("categories")).unwrap().count(), 1);
        drop(repo);
        fs::remove_dir_all(dir).unwrap();
    }
}
