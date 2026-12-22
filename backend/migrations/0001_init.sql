CREATE TABLE summaries (
	id INTEGER PRIMARY KEY,
	status TEXT NOT NULL CHECK (status IN ('ready', 'skipped', 'failed')),
	tldr TEXT,
	retry_at INTEGER
);
CREATE TABLE daily_usage (
	day TEXT PRIMARY KEY,
	count INTEGER NOT NULL
);
