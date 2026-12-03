-- 0011 — Comptes administrateur de l'app mobile + sessions dédiées.
CREATE TABLE web_admin_account (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  locale TEXT NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar','fr')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE admin_session (
  token TEXT PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES web_admin_account(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_admin_session_admin ON admin_session(admin_id);
