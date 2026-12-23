-- P25 — Avis « urgents » + conflits assumés (ignorés).
--
-- announcement.is_urgent : un avis urgent est remonté sur le tableau de
-- bord (bandeau) en plus du portail web/mobile.
--
-- conflict_ignore : signature d'un conflit volontairement ignoré
-- (réservation double assumée dans le planning officiel — cours
-- mutualisé, occupation conventionnée…). Un conflit ignoré est exclu de
-- detectConflicts / conflictSummary ; les NOUVEAUX conflits continuent
-- d'apparaître normalement.

ALTER TABLE announcement ADD COLUMN is_urgent INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS conflict_ignore (
  -- Signature canonique du conflit (kind|date|fenêtre|entité|séances).
  sig TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
