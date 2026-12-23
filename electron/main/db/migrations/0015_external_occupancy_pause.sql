-- 0015 — Libération des salles Licence sur une période.
-- Quand les cours de Licence sont terminés (inter-semestre), le
-- responsable déclare une plage où external_occupancy ne bloque plus
-- les salles : les créneaux libres, les gardes de placement, les
-- conflits, la génération et la résolution l'ignorent sur ces dates.
CREATE TABLE external_occupancy_pause (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  start_date TEXT NOT NULL,
  end_date   TEXT NOT NULL,
  note       TEXT NOT NULL DEFAULT ''
);
