-- 0012 — Réglages du site public (textes + couleurs), éditables par l'admin.
CREATE TABLE site_setting (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);
INSERT INTO site_setting (key, value) VALUES
  ('site_title', 'Emplois du temps — Masters'),
  ('site_subtitle', 'Faculté des Sciences Juridiques et Politiques — Tanger'),
  ('footer_text', 'MasterTime Tanger — FSJP'),
  ('color_primary', '#2563eb'),
  ('color_header', '#0f2749');
