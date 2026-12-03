-- 0010 — App mobile (profs / admin) : mot de passe provisoire, langue,
-- jetons push Expo, boîte de notifications et notes de l'admin sur les profs.
ALTER TABLE web_professor_account
  ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
ALTER TABLE web_professor_account
  ADD COLUMN locale TEXT NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar','fr'));

-- Appareils enregistrés pour les notifications push (un prof ou un admin).
CREATE TABLE push_token (
  token TEXT PRIMARY KEY,
  professor_id INTEGER REFERENCES professor(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'prof' CHECK (role IN ('prof','admin')),
  platform TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_push_token_prof ON push_token(professor_id);

-- Notifications destinées à un prof (décision sur une demande, note...).
-- professor_id NULL = notification admin (nouvelle demande...).
-- pushed = 0 tant que le serveur ne l'a pas envoyée en push.
CREATE TABLE app_notification (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  professor_id INTEGER REFERENCES professor(id) ON DELETE CASCADE,
  audience TEXT NOT NULL DEFAULT 'prof' CHECK (audience IN ('prof','admin')),
  kind TEXT NOT NULL DEFAULT 'info',
  title_fr TEXT NOT NULL,
  title_ar TEXT NOT NULL DEFAULT '',
  body_fr TEXT NOT NULL,
  body_ar TEXT NOT NULL DEFAULT '',
  session_request_id INTEGER REFERENCES session_request(id) ON DELETE SET NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  pushed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_app_notification_prof ON app_notification(professor_id, is_read);
CREATE INDEX idx_app_notification_push ON app_notification(pushed);

-- Notes / évaluations de l'admin sur un professeur (visibles du prof).
CREATE TABLE professor_note (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  professor_id INTEGER NOT NULL REFERENCES professor(id) ON DELETE CASCADE,
  rating INTEGER CHECK (rating BETWEEN 1 AND 5),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_professor_note_prof ON professor_note(professor_id);

-- Tentatives de connexion échouées (anti brute-force, serveur exposé).
CREATE TABLE login_attempt (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_login_attempt_key ON login_attempt(key, at);
