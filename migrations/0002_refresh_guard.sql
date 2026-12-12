CREATE TABLE IF NOT EXISTS refresh_control (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_requested_at TEXT NOT NULL
);
