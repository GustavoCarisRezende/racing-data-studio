-- Official standings published by the source. Optional: versions imported earlier,
-- or while the source was unavailable, simply have no rows here.
CREATE TABLE IF NOT EXISTS f1_standings_pages (
    import_id INTEGER NOT NULL REFERENCES f1_imports(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL CHECK(endpoint IN ('driverstandings','constructorstandings')),
    page_offset INTEGER NOT NULL CHECK(page_offset >= 0),
    payload TEXT NOT NULL,
    PRIMARY KEY(import_id, endpoint, page_offset)
);
