/**
 * Correction des salles fantômes (migration 0015 incluse).
 *
 * - Applique la migration 0015 (external_occupancy_pause) si absente et
 *   enregistre la période « Licence terminée » (2026-09-01 → 2027-01-31).
 * - Réaffecte les séances des salles inexistantes (Salle 3, Salle 10,
 *   Annexe 2, Siège + Annexe DAEB/DPI) vers une vraie salle libre au
 *   même créneau — la Licence étant libérée, son occupation n'est pas
 *   un blocage. Priorité : même type (amphi/salle), puis capacité min.
 * - Les séances sans salle libre vont dans la salle valide la moins
 *   occupée (conflit visible dans « Conflits à résoudre »).
 * - Supprime les salles fantômes devenues inutilisées.
 *
 *   node scripts/fix-phantom-rooms.mjs <chemin-db> [--apply]
 *
 * Sans --apply : simulation (ROLLBACK), rien n'est écrit.
 */
import { DatabaseSync } from 'node:sqlite';

const dbPath = process.argv[2];
const apply = process.argv.includes('--apply');
if (!dbPath) {
  console.error('usage: node scripts/fix-phantom-rooms.mjs <db> [--apply]');
  process.exit(1);
}

const PHANTOM = [11, 18, 19, 20, 21];
const PAUSE = { start: '2026-09-01', end: '2027-01-31' };

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys=ON');

db.exec('BEGIN');
try {
  // --- Migration 0015 si absente ---------------------------------------
  const hasPause = db
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='external_occupancy_pause'",
    )
    .get();
  if (!hasPause) {
    db.exec(`CREATE TABLE external_occupancy_pause (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      start_date TEXT NOT NULL,
      end_date   TEXT NOT NULL,
      note       TEXT NOT NULL DEFAULT '')`);
    db.prepare(
      `INSERT INTO schema_migrations (version, applied_at)
       VALUES (15, datetime('now'))`,
    ).run();
    console.log('migration 0015 appliquée');
  }
  db.prepare(
    `INSERT INTO external_occupancy_pause (start_date, end_date, note)
     SELECT ?, ?, ?
      WHERE NOT EXISTS (
        SELECT 1 FROM external_occupancy_pause
         WHERE start_date = ? AND end_date = ?)`,
  ).run(
    PAUSE.start,
    PAUSE.end,
    'Cours de Licence terminés — salles libérées pour les masters',
    PAUSE.start,
    PAUSE.end,
  );

  // --- Réaffectation ----------------------------------------------------
  const validRooms = db
    .prepare(
      `SELECT id, name, capacity FROM room
        WHERE id NOT IN (${PHANTOM.join(',')}) AND is_active = 1`,
    )
    .all()
    .sort(
      (a, b) =>
        (a.capacity ?? 9999) - (b.capacity ?? 9999) ||
        a.name.localeCompare(b.name),
    );
  const kindOf = (n) => (n.startsWith('Amphi') ? 'amphi' : 'salle');
  const roomName = db.prepare('SELECT name FROM room WHERE id = ?');
  const overlap = db.prepare(
    `SELECT count(*) AS n FROM session
      WHERE room_id = ? AND date = ? AND id != ? AND status != 'ANNULEE'
        AND start_min < ? AND end_min > ?`,
  );
  const upd = db.prepare('UPDATE session SET room_id = ? WHERE id = ?');

  const sessions = db
    .prepare(
      `SELECT s.id, s.room_id, s.date, s.start_min, s.end_min
         FROM session s
        WHERE s.room_id IN (${PHANTOM.join(',')})
        ORDER BY s.date, s.start_min, s.id`,
    )
    .all();

  let ok = 0;
  const forced = [];
  for (const s of sessions) {
    const oldKind = kindOf(roomName.get(s.room_id).name);
    const cands = [...validRooms].sort(
      (a, b) =>
        (kindOf(a.name) === oldKind ? 0 : 1) -
        (kindOf(b.name) === oldKind ? 0 : 1),
    );
    let best = null;
    let bestConf = Number.MAX_SAFE_INTEGER;
    for (const r of cands) {
      const n = overlap.get(r.id, s.date, s.id, s.end_min, s.start_min).n;
      if (n === 0) {
        best = r.id;
        bestConf = 0;
        break;
      }
      if (n < bestConf) {
        bestConf = n;
        best = r.id;
      }
    }
    upd.run(best, s.id);
    if (bestConf === 0) ok++;
    else forced.push({ id: s.id, date: s.date, room: best, conf: bestConf });
  }

  // --- Suppression des salles fantômes ----------------------------------
  const remaining = db
    .prepare(
      `SELECT room_id, count(*) AS n FROM session
        WHERE room_id IN (${PHANTOM.join(',')}) GROUP BY room_id`,
    )
    .all();
  const deleted = [];
  for (const rid of PHANTOM) {
    const used = db
      .prepare(
        `SELECT (SELECT count(*) FROM session WHERE room_id = ?) +
                (SELECT count(*) FROM external_occupancy WHERE room_id = ?) AS n`,
      )
      .get(rid, rid).n;
    if (used === 0) {
      db.prepare('DELETE FROM room WHERE id = ?').run(rid);
      deleted.push(rid);
    } else {
      db.prepare('UPDATE room SET is_active = 0 WHERE id = ?').run(rid);
    }
  }

  console.log(`séances réaffectées sans conflit : ${ok}`);
  console.log(`séances forcées (conflit visible) : ${forced.length}`);
  for (const f of forced.slice(0, 30)) {
    console.log(`  session ${f.id} ${f.date} → room ${f.room} (${f.conf} conflit(s))`);
  }
  console.log(`salles fantômes supprimées : [${deleted.join(', ')}]`);
  console.log(`références restantes (désactivées) :`, JSON.stringify(remaining));

  if (apply) {
    db.exec('COMMIT');
    console.log('APPLIQUÉ.');
  } else {
    db.exec('ROLLBACK');
    console.log('SIMULATION — rien écrit (--apply pour appliquer).');
  }
} catch (e) {
  db.exec('ROLLBACK');
  throw e;
} finally {
  db.close();
}
