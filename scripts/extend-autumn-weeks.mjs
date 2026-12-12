// Prolonge le semestre d'automne des masters (S1 + S3) jusqu'à la fin officielle des cours.
// Source : « التنظيم الزمني للموسم الجامعي 2026-2027 » (web.fsjest.ma) — Master :
//   début des cours 14/09/2026, contrôles finaux du 18 au 23/01/2027.
// → les cours courent jusqu'au samedi 16/01/2027 ; le rythme hebdomadaire de chaque
//   master-module (jour / horaire / salle / professeur) est reconduit semaine par semaine.
// Jours fériés 2027 sautés (1er janvier, 11 janvier) et enregistrés dans calendar_exception.
// Idempotent. Usage : node scripts/extend-autumn-weeks.mjs <chemin-db> [apply]
import { DatabaseSync } from 'node:sqlite';

const dbPath = process.argv[2];
const apply = process.argv[3] === 'apply';
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys=ON');

const FROM = '2026-12-14';
const TO = '2027-01-16';
const MIN_RECURRENCE = 6; // un créneau hebdomadaire = au moins 6 occurrences existantes

const q = (sql, ...a) => db.prepare(sql).all(...a);
const q1 = (sql, ...a) => db.prepare(sql).get(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);

const EXCEPTIONS = [
  ['2027-01-01', '2027-01-01', 'FERIE', 'Nouvel an'],
  ['2027-01-11', '2027-01-11', 'FERIE', "Manifeste de l'indépendance"],
  ['2027-01-18', '2027-01-23', 'EXAMEN', 'Contrôles finaux Master — session d\'automne'],
];

function datesFor(weekday) {
  const out = [];
  const d = new Date(`${FROM}T00:00:00Z`);
  const end = new Date(`${TO}T00:00:00Z`);
  while (d <= end) {
    if ((d.getUTCDay() + 6) % 7 === weekday) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const report = { exceptions: 0, masterModules: 0, sessions: 0, skippedHoliday: 0, alreadyThere: 0 };
db.exec('BEGIN');
try {
  for (const [a, b, type, label] of EXCEPTIONS) {
    if (!q1('SELECT id FROM calendar_exception WHERE start_date=? AND end_date=? AND type=?', a, b, type)) {
      run('INSERT INTO calendar_exception (start_date, end_date, type, label) VALUES (?,?,?,?)', a, b, type, label);
      report.exceptions++;
    }
  }
  const closed = q("SELECT start_date, end_date FROM calendar_exception WHERE type IN ('FERIE','VACANCES','FERMETURE')");
  const isClosed = (d) => closed.some((c) => c.start_date <= d && d <= c.end_date);

  const patterns = q(
    `SELECT master_module_id mm, (CAST(strftime('%w', date) AS INT) + 6) % 7 wd,
            start_min, end_min, room_id, professor_id, COUNT(*) n
       FROM session WHERE status = 'PREVUE' AND date <= '2026-12-13'
      GROUP BY master_module_id, wd, start_min, end_min, room_id, professor_id
     HAVING n >= ?`,
    MIN_RECURRENCE,
  );
  const touched = new Map(); // mm -> {added, dur}
  for (const p of patterns) {
    for (const date of datesFor(p.wd)) {
      if (isClosed(date)) {
        report.skippedHoliday++;
        continue;
      }
      if (q1('SELECT id FROM session WHERE master_module_id=? AND date=? AND start_min=?', p.mm, date, p.start_min)) {
        report.alreadyThere++;
        continue;
      }
      run(
        `INSERT INTO session (master_module_id, professor_id, room_id, date, start_min, end_min, status, is_demo)
         VALUES (?,?,?,?,?,?,'PREVUE',0)`,
        p.mm, p.professor_id, p.room_id, date, p.start_min, p.end_min,
      );
      const t = touched.get(p.mm) ?? { added: 0, vol: 0 };
      t.added++;
      t.vol += p.end_min - p.start_min;
      touched.set(p.mm, t);
      report.sessions++;
    }
  }
  for (const [mm, t] of touched) {
    run(
      `UPDATE master_module SET sched_end = ?, planned_sessions = planned_sessions + ?, volume_min = volume_min + ? WHERE id = ?`,
      TO, t.added, t.vol, mm,
    );
    report.masterModules++;
  }
  if (apply) db.exec('COMMIT');
  else db.exec('ROLLBACK');
} catch (e) {
  db.exec('ROLLBACK');
  throw e;
}
console.log(JSON.stringify({ apply, ...report }));
db.close();
