-- 0013 — Suivi des appareils : version de l'app vue par l'admin.
ALTER TABLE push_token ADD COLUMN app_version TEXT NOT NULL DEFAULT '';
ALTER TABLE push_token ADD COLUMN build_stamp INTEGER NOT NULL DEFAULT 0;

-- Enregistrement léger de chaque appareil à la connexion, indépendant du
-- push (qui exige un projectId EAS). device_id généré et persisté côté app.
CREATE TABLE device (
  device_id TEXT PRIMARY KEY,
  professor_id INTEGER REFERENCES professor(id) ON DELETE SET NULL,
  role TEXT NOT NULL DEFAULT 'prof' CHECK (role IN ('prof','admin')),
  platform TEXT NOT NULL DEFAULT '',
  app_version TEXT NOT NULL DEFAULT '',
  build_stamp INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_device_prof ON device(professor_id);
