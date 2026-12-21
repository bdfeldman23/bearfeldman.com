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
