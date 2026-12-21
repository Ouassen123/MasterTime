-- 0014 — Séance fixée par le responsable (gel du créneau).
-- is_fixed=1 : la séance ne peut pas être déplacée, reportée, supprimée
-- ni remplacée par une régénération (les statuts REALISEE/ANNULEE
-- restent possibles — ils constatent le réel, pas le planning).
ALTER TABLE session
  ADD COLUMN is_fixed INTEGER NOT NULL DEFAULT 0;
