-- One row per compass sent to Ben. Stage 2 adds readers + versions on top of this.
CREATE TABLE IF NOT EXISTS compasses (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  name TEXT,
  email TEXT NOT NULL,
  charity TEXT,
  consent_reply INTEGER NOT NULL DEFAULT 0,
  consent_use INTEGER NOT NULL DEFAULT 0,
  share_answers INTEGER NOT NULL DEFAULT 0,
  purpose TEXT,
  compass_json TEXT NOT NULL,   -- {purpose, bearings:[{phrase, meaning, domains, drift[], back[]}]}
  answers_json TEXT,            -- only if the reader chose to share their answers
  feedback TEXT                 -- beta feedback from the tester
);
CREATE TABLE IF NOT EXISTS usage (
  day TEXT NOT NULL,
  ip TEXT NOT NULL,
  calls INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, ip)
);
-- A private link per compass, so the reader can come back and edit it (no login).
CREATE TABLE IF NOT EXISTS links (
  token TEXT PRIMARY KEY,
  compass_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
-- Every earlier version, kept when the reader saves a change.
CREATE TABLE IF NOT EXISTS revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  compass_id TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  compass_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS revisions_compass ON revisions (compass_id);
