-- 0017 — Propagation hebdomadaire des séances fixées.
-- `session.fixed_from` : id de la séance source dont la réplique a été
-- créée automatiquement lors du fixe (NULL = séance « propre »).
-- Permet au défixe de distinguer les copies automatiques (supprimées si
-- intactes) des séances préexistantes (jamais supprimées par propagation).
ALTER TABLE session ADD COLUMN fixed_from INTEGER;
